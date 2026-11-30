import { deflateSync } from 'fflate';
import { crc32 } from '../../src/zip/crc32.js';

export interface BuildFile {
  name: string;
  data: Uint8Array;
  /** Compression method number. 0 and 8 really compress; others just store the bytes. */
  method?: number;
  /** Overrides the uncompressed size written in both local and central headers. */
  declaredSize?: number;
  /** Overrides the CRC written in both headers. */
  crc?: number;
  dataDescriptor?: boolean;
  zip64?: boolean;
  encryptedFlag?: boolean;
}

class Writer {
  private parts: Uint8Array[] = [];
  length = 0;
  u16(v: number): void {
    this.bytes(new Uint8Array([v & 0xff, (v >>> 8) & 0xff]));
  }
  u32(v: number): void {
    this.bytes(new Uint8Array([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]));
  }
  u64(v: number): void {
    this.u32(v % 0x1_0000_0000);
    this.u32(Math.floor(v / 0x1_0000_0000));
  }
  bytes(b: Uint8Array): void {
    this.parts.push(b);
    this.length += b.length;
  }
  done(): Uint8Array {
    const out = new Uint8Array(this.length);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }
}

/** Minimal ZIP writer for tests, with knobs for producing hostile or odd archives. */
export function buildZip(files: BuildFile[]): Uint8Array {
  const enc = new TextEncoder();
  const w = new Writer();
  const central = new Writer();
  let anyZip64 = false;

  for (const f of files) {
    const method = f.method ?? 8;
    const name = enc.encode(f.name);
    const comp = method === 8 ? deflateSync(f.data) : f.data;
    const crc = f.crc ?? crc32(f.data);
    const usize = f.declaredSize ?? f.data.length;
    const offset = w.length;
    let flags = 0x0800;
    if (f.dataDescriptor) flags |= 0x0008;
    if (f.encryptedFlag) flags |= 0x0001;

    w.u32(0x04034b50);
    w.u16(20);
    w.u16(flags);
    w.u16(method);
    w.u16(0);
    w.u16(0x21);
    w.u32(f.dataDescriptor ? 0 : crc);
    w.u32(f.dataDescriptor ? 0 : comp.length);
    w.u32(f.dataDescriptor ? 0 : usize);
    w.u16(name.length);
    w.u16(0);
    w.bytes(name);
    w.bytes(comp);
    if (f.dataDescriptor) {
      w.u32(0x08074b50);
      w.u32(crc);
      w.u32(comp.length);
      w.u32(usize);
    }

    central.u32(0x02014b50);
    central.u16(f.zip64 ? 45 : 20);
    central.u16(f.zip64 ? 45 : 20);
    central.u16(flags);
    central.u16(method);
    central.u16(0);
    central.u16(0x21);
    central.u32(crc);
    if (f.zip64) {
      anyZip64 = true;
      central.u32(0xffffffff);
      central.u32(0xffffffff);
    } else {
      central.u32(comp.length);
      central.u32(usize);
    }
    central.u16(name.length);
    central.u16(f.zip64 ? 28 : 0);
    central.u16(0);
    central.u16(0);
    central.u16(0);
    central.u32(0);
    central.u32(f.zip64 ? 0xffffffff : offset);
    central.bytes(name);
    if (f.zip64) {
      central.u16(0x0001);
      central.u16(24);
      central.u64(usize);
      central.u64(comp.length);
      central.u64(offset);
    }
  }

  const cdOffset = w.length;
  const cd = central.done();
  w.bytes(cd);
  if (anyZip64) {
    const z64Offset = w.length;
    w.u32(0x06064b50);
    w.u64(44);
    w.u16(45);
    w.u16(45);
    w.u32(0);
    w.u32(0);
    w.u64(files.length);
    w.u64(files.length);
    w.u64(cd.length);
    w.u64(cdOffset);
    w.u32(0x07064b50);
    w.u32(0);
    w.u64(z64Offset);
    w.u32(1);
  }
  w.u32(0x06054b50);
  w.u16(0);
  w.u16(0);
  w.u16(anyZip64 ? 0xffff : files.length);
  w.u16(anyZip64 ? 0xffff : files.length);
  w.u32(anyZip64 ? 0xffffffff : cd.length);
  w.u32(anyZip64 ? 0xffffffff : cdOffset);
  w.u16(0);
  return w.done();
}
