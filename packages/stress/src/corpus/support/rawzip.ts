// A hand-rolled ZIP writer for hostile packages fflate refuses to build (duplicate names, unsafe
// paths, flags, wrong methods, bad CRCs). Entries are stored or deflated with fflate.
import { deflateSync, strToU8 } from 'fflate';

export interface RawEntry {
  name: string;
  data: Uint8Array | string;
  /** Default 'deflate'. */
  method?: 'store' | 'deflate' | number;
  /** General purpose flags (bit 0 = encrypted). */
  flags?: number;
  /** Override the CRC written to the headers. */
  crc?: number;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Writes entries in order, exactly as given. DOS time is fixed (2026-01-01). */
export function rawZip(entries: RawEntry[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const e of entries) {
    const raw = typeof e.data === 'string' ? strToU8(e.data) : e.data;
    const name = strToU8(e.name);
    const methodNo =
      e.method === 'store' ? 0 : e.method === undefined || e.method === 'deflate' ? 8 : e.method;
    const body = methodNo === 8 ? deflateSync(raw, { level: 6 }) : raw;
    const crc = e.crc ?? crc32(raw);
    const flags = (e.flags ?? 0) | 0x0800; // UTF-8 names
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, methodNo, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, methodNo, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cd.set(name, 46);
    chunks.push(local, body);
    central.push(cd);
    offset += local.length + body.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const all = [...chunks, ...central, eocd];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let o = 0;
  for (const c of all) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** Entries of a package map in the usual order ([Content_Types].xml first). */
export function entriesOf(files: Map<string, Uint8Array>): RawEntry[] {
  const names = [...files.keys()];
  names.sort((a, b) => (a === '[Content_Types].xml' ? -1 : b === '[Content_Types].xml' ? 1 : 0));
  return names.map((name) => ({ name, data: files.get(name)! }));
}

/** A minimal Compound File Binary container; `streamName` is written as UTF-16LE in a directory entry. */
export function cfb(streamName: string): Uint8Array {
  const out = new Uint8Array(512 * 4);
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const dv = new DataView(out.buffer);
  dv.setUint16(0x18, 0x003e, true); // minor version
  dv.setUint16(0x1a, 0x0003, true); // major version 3
  dv.setUint16(0x1c, 0xfffe, true); // little-endian
  dv.setUint16(0x1e, 9, true); // 512-byte sectors
  dv.setUint16(0x20, 6, true);
  dv.setUint32(0x2c, 1, true); // one FAT sector
  dv.setUint32(0x30, 1, true); // directory starts at sector 1
  dv.setUint32(0x38, 0x1000, true);
  dv.setUint32(0x3c, 0xfffffffe, true);
  dv.setUint32(0x44, 0xfffffffe, true);
  dv.setUint32(0x4c, 0, true); // DIFAT[0] = sector 0
  for (let k = 1; k < 109; k++) dv.setUint32(0x4c + k * 4, 0xffffffff, true);
  // Sector 0 = FAT, sector 1 = directory.
  const fat = 512;
  dv.setUint32(fat, 0xfffffffd, true);
  dv.setUint32(fat + 4, 0xfffffffe, true);
  for (let k = 2; k < 128; k++) dv.setUint32(fat + k * 4, 0xffffffff, true);
  const dir = 1024;
  const entry = (at: number, name: string, type: number): void => {
    for (let k = 0; k < name.length; k++) dv.setUint16(at + k * 2, name.charCodeAt(k), true);
    dv.setUint16(at + 0x40, (name.length + 1) * 2, true);
    out[at + 0x42] = type;
    dv.setUint32(at + 0x44, 0xffffffff, true);
    dv.setUint32(at + 0x48, 0xffffffff, true);
    dv.setUint32(at + 0x4c, type === 5 ? 1 : 0xffffffff, true);
  };
  entry(dir, 'Root Entry', 5);
  entry(dir + 128, streamName, 2);
  return out;
}
