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

export class ProviderError extends Error {
  override readonly name = 'ProviderError';
  readonly kind: ProviderErrorKind;
  /** Wait the vendor asked for, when it said so (retry-after header or body). */
  readonly retryAfterMs: number | undefined;
  /** HTTP status of the vendor answer, when there was one. */
  readonly status: number | undefined;

  constructor(
    kind: ProviderErrorKind,
    message: string,
    opts: { retryAfterMs?: number | undefined; status?: number | undefined } = {},
  ) {
    super(message);
    this.kind = kind;
    this.retryAfterMs = opts.retryAfterMs;
    this.status = opts.status;
  }
}

/** One provider's reason in an `AllProvidersFailed`. */
export interface ProviderFailure {
  provider: string;
  /** A `ProviderErrorKind`, `cooldown` (skipped while cooling down), `disabled` (auth failed
   * earlier), `unsupported` (cannot take this request, e.g. pictures), `privacy` (may keep
   * prompts and the request is sensitive or such providers are not allowed), `deadline` (the
   * request's overall time ran out before this provider was tried) or `error`. */
  reason:
    ProviderErrorKind | 'cooldown' | 'disabled' | 'unsupported' | 'privacy' | 'deadline' | 'error';
  message: string;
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
