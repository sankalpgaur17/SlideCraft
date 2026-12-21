import type { AiDeadline, AiProvider, AiRequest, AiResponse } from '@slidecraft/tools';

/**
 * Soft deadline of one AI run in the worker: after it the tools ask no further batch and return
 * what was answered, the rest listed as "ran out of time, run again for the rest". It stays well
 * below the browser's hard kill (`AI_TIMEOUT_MS`, 300 s, in `fix-fonts/client.ts`), so one call
 * started just before it (the gateway gives up after 50 s) still ends in time.
 */
export const AI_SOFT_DEADLINE_MS = 240_000;

/** The run's soft deadline, counted from now (`now` for tests; default `Date.now`). */
export function runDeadline(now: () => number = Date.now): AiDeadline {
  return { at: now() + AI_SOFT_DEADLINE_MS, now };
}

/** Where the AI calls go: the gateway address and, for our own tests, a dev token. */
export interface GatewayConfig {
  /** Gateway address without a trailing slash; requests go to `<url>/v1/complete`. */
  url: string;
  /** Sent as `X-Dev-Token` (only the gateway's `dev` mode reads it; harmless otherwise). */
  devToken?: string;
  /** This browser's pass (`X-Pass-Token`), read by the gateway's `pass` mode. */
  passToken?: string;
}

/**
 * What went wrong with an AI call, in the words the page shows:
 * - `AI_NOT_SWITCHED_ON`: the gateway is closed (402, also 401 without a dev token and 402 for a
 *   missing pass): the calm "AI tools are coming soon" state;
 * - `AI_BUSY`: too many requests (429);
 * - `AI_NETWORK`: the gateway could not be reached;
 * - `AI_TOO_LARGE`, `AI_REFUSED`, `AI_UNAVAILABLE`: the other gateway answers;
 * - pass mode: `PASS_REQUIRED` (no pass in this browser), `PLAN_TOO_LOW` (the tool needs Max),
 *   `PASS_EXPIRED`, `LIMIT_REACHED` (the AI usage of the window, or the 30 day cap, is used up).
 */
export type GatewayErrorCode =
  | 'AI_NOT_SWITCHED_ON'
  | 'PASS_REQUIRED'
  | 'PLAN_TOO_LOW'
  | 'PASS_EXPIRED'
  | 'LIMIT_REACHED'
  | 'AI_BUSY'
  | 'AI_NETWORK'
  | 'AI_TOO_LARGE'
  | 'AI_REFUSED'
  | 'AI_UNAVAILABLE';

export class GatewayError extends Error {
  readonly code: GatewayErrorCode;
  /**
   * The gateway's HTTP status (null: no answer). Null too for `LIMIT_REACHED`: the tools ask a
   * 429 again after a wait, and a used-up daily allowance must not be asked again.
   */
  readonly status: number | null;
  /** The wait the gateway asked for (`Retry-After`), on 429 and 503. */
  readonly retryAfterMs: number | undefined;
  constructor(
    code: GatewayErrorCode,
    status: number | null,
    message: string,
    retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'GatewayError';
    this.code = code;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

/** `Retry-After` in seconds (or an HTTP date) as ms, or undefined. */
export function retryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  const s = Number(value);
  if (Number.isFinite(s) && s >= 0) return s * 1000;
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - now) : undefined;
}

const PASS_CODES: ReadonlySet<string> = new Set([
  'PASS_REQUIRED',
  'PLAN_TOO_LOW',
  'PASS_EXPIRED',
  'LIMIT_REACHED',
]);

/** Gateway status (and its `error` field) → error code. */
export function codeForStatus(status: number, error: string | null): GatewayErrorCode {
  if (error && PASS_CODES.has(error)) return error as GatewayErrorCode;
  if (status === 402 || status === 401) return 'AI_NOT_SWITCHED_ON';
  if (status === 429) return 'AI_BUSY';
  if (status === 413) return 'AI_TOO_LARGE';
  if (status === 502 && error === 'AI_REQUEST_REFUSED') return 'AI_REFUSED';
  return 'AI_UNAVAILABLE';
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

const authHeaders = (config: GatewayConfig): Record<string, string> => ({
  ...(config.devToken ? { 'x-dev-token': config.devToken } : {}),
  ...(config.passToken ? { 'x-pass-token': config.passToken } : {}),
});

/**
 * Pass details of an error answer, appended to the message so they survive the trip from the
 * worker to the page (`needed=max`, `resets=<ISO>`); read back by `passDetails`.
 */
function passSuffix(obj: Record<string, unknown> | null): string {
  if (!obj) return '';
  const parts: string[] = [];
  if (obj.needed === 'premium' || obj.needed === 'max') parts.push(`needed=${obj.needed}`);
  if (typeof obj.resetsAt === 'string' && /^[\dT:.+Z-]{10,40}$/.test(obj.resetsAt))
    parts.push(`resets=${obj.resetsAt}`);
  if (obj.limit === 'failures') parts.push('limit=failures');
  if (obj.limit === 'MONTHLY_CAP') parts.push('limit=monthly');
  return parts.length ? ` ${parts.join(' ')}` : '';
}

/** The pass details of a gateway error message (see `passSuffix`). */
export function passDetails(message: string): {
  needed?: 'premium' | 'max';
  resetsAt?: string;
  /** `failures`: the cap on failed AI runs a day; `monthly`: the 30 day token cap. */
  limit?: 'failures' | 'monthly';
} {
  const needed = /\bneeded=(premium|max)\b/.exec(message)?.[1] as 'premium' | 'max' | undefined;
  const resetsAt = /\bresets=(\S+)/.exec(message)?.[1];
  const limit = /\blimit=(failures|monthly)\b/.exec(message)?.[1] as
    'failures' | 'monthly' | undefined;
  return {
    ...(needed ? { needed } : {}),
    ...(resetsAt ? { resetsAt } : {}),
    ...(limit ? { limit } : {}),
  };
}

export interface ReadyOptions {
  /** A public task (no pass, free models): ready whenever the gateway is open for it. */
  publicTask?: boolean;
}

/**
 * Asks `GET <url>/v1/health` whether this browser may use AI right now (`ready`: the gateway is
 * open for it, with the dev token in `dev` mode). Returns null when ready, else why not
 * (`AI_NOT_SWITCHED_ON` for a closed gateway or a missing or wrong dev token, `AI_NETWORK`,
 * `AI_BUSY`, `AI_UNAVAILABLE` for a 5xx). Sends no deck content.
 */
export async function gatewayReady(
  config: GatewayConfig,
  fetchFn: Fetch = (input, init) => fetch(input, init),
  options: ReadyOptions = {},
): Promise<GatewayError | null> {
  let res: Response;
  try {
    res = await fetchFn(`${config.url}/v1/health`, {
      method: 'GET',
      headers: authHeaders(config),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    return new GatewayError('AI_NETWORK', null, 'The AI service could not be reached');
  }
  if (res.status === 429)
    return new GatewayError(
      'AI_BUSY',
      429,
      'The AI service is busy',
      retryAfterMs(res.headers.get('retry-after')),
    );
  if (res.status >= 500)
    return new GatewayError(
      'AI_UNAVAILABLE',
      res.status,
      `The AI service answered ${res.status}`,
      retryAfterMs(res.headers.get('retry-after')),
    );
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // not JSON: not ready
  }
  const obj = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  const ready = res.ok && obj?.ready === true;
  if (ready) return null;
  // the public tasks (the Quality scan's AI check) need no pass and no dev token: the gateway
  // says `scan: true` when they are open; a pass-mode gateway without a pass is open for them too
  if (options.publicTask && res.ok && (obj?.scan === true || obj?.mode === 'pass')) return null;
  // pass mode: open, but not for this browser (no pass, or one that ended)
  if (obj?.mode === 'pass') {
    const error = typeof obj.error === 'string' ? obj.error : null;
    const code =
      error && PASS_CODES.has(error)
        ? (error as GatewayErrorCode)
        : obj.pass === 'expired'
          ? 'PASS_EXPIRED'
          : 'PASS_REQUIRED';
    return new GatewayError(
      code,
      res.status,
      `The AI service needs a pass ${code}${passSuffix(obj)}`,
    );
  }
  return new GatewayError('AI_NOT_SWITCHED_ON', res.status, 'The AI service is not switched on');
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * The browser's AI provider: posts each `AiRequest` to the gateway (`POST <url>/v1/complete`)
 * and returns its `AiResponse`. Runs inside the tools' Web Worker. Before its first request it
 * asks `/v1/health` (once per provider) and sends no deck text unless the gateway is ready for
 * this browser. It never logs anything (deck text travels only in the request body) and keeps
 * the last failure in `lastError`, because the tools turn a provider error into "the AI could
 * not be reached" and the page needs the reason.
 */
export class GatewayProvider implements AiProvider {
  lastError: GatewayError | null = null;
  private readonly fetchFn: Fetch;
  private ready: Promise<GatewayError | null> | null = null;

  /** `deadline`: the run's soft deadline (see `runDeadline`); none in tests that do not need it. */
  constructor(
    private readonly config: GatewayConfig,
    fetchFn?: Fetch,
    readonly deadline?: AiDeadline,
    private readonly readyOptions: ReadyOptions = {},
  ) {
    this.fetchFn = fetchFn ?? ((input, init) => fetch(input, init));
  }

  private fail(err: GatewayError): never {
    this.lastError = err;
    throw err;
  }

  async complete(req: AiRequest): Promise<AiResponse> {
    this.ready ??= gatewayReady(this.config, this.fetchFn, this.readyOptions);
    const notReady = await this.ready;
    if (notReady) {
      // a busy or failing health answer may clear: ask again next time
      if (notReady.code === 'AI_BUSY' || notReady.code === 'AI_UNAVAILABLE') this.ready = null;
      return this.fail(notReady);
    }
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      ...authHeaders(this.config),
    };
    let res: Response;
    try {
      res = await this.fetchFn(`${this.config.url}/v1/complete`, {
        method: 'POST',
        headers,
        // no deck is marked private yet: free models go first unless a request says otherwise
        body: JSON.stringify({ ...req, sensitive: req.sensitive ?? false }),
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      return this.fail(new GatewayError('AI_NETWORK', null, 'The AI service could not be reached'));
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const obj = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
    if (!res.ok) {
      const error = typeof obj?.error === 'string' ? obj.error : null;
      const code = codeForStatus(res.status, error);
      const final = code === 'LIMIT_REACHED';
      return this.fail(
        new GatewayError(
          code,
          final ? null : res.status,
          `The AI service answered ${res.status}${error ? ` ${error}` : ''}${passSuffix(obj)}`,
          final ? undefined : retryAfterMs(res.headers.get('retry-after')),
        ),
      );
    }
    if (!obj || !('output' in obj))
      return this.fail(
        new GatewayError('AI_UNAVAILABLE', res.status, 'The AI service sent an unreadable answer'),
      );
    const usage = (obj.usage ?? {}) as Record<string, unknown>;
    return {
      output: obj.output,
      usage: { inputTokens: num(usage.inputTokens), outputTokens: num(usage.outputTokens) },
      model: typeof obj.model === 'string' ? obj.model : '',
      ...(typeof obj.provider === 'string' ? { provider: obj.provider } : {}),
    };
  }
}
