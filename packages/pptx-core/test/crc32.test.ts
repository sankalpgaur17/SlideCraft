import { describe, expect, it } from 'vitest';
import { crc32 } from '../src/zip/crc32.js';

const enc = (s: string) => new TextEncoder().encode(s);

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(enc('123456789'))).toBe(0xcbf43926);
  });
  it('is 0 for empty input', () => {
    expect(crc32(new Uint8Array())).toBe(0);
  });
  it('supports incremental computation via seed', () => {
    expect(crc32(enc('world'), crc32(enc('hello ')))).toBe(crc32(enc('hello world')));
  });
  it('returns an unsigned value and does not mutate input', () => {
    const data = new Uint8Array([0xff, 0xff, 0xff, 0xff]);
    const copy = data.slice();
    expect(crc32(data)).toBeGreaterThanOrEqual(0);
    expect(data).toEqual(copy);
  });
});
