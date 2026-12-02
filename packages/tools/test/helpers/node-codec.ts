import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import type { ImageCodec, RgbaImage } from '../../src/file-tools/codec.js';

/** Bilinear resize of RGBA pixels. */
export function resizeBilinear(
  src: Uint8Array,
  w: number,
  h: number,
  nw: number,
  nh: number,
): Uint8Array {
  const out = new Uint8Array(nw * nh * 4);
  const sx = w / nw;
  const sy = h / nh;
  for (let y = 0; y < nh; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(h - 1, y0 + 1);
    const dy = fy - y0;
    for (let x = 0; x < nw; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const dx = fx - x0;
      for (let c = 0; c < 4; c++) {
        const a = src[(y0 * w + x0) * 4 + c]!;
        const b = src[(y0 * w + x1) * 4 + c]!;
        const d = src[(y1 * w + x0) * 4 + c]!;
        const e = src[(y1 * w + x1) * 4 + c]!;
        out[(y * nw + x) * 4 + c] = Math.round(
          a * (1 - dx) * (1 - dy) + b * dx * (1 - dy) + d * (1 - dx) * dy + e * dx * dy,
        );
      }
    }
  }
  return out;
}

/** Image codec for Node tests (jpeg-js + pngjs; dev dependencies only). */
export const nodeCodec: ImageCodec = {
  decode(bytes, contentType): RgbaImage {
    if (contentType === 'image/png') {
      const p = PNG.sync.read(Buffer.from(bytes));
      return { width: p.width, height: p.height, hasAlpha: true, pixels: new Uint8Array(p.data) };
    }
    const j = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
    return { width: j.width, height: j.height, hasAlpha: false, pixels: j.data };
  },
  encodeJpeg(pixels, width, height, quality) {
    const data = Buffer.from(pixels);
    return new Uint8Array(jpeg.encode({ data, width, height }, Math.round(quality * 100)).data);
  },
  encodePng(pixels, width, height) {
    const png = new PNG({ width, height });
    png.data = Buffer.from(pixels);
    return new Uint8Array(PNG.sync.write(png));
  },
  resize: resizeBilinear,
};

/** The same codec behind promises, like a browser codec. */
export const asyncCodec: ImageCodec = {
  decode: async (b, t) => nodeCodec.decode(b, t),
  encodeJpeg: async (p, w, h, q) => nodeCodec.encodeJpeg(p, w, h, q),
  encodePng: async (p, w, h) => nodeCodec.encodePng(p, w, h),
  resize: async (p, w, h, nw, nh) => nodeCodec.resize(p, w, h, nw, nh),
};
