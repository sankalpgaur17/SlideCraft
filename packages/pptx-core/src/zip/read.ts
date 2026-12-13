import { Inflate } from 'fflate';
import { ErrorCode, PptxError } from '../errors.js';
import { DEFAULT_LIMITS, type Limits } from '../limits.js';
import { crc32 } from './crc32.js';

export interface ZipEntry {
  name: string;
  method: 0 | 8;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  /** View onto the compressed bytes inside the input buffer. */
  raw: Uint8Array;
}

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const EOCD_MIN = 22;
const MAX_EOCD_SCAN = 65_557;
const MAX_INFLATE_CHUNK = 64 * 1024;
const MIN_INFLATE_CHUNK = 1024;
// Deflate can amplify roughly 1032:1, so input chunks are sized to keep one push's output near the declared size.
const MAX_DEFLATE_RATIO = 1032;

function corrupt(message: string): PptxError {
  return new PptxError(ErrorCode.ZIP_CORRUPT, message);
}

function u64(dv: DataView, off: number): number {
  const hi = dv.getUint32(off + 4, true);
  if (hi >= 0x200000) throw corrupt('ZIP64 value exceeds supported range');
  return hi * 0x1_0000_0000 + dv.getUint32(off, true);
}

function decodeName(raw: Uint8Array, utf8: boolean): string {
  if (utf8) return new TextDecoder('utf-8').decode(raw);
  let s = '';
  for (let i = 0; i < raw.length; i++) s += String.fromCharCode(raw[i]!);
  return s;
}

function isUnsafePath(name: string): boolean {
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) return true;
  if (name.includes('\\') || name.includes('\u0000')) return true;
  return name.split('/').includes('..');
}

/** Reads the central directory with limit enforcement. Entries are returned in directory order. */
export function readZip(bytes: Uint8Array, limits: Limits = DEFAULT_LIMITS): ZipEntry[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.length;

  let eocd = -1;
  const stop = Math.max(0, len - MAX_EOCD_SCAN);
  for (let i = len - EOCD_MIN; i >= stop; i--) {
    if (dv.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new PptxError(ErrorCode.NOT_ZIP, 'End of central directory not found');

  let count = dv.getUint16(eocd + 10, true);
  let cdOffset = dv.getUint32(eocd + 16, true);
  const needsZip64 =
    count === 0xffff || cdOffset === 0xffffffff || dv.getUint32(eocd + 12, true) === 0xffffffff;
  const locator = eocd - 20;
  if (locator >= 0 && dv.getUint32(locator, true) === SIG_ZIP64_LOCATOR) {
    const z64 = u64(dv, locator + 8);
    if (z64 + 56 > len || dv.getUint32(z64, true) !== SIG_ZIP64_EOCD) {
      throw corrupt('Invalid ZIP64 end of central directory');
    }
    count = u64(dv, z64 + 32);
    cdOffset = u64(dv, z64 + 48);
  } else if (needsZip64) {
    throw corrupt('Missing ZIP64 locator');
  }

  if (count > limits.maxEntries) {
    throw new PptxError(ErrorCode.ZIP_TOO_MANY_ENTRIES, `Archive has ${count} entries`, {
      count,
      max: limits.maxEntries,
    });
  }

  const entries: ZipEntry[] = [];
  const seen = new Set<string>();
  let total = 0;
  let p = cdOffset;

  for (let n = 0; n < count; n++) {
    if (p + 46 > len || dv.getUint32(p, true) !== SIG_CENTRAL)
      throw corrupt('Invalid central directory header');
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    let csize = dv.getUint32(p + 20, true);
    let usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    let localOffset = dv.getUint32(p + 42, true);
    const next = p + 46 + nlen + elen + clen;
    if (next > len) throw corrupt('Central directory entry out of bounds');

    const name = decodeName(bytes.subarray(p + 46, p + 46 + nlen), (flags & 0x800) !== 0);

    if (usize === 0xffffffff || csize === 0xffffffff || localOffset === 0xffffffff) {
      let e = p + 46 + nlen;
      const eEnd = e + elen;
      let found = false;
      while (e + 4 <= eEnd) {
        const id = dv.getUint16(e, true);
        const size = dv.getUint16(e + 2, true);
        if (id === 0x0001) {
          let q = e + 4;
          const end = Math.min(e + 4 + size, eEnd);
          if (usize === 0xffffffff) {
            if (q + 8 > end) throw corrupt('Truncated ZIP64 extra field');
            usize = u64(dv, q);
            q += 8;
          }
          if (csize === 0xffffffff) {
            if (q + 8 > end) throw corrupt('Truncated ZIP64 extra field');
            csize = u64(dv, q);
            q += 8;
          }
          if (localOffset === 0xffffffff) {
            if (q + 8 > end) throw corrupt('Truncated ZIP64 extra field');
            localOffset = u64(dv, q);
          }
          found = true;
          break;
        }
        e += 4 + size;
      }
      if (!found) throw corrupt('Missing ZIP64 extra field');
    }

    p = next;

    if (flags & 0x1)
      throw new PptxError(ErrorCode.ZIP_ENCRYPTED_ENTRY, `Entry is encrypted: ${name}`, { name });
    if (method !== 0 && method !== 8) {
      throw new PptxError(
        ErrorCode.ZIP_UNSUPPORTED_METHOD,
        `Unsupported compression method ${method}`,
        {
          name,
          method,
        },
      );
    }
    if (isUnsafePath(name)) {
      throw new PptxError(ErrorCode.ZIP_UNSAFE_PATH, `Unsafe entry name: ${JSON.stringify(name)}`, {
        name,
      });
    }
    if (name.endsWith('/')) continue;

    const lower = name.toLowerCase();
    if (seen.has(lower)) {
      throw new PptxError(ErrorCode.ZIP_DUPLICATE_ENTRY, `Duplicate entry: ${name}`, { name });
    }
    seen.add(lower);

    if (usize > limits.maxEntryUncompressed) {
      throw new PptxError(ErrorCode.ZIP_ENTRY_TOO_LARGE, `Entry too large: ${name}`, {
        name,
        size: usize,
      });
    }
    total += usize;
    if (total > limits.maxTotalUncompressed) {
      throw new PptxError(ErrorCode.ZIP_TOO_LARGE, 'Archive uncompressed size exceeds limit', {
        total,
      });
    }
    if (usize > limits.ratioCheckMinSize && usize / Math.max(csize, 1) > limits.maxRatio) {
      throw new PptxError(ErrorCode.ZIP_RATIO_EXCEEDED, `Compression ratio too high: ${name}`, {
        name,
        compressedSize: csize,
        uncompressedSize: usize,
      });
    }

    if (localOffset + 30 > len || dv.getUint32(localOffset, true) !== SIG_LOCAL) {
      throw corrupt(`Invalid local header for ${name}`);
    }
    const dataStart =
      localOffset +
      30 +
      dv.getUint16(localOffset + 26, true) +
      dv.getUint16(localOffset + 28, true);
    if (dataStart + csize > len) throw corrupt(`Entry data out of bounds: ${name}`);

    entries.push({
      name,
      method,
      crc32: crc,
      compressedSize: csize,
      uncompressedSize: usize,
      raw: bytes.subarray(dataStart, dataStart + csize),
    });
  }

  return entries;
}

/** Returns the decompressed bytes of an entry, verifying size and CRC. */
/**
 * Inflated parts by their compressed bytes, shared across archives: a chain of tools reopens
 * each output, whose unchanged parts keep their compressed bytes. Callers must not mutate the
 * result (as with `PptxPackage.getBytes`).
 */
const INFLATE_CACHE_MAX = 16 * 1024 * 1024;
const INFLATE_CACHE_ENTRY_MAX = 1024 * 1024;
const inflated = new Map<string, { raw: Uint8Array; out: Uint8Array }>();
let inflatedHeld = 0;

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

export function inflateEntry(entry: ZipEntry): Uint8Array {
  const cacheable = entry.method !== 0 && entry.uncompressedSize <= INFLATE_CACHE_ENTRY_MAX;
  const key = `${entry.crc32}:${entry.uncompressedSize}:${entry.raw.length}`;
  if (cacheable) {
    const hit = inflated.get(key);
    if (hit && sameBytes(hit.raw, entry.raw)) return hit.out;
  }
  const out = inflateFresh(entry);
  if (cacheable) {
    const old = inflated.get(key);
    if (old) {
      inflated.delete(key);
      inflatedHeld -= old.raw.length + old.out.length;
    }
    // a view into the whole archive would keep the archive alive
    inflated.set(key, { raw: entry.raw.slice(), out });
    inflatedHeld += entry.raw.length + out.length;
    for (const [k, e] of inflated) {
      if (inflatedHeld <= INFLATE_CACHE_MAX) break;
      inflated.delete(k);
      inflatedHeld -= e.raw.length + e.out.length;
    }
  }
  return out;
}

function inflateFresh(entry: ZipEntry): Uint8Array {
  let out: Uint8Array;
  if (entry.method === 0) {
    out = entry.raw.slice();
  } else {
    const chunks: Uint8Array[] = [];
    let produced = 0;
    try {
      const inf = new Inflate((chunk) => {
        produced += chunk.length;
        if (produced > entry.uncompressedSize)
          throw corrupt(`Entry exceeds declared size: ${entry.name}`);
        chunks.push(chunk);
      });
      const raw = entry.raw;
      const chunkSize = Math.max(
        MIN_INFLATE_CHUNK,
        Math.min(MAX_INFLATE_CHUNK, Math.floor(entry.uncompressedSize / MAX_DEFLATE_RATIO) + 1),
      );
      if (raw.length === 0) inf.push(raw, true);
      for (let o = 0; o < raw.length; o += chunkSize) {
        const end = Math.min(o + chunkSize, raw.length);
        inf.push(raw.subarray(o, end), end === raw.length);
      }
    } catch (e) {
      if (e instanceof PptxError) throw e;
      throw corrupt(`Invalid deflate stream in ${entry.name}`);
    }
    out = new Uint8Array(produced);
    let o = 0;
    for (const c of chunks) {
      out.set(c, o);
      o += c.length;
    }
  }
  if (out.length !== entry.uncompressedSize || crc32(out) !== entry.crc32) {
    throw new PptxError(ErrorCode.CRC_MISMATCH, `CRC or size mismatch: ${entry.name}`, {
      name: entry.name,
    });
  }
  return out;
}
