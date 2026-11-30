import { deflateSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ErrorCode, PptxError } from '../src/errors.js';
import { DEFAULT_LIMITS } from '../src/limits.js';
import { inflateEntry, readZip } from '../src/zip/read.js';
import { buildZip } from './helpers/zip-builder.js';

const enc = new TextEncoder();
const bytes = (s: string): Uint8Array => enc.encode(s);

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof PptxError) return e.code;
    throw e;
  }
  return undefined;
}

describe('readZip', () => {
  it('reads stored and deflated entries in order, raw is a view', () => {
    const a = bytes('hello hello hello hello');
    const b = bytes('<xml/>'.repeat(50));
    const zip = buildZip([
      { name: 'a.txt', data: a, method: 0 },
      { name: 'b.xml', data: b, method: 8 },
    ]);
    const entries = readZip(zip);
    expect(entries.map((e) => e.name)).toEqual(['a.txt', 'b.xml']);
    expect(entries[0]!.method).toBe(0);
    expect(entries[1]!.method).toBe(8);
    expect(inflateEntry(entries[0]!)).toEqual(a);
    expect(inflateEntry(entries[1]!)).toEqual(b);
    expect(entries[1]!.raw.buffer).toBe(zip.buffer);
    expect(inflateEntry(entries[0]!)).not.toBe(entries[0]!.raw);
  });

  it('reads archives produced by fflate', () => {
    const zip = zipSync({ 'x/y.txt': bytes('abc'), 'z.txt': [bytes('def'), { level: 0 }] });
    const entries = readZip(zip);
    expect(entries.map((e) => e.name).sort()).toEqual(['x/y.txt', 'z.txt']);
    for (const e of entries) expect(inflateEntry(e).length).toBe(3);
  });

  it('skips directory entries', () => {
    const zip = buildZip([
      { name: 'docProps/', data: new Uint8Array(0), method: 0 },
      { name: 'docProps/app.xml', data: bytes('x'), method: 0 },
    ]);
    expect(readZip(zip).map((e) => e.name)).toEqual(['docProps/app.xml']);
  });

  it('decodes CP437 names as latin1 when flag bit 11 is clear', () => {
    const zip = buildZip([{ name: 'abc', data: bytes('x'), method: 0 }]);
    const copy = zip.slice();
    // clear UTF-8 flag in local + central headers and make a name byte non-ASCII
    const dv = new DataView(copy.buffer);
    const cdOff = copy.length - 22 - 46 - 3;
    dv.setUint16(cdOff + 8, 0, true);
    const nameOff = cdOff + 46;
    copy[nameOff] = 0xe9;
    const entries = readZip(copy);
    expect(entries[0]!.name).toBe('\u00e9bc');
  });

  it('handles data descriptors', () => {
    const d = bytes('descriptor data '.repeat(10));
    const zip = buildZip([{ name: 'a.txt', data: d, dataDescriptor: true }]);
    expect(inflateEntry(readZip(zip)[0]!)).toEqual(d);
  });

  it('handles ZIP64', () => {
    const d = bytes('zip64 data '.repeat(10));
    const zip = buildZip([
      { name: 'a.txt', data: d, zip64: true },
      { name: 'b.txt', data: d, zip64: true, method: 0 },
    ]);
    const entries = readZip(zip);
    expect(entries).toHaveLength(2);
    expect(inflateEntry(entries[0]!)).toEqual(d);
    expect(inflateEntry(entries[1]!)).toEqual(d);
  });

  it('rejects non-zip input', () => {
    expect(codeOf(() => readZip(bytes('this is not a zip file at all')))).toBe(ErrorCode.NOT_ZIP);
    expect(codeOf(() => readZip(new Uint8Array(0)))).toBe(ErrorCode.NOT_ZIP);
  });

  it('rejects a truncated central directory', () => {
    const zip = buildZip([
      { name: 'a.txt', data: bytes('a'), method: 0 },
      { name: 'b.txt', data: bytes('b'), method: 0 },
    ]);
    const eocdAt = zip.length - 22;
    const cdOffset = new DataView(zip.buffer).getUint32(eocdAt + 16, true);
    const cut = new Uint8Array(cdOffset + 60 + 22);
    cut.set(zip.subarray(0, cdOffset + 60));
    cut.set(zip.subarray(eocdAt), cdOffset + 60);
    expect(codeOf(() => readZip(cut))).toBe(ErrorCode.ZIP_CORRUPT);
  });

  it('rejects a bad central header signature and bad local offsets', () => {
    const zip = buildZip([{ name: 'a.txt', data: bytes('a'), method: 0 }]);
    const eocdAt = zip.length - 22;
    const dv = new DataView(zip.buffer);
    const cdOffset = dv.getUint32(eocdAt + 16, true);

    const badSig = zip.slice();
    badSig[cdOffset] = 0;
    expect(codeOf(() => readZip(badSig))).toBe(ErrorCode.ZIP_CORRUPT);

    const badOffset = zip.slice();
    new DataView(badOffset.buffer).setUint32(cdOffset + 42, 0x7fffffff, true);
    expect(codeOf(() => readZip(badOffset))).toBe(ErrorCode.ZIP_CORRUPT);

    const badLocalSig = zip.slice();
    badLocalSig[0] = 0;
    expect(codeOf(() => readZip(badLocalSig))).toBe(ErrorCode.ZIP_CORRUPT);

    const badSize = zip.slice();
    new DataView(badSize.buffer).setUint32(cdOffset + 20, 0x00ffffff, true);
    expect(codeOf(() => readZip(badSize))).toBe(ErrorCode.ZIP_CORRUPT);

    const badCd = zip.slice();
    new DataView(badCd.buffer).setUint32(eocdAt + 16, 0x7fffffff, true);
    expect(codeOf(() => readZip(badCd))).toBe(ErrorCode.ZIP_CORRUPT);
  });

  it('rejects a ZIP64 locator pointing out of range and a truncated ZIP64 extra field', () => {
    const zip = buildZip([{ name: 'a.txt', data: bytes('a'), method: 0, zip64: true }]);
    const eocdAt = zip.length - 22;
    const bad = zip.slice();
    new DataView(bad.buffer).setUint32(eocdAt - 20 + 8, 0x7ffffff0, true);
    expect(codeOf(() => readZip(bad))).toBe(ErrorCode.ZIP_CORRUPT);

    const cdOffset = new DataView(zip.buffer).getUint32(eocdAt - 20 - 56 + 48, true);
    const trunc = zip.slice();
    // shrink the ZIP64 extra field's declared size so it cannot hold the three values
    new DataView(trunc.buffer).setUint16(cdOffset + 46 + 5 + 2, 4, true);
    expect(codeOf(() => readZip(trunc))).toBe(ErrorCode.ZIP_CORRUPT);
  });

  it('enforces maxEntries before reading entries', () => {
    const files = Array.from({ length: 10_001 }, (_, i) => ({
      name: `f${i}`,
      data: new Uint8Array(0),
      method: 0 as const,
    }));
    expect(codeOf(() => readZip(buildZip(files)))).toBe(ErrorCode.ZIP_TOO_MANY_ENTRIES);
    expect(
      codeOf(() => readZip(buildZip(files.slice(0, 6)), { ...DEFAULT_LIMITS, maxEntries: 5 })),
    ).toBe(ErrorCode.ZIP_TOO_MANY_ENTRIES);
    expect(readZip(buildZip(files.slice(0, 5)), { ...DEFAULT_LIMITS, maxEntries: 5 })).toHaveLength(
      5,
    );
  });

  it.each(['../x.xml', 'a/../x.xml', '/x.xml', 'C:/x.xml', 'a\\b.xml', 'a\u0000b'])(
    'rejects unsafe path %j',
    (name) => {
      const zip = buildZip([{ name, data: bytes('x'), method: 0 }]);
      expect(codeOf(() => readZip(zip))).toBe(ErrorCode.ZIP_UNSAFE_PATH);
    },
  );

  it('rejects case-insensitive duplicates', () => {
    const zip = buildZip([
      { name: 'ppt/a.xml', data: bytes('x'), method: 0 },
      { name: 'PPT/A.xml', data: bytes('y'), method: 0 },
    ]);
    expect(codeOf(() => readZip(zip))).toBe(ErrorCode.ZIP_DUPLICATE_ENTRY);
  });

  it('enforces the compression ratio only above ratioCheckMinSize', () => {
    const big = buildZip([{ name: 'z.bin', data: new Uint8Array(2 * 1024 * 1024) }]);
    expect(codeOf(() => readZip(big))).toBe(ErrorCode.ZIP_RATIO_EXCEEDED);
    const small = buildZip([{ name: 'z.bin', data: new Uint8Array(500 * 1024) }]);
    expect(readZip(small)).toHaveLength(1);
  });

  it('enforces per-entry and total size limits', () => {
    const one = buildZip([{ name: 'a', data: new Uint8Array(2000), method: 0 }]);
    expect(codeOf(() => readZip(one, { ...DEFAULT_LIMITS, maxEntryUncompressed: 1000 }))).toBe(
      ErrorCode.ZIP_ENTRY_TOO_LARGE,
    );
    const two = buildZip([
      { name: 'a', data: new Uint8Array(600), method: 0 },
      { name: 'b', data: new Uint8Array(600), method: 0 },
    ]);
    expect(codeOf(() => readZip(two, { ...DEFAULT_LIMITS, maxTotalUncompressed: 1000 }))).toBe(
      ErrorCode.ZIP_TOO_LARGE,
    );
  });

  it('rejects encrypted entries and unsupported methods', () => {
    const enc1 = buildZip([{ name: 'a', data: bytes('x'), method: 0, encryptedFlag: true }]);
    expect(codeOf(() => readZip(enc1))).toBe(ErrorCode.ZIP_ENCRYPTED_ENTRY);
    const m12 = buildZip([{ name: 'a', data: bytes('x'), method: 12 }]);
    expect(codeOf(() => readZip(m12))).toBe(ErrorCode.ZIP_UNSUPPORTED_METHOD);
  });

  it('does not mutate the input', () => {
    const zip = buildZip([
      { name: 'a.txt', data: bytes('abc'.repeat(100)) },
      { name: 'b.txt', data: bytes('x'), zip64: true },
    ]);
    const copy = zip.slice();
    for (const e of readZip(zip)) inflateEntry(e);
    expect(zip).toEqual(copy);
  });
});

describe('inflateEntry', () => {
  it('aborts when output exceeds the declared size (zip bomb)', () => {
    const zip = buildZip([{ name: 'a', data: new Uint8Array(5 * 1024 * 1024), declaredSize: 100 }]);
    const [entry] = readZip(zip);
    expect(() => inflateEntry(entry!)).toThrow(PptxError);
    expect(codeOf(() => inflateEntry(entry!))).toBe(ErrorCode.ZIP_CORRUPT);
  });

  it('reports CRC_MISMATCH on bad CRC', () => {
    const zip = buildZip([{ name: 'a', data: bytes('hello world'), crc: 123 }]);
    expect(codeOf(() => inflateEntry(readZip(zip)[0]!))).toBe(ErrorCode.CRC_MISMATCH);
  });

  it('reports CRC_MISMATCH when the inflated length is short of the declared size', () => {
    const zip = buildZip([{ name: 'a', data: bytes('hello world'), declaredSize: 50 }]);
    expect(codeOf(() => inflateEntry(readZip(zip)[0]!))).toBe(ErrorCode.CRC_MISMATCH);
  });

  it('reports ZIP_CORRUPT on garbage deflate data', () => {
    const zip = buildZip([{ name: 'a', data: new Uint8Array(64).fill(0xff), method: 0 }]);
    const [entry] = readZip(zip);
    const bad = { ...entry!, method: 8 as const };
    expect(codeOf(() => inflateEntry(bad))).toBe(ErrorCode.ZIP_CORRUPT);
  });

  it('reports ZIP_CORRUPT on truncated deflate data', () => {
    const full = deflateSync(bytes('some reasonably long text '.repeat(40)));
    const entry = {
      name: 'a',
      method: 8 as const,
      crc32: 0,
      compressedSize: 10,
      uncompressedSize: 1040,
      raw: full.subarray(0, 10),
    };
    expect(codeOf(() => inflateEntry(entry))).toBe(ErrorCode.ZIP_CORRUPT);
  });

  it('inflates large payloads pushed in chunks', () => {
    const data = new Uint8Array(300_000);
    for (let i = 0; i < data.length; i++) data[i] = (i * 31 + (i >> 8)) & 0xff;
    const zip = buildZip([{ name: 'a', data }]);
    expect(inflateEntry(readZip(zip)[0]!)).toEqual(data);
  });
});
