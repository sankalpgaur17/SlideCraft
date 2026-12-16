import type { AiRequest } from '@slidecraft/tools/ai';
import { type Env, intVar } from './config.js';
import type { WindowLimiter } from './rate-limit.js';
import { publicLimits, publicShape, type Refusal } from './slidey.js';

/**
 * Limits of the public `scanJudge` task: the AI check of the free Quality scan (no pass, free
 * models only). Change them here; the daily fuse is the `SCAN_AI_DAILY_CAP` var.
 */
export const SCAN_JUDGE = {
  /** Largest `maxOutputTokens` (the scan asks 200 + 90 per item, at most 40 items: 3800). */
  maxOutputTokens: 4000,
  /** Longest `input` as JSON text: one batch of 10 000 characters of items plus the settings. */
  maxInputChars: 14_000,
  /** Longest system prompt (the allow-list fixes it). */
  maxSystemChars: 4000,
  /** Requests per IP and minute, and per IP and UTC day (a scan makes 1 to 3). */
  perMinute: 12,
  perDay: 40,
  /** All scan AI requests per UTC day, unless `SCAN_AI_DAILY_CAP` says otherwise. */
  defaultDailyCap: 3000,
  /** Seconds a browser waits after `AI_BUSY` caused by a model failure. */
  busyRetryAfterS: 60,
} as const;

export const isScanJudge = (r: Pick<AiRequest, 'task'>): boolean => r.task === 'scanJudge';

/** Problems with a scan request's shape (no pictures, small budgets), or null. */
export const scanJudgeShape = (r: AiRequest): Refusal | null => publicShape(r, SCAN_JUDGE);

/** Per-IP limits, then the global daily fuse (429 `AI_BUSY`: the page shows the rules' report). */
export function scanJudgeLimits(
  limiter: WindowLimiter,
  ip: string,
  env: Env,
): Promise<Refusal | null> {
  return publicLimits(limiter, ip, {
    key: 'scan',
    perMinute: SCAN_JUDGE.perMinute,
    perDay: SCAN_JUDGE.perDay,
    dailyCap: intVar(env.SCAN_AI_DAILY_CAP, SCAN_JUDGE.defaultDailyCap),
    busyError: 'AI_BUSY',
  });
}
