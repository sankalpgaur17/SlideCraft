import { describe, expect, it, vi } from 'vitest';
import { ErrorCode, PptxError } from '../src/errors.js';

const sizes: number[] = [];
vi.mock('fflate', async (importOriginal) => {
  const orig = await importOriginal<typeof import('fflate')>();
  class SpyInflate extends orig.Inflate {
    constructor(cb: (chunk: Uint8Array, final: boolean) => void) {
      super((chunk, final) => {
        sizes.push(chunk.length);
        cb(chunk, final);
      });
    }
  }
  return { ...orig, Inflate: SpyInflate };
});

const { inflateEntry, readZip } = await import('../src/zip/read.js');
const { buildZip } = await import('./helpers/zip-builder.js');

describe('inflateEntry memory bound', () => {
  it('never receives more than a few MB per callback for a lying-header bomb', () => {
    const zip = buildZip([
      { name: 'a', data: new Uint8Array(100 * 1024 * 1024), declaredSize: 100 },
    ]);
    const [entry] = readZip(zip);
    let code: string | undefined;
    try {
      inflateEntry(entry!);
    } catch (e) {
      code = (e as PptxError).code;
    }
    expect(code).toBe(ErrorCode.ZIP_CORRUPT);
    expect(Math.max(...sizes)).toBeLessThan(4 * 1024 * 1024);
  }, 30_000);
});
