import type { AiCallOptions, AiProvider, AiRequest, AiResponse } from '@slidecraft/tools/ai';

/** One AI call as the harness saw it (never the key, never the request content). */
export interface CallRecord {
  task: string;
  /** 1 for the first try, 2+ for a retry after a busy answer. */
  attempt: number;
  ms: number;
  ok: boolean;
  inputTokens: number;
  outputTokens: number;
  model?: string;
  provider?: string;
  /** Why the call failed (provider messages, shortened). */
  error?: string;
  /** `busy` (asked again later), `daily` (free daily quota used up) or `other`. */
  errorKind?: 'busy' | 'daily' | 'other';
}

export interface PacedOptions {
  /** A fresh provider per call, so a cooldown after one busy answer never blocks the next. */
  factory: () => AiProvider;
  /** Least time between the starts of two calls (ms); free models allow about 20 a minute. */
  minIntervalMs: number;
  /** Most calls in the whole run, retries included. */
  maxCalls: number;
  /** Waits before each retry of a busy answer (ms); its length is the number of retries. */
  backoffMs: readonly number[];
  /** Longest wait taken from a provider's retry-after (ms). */
  maxRetryAfterMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Thrown for every call once the run has stopped calling (cap reached or daily quota used up). */
export class CallsStopped extends Error {
  override readonly name = 'CallsStopped';
}

const DAILY_RE = /per[- ]day|daily|free-models-per-day|requests per day|\bRPD\b/i;
const BUSY_RE =
  /\b(?:429|502|503|504)\b|rate.?limit|per[- ]min|overloaded|temporarily|timed out|timeout|cooldown|cooling down|network|fetch failed|ECONNRESET/i;

/** Every message an error carries (an `AllProvidersFailed` lists one per provider). */
export function errorText(e: unknown): string {
  const parts: string[] = [];
  if (e instanceof Error) parts.push(e.message);
  else parts.push(String(e));
  const failures = (e as { failures?: unknown } | null)?.failures;
  if (Array.isArray(failures))
    for (const f of failures)
      if (f && typeof f === 'object') {
        const x = f as { provider?: unknown; reason?: unknown; message?: unknown };
        parts.push(`${String(x.provider)} ${String(x.reason)}: ${String(x.message)}`);
      }
  return parts.join(' | ').slice(0, 600);
}

/** Whether a failure is a used-up daily quota, a busy provider worth asking again, or neither. */
export function classifyError(e: unknown): 'busy' | 'daily' | 'other' {
  const text = errorText(e);
  if (DAILY_RE.test(text)) return 'daily';
  if (BUSY_RE.test(text)) return 'busy';
  return 'other';
}

const retryAfterOf = (e: unknown): number | undefined => {
  const v = (e as { retryAfterMs?: unknown } | null)?.retryAfterMs;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
};

/**
 * The live run's provider: one call at a time, at most one start per `minIntervalMs`, at most
 * `maxCalls` calls; a busy answer is asked again after a backoff; a used-up daily quota or the
 * cap stops every later call (`CallsStopped`). Every request goes out with `sensitive: false`,
 * as the gateway sends them in beta (free models only, test decks only).
 */
export class PacedProvider implements AiProvider {
  readonly calls: CallRecord[] = [];
  /** Why calls stopped, once they did. */
  stopped: string | null = null;
  private lastStart = -Infinity;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly opts: PacedOptions;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(opts: PacedOptions) {
    this.opts = opts;
    this.now = opts.now ?? (() => Date.now());
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  complete(req: AiRequest, opts?: AiCallOptions): Promise<AiResponse> {
    // strictly one call at a time, in the order asked
    const run = this.chain.then(() => this.run(req, opts));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async run(req: AiRequest, opts?: AiCallOptions): Promise<AiResponse> {
    const retries = this.opts.backoffMs.length;
    for (let attempt = 1; ; attempt++) {
      if (this.stopped) throw new CallsStopped(`not asked: ${this.stopped}`);
      if (this.calls.length >= this.opts.maxCalls) {
        this.stopped = `the cap of ${this.opts.maxCalls} calls was reached`;
        throw new CallsStopped(`not asked: ${this.stopped}`);
      }
      const wait = this.lastStart + this.opts.minIntervalMs - this.now();
      if (wait > 0) await this.sleep(wait);
      this.lastStart = this.now();
      const t0 = this.now();
      try {
        const res = await this.opts.factory().complete({ ...req, sensitive: false }, opts);
        this.calls.push({
          task: req.task,
          attempt,
          ms: this.now() - t0,
          ok: true,
          inputTokens: res.usage?.inputTokens ?? 0,
          outputTokens: res.usage?.outputTokens ?? 0,
          ...(res.model ? { model: res.model } : {}),
          ...(res.provider ? { provider: res.provider } : {}),
        });
        return res;
      } catch (e) {
        const kind = classifyError(e);
        this.calls.push({
          task: req.task,
          attempt,
          ms: this.now() - t0,
          ok: false,
          inputTokens: 0,
          outputTokens: 0,
          error: errorText(e),
          errorKind: kind,
        });
        if (kind === 'daily') {
          this.stopped = 'the free models daily quota was used up';
          throw e;
        }
        if (kind !== 'busy' || attempt > retries) throw e;
        const backoff = this.opts.backoffMs[attempt - 1]!;
        const after = retryAfterOf(e);
        await this.sleep(
          Math.min(Math.max(backoff, after ?? 0), this.opts.maxRetryAfterMs ?? 120_000),
        );
      }
    }
  }
}
