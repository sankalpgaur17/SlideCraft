import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ErrorCode, PptxError } from '../src/errors.js';
import { inflateEntry, readZip } from '../src/zip/read.js';
import { deflateEntry, writeZip, type WriteEntry } from '../src/zip/write.js';

const enc = new TextEncoder();
const hasUnzip = spawnSync('unzip', ['-v']).status === 0;

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof PptxError) return e.code;
    throw e;
  }
  return undefined;
}

const sample = (): WriteEntry[] => [
  deflateEntry('[Content_Types].xml', enc.encode('<Types>'.repeat(50))),
  deflateEntry('ppt/media/छवि.png', enc.encode('image-bytes')),
  deflateEntry('empty.txt', new Uint8Array(0)),
];

describe('writeZip', () => {
  it('round-trips names, CRCs, sizes and content', () => {
    const entries = sample();
    const read = readZip(writeZip(entries));
    expect(read.map((e) => e.name)).toEqual(entries.map((e) => e.name));
    read.forEach((r, i) => {
      expect(r.crc32).toBe(entries[i]!.crc32);
      expect(r.uncompressedSize).toBe(entries[i]!.uncompressedSize);
      expect(r.compressedSize).toBe(entries[i]!.compressedSize);
    });
    expect(new TextDecoder().decode(inflateEntry(read[1]!))).toBe('image-bytes');
    expect(read[2]!.method).toBe(0);
    expect(read[0]!.method).toBe(8);
  });

  it('keeps raw bytes identical when copying entries from another zip', () => {
    const src = readZip(
      zipSync({ 'a.xml': enc.encode('<a/>'.repeat(100)), 'b/c.bin': new Uint8Array([1, 2, 3]) }),
    );
    const out = readZip(writeZip(src.map((e) => ({ ...e, data: e.raw }))));
    out.forEach((o, i) => expect(o.raw).toEqual(src[i]!.raw));
  });

  it('is deterministic', () => {
    expect(writeZip(sample())).toEqual(writeZip(sample()));
  });

  it('writes fixed DOS time/date and UTF-8 flag', () => {
    const out = writeZip(sample());
    const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    expect(dv.getUint16(4, true)).toBe(20);
    expect(dv.getUint16(6, true)).toBe(0x0800);
    expect(dv.getUint16(10, true)).toBe(0);
    expect(dv.getUint16(12, true)).toBe(0x21);
  });

  it.skipIf(!hasUnzip)('passes unzip -t', () => {
    const dir = mkdtempSync(join(tmpdir(), 'zipw-'));
    try {
      const file = join(dir, 'out.zip');
      writeFileSync(file, writeZip(sample()));
      const r = spawnSync('unzip', ['-t', file]);
      expect(r.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects more than 65535 entries', () => {
    const e = deflateEntry('x', new Uint8Array(0));
    const many = Array.from({ length: 65_536 }, () => e);
    expect(codeOf(() => writeZip(many))).toBe(ErrorCode.ZIP_TOO_LARGE_TO_WRITE);
  });

  it('rejects declared sizes of 2^32 or more', () => {
    const e = { ...deflateEntry('x', new Uint8Array(1)), compressedSize: 2 ** 32 };
    expect(codeOf(() => writeZip([e]))).toBe(ErrorCode.ZIP_TOO_LARGE_TO_WRITE);
    const f = { ...deflateEntry('x', new Uint8Array(1)), uncompressedSize: 2 ** 32 };
    expect(codeOf(() => writeZip([f]))).toBe(ErrorCode.ZIP_TOO_LARGE_TO_WRITE);
  });
});
