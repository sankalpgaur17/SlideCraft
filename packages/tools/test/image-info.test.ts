import { describe, expect, it } from 'vitest';
import {
  hasTransparency,
  imageSize,
  jpegMetadata,
  looksLikeText,
  looksLikePhoto,
} from '../src/file-tools/image-info.js';
import { blend } from '../src/scan/contrast.js';
import { makeJpeg, makePng, pixels } from '../../pptx-core/test/helpers/images.js';
import { JPEG, PNG } from '../../pptx-core/test/helpers/structure-decks.js';
import { exif, icc, seg, str, withSegments } from './helpers/jpeg-segments.js';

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

describe('jpegMetadata', () => {
  const j = makeJpeg(8, 6);
  it('reads EXIF orientation in both byte orders', () => {
    expect(jpegMetadata(j)).toEqual({ orientation: null, colourProfile: 'none' });
    expect(jpegMetadata(withSegments(j, exif(6))).orientation).toBe(6);
    expect(jpegMetadata(withSegments(j, exif(3, false))).orientation).toBe(3);
    expect(jpegMetadata(withSegments(j, exif(1))).orientation).toBe(1);
    expect(imageSize(withSegments(j, exif(6)))).toEqual({ width: 8, height: 6 });
  });
  it('tells sRGB profiles from others', () => {
    expect(jpegMetadata(withSegments(j, icc('RGB ', 'sRGB IEC61966-2.1'))).colourProfile).toBe(
      'srgb',
    );
    expect(jpegMetadata(withSegments(j, icc('RGB ', 'sRGB', true))).colourProfile).toBe('srgb');
    expect(jpegMetadata(withSegments(j, icc('RGB ', 'Display P3'))).colourProfile).toBe('other');
    expect(jpegMetadata(withSegments(j, icc('CMYK', 'sRGB-like'))).colourProfile).toBe('other');
  });
  it('ignores anything that is not a JPEG or is cut short', () => {
    expect(jpegMetadata(new Uint8Array([1, 2]))).toEqual({
      orientation: null,
      colourProfile: 'none',
    });
    const cut = withSegments(j, exif(6)).slice(0, 12);
    expect(jpegMetadata(cut).orientation).toBeNull();
    const bad = withSegments(j, seg(0xe1, [...str('Exif\0\0'), 1, 2, 3, 4, 5, 6, 7, 8]));
    expect(jpegMetadata(bad).orientation).toBeNull();
  });
});

describe('looksLikeText', () => {
  const page = (w: number, h: number, ink: (x: number, y: number) => boolean): Uint8Array => {
    const px = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = ink(x, y) ? 20 : 250;
        px[i] = px[i + 1] = px[i + 2] = v;
        px[i + 3] = 255;
      }
    return px;
  };
  it('spots a screenshot of text (light page, dark strokes)', () => {
    const text = page(400, 300, (x, y) => y % 16 < 9 && y % 16 > 2 && x % 7 < 3 && x > 20);
    expect(looksLikeText(text, 400, 300)).toBe(true);
  });
  it('does not take a noisy photo or a flat colour for text', () => {
    const photo = new Uint8Array(200 * 200 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 37) % 251));
    expect(looksLikeText(photo, 200, 200)).toBe(false);
    expect(
      looksLikeText(
        page(200, 200, () => false),
        200,
        200,
      ),
    ).toBe(false);
  });
});
