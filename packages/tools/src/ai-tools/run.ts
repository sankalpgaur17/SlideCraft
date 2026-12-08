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
  /** The provider failed (error or timeout): the tool left the deck unchanged. */
  failed: boolean;
}

export const newRunInfo = (): AiRunInfo => ({
  usage: { inputTokens: 0, outputTokens: 0, calls: 0 },
  providers: [],
  models: [],
  notes: [],
  failed: false,
});

export interface AskConfig<A> {
  task: AiTask;
  tier: AiTier;
  system: string;
  /** JSON Schema of one answer item (an object with a string `id`). */
  itemSchema: JsonSchema;
  /** Shared settings sent with every batch (tone, target language …). */
  settings?: Record<string, unknown>;
  /** Most items per call. */
  maxItems: number;
  /** Most characters of item JSON per call. */
  maxChars: number;
  /** Most pictures (and their bytes, before base64) per call. */
  maxImages?: number;
  maxImageBytes?: number;
  /** Output token budget for a batch. */
  outputTokens: (items: readonly AskItem[]) => number;
  /** Checks one answer; null accepts it. */
  check: (item: AskItem, answer: A) => Rejection | null;
  /** Longest wait for one call (ms). */
  timeoutMs: number;
  /** Passed on as `AiRequest.sensitive` when set (absent: sensitive). */
  sensitive?: boolean;
  onProgress?: (done: number, total: number) => void;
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

/** Thrown inside `askItems` when a call fails; the tool then leaves the deck unchanged. */
export class ProviderFailed extends Error {}

/**
 * Splits items into batches of whole slides: consecutive slides share a batch while it stays
 * within `maxItems` items, `maxChars` characters of JSON and `maxImages` pictures (`maxImageBytes`
 * bytes); a slide too big for one batch is split.
 */
export function batchItems(
  items: readonly AskItem[],
  cfg: Pick<AskConfig<unknown>, 'maxItems' | 'maxChars' | 'maxImages' | 'maxImageBytes'>,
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
      t.bytes <= (cfg.maxImageBytes ?? Infinity)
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
      last.push(...g);
    else out.push([...g]);
  }
  return out;
}

/**
 * Asks the AI about the items in small batches and checks every answer. A batch whose answer
 * breaks the schema, or items whose answers are missing, repeated or refused by `check`, are
 * asked again once with the reasons (`previousErrors`); what still fails is returned in
 * `rejected`. A provider error or timeout throws `ProviderFailed` (usage so far stays in `info`).
 */
export async function askItems<A extends { id: string }>(
  provider: AiProvider,
  items: readonly AskItem[],
  cfg: AskConfig<A>,
  info: AiRunInfo,
): Promise<AskResult<A>> {
  const answers = new Map<string, A>();
  const rejected = new Map<string, Rejection>();
  const outputSchema: JsonSchema = {
    type: 'object',
    properties: { items: { type: 'array', maxItems: cfg.maxItems, items: cfg.itemSchema } },
    required: ['items'],
    additionalProperties: false,
  };
  const batches = batchItems(items, cfg);
  let done = 0;
  cfg.onProgress?.(0, items.length);
  for (const batch of batches) {
    let todo = batch;
    let hints: string[] = [];
    for (let attempt = 1; attempt <= 2 && todo.length; attempt++) {
      const images = todo.filter((i) => i.image).map((i) => i.image!);
      let imageNo = 0;
      const input: Record<string, unknown> = {
        ...(cfg.settings ? { settings: cfg.settings } : {}),
        items: todo.map((i) => ({ ...i.payload, ...(i.image ? { image: imageNo++ } : {}) })),
        ...(hints.length ? { previousErrors: hints } : {}),
      };
      const output = await call(
        provider,
        cfg,
        {
          task: cfg.task,
          tier: cfg.tier,
          system: cfg.system,
          input,
          outputSchema,
          maxOutputTokens: cfg.outputTokens(todo),
          ...(images.length ? { images } : {}),
          ...(cfg.sensitive !== undefined ? { sensitive: cfg.sensitive } : {}),
        },
        info,
      );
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
            hints.push(`${item.id}: ${r.detail}`);
          } else
            answers.set(
              item.id,
              list.find((a) => a.id === item.id)!,
            );
        }
      }
      if (attempt === 2) for (const [id, r] of failed) rejected.set(id, r);
      todo = todo.filter((i) => failed.has(i.id));
    }
    done += batch.length;
    cfg.onProgress?.(done, items.length);
  }
  return { answers, rejected };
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
    info.failed = true;
    info.notes.push(`AI provider failed (${msg}); the deck was left unchanged`);
    throw new ProviderFailed(msg);
  } finally {
    timers.clearTimeout(timer);
  }
}
