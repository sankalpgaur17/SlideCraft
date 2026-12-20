import type {
  AiCallOptions,
  AiProvider,
  AiRequest,
  AiResponse,
  AiTask,
  JsonSchema,
  Usage,
} from '@slidecraft/tools/ai';
import { validateJson } from '@slidecraft/tools/ai';
import { ProviderError } from './errors.js';
import { needsImages, tierOf } from './tiers.js';

/**
 * Model ids: per tier, per task (wins over the tier) and `vision` for picture requests and
 * picture tasks (wins over both).
 */
export interface ModelSet {
  fast: string;
  strong: string;
  vision?: string | undefined;
  tasks?: Partial<Record<AiTask, string>> | undefined;
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface JsonProviderOptions {
  apiKey: string;
  models: ModelSet;
  /** Defaults to the global `fetch` (Workers and Node 22 both have it). */
  fetch?: FetchLike | undefined;
  baseUrl?: string | undefined;
  /** Per HTTP call; default 60 s. */
  timeoutMs?: number | undefined;
}

/** What one vendor call returned, before parsing. */
export interface VendorAnswer {
  text: string;
  usage: Usage;
  model: string;
}

/** The previous answer and why it was refused, for the one repair call. */
export interface Repair {
  previous: string;
  errors: string[];
}

const QUOTA_RE =
  /quota|per day|daily|\bTPD\b|\bRPD\b|credit balance|billing|usage limit|spend(ing)? limit|insufficient_quota/i;
const AUTH_RE = /api key not valid|invalid api key|invalid x-api-key|api_key_invalid/i;

/** Seconds or an HTTP date in `retry-after`, or milliseconds in `retry-after-ms`. */
export function retryAfterFromHeaders(headers: Headers, now = Date.now()): number | undefined {
  const ms = Number(headers.get('retry-after-ms'));
  if (headers.get('retry-after-ms') !== null && Number.isFinite(ms) && ms >= 0) return ms;
  const raw = headers.get('retry-after');
  if (raw === null) return undefined;
  const secs = Number(raw);
  if (raw.trim() !== '' && Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(raw);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/** Removes trailing slashes (a loop, not a regex, so long inputs stay linear). */
export function stripTrailingSlashes(s: string): string {
  let e = s.length;
  while (e > 0 && s[e - 1] === '/') e--;
  return s.slice(0, e);
}

/** A wait written in a message: "try again in 1m30.5s", "in 450ms", or a duration "12s". */
export function retryAfterFromText(text: string): number | undefined {
  const m =
    /(?:try again in|retry in|retryDelay"?:[ \t]{0,3}"?)[ \t]{0,3}((?:\d{1,9}(?:\.\d{1,9})?(?:h|ms|m|s)){1,8})/i.exec(
      text.slice(0, 2000),
    );
  if (!m?.[1]) return undefined;
  let ms = 0;
  for (const [, n, unit] of m[1].matchAll(/(\d{1,9}(?:\.\d{1,9})?)(h|ms|m|s)/g)) {
    const v = Number(n);
    ms += unit === 'h' ? v * 3_600_000 : unit === 'm' ? v * 60_000 : unit === 's' ? v * 1000 : v;
  }
  return Math.round(ms);
}

/** Maps a vendor HTTP error to a `ProviderError` (status first, then the message). */
export function errorFromStatus(
  vendor: string,
  status: number,
  message: string,
  retryAfterMs?: number,
): ProviderError {
  const msg = `${vendor} ${status}: ${message.slice(0, 300)}`;
  const opts = { status, retryAfterMs };
  if (status === 401 || status === 403) return new ProviderError('auth', msg, opts);
  // an unknown model or endpoint is a configuration problem of this provider only
  if (status === 404) return new ProviderError('auth', msg, opts);
  if (status === 402) return new ProviderError('quota', msg, opts);
  if (status === 429)
    return new ProviderError(QUOTA_RE.test(message) ? 'quota' : 'rate_limit', msg, opts);
  if (status === 400 && AUTH_RE.test(message)) return new ProviderError('auth', msg, opts);
  if (status === 400 && QUOTA_RE.test(message)) return new ProviderError('quota', msg, opts);
  if (status === 408 || status >= 500 || status === 498)
    return new ProviderError('overloaded', msg, opts);
  return new ProviderError('bad_request', msg, opts);
}

const SCHEMA_KEYS = new Set([
  'type',
  'properties',
  'required',
  'items',
  'enum',
  'additionalProperties',
  'description',
]);

/**
 * The schema as sent to a vendor: only the keywords every structured-output mode accepts
 * (length and count limits are dropped there and still checked here, after the answer).
 */
export function vendorSchema(schema: JsonSchema): JsonSchema {
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (!SCHEMA_KEYS.has(key)) continue;
    if (key === 'properties' && value && typeof value === 'object')
      out[key] = Object.fromEntries(
        Object.entries(value as Record<string, JsonSchema>).map(([k, v]) => [k, vendorSchema(v)]),
      );
    else if (key === 'items' && value && typeof value === 'object')
      out[key] = vendorSchema(value as JsonSchema);
    else out[key] = value;
  }
  return out;
}

/** Parses an answer as JSON (a ```json fence around it is tolerated). */
export function parseJsonText(text: string): { value?: unknown; error?: string } {
  let body = text.trim();
  if (body.startsWith('```') && body.endsWith('```') && body.length >= 6) {
    body = body.slice(3, -3);
    if (/^json/i.test(body)) body = body.slice(4);
    body = body.trim();
  }
  if (!body) return { error: 'empty answer' };
  try {
    return { value: JSON.parse(body) as unknown };
  } catch (e) {
    return { error: `not valid JSON (${e instanceof Error ? e.message : String(e)})` };
  }
}

/** The request's JSON data as the user message: data, never instructions. */
export const userText = (req: AiRequest): string => JSON.stringify(req.input ?? null);

export const repairText = (repair: Repair): string =>
  [
    'Your previous reply was not valid:',
    repair.errors.slice(0, 10).join('; '),
    'Reply again with JSON only, matching the schema exactly.',
  ].join(' ');

/** System prompt plus the schema, for vendors without a schema-constrained output mode. */
export const systemWithSchema = (req: AiRequest): string =>
  `${req.system}\n\nReply with one JSON value only, no prose, matching this JSON Schema: ${JSON.stringify(
    vendorSchema(req.outputSchema),
  )}`;

/**
 * Shared adapter logic: picks the model by tier, sends the request, parses and validates the
 * JSON answer against `outputSchema`, and on an invalid answer makes one repair call with the
 * errors; still invalid → `ProviderError('invalid_output')`. Usage counts both calls.
 */
export abstract class JsonProvider implements AiProvider {
  abstract readonly name: string;
  protected readonly apiKey: string;
  protected readonly models: ModelSet;
  protected readonly timeoutMs: number;
  private readonly fetchFn: FetchLike | undefined;

  constructor(opts: JsonProviderOptions) {
    this.apiKey = opts.apiKey;
    this.models = opts.models;
    this.fetchFn = opts.fetch;
    this.timeoutMs = opts.timeoutMs ?? 60_000;
  }

  /** Whether this provider can see pictures (vendors with multimodal models: yes). */
  get supportsImages(): boolean {
    return true;
  }

  /** Whether this provider can take the request (picture requests need `supportsImages`). */
  supports(req: AiRequest): boolean {
    return !needsImages(req) || this.supportsImages;
  }

  modelFor(req: AiRequest): string {
    const byTask = this.models.tasks?.[req.task] ?? this.models[tierOf(req)];
    if (!needsImages(req)) return byTask;
    if (!this.supportsImages)
      throw new ProviderError('bad_request', `${this.name}: cannot take pictures`);
    return this.models.vision ?? byTask;
  }

  /**
   * Sends, parses and validates; `opts.timeoutMs` is the whole call's budget, shared by the first
   * vendor call and the repair call (each also stays within the adapter's own `timeoutMs`).
   */
  async complete(req: AiRequest, opts: AiCallOptions = {}): Promise<AiResponse> {
    const model = this.modelFor(req);
    const usage: Usage = { inputTokens: 0, outputTokens: 0 };
    let repair: Repair | undefined;
    const end = opts.timeoutMs !== undefined ? Date.now() + opts.timeoutMs : undefined;
    for (let attempt = 1; ; attempt++) {
      if (end !== undefined && attempt > 1 && end - Date.now() < 1000)
        throw new ProviderError('network', `${this.name}: no time left for a repair call`, {
          usage,
        });
      const ms =
        end === undefined
          ? this.timeoutMs
          : Math.max(1, Math.min(this.timeoutMs, end - Date.now()));
      let answer: VendorAnswer;
      try {
        answer = await this.send(req, model, repair, ms);
      } catch (e) {
        // the earlier call was answered and billed: the error carries its usage
        if (attempt > 1 && e instanceof ProviderError) throw e.withUsage(usage);
        if (attempt > 1)
          throw new ProviderError(
            'network',
            `${this.name}: repair call failed (${e instanceof Error ? e.name : 'error'})`,
            { usage },
          );
        throw e;
      }
      usage.inputTokens += answer.usage.inputTokens;
      usage.outputTokens += answer.usage.outputTokens;
      if (answer.usage.costUsd !== undefined)
        usage.costUsd = (usage.costUsd ?? 0) + answer.usage.costUsd;
      const parsed = parseJsonText(answer.text);
      const errors = parsed.error ? [parsed.error] : validateJson(parsed.value, req.outputSchema);
      if (!errors.length) return { output: parsed.value, usage, model: answer.model || model };
      if (attempt === 2)
        throw new ProviderError(
          'invalid_output',
          `${this.name}: invalid answer twice (${errors.slice(0, 5).join('; ')})`,
          { usage },
        );
      repair = { previous: answer.text, errors };
    }
  }

  /** One vendor call within `timeoutMs`; the answer text is parsed by `complete`. */
  protected abstract send(
    req: AiRequest,
    model: string,
    repair: Repair | undefined,
    timeoutMs: number,
  ): Promise<VendorAnswer>;

  /** POSTs JSON; network failures and timeouts become `ProviderError('network')`. */
  protected async postJson(
    url: string,
    headers: Record<string, string>,
    body: unknown,
    timeoutMs: number = this.timeoutMs,
  ): Promise<{ status: number; headers: Headers; json: unknown; text: string }> {
    const doFetch = this.fetchFn ?? ((i: string, init: RequestInit) => fetch(i, init));
    let res: Response;
    let text: string;
    try {
      res = await doFetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      text = await res.text();
    } catch (e) {
      throw new ProviderError(
        'network',
        `${this.name}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    let json: unknown;
    try {
      json = text ? (JSON.parse(text) as unknown) : undefined;
    } catch {
      json = undefined;
    }
    return { status: res.status, headers: res.headers, json, text };
  }
}

export const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** `error.message` of a vendor error body, else the raw text. */
export function errorMessage(json: unknown, text: string): string {
  if (isRecord(json)) {
    const err = json.error;
    if (isRecord(err) && typeof err.message === 'string') return err.message;
    if (typeof err === 'string') return err;
    if (typeof json.message === 'string') return json.message;
  }
  return text || 'no details';
}
