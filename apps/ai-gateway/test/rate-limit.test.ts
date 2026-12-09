import { describe, expect, it } from 'vitest';
import { TokenBucketLimiter } from '../src/rate-limit.js';

describe('TokenBucketLimiter', () => {
  it('drops idle keys first, then the oldest half, when the key table is full', () => {
    const clock = { t: 0 };
    const lim = new TokenBucketLimiter(60, () => clock.t, 4);
    for (const k of ['a', 'b', 'c', 'd']) lim.take(k);
    expect(lim.size).toBe(4);
    clock.t = 10_000; // all buckets refilled: idle
    lim.take('e');
    expect(lim.size).toBe(1);
    for (const k of ['f', 'g', 'h']) lim.take(k);
    // none idle (same instant): the oldest half goes
    lim.take('i');
    expect(lim.size).toBe(3);
  });

  it('uses Date.now by default', () => {
    expect(new TokenBucketLimiter(1).take('x')).toEqual({ ok: true });
  });
});
