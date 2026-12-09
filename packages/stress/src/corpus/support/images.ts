// Generated pictures for the corpus (PNG, written with fflate; no binaries in the repo).
import { zlibSync } from 'fflate';
import { rng } from './pkg.js';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export interface PngOptions {
  seed?: number;
  /** 0 = flat bands (compresses well), up to 255 = noisy photo-like (barely compresses). */
  noise?: number;
  /** Base colour [r, g, b]. */
  base?: [number, number, number];
  /** Draw a few dark rectangles (mock UI). */
  ui?: boolean;
  alpha?: boolean;
}

/** An RGB(A) PNG with a gradient, optional noise and optional mock-UI blocks. */
export function png(w: number, h: number, o: PngOptions = {}): Uint8Array {
  const r = rng(o.seed ?? 7);
  const ch = o.alpha ? 4 : 3;
  const stride = w * ch + 1;
  const raw = new Uint8Array(stride * h);
  const [br, bg, bb] = o.base ?? [70, 130, 180];
  const noise = o.noise ?? 40;
  const blocks = o.ui
    ? Array.from({ length: 6 }, () => ({
        x: Math.floor(r() * w * 0.7),
        y: Math.floor(r() * h * 0.7),
        w: Math.floor(w * (0.1 + r() * 0.25)),
        h: Math.floor(h * (0.05 + r() * 0.15)),
      }))
    : [];
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < w; x++) {
      const i = y * stride + 1 + x * ch;
      const n = noise ? Math.floor(r() * noise) - noise / 2 : 0;
      let cr = br + (x * 80) / w + n;
      let cg = bg + (y * 60) / h + n;
      let cb = bb - (x * 40) / w + n;
      if (o.ui) {
        if (y < h * 0.08) [cr, cg, cb] = [40, 44, 52];
        for (const b of blocks)
          if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)
            [cr, cg, cb] = [235, 238, 242];
      }
      raw[i] = clamp(cr);
      raw[i + 1] = clamp(cg);
      raw[i + 2] = clamp(cb);
      if (ch === 4) raw[i + 3] = x < w / 2 ? 128 : 255;
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = o.alpha ? 6 : 2;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibSync(raw, { level: noise > 100 ? 1 : 6 })),
    chunk('IEND', new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

const clamp = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

export function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A PNG as a data URI for pptxgenjs `addImage({ data })`. */
export const pngUri = (w: number, h: number, o: PngOptions = {}): string =>
  `data:image/png;base64,${base64(png(w, h, o))}`;
