/** A value or a promise of it: browser codecs are asynchronous, test codecs need not be. */
export type MaybePromise<T> = T | Promise<T>;

/** Decoded image: RGBA, 4 bytes per pixel, rows top to bottom. */
export interface RgbaImage {
  width: number;
  height: number;
  /** The format has an alpha channel (PNG); individual pixels may still all be opaque. */
  hasAlpha: boolean;
  pixels: Uint8Array;
}

/**
 * Image decoding, encoding and resizing, injected by the caller so the engine stays free of
 * runtime dependencies (browser: `createImageBitmap` + `OffscreenCanvas`; tests: jpeg-js + pngjs).
 */
export interface ImageCodec {
  decode(bytes: Uint8Array, contentType: 'image/png' | 'image/jpeg'): MaybePromise<RgbaImage>;
  /** `quality` 0…1. */
  encodeJpeg(
    pixels: Uint8Array,
    width: number,
    height: number,
    quality: number,
  ): MaybePromise<Uint8Array>;
  encodePng(pixels: Uint8Array, width: number, height: number): MaybePromise<Uint8Array>;
  /** Returns RGBA pixels of the new size. */
  resize(
    pixels: Uint8Array,
    width: number,
    height: number,
    newWidth: number,
    newHeight: number,
  ): MaybePromise<Uint8Array>;
}
