import { deflateSync } from 'fflate';
import { ErrorCode, PptxError } from '../errors.js';
import { crc32 } from './crc32.js';

export interface WriteEntry {
  name: string;
  method: 0 | 8;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  /** Compressed bytes, exactly as they will be stored. */
  data: Uint8Array;
}

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const VERSION = 20;
const FLAG_UTF8 = 0x0800;
const DOS_TIME = 0x0000;
const DOS_DATE = 0x0021; // 1980-01-01
const MAX_ENTRIES = 0xffff;
const MAX_NAME = 0xffff;
const LIMIT_32 = 0x1_0000_0000;

function tooLarge(message: string): PptxError {
  return new PptxError(ErrorCode.ZIP_TOO_LARGE_TO_WRITE, message);
}

/** Compresses content with deflate (level 6); empty content is stored. */
export function deflateEntry(name: string, content: Uint8Array): WriteEntry {
  const empty = content.length === 0;
  const data = empty ? new Uint8Array(0) : deflateSync(content, { level: 6 });
  return {
    name,
    method: empty ? 0 : 8,
    crc32: crc32(content),
    compressedSize: data.length,
    uncompressedSize: content.length,
    data,
  };
}

/** Stores content as is (method 0), e.g. data that is already compressed. */
export function storeEntry(name: string, data: Uint8Array): WriteEntry {
  return {
    name,
    method: 0,
    crc32: crc32(data),
    compressedSize: data.length,
    uncompressedSize: data.length,
    data,
  };
}

/** Writes a deterministic, non-ZIP64 archive with entries in the given order. */
export function writeZip(entries: WriteEntry[]): Uint8Array {
  if (entries.length > MAX_ENTRIES) throw tooLarge('Too many entries to write');
  const enc = new TextEncoder();
  const names = entries.map((e) => enc.encode(e.name));
  names.forEach((n, i) => {
    if (n.length > MAX_NAME) throw tooLarge(`Entry name too long to write: ${entries[i]!.name}`);
  });

  let total = 0;
  const offsets: number[] = [];
  let cdSize = 0;
  entries.forEach((e, i) => {
    if (
      e.compressedSize >= LIMIT_32 ||
      e.uncompressedSize >= LIMIT_32 ||
      e.data.length >= LIMIT_32
    ) {
      throw tooLarge(`Entry too large to write: ${e.name}`);
    }
    if (e.compressedSize !== e.data.length) {
      throw new PptxError(ErrorCode.ZIP_CORRUPT, `Entry size does not match its data: ${e.name}`);
    }
    offsets.push(total);
    total += 30 + names[i]!.length + e.data.length;
    cdSize += 46 + names[i]!.length;
  });
  const cdOffset = total;
  total += cdSize + 22;
  if (total >= LIMIT_32) throw tooLarge('Archive too large to write');

  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  let p = 0;
  entries.forEach((e, i) => {
    const name = names[i]!;
    dv.setUint32(p, SIG_LOCAL, true);
    dv.setUint16(p + 4, VERSION, true);
    dv.setUint16(p + 6, FLAG_UTF8, true);
    dv.setUint16(p + 8, e.method, true);
    dv.setUint16(p + 10, DOS_TIME, true);
    dv.setUint16(p + 12, DOS_DATE, true);
    dv.setUint32(p + 14, e.crc32, true);
    dv.setUint32(p + 18, e.compressedSize, true);
    dv.setUint32(p + 22, e.uncompressedSize, true);
    dv.setUint16(p + 26, name.length, true);
    dv.setUint16(p + 28, 0, true);
    out.set(name, p + 30);
    out.set(e.data, p + 30 + name.length);
    p += 30 + name.length + e.data.length;
  });
  entries.forEach((e, i) => {
    const name = names[i]!;
    dv.setUint32(p, SIG_CENTRAL, true);
    dv.setUint16(p + 4, VERSION, true);
    dv.setUint16(p + 6, VERSION, true);
    dv.setUint16(p + 8, FLAG_UTF8, true);
    dv.setUint16(p + 10, e.method, true);
    dv.setUint16(p + 12, DOS_TIME, true);
    dv.setUint16(p + 14, DOS_DATE, true);
    dv.setUint32(p + 16, e.crc32, true);
    dv.setUint32(p + 20, e.compressedSize, true);
    dv.setUint32(p + 24, e.uncompressedSize, true);
    dv.setUint16(p + 28, name.length, true);
    // extra, comment, disk start, internal attrs, external attrs stay zero
    dv.setUint32(p + 42, offsets[i]!, true);
    out.set(name, p + 46);
    p += 46 + name.length;
  });
  dv.setUint32(p, SIG_EOCD, true);
  dv.setUint16(p + 8, entries.length, true);
  dv.setUint16(p + 10, entries.length, true);
  dv.setUint32(p + 12, cdSize, true);
  dv.setUint32(p + 16, cdOffset, true);
  return out;
}
