/**
 * Why a provider call failed. The chain moves on after `quota`, `rate_limit`, `overloaded`,
 * `network`, `invalid_output` and `unavailable` (this provider cannot serve this request, for
 * example no endpoint meets the privacy policy for that model; no cooldown); `auth` disables
 * that provider for the process; `bad_request` means the request itself is wrong, so no other
 * provider is tried.
 */
export type ProviderErrorKind =
  | 'quota'
  | 'rate_limit'
  | 'overloaded'
  | 'invalid_output'
  | 'auth'
  | 'bad_request'
  | 'network'
  | 'unavailable';

import type { Usage } from '@slidecraft/tools/ai';

export class ProviderError extends Error {
  override readonly name = 'ProviderError';
  readonly kind: ProviderErrorKind;
  /** Wait the vendor asked for, when it said so (retry-after header or body). */
  readonly retryAfterMs: number | undefined;
  /** HTTP status of the vendor answer, when there was one. */
  readonly status: number | undefined;
  /**
   * Tokens of earlier calls of the same `complete` that the vendor answered (and billed) before
   * this failure, for example the first call before a failed repair call.
   */
  readonly usage: Usage | undefined;

  constructor(
    kind: ProviderErrorKind,
    message: string,
    opts: {
      retryAfterMs?: number | undefined;
      status?: number | undefined;
      usage?: Usage | undefined;
    } = {},
  ) {
    super(message);
    this.kind = kind;
    this.retryAfterMs = opts.retryAfterMs;
    this.status = opts.status;
    this.usage = opts.usage;
  }

  /** The same error with `usage` added to what it carries (none added: itself). */
  withUsage(usage: Usage): ProviderError {
    if (usage.inputTokens <= 0 && usage.outputTokens <= 0) return this;
    return new ProviderError(this.kind, this.message, {
      retryAfterMs: this.retryAfterMs,
      status: this.status,
      usage: addUsage(this.usage, usage),
    });
  }
}

/** Adds two usages; `costUsd` is kept when either side has it. */
export function addUsage(a: Usage | undefined, b: Usage): Usage {
  const out: Usage = {
    inputTokens: (a?.inputTokens ?? 0) + b.inputTokens,
    outputTokens: (a?.outputTokens ?? 0) + b.outputTokens,
  };
  if (a?.costUsd !== undefined || b.costUsd !== undefined)
    out.costUsd = (a?.costUsd ?? 0) + (b.costUsd ?? 0);
  return out;
}

/** One provider's reason in an `AllProvidersFailed`. */
export interface ProviderFailure {
  provider: string;
  /** A `ProviderErrorKind`, `cooldown` (skipped while cooling down), `disabled` (auth failed
   * earlier), `unsupported` (cannot take this request, e.g. pictures), `privacy` (may keep
   * prompts and the request is sensitive or such providers are not allowed), `deadline` (the
   * request's overall time ran out before this provider was tried), `skipped` (the caller
   * left it out, for example a paid step over its spend cap, or a free step on an escalated
   * request) or `error`. */
  reason:
    | ProviderErrorKind
    | 'cooldown'
    | 'disabled'
    | 'unsupported'
    | 'privacy'
    | 'deadline'
    | 'skipped'
    | 'error';
  message: string;
  /** Tokens the vendor answered with before this provider failed (billed), when any. */
  usage?: Usage;
}

export class AllProvidersFailed extends Error {
  override readonly name = 'AllProvidersFailed';
  readonly failures: ProviderFailure[];

  constructor(failures: ProviderFailure[]) {
    super(
      failures.length
        ? `all AI providers failed: ${failures.map((f) => `${f.provider} (${f.reason})`).join(', ')}`
        : 'no AI provider is configured',
    );
    this.failures = failures;
  }
}

/**
 * Tokens a failed `complete` was billed for, as far as the vendors reported them: the usage of a
 * `ProviderError`, or the sum over an `AllProvidersFailed`'s failures; zero for anything else.
 */
export function usageOfError(e: unknown): Usage {
  if (e instanceof ProviderError) return addUsage(undefined, e.usage ?? ZERO);
  if (e instanceof AllProvidersFailed)
    return e.failures.reduce<Usage>((n, f) => addUsage(n, f.usage ?? ZERO), { ...ZERO });
  return { ...ZERO };
}
const ZERO: Usage = { inputTokens: 0, outputTokens: 0 };
