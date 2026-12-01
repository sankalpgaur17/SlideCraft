import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMITS, ErrorCode, PptxError } from '../src/index.js';

describe('PptxError', () => {
  it('carries code and detail', () => {
    const e = new PptxError(ErrorCode.ENCRYPTED, 'x', { a: 1 });
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(PptxError);
    expect(e.code).toBe('ENCRYPTED');
    expect(e.name).toBe('PptxError');
    expect(e.message).toBe('x');
    expect(e.detail).toEqual({ a: 1 });
  });
  it('detail is optional', () => {
    expect(new PptxError(ErrorCode.NOT_ZIP, 'y').detail).toBeUndefined();
  });
  it('ErrorCode values equal their keys', () => {
    for (const [k, v] of Object.entries(ErrorCode)) expect(v).toBe(k);
    expect(Object.keys(ErrorCode)).toHaveLength(29);
  });
});

describe('DEFAULT_LIMITS', () => {
  it('has the specified values', () => {
    expect(DEFAULT_LIMITS).toEqual({
      maxEntries: 10_000,
      maxTotalUncompressed: 500 * 1024 * 1024,
      maxEntryUncompressed: 100 * 1024 * 1024,
      maxRatio: 200,
      ratioCheckMinSize: 1_048_576,
    });
  });
});
