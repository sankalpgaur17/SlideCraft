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

export type Refusal = {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
};

/** Size limits of a public task (no pass): output budget, input and system prompt length. */
export interface PublicShape {
  maxOutputTokens: number;
  maxInputChars: number;
  maxSystemChars: number;
}

/** Problems with a public task request's shape (no pictures, small budgets), or null. */
export function publicShape(r: AiRequest, limits: PublicShape): Refusal | null {
  const details: string[] = [];
  if (r.images?.length) details.push(`images: not allowed for ${r.task}`);
  if (r.maxOutputTokens > limits.maxOutputTokens)
    details.push(`maxOutputTokens: at most ${limits.maxOutputTokens} for ${r.task}`);
  if (r.system.length > limits.maxSystemChars)
    details.push(`system: longer than ${limits.maxSystemChars} characters`);
  if (details.length) return { status: 400, body: { error: 'BAD_REQUEST', details } };
  if (JSON.stringify(r.input ?? null).length > limits.maxInputChars)
    return { status: 413, body: { error: 'TOO_LARGE', maxChars: limits.maxInputChars } };
  return null;
}

/** Rate limits of a public task: per IP a minute and a UTC day, then a global daily fuse. */
export interface PublicLimits {
  /** Limiter key prefix (keeps each task's counts apart). */
  key: string;
  perMinute: number;
  perDay: number;
  /** All requests per UTC day for everyone. */
  dailyCap: number;
  /** The error over the fuse (the website then shows its rules-only answer). */
  busyError: string;
}

/**
 * Per-IP limits (a minute, a UTC day), then the global daily fuse; null when the request may go
 * on. Over the per-IP limits the answer is 429 `RATE_LIMITED`, over the fuse 429 `busyError`.
 */
export async function publicLimits(
  limiter: WindowLimiter,
  ip: string,
  limits: PublicLimits,
): Promise<Refusal | null> {
  const tooMany = (error: string, retryAfterS: number): Refusal => ({
    status: 429,
    body: { error },
    headers: { 'retry-after': String(retryAfterS) },
  });
  const minute = await limiter.allow(`${limits.key}-minute:${ip}`, limits.perMinute, MINUTE);
  if (!minute.ok) return tooMany('RATE_LIMITED', minute.retryAfterS);
  const day = await limiter.allow(`${limits.key}-day:${ip}`, limits.perDay, DAY);
  if (!day.ok) return tooMany('RATE_LIMITED', day.retryAfterS);
  const all = await limiter.allow(`${limits.key}-all`, limits.dailyCap, DAY);
  if (!all.ok) return tooMany(limits.busyError, all.retryAfterS);
  return null;
}

/** Problems with a Slidey request's shape (no pictures, small budgets), or null. */
export const slideyShape = (r: AiRequest): Refusal | null => publicShape(r, SLIDEY);

/**
 * Per-IP limits (a minute, a UTC day), then the global daily fuse; null when the request may go
 * on. Over the fuse the answer is 429 `SLIDEY_BUSY`, so the website answers from its rules.
 */
export function slideyLimits(
  limiter: WindowLimiter,
  ip: string,
  env: Env,
): Promise<Refusal | null> {
  return publicLimits(limiter, ip, {
    key: 'slidey',
    perMinute: SLIDEY.perMinute,
    perDay: SLIDEY.perDay,
    dailyCap: intVar(env.SLIDEY_DAILY_CAP, SLIDEY.defaultDailyCap),
    busyError: 'SLIDEY_BUSY',
  });
}

/**
 * The environment the provider chain sees for Slidey: always the free models only, whatever
 * `BETA_FREE_ONLY` or `AI_CHAIN` say (user decision: Slidey never calls a paid model). When they
 * fail or are out of quota, Slidey answers 429 `SLIDEY_BUSY` and the website uses its rules.
 */
export function slideyChainEnv(env: Env): Env {
  return freeOnlyEnv(env);
}

/** The environment of every public task: the free models only (they may log prompts). */
export function freeOnlyEnv(env: Env): Env {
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
