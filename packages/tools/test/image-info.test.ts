import { describe, expect, it } from 'vitest';
import { hasTransparency, imageSize, looksLikePhoto } from '../src/file-tools/image-info.js';
import { blend } from '../src/scan/contrast.js';
import { makeJpeg, makePng, pixels } from '../../pptx-core/test/helpers/images.js';
import { JPEG, PNG } from '../../pptx-core/test/helpers/structure-decks.js';

describe('imageSize', () => {
  it('reads PNG and JPEG headers', () => {
    expect(imageSize(makePng(31, 17))).toEqual({ width: 31, height: 17 });
    expect(imageSize(makeJpeg(45, 23))).toEqual({ width: 45, height: 23 });
    expect(imageSize(PNG)).toEqual({ width: 2, height: 2 });
    expect(imageSize(JPEG)).toEqual({ width: 1, height: 1 });
  });

  it('skips fill bytes and standalone markers before the frame', () => {
    const j = makeJpeg(8, 6);
    const padded = new Uint8Array([0xff, 0xd8, 0xff, 0xff, 0xd0, ...j.slice(2)]);
    expect(imageSize(padded)).toEqual({ width: 8, height: 6 });
  });

  it('returns null for anything else', () => {
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(imageSize(new Uint8Array([0xff, 0xd8, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(imageSize(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
    const zero = makePng(4, 4);
    zero.fill(0, 16, 24);
    expect(imageSize(zero)).toBeNull();
    const j = makeJpeg(8, 6);
    const sof = j.findIndex((b, i) => b === 0xff && j[i + 1] === 0xc0);
    j.fill(0, sof + 5, sof + 9);
    expect(imageSize(j)).toBeNull();
  });
});

describe('pixel checks', () => {
  it('tells transparency and photos apart', () => {
    expect(hasTransparency(pixels(4, 4))).toBe(false);
    expect(hasTransparency(pixels(4, 4, { alpha: 10 }))).toBe(true);
    expect(looksLikePhoto(pixels(100, 100), 100, 100)).toBe(true);
    expect(looksLikePhoto(pixels(100, 100, { noise: false }), 100, 100)).toBe(false);
  });

  it('blends a translucent colour over its background', () => {
    expect(blend('000000', 0.5, 'FFFFFF')).toBe('808080');
    expect(blend('123456', 1, 'FFFFFF')).toBe('123456');
  });
});
