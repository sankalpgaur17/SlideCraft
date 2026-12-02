import type { ImageCodec, RgbaImage } from '@slidecraft/tools';

/**
 * Image codec for Web Workers (Compress): decodes with `createImageBitmap`, resizes with a
 * high-quality `drawImage` on an `OffscreenCanvas`, encodes with `convertToBlob`. Pixels cross
 * the interface as RGBA bytes, as the engine expects.
 */

const canvas = (w: number, h: number) => {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is not available');
  return { c, ctx };
};

const toImageData = (pixels: Uint8Array, w: number, h: number): ImageData =>
  new ImageData(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, w * h * 4).slice(), w, h);

async function encode(
  pixels: Uint8Array,
  w: number,
  h: number,
  type: 'image/jpeg' | 'image/png',
  quality?: number,
): Promise<Uint8Array> {
  const { c, ctx } = canvas(w, h);
  ctx.putImageData(toImageData(pixels, w, h), 0, 0);
  const blob = await c.convertToBlob(quality === undefined ? { type } : { type, quality });
  return new Uint8Array(await blob.arrayBuffer());
}

/** True when any pixel is not fully opaque. */
export function hasTransparency(pixels: Uint8Array): boolean {
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return true;
  return false;
}

export function createBrowserCodec(): ImageCodec {
  return {
    async decode(bytes, contentType): Promise<RgbaImage> {
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: contentType });
      // pixels as stored: no EXIF rotation (oriented JPEGs are kept by the engine anyway)
      const bmp = await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
        imageOrientation: 'none',
      });
      try {
        const { ctx } = canvas(bmp.width, bmp.height);
        ctx.drawImage(bmp, 0, 0);
        const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
        const pixels = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        return {
          width: bmp.width,
          height: bmp.height,
          // JPEG has no alpha; for PNG the pixels tell whether transparency is used
          hasAlpha: contentType === 'image/png' && hasTransparency(pixels),
          pixels,
        };
      } finally {
        bmp.close();
      }
    },
    encodeJpeg: (pixels, w, h, quality) => encode(pixels, w, h, 'image/jpeg', quality),
    encodePng: (pixels, w, h) => encode(pixels, w, h, 'image/png'),
    async resize(pixels, w, h, nw, nh) {
      const src = await createImageBitmap(toImageData(pixels, w, h), {
        premultiplyAlpha: 'none',
      });
      try {
        const { ctx } = canvas(nw, nh);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(src, 0, 0, nw, nh);
        const data = ctx.getImageData(0, 0, nw, nh).data;
        return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      } finally {
        src.close();
      }
    },
  };
}
