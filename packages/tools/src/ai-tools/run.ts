import { MAX_OUTPUT_TOKENS, pastDeadline } from '../ai/provider.js';
import type { AiImage, AiProvider, AiTask, AiTier, JsonSchema } from '../ai/provider.js';
import { validateJson } from '../ai/validate-json.js';
import type { Rejection } from './validate.js';

/** One thing the AI is asked about: `payload` (with `id`) travels as JSON data. */
export interface AskItem {
  id: string;
  slide: number;
  payload: Record<string, unknown>;
  /** A picture sent with the request (Alt text only). */
  image?: AiImage;
}

/** What the AI tools report about their AI calls. */
export interface AiRunInfo {
  usage: { inputTokens: number; outputTokens: number; calls: number };
  /** Providers that answered (from `AiResponse.provider`), in order of first use. */
  providers: string[];
  /** Models that answered, in order of first use. */
  models: string[];
  notes: string[];
  /**
   * The provider failed (error or timeout) before anything was answered: the tool left the deck
   * unchanged. When it fails after some batches were answered, those are kept, `failed` stays
   * false and `unanswered` counts the items left unchanged.
   */
  failed: boolean;
  /** Items the AI never answered because the provider failed part-way (listed as aiUnavailable). */
  unanswered: number;
  /** Items not asked because the run reached its soft deadline (listed as timeUp). */
  timedOut: number;
}

export const newRunInfo = (): AiRunInfo => ({
  usage: { inputTokens: 0, outputTokens: 0, calls: 0 },
  providers: [],
  models: [],
  notes: [],
  failed: false,
  unanswered: 0,
  timedOut: 0,
});

export interface AskConfig<A> {
  task: AiTask;
  tier: AiTier;
  system: string;
  /** JSON Schema of one answer item (an object with a string `id`). */
  itemSchema: JsonSchema;
  /** Shared settings sent with every batch (tone, target language …). */
  settings?: Record<string, unknown>;
  /**
   * More settings for one request, worked out just before it is sent (Translate's glossary of
   * the terms earlier batches used); merged over `settings`.
   */
  settingsOf?: (items: readonly AskItem[]) => Record<string, unknown> | undefined;
  /** Most items per call. */
  maxItems: number;
  /** Most characters of item JSON per call. */
  maxChars: number;
  /** Most pictures (and their bytes, before base64) per call. */
  maxImages?: number;
  maxImageBytes?: number;
  /**
   * Output token budget for a batch. Batches are kept within `MAX_OUTPUT_TOKENS`; an item that
   * alone would need more is not sent and comes back rejected as `tooLong`.
   */
  outputTokens: (items: readonly AskItem[]) => number;
  /** Checks one answer; null accepts it. */
  check: (item: AskItem, answer: A) => Rejection | null;
  /** Longest wait for one call (ms). */
  timeoutMs: number;
  /** Passed on as `AiRequest.sensitive` when set (absent: sensitive). */
  sensitive?: boolean;
  onProgress?: (done: number, total: number) => void;
  /**
   * A busy answer (429, or 503 with a retry-after) is asked again once per batch after the wait
   * the provider gave (`retryAfterMs` on the error), else `retryWaitMs`; never longer than
   * `maxRetryWaitMs`. Defaults 5 s and 60 s. A 503 without retry-after (every provider failed)
   * is not asked again.
   */
  retryWaitMs?: number;
  maxRetryWaitMs?: number;
  /**
   * A batch whose call fails for good leaves only its own items unanswered (`AI_UNREACHABLE`)
   * and the next batches are still asked; `ProviderFailed` is thrown only when no batch was
   * answered at all.
   */
  keepGoing?: boolean;
}

export interface AskResult<A> {
  answers: Map<string, A>;
  rejected: Map<string, Rejection>;
}

/** Timers exist in browsers and Node alike; typed here as the libs include neither DOM nor Node. */
const timers = globalThis as unknown as {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
};

/**
 * Thrown by `askItems` when a call fails for good. `partial` holds what the batches before it
 * (and the failed batch's first attempt) had already settled; every other item is unanswered.
 */
export class ProviderFailed extends Error {
  readonly partial: AskResult<unknown>;
  constructor(message: string, partial?: AskResult<unknown>) {
    super(message);
    this.partial = partial ?? { answers: new Map(), rejected: new Map() };
  }
}

/** One failed call (inside `askItems`): whether a busy answer may be asked again, and when. */
class CallFailed extends Error {
  readonly busy: boolean;
  readonly retryAfterMs: number | undefined;
  constructor(message: string, busy: boolean, retryAfterMs: number | undefined) {
    super(message);
    this.busy = busy;
    this.retryAfterMs = retryAfterMs;
  }
}

/**
 * 429 (as `status` on the provider's error), a gateway `AI_BUSY` code, or a 503 that says when
 * to come back (`retryAfterMs`); a bare 503 means every provider failed, so it is not busy.
 */
function busyOf(e: unknown): { busy: boolean; retryAfterMs: number | undefined } {
  const x = (typeof e === 'object' && e !== null ? e : {}) as Record<string, unknown>;
  const wait = x.retryAfterMs;
  const retryAfterMs =
    typeof wait === 'number' && Number.isFinite(wait) && wait >= 0 ? wait : undefined;
  const busy =
    x.status === 429 || x.code === 'AI_BUSY' || (x.status === 503 && retryAfterMs !== undefined);
  return { busy, retryAfterMs };
}

/** Why an item was left unchanged: its call failed for good. */
export const AI_UNREACHABLE: Rejection = {
  reason: 'aiUnavailable',
  detail: 'the AI could not be reached',
};

/** Why an item was not asked: the run reached its soft deadline. */
export const TIME_UP: Rejection = {
  reason: 'timeUp',
  detail: 'ran out of time, run again for the rest',
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    timers.setTimeout(resolve, ms);
  });

/** Most output tokens one batch may ask for, `limit` clamped to what the gateway accepts. */
export const outputCap = (limit: number): number =>
  Math.max(1, Math.min(MAX_OUTPUT_TOKENS, Math.ceil(limit)));

/**
 * Splits items into batches of whole slides: consecutive slides share a batch while it stays
 * within `maxItems` items, `maxChars` characters of JSON and `maxImages` pictures (`maxImageBytes`
 * bytes); a slide too big for one batch is split.
 */
export function batchItems(
  items: readonly AskItem[],
  cfg: Pick<AskConfig<unknown>, 'maxItems' | 'maxChars' | 'maxImages' | 'maxImageBytes'> &
    Partial<Pick<AskConfig<unknown>, 'outputTokens'>>,
): AskItem[][] {
  const size = (i: AskItem) => ({
    chars: JSON.stringify(i.payload).length,
    images: i.image ? 1 : 0,
    bytes: i.image ? (i.image.dataBase64.length * 3) / 4 : 0,
  });
  const fits = (list: readonly AskItem[]): boolean => {
    const t = list.map(size).reduce(
      (a, b) => ({
        chars: a.chars + b.chars,
        images: a.images + b.images,
        bytes: a.bytes + b.bytes,
      }),
      { chars: 0, images: 0, bytes: 0 },
    );
    return (
      list.length <= cfg.maxItems &&
      t.chars <= cfg.maxChars &&
      t.images <= (cfg.maxImages ?? Infinity) &&
      t.bytes <= (cfg.maxImageBytes ?? Infinity) &&
      (list.length < 2 || !cfg.outputTokens || cfg.outputTokens(list) <= MAX_OUTPUT_TOKENS)
    );
  };
  // whole slides, each split into parts that fit on their own
  const groups: AskItem[][] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last[0]!.slide === item.slide && fits([...last, item])) last.push(item);
    else groups.push([item]);
  }
  const out: AskItem[][] = [];
  for (const g of groups) {
    const last = out[out.length - 1];
    if (last && last[last.length - 1]!.slide !== g[0]!.slide && fits([...last, ...g]))
      for (const x of g) last.push(x);
    else out.push([...g]);
  }
  return out;
}

/** The output schema of every `askItems` request: `{ items: [<itemSchema>] }`, at most `maxItems`. */
export function itemsOutputSchema(itemSchema: JsonSchema, maxItems: number): JsonSchema {
  return {
    type: 'object',
    properties: { items: { type: 'array', maxItems, items: itemSchema } },
    required: ['items'],
    additionalProperties: false,
  };
}

/**
 * Asks the AI about the items in small batches and checks every answer. A batch whose answer
 * breaks the schema, or items whose answers are missing, repeated or refused by `check`, are
 * asked again once with the reasons (`previousErrors`); what still fails is returned in
 * `rejected`. Items too long for one answer (`MAX_OUTPUT_TOKENS`) are rejected as `tooLong`
 * without a call. A busy provider (429, 503) is asked again once per batch after its
 * retry-after. A provider error or timeout that remains throws `ProviderFailed` with the
 * results settled so far (usage so far stays in `info`); later batches are not asked. Once the
 * provider's soft deadline (`AiProvider.deadline`) has passed, no new batch, repair call or busy
 * wait starts: the answers so far are returned and the rest rejected as `timeUp` (`TIME_UP`).
 */
export async function askItems<A extends { id: string }>(
  provider: AiProvider,
  items: readonly AskItem[],
  cfg: AskConfig<A>,
  info: AiRunInfo,
): Promise<AskResult<A>> {
  const answers = new Map<string, A>();
  const rejected = new Map<string, Rejection>();
  const outputSchema = itemsOutputSchema(cfg.itemSchema, cfg.maxItems);
  const fitting: AskItem[] = [];
  for (const item of items)
    if (cfg.outputTokens([item]) > MAX_OUTPUT_TOKENS)
      rejected.set(item.id, {
        reason: 'tooLong',
        detail: 'This text is too long for one AI answer: split it into shorter paragraphs',
      });
    else fitting.push(item);
  const batches = batchItems(fitting, cfg);
  let done = items.length - fitting.length;
  cfg.onProgress?.(0, items.length);
  if (done) cfg.onProgress?.(done, items.length);
  const stop = (from: number): void => {
    let n = 0;
    for (const b of batches.slice(from))
      for (const i of b)
        if (!answers.has(i.id) && !rejected.has(i.id)) {
          rejected.set(i.id, TIME_UP);
          n++;
        }
    info.timedOut += n;
    info.notes.push(
      `Stopped asking the AI at the time limit: ${n} of ${items.length} items were not done, run again for the rest`,
    );
  };
  let lost = false;
  let lastError = '';
  for (const [b, batch] of batches.entries()) {
    if (pastDeadline(provider)) {
      stop(b);
      break;
    }
    let timeUp = false;
    let todo = batch;
    let hints: string[] = [];
    let retried = false;
    for (let attempt = 1; attempt <= 2 && todo.length; attempt++) {
      const images = todo.filter((i) => i.image).map((i) => i.image!);
      let imageNo = 0;
      const settings = { ...cfg.settings, ...cfg.settingsOf?.(todo) };
      const input: Record<string, unknown> = {
        ...(Object.keys(settings).length ? { settings } : {}),
        items: todo.map((i) => ({ ...i.payload, ...(i.image ? { image: imageNo++ } : {}) })),
        ...(hints.length ? { previousErrors: hints } : {}),
      };
      const req = {
        task: cfg.task,
        tier: cfg.tier,
        system: cfg.system,
        input,
        outputSchema,
        maxOutputTokens: outputCap(cfg.outputTokens(todo)),
        ...(images.length ? { images } : {}),
        ...(cfg.sensitive !== undefined ? { sensitive: cfg.sensitive } : {}),
        // asked again because answers failed the checks: the gateway skips the free models
        ...(hints.length ? { escalate: true } : {}),
      };
      let output: unknown = undefined;
      for (;;) {
        try {
          output = lineEnds(await call(provider, cfg, req, info));
          break;
        } catch (e) {
          if (!(e instanceof CallFailed)) throw e;
          if (e.busy && !retried) {
            retried = true;
            const max = cfg.maxRetryWaitMs ?? 60_000;
            const wait = Math.min(e.retryAfterMs ?? cfg.retryWaitMs ?? 5000, max);
            if (pastDeadline(provider, wait)) {
              timeUp = true;
              break;
            }
            await sleep(wait);
            continue;
          }
          if (cfg.keepGoing) {
            lost = true;
            lastError = e.message;
            for (const i of batch)
              if (!answers.has(i.id) && !rejected.has(i.id)) rejected.set(i.id, AI_UNREACHABLE);
            output = FAILED;
            break;
          }
          info.failed = true;
          const left = items.length - answers.size - rejected.size;
          info.notes.push(
            `AI provider failed (${e.message}); ${left} of ${items.length} items were not answered and were left unchanged`,
          );
          throw new ProviderFailed(e.message, { answers, rejected });
        }
      }
      if (timeUp || output === FAILED) break;
      const schemaErrors = validateJson(output, outputSchema);
      const failed = new Map<string, Rejection>();
      hints = [];
      if (schemaErrors.length) {
        const r: Rejection = {
          reason: 'invalidOutput',
          detail: `The AI answer did not match the expected form (${schemaErrors.slice(0, 3).join('; ')})`,
        };
        for (const i of todo) failed.set(i.id, r);
        hints.push(...schemaErrors.slice(0, 10));
      } else {
        const list = (output as { items: A[] }).items;
        const byId = new Map(todo.map((i) => [i.id, i]));
        const seen = new Map<string, number>();
        for (const a of list) seen.set(a.id, (seen.get(a.id) ?? 0) + 1);
        for (const a of list)
          if (!byId.has(a.id)) hints.push(`${a.id}: unknown id, answer only for the ids given`);
        for (const item of todo) {
          const count = seen.get(item.id) ?? 0;
          let r: Rejection | null;
          if (count === 0) r = { reason: 'missing', detail: 'The AI gave no answer for this item' };
          else if (count > 1)
            r = { reason: 'duplicate', detail: 'The AI answered this item more than once' };
          else
            r = cfg.check(
              item,
              list.find((a) => a.id === item.id)!,
            );
          if (r) {
            failed.set(item.id, r);
            // the repair call quotes the check that failed and the refused answer
            const said = answerText(list.find((a) => a.id === item.id));
            hints.push(`${item.id}: ${r.detail}${said ? ` (your answer was: "${said}")` : ''}`);
          } else
            answers.set(
              item.id,
              list.find((a) => a.id === item.id)!,
            );
        }
      }
      // no repair call once the deadline has passed: the first reasons stand
      if (attempt === 2 || (failed.size && pastDeadline(provider)))
        for (const [id, r] of failed) rejected.set(id, r);
      todo = todo.filter((i) => failed.has(i.id) && !rejected.has(i.id));
    }
    if (timeUp) {
      stop(b);
      break;
    }
    done += batch.length;
    cfg.onProgress?.(done, items.length);
  }
  if (lost) {
    const n = [...rejected.values()].filter((r) => r === AI_UNREACHABLE).length;
    if (!answers.size) {
      info.failed = true;
      info.notes.push(
        `AI provider failed (${lastError}); ${n} of ${items.length} items were not answered and were left unchanged`,
      );
      throw new ProviderFailed(lastError, { answers, rejected });
    }
    info.notes.push(
      `AI provider failed on part of the deck (${lastError}); ${n} of ${items.length} items were not answered and were left unchanged`,
    );
  }
  return { answers, rejected };
}

/** The text of a refused answer, shortened, for the repair hint ('' when there is none). */
function answerText(a: unknown): string {
  if (!a || typeof a !== 'object') return '';
  const o = a as Record<string, unknown>;
  const t = typeof o.text === 'string' ? o.text : typeof o.notes === 'string' ? o.notes : '';
  const one = t.replace(/\s+/g, ' ').trim();
  return one.length > 160 ? `${one.slice(0, 159)}…` : one;
}

/** `output` of a call that failed for good in a `keepGoing` run. */
const FAILED = Symbol('failed');

/** Windows or old Mac line ends in an answer become plain line breaks. */
function lineEnds(v: unknown): unknown {
  if (typeof v === 'string') return v.replace(/\r\n?/g, '\n');
  if (Array.isArray(v)) return v.map(lineEnds);
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, lineEnds(x)]));
  return v;
}

async function call(
  provider: AiProvider,
  cfg: Pick<AskConfig<unknown>, 'timeoutMs'>,
  req: Parameters<AiProvider['complete']>[0],
  info: AiRunInfo,
): Promise<unknown> {
  info.usage.calls++;
  let timer: unknown;
  const timeout = new Promise<never>((_, reject) => {
    timer = timers.setTimeout(
      () => reject(new Error(`AI call timed out after ${cfg.timeoutMs} ms`)),
      cfg.timeoutMs,
    );
  });
  try {
    // inside the chain, so a synchronous throw is caught too
    const res = await Promise.race([Promise.resolve().then(() => provider.complete(req)), timeout]);
    const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    info.usage.inputTokens += n(res?.usage?.inputTokens);
    info.usage.outputTokens += n(res?.usage?.outputTokens);
    if (typeof res?.model === 'string' && res.model && !info.models.includes(res.model))
      info.models.push(res.model);
    if (typeof res?.provider === 'string' && res.provider && !info.providers.includes(res.provider))
      info.providers.push(res.provider);
    return res?.output;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const { busy, retryAfterMs } = busyOf(e);
    throw new CallFailed(msg, busy, retryAfterMs);
  } finally {
    timers.clearTimeout(timer);
  }
}
