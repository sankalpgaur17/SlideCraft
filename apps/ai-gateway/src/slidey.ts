import type { AiRequest } from '@slidecraft/tools/ai';
import { type Env, intVar } from './config.js';
import type { WindowLimiter } from './rate-limit.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/**
 * Limits of the public `slidey` task (the assistant on the website; no pass needed). Change them
 * here; the daily fuse is the `SLIDEY_DAILY_CAP` var.
 */
export const SLIDEY = {
  /** Largest `maxOutputTokens` a Slidey request may ask for (the tools send 350). */
  maxOutputTokens: 350,
  /** Longest `input` as JSON text: about 1,500 tokens (6 turns of 500 characters fit). */
  maxInputChars: 6000,
  /** Longest system prompt (the allow-list fixes it in pass mode). */
  maxSystemChars: 12_000,
  /** Requests per IP and minute, and per IP and UTC day. */
  perMinute: 10,
  perDay: 30,
  /** All Slidey requests per UTC day, unless `SLIDEY_DAILY_CAP` says otherwise. */
  defaultDailyCap: 2000,
  /** How long a cached answer to a first question lasts. */
  cacheTtlMs: 14 * DAY,
  /** Seconds a browser waits after `SLIDEY_BUSY` caused by a model failure. */
  busyRetryAfterS: 60,
} as const;

export const isSlidey = (r: Pick<AiRequest, 'task'>): boolean => r.task === 'slidey';

type Refusal = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };

/** Problems with a Slidey request's shape (no pictures, small budgets), or null. */
export function slideyShape(r: AiRequest): Refusal | null {
  const details: string[] = [];
  if (r.images?.length) details.push('images: not allowed for slidey');
  if (r.maxOutputTokens > SLIDEY.maxOutputTokens)
    details.push(`maxOutputTokens: at most ${SLIDEY.maxOutputTokens} for slidey`);
  if (r.system.length > SLIDEY.maxSystemChars)
    details.push(`system: longer than ${SLIDEY.maxSystemChars} characters`);
  if (details.length) return { status: 400, body: { error: 'BAD_REQUEST', details } };
  if (JSON.stringify(r.input ?? null).length > SLIDEY.maxInputChars)
    return { status: 413, body: { error: 'TOO_LARGE', maxChars: SLIDEY.maxInputChars } };
  return null;
}

/**
 * Per-IP limits (a minute, a UTC day), then the global daily fuse; null when the request may go
 * on. Over the fuse the answer is 429 `SLIDEY_BUSY`, so the website answers from its rules.
 */
export async function slideyLimits(
  limiter: WindowLimiter,
  ip: string,
  env: Env,
): Promise<Refusal | null> {
  const tooMany = (error: string, retryAfterS: number): Refusal => ({
    status: 429,
    body: { error },
    headers: { 'retry-after': String(retryAfterS) },
  });
  const minute = await limiter.allow(`slidey-minute:${ip}`, SLIDEY.perMinute, MINUTE);
  if (!minute.ok) return tooMany('RATE_LIMITED', minute.retryAfterS);
  const day = await limiter.allow(`slidey-day:${ip}`, SLIDEY.perDay, DAY);
  if (!day.ok) return tooMany('RATE_LIMITED', day.retryAfterS);
  const cap = intVar(env.SLIDEY_DAILY_CAP, SLIDEY.defaultDailyCap);
  const all = await limiter.allow('slidey-all', cap, DAY);
  if (!all.ok) return tooMany('SLIDEY_BUSY', all.retryAfterS);
  return null;
}

/**
 * The environment the provider chain sees for Slidey: always the free models only, whatever
 * `BETA_FREE_ONLY` or `AI_CHAIN` say (user decision: Slidey never calls a paid model). When they
 * fail or are out of quota, Slidey answers 429 `SLIDEY_BUSY` and the website uses its rules.
 */
export function slideyChainEnv(env: Env): Env {
  return { ...env, BETA_FREE_ONLY: 'true' };
}

/** Where validated answers to first questions are kept (D1 through the pass service, or memory). */
export interface SlideyCache {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, ttlMs: number): Promise<void>;
}

/** The cache without D1 (per isolate, at most `maxEntries`, oldest dropped first). */
export class MemorySlideyCache implements SlideyCache {
  private readonly entries = new Map<string, { value: string; expiresAt: number }>();

  constructor(
    private readonly now: () => number = () => Date.now(),
    private readonly maxEntries = 1000,
  ) {}

  get(key: string): Promise<string | null> {
    const e = this.entries.get(key);
    if (e && e.expiresAt <= this.now()) this.entries.delete(key);
    return Promise.resolve(e && e.expiresAt > this.now() ? e.value : null);
  }

  put(key: string, value: string, ttlMs: number): Promise<void> {
    this.entries.delete(key);
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expiresAt: this.now() + ttlMs });
    return Promise.resolve();
  }

  get size(): number {
    return this.entries.size;
  }
}
