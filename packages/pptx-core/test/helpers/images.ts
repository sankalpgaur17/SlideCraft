import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

/** Deterministic pseudo-random numbers in [0, 1). */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x1_0000_0000;
  };
}

export interface PixelOptions {
  /** Alpha of the left half (default 255: opaque). */
  alpha?: number;
  /** Photo-like noise (default true); false gives flat bands of few colours. */
  noise?: boolean;
  seed?: number;
}

/** RGBA pixels: a colour gradient with optional noise. */
export function pixels(w: number, h: number, o: PixelOptions = {}): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const r = rng(o.seed ?? 7);
  const noise = o.noise ?? true;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = noise ? Math.floor(r() * 60) - 30 : 0;
      const band = noise ? 0 : Math.floor((x / w) * 4) * 60;
      out[i] = clamp(noise ? (x * 255) / w + n : band);
      out[i + 1] = clamp(noise ? (y * 255) / h + n : 255 - band);
      out[i + 2] = clamp(noise ? 128 + n : 100);
      out[i + 3] = x < w / 2 ? (o.alpha ?? 255) : 255;
    }
  return out;
}

const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));

export function makePng(w: number, h: number, o: PixelOptions = {}): Uint8Array {
  const png = new PNG({ width: w, height: h });
  png.data = Buffer.from(pixels(w, h, o));
  return new Uint8Array(PNG.sync.write(png));
}

export function makeJpeg(w: number, h: number, quality = 95, o: PixelOptions = {}): Uint8Array {
  const data = Buffer.from(pixels(w, h, o));
  return new Uint8Array(jpeg.encode({ data, width: w, height: h }, quality).data);
}

/** Pixel size read back from PNG or JPEG bytes. */
export function sizeOf(bytes: Uint8Array): { width: number; height: number } {
  if (bytes[0] === 0x89) {
    const p = PNG.sync.read(Buffer.from(bytes));
    return { width: p.width, height: p.height };
  }
  const j = jpeg.decode(bytes, { useTArray: true });
  return { width: j.width, height: j.height };
}
