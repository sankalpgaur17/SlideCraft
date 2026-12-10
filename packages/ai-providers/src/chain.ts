import type {
  AiCallOptions,
  AiProvider,
  AiRequest,
  AiResponse,
  AiTier,
} from '@slidecraft/tools/ai';
import { AllProvidersFailed, ProviderError, type ProviderFailure } from './errors.js';
import { needsImages, tierOf } from './tiers.js';

/**
 * One provider in a chain; `tiers` limits which requests it takes (default: all).
 * Picture requests (pictures sent, or a picture task such as Alt text) only go to entries that
 * support images: `supportsImages` here, else the provider's own, else not.
 */
export interface ChainEntry {
  name: string;
  provider: AiProvider & {
    supports?(req: AiRequest): boolean;
    readonly supportsImages?: boolean;
  };
  tiers?: readonly AiTier[];
  supportsImages?: boolean;
  /**
   * `no_retention` (default): the vendor does not keep or train on prompts under our terms.
   * `may_log`: it may (free OpenRouter models), so it only takes requests marked
   * `sensitive: false`, and only when the chain has `allowMayLog`.
   */
  privacy?: 'no_retention' | 'may_log';
}

export interface ChainOptions {
  /** Injected clock (ms since epoch); default `Date.now`. */
  now?: (() => number) | undefined;
  /** UTC hour at which daily quotas reset; default 0 (midnight UTC). */
  quotaResetUtcHour?: number | undefined;
  /** Cooldown after a rate limit without a retry-after; default 60 s. */
  rateLimitCooldownMs?: number | undefined;
  /** Cooldown after an overload; default 30 s (or the vendor's retry-after when longer). */
  overloadedCooldownMs?: number | undefined;
  /** Lets `may_log` entries take requests marked `sensitive: false`; default false. */
  allowMayLog?: boolean | undefined;
  /** Called on every provider failure (name and error only, never request content). */
  onFailure?: ((provider: string, error: unknown) => void) | undefined;
  /**
   * Longest one `complete` may take in all (ms), every provider and repair call included; each
   * provider gets what is left (`AiCallOptions.timeoutMs`), and a provider is not tried with less
   * than 2 s left. Default: no overall limit (each adapter keeps its own per-call timeout).
   */
  deadlineMs?: number | undefined;
}

export type ProviderState =
  | { name: string; state: 'ready' }
  | { name: string; state: 'cooldown'; until: number }
  | { name: string; state: 'disabled' };

const HOUR = 3_600_000;

/** Next time (after `now`) that the UTC clock shows `hour`:00. */
export function nextUtcHour(now: number, hour: number): number {
  const day = Math.floor(now / (24 * HOUR)) * 24 * HOUR;
  const today = day + hour * HOUR;
  return today > now ? today : today + 24 * HOUR;
}

/**
 * Tries providers in order. On `quota`, `rate_limit`, `overloaded`, `network`,
 * `invalid_output` or `unavailable` it moves to the next one; the first three also put the failed provider on a
 * cooldown (quota: until the daily reset; rate limit: retry-after or 60 s; overload: 30 s).
 * `auth` skips that provider for the rest of the process; `bad_request` is thrown at once (the
 * request is wrong, another vendor would refuse it too). Nobody answered → `AllProvidersFailed`.
 */
export class ChainProvider implements AiProvider {
  private readonly entries: readonly ChainEntry[];
  private readonly now: () => number;
  private readonly opts: ChainOptions;
  private readonly cooldown = new Map<string, number>();
  private readonly disabled = new Set<string>();

  /** The overall limit per request (ms), when set. */
  get deadlineMs(): number | undefined {
    return this.opts.deadlineMs;
  }

  constructor(entries: readonly ChainEntry[], opts: ChainOptions = {}) {
    this.entries = entries;
    this.opts = opts;
    this.now = opts.now ?? (() => Date.now());
  }

  /** Per provider: ready, cooling down (until when) or disabled. */
  status(): ProviderState[] {
    const now = this.now();
    return this.entries.map(({ name }) => {
      if (this.disabled.has(name)) return { name, state: 'disabled' };
      const until = this.cooldown.get(name);
      return until !== undefined && until > now
        ? { name, state: 'cooldown', until }
        : { name, state: 'ready' };
    });
  }

  async complete(req: AiRequest, opts: AiCallOptions = {}): Promise<AiResponse> {
    const failures: ProviderFailure[] = [];
    const limits = [this.opts.deadlineMs, opts.timeoutMs].filter((x) => x !== undefined);
    const end = limits.length ? Date.now() + Math.min(...limits) : undefined;
    const tier = tierOf(req);
    const pictures = needsImages(req);
    const mayLogOk = this.opts.allowMayLog === true && req.sensitive === false;
    for (const { name, provider, tiers, supportsImages, privacy } of this.entries) {
      if (privacy === 'may_log' && !mayLogOk) {
        failures.push({
          provider: name,
          reason: 'privacy',
          message: 'may keep prompts: not used for this request',
        });
        continue;
      }
      if (this.disabled.has(name)) {
        failures.push({ provider: name, reason: 'disabled', message: 'key rejected earlier' });
        continue;
      }
      const until = this.cooldown.get(name);
      if (until !== undefined && until > this.now()) {
        failures.push({
          provider: name,
          reason: 'cooldown',
          message: `cooling down until ${new Date(until).toISOString()}`,
        });
        continue;
      }
      if (
        (tiers && !tiers.includes(tier)) ||
        (pictures && !(supportsImages ?? provider.supportsImages ?? false)) ||
        (provider.supports && !provider.supports(req))
      ) {
        failures.push({
          provider: name,
          reason: 'unsupported',
          message: 'cannot take this request',
        });
        continue;
      }
      const left = end === undefined ? undefined : end - Date.now();
      if (left !== undefined && left < 2000) {
        failures.push({ provider: name, reason: 'deadline', message: 'no time left' });
        continue;
      }
      try {
        const res = await provider.complete(req, left === undefined ? {} : { timeoutMs: left });
        return { ...res, provider: name };
      } catch (e) {
        this.opts.onFailure?.(name, e);
        if (!(e instanceof ProviderError)) {
          failures.push({
            provider: name,
            reason: 'error',
            message: e instanceof Error ? e.message : String(e),
          });
          continue;
        }
        if (e.kind === 'bad_request') throw e;
        failures.push({
          provider: name,
          reason: e.kind,
          message: e.message,
          ...(e.usage ? { usage: e.usage } : {}),
        });
        const now = this.now();
        if (e.kind === 'auth') this.disabled.add(name);
        else if (e.kind === 'quota')
          this.cooldown.set(name, nextUtcHour(now, this.opts.quotaResetUtcHour ?? 0));
        else if (e.kind === 'rate_limit')
          this.cooldown.set(
            name,
            now + (e.retryAfterMs ?? this.opts.rateLimitCooldownMs ?? 60_000),
          );
        else if (e.kind === 'overloaded')
          this.cooldown.set(
            name,
            now + Math.max(e.retryAfterMs ?? 0, this.opts.overloadedCooldownMs ?? 30_000),
          );
      }
    }
    throw new AllProvidersFailed(failures);
  }
}
