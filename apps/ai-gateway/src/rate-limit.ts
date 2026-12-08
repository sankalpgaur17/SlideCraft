/**
 * Per-key token bucket held in memory. Workers isolates are per location and short-lived, so
 * this is a soft limit only: a Durable Object or the Rate Limiting binding replaces it before
 * the gateway is opened to paying users (docs/ai-gateway.md).
 */
export class TokenBucketLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly now: () => number;
  private readonly maxKeys: number;

  constructor(perMinute: number, now: () => number = () => Date.now(), maxKeys = 10_000) {
    this.capacity = perMinute;
    this.refillPerMs = perMinute / 60_000;
    this.now = now;
    this.maxKeys = maxKeys;
  }

  /** Takes one token for `key`; when none is left, says how long until the next one. */
  take(key: string): { ok: true } | { ok: false; retryAfterMs: number } {
    const now = this.now();
    let b = this.buckets.get(key);
    if (!b) {
      if (this.buckets.size >= this.maxKeys) this.prune(now);
      b = { tokens: this.capacity, at: now };
      this.buckets.set(key, b);
    }
    b.tokens = Math.min(this.capacity, b.tokens + (now - b.at) * this.refillPerMs);
    b.at = now;
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return { ok: true };
    }
    return { ok: false, retryAfterMs: Math.ceil((1 - b.tokens) / this.refillPerMs) };
  }

  get size(): number {
    return this.buckets.size;
  }

  /** Drops full buckets (idle keys); if none are full, the oldest half. */
  private prune(now: number): void {
    for (const [key, b] of this.buckets)
      if (b.tokens + (now - b.at) * this.refillPerMs >= this.capacity) this.buckets.delete(key);
    if (this.buckets.size < this.maxKeys) return;
    const keys = [...this.buckets.keys()];
    for (const key of keys.slice(0, Math.ceil(keys.length / 2))) this.buckets.delete(key);
  }
}
