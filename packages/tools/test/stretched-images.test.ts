import { describe, expect, it } from 'vitest';
import {
  analyseStretchedImages,
  fixStretchedImages,
  planStretchedImages,
  ToolError,
} from '../src/index.js';
import { buildDeck } from '../../pptx-core/test/helpers/deck-builder.js';
import { makePng } from '../../pptx-core/test/helpers/images.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { REL } from '../../pptx-core/test/helpers/structure-decks.js';
import { reopen } from './helpers.js';

const pic = (
  id: number,
  rId: string,
  b: { x: number; y: number; cx: number; cy: number },
  o: { crop?: string; fill?: string; locks?: string } = {},
): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}"/><p:cNvPicPr>${o.locks ?? ''}</p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rId}"/>${o.crop ?? ''}${o.fill ?? '<a:stretch><a:fillRect/></a:stretch>'}</p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

const SQ = { x: 1000000, y: 1000000, cx: 2000000, cy: 2000000 };

const WIDE = makePng(900, 600, { noise: false });
const TINY = makePng(100, 100, { noise: false });
let cached: Uint8Array | undefined;

function deckBytes(): Uint8Array {
  if (cached) return cached;
  const tree =
    pic(10, 'rIdWide', SQ) + // 900×600 shown square: 33 % stretched
    pic(11, 'rIdWide', { x: 4000000, y: 1000000, cx: 3000000, cy: 2000000 }) + // correct
    pic(12, 'rIdWide', { x: 4000000, y: 3500000, cx: 3050000, cy: 2000000 }) + // 1.7 %: ok
    pic(13, 'rIdTiny', { x: 7500000, y: 1000000, cx: 3000000, cy: 3000000 }) + // 30 ppi
    pic(14, 'rIdTiny', { x: 0, y: 6000000, cx: 4000000, cy: 600000 }) + // band: heavy
    pic(
      15,
      'rIdWide',
      { x: 8000000, y: 4500000, cx: 1000000, cy: 1000000 },
      {
        fill: '<a:tile tx="0" ty="0" sx="100000" sy="100000"/>',
      },
    ) +
    pic(
      16,
      'rIdWide',
      { x: 1000000, y: 3500000, cx: 2000000, cy: 2000000 },
      {
        crop: '<a:srcRect l="16667" r="16667"/>',
      },
    ) + // cropped to 600×600: correct
    pic(
      17,
      'rIdWide',
      { x: 9500000, y: 1000000, cx: 1000000, cy: 1000000 },
      {
        locks: '<a:picLocks noResize="1"/>',
      },
    ) +
    pic(18, 'rIdGif', { x: 9500000, y: 2500000, cx: 1000000, cy: 500000 });
  cached = patch(buildDeck({ slides: [{ xml: slideXml(tree) }] }))
    .add('ppt/media/image1.png', WIDE)
    .add('ppt/media/image2.png', TINY)
    .add('ppt/media/image3.gif', new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0]))
    .defaultType('png', 'image/png')
    .defaultType('gif', 'image/gif')
    .rel('ppt/slides/slide1.xml', 'rIdWide', REL.image, '../media/image1.png')
    .rel('ppt/slides/slide1.xml', 'rIdTiny', REL.image, '../media/image2.png')
    .rel('ppt/slides/slide1.xml', 'rIdGif', REL.image, '../media/image3.gif')
    .bytes();
  return cached;
}

describe('analyseStretchedImages', () => {
  it('measures distortion and resolution and decides', () => {
    const a = analyseStretchedImages(reopen(deckBytes()));
    expect(a.pictures.map((p) => [p.shapeId, p.status, p.reason, p.lowResolution])).toEqual([
      ['s1-10', 'fix', null, false],
      ['s1-11', 'ok', null, false],
      ['s1-12', 'ok', null, false],
      ['s1-13', 'ok', null, true],
      ['s1-14', 'unsure', 'heavyStretch', true],
      ['s1-15', 'kept', 'tiled', false],
      ['s1-16', 'ok', null, false],
      ['s1-17', 'kept', 'locked', false],
      ['s1-18', 'kept', 'unknownSize', false],
    ]);
    const p = a.pictures[0]!;
    expect(p.pixels).toEqual({ width: 900, height: 600 });
    expect(p.newBounds).toEqual({ x: 1000000, y: 1333333, cx: 2000000, cy: 1333333 });
    expect(planStretchedImages(a).ops).toEqual([
      { op: 'setPictureFit', id: 's1-10', bounds: p.newBounds },
    ]);
  });

  it('skips pictures drawn with stretch insets (a:fillRect) with a note', () => {
    const tree = pic(
      10,
      'rIdWide',
      { x: 1000000, y: 1000000, cx: 2000000, cy: 2000000 },
      { fill: '<a:stretch><a:fillRect l="16667" r="16667"/></a:stretch>' },
    );
    const input = patch(buildDeck({ slides: [{ xml: slideXml(tree) }] }))
      .add('ppt/media/image1.png', WIDE)
      .defaultType('png', 'image/png')
      .rel('ppt/slides/slide1.xml', 'rIdWide', REL.image, '../media/image1.png')
      .bytes();
    const a = analyseStretchedImages(reopen(input));
    expect(a.pictures.map((p) => [p.status, p.reason])).toEqual([['kept', 'insets']]);
    const r = fixStretchedImages(input);
    expect(r.changes).toEqual([]);
    expect(r.report.kept.map((k) => [k.id, k.reason])).toEqual([['s1-10', 'insets']]);
    expect(r.report.kept[0]!.detail).toMatch(/inset/);
  });

  it('validates options', () => {
    const deck = reopen(deckBytes());
    expect(() => analyseStretchedImages(deck, { threshold: 2 })).toThrow(ToolError);
    expect(() => analyseStretchedImages(deck, { minPpi: 0 })).toThrow(ToolError);
  });
});

describe('fixStretchedImages', () => {
  it('restores proportions inside the box, keeps the crop and verifies', () => {
    const input = deckBytes();
    const copy = input.slice();
    const result = fixStretchedImages(input);
    expect(input).toEqual(copy);
    expect(result.verify.ok).toBe(true);
    const out = reopen(result.bytes);
    expect(out.resolveShape('s1-10').bounds.value).toEqual({
      x: 1000000,
      y: 1333333,
      cx: 2000000,
      cy: 1333333,
    });
    expect(out.pictureInfo('s1-16')!.srcRect).toEqual({ l: 16667, t: 0, r: 16667, b: 0 });
    const r = result.report;
    expect(r.fixed.map((f) => [f.id, f.reason, f.detail])).toEqual([
      [
        's1-10',
        'aspectRestored',
        'Stretched by 33%; original proportions restored inside the same box',
      ],
    ]);
    expect(r.kept.map((k) => [k.id, k.reason])).toEqual([
      ['s1-15', 'tiled'],
      ['s1-17', 'locked'],
      ['s1-18', 'unknownSize'],
    ]);
    expect(r.unsure.map((u) => [u.id, u.reason])).toEqual([
      ['s1-13', 'lowResolution'],
      ['s1-14', 'heavyStretch'],
      ['s1-14', 'lowResolution'],
    ]);
    expect(r.unsure[0]!.signals).toEqual({ ppi: 30 });
  });

  it('fits a too-tall box horizontally and is idempotent', () => {
    const tall = patch(
      buildDeck({
        slides: [{ xml: slideXml(pic(10, 'rIdWide', { x: 0, y: 0, cx: 2000000, cy: 2600000 })) }],
      }),
    )
      .add('ppt/media/image1.png', WIDE)
      .defaultType('png', 'image/png')
      .rel('ppt/slides/slide1.xml', 'rIdWide', REL.image, '../media/image1.png')
      .bytes();
    const first = fixStretchedImages(tall);
    expect(reopen(first.bytes).resolveShape('s1-10').bounds.value).toEqual({
      x: 0,
      y: 633333,
      cx: 2000000,
      cy: 1333333,
    });
    const second = fixStretchedImages(first.bytes);
    expect(second.changes).toEqual([]);
    expect(second.report.fixed).toEqual([]);
    expect(fixStretchedImages(deckBytes()).bytes).toBeInstanceOf(Uint8Array);
    const again = fixStretchedImages(fixStretchedImages(deckBytes()).bytes);
    expect(again.changes).toEqual([]);
  });

  describe('full-slide pictures', () => {
    const full = (img: Uint8Array, b: { x: number; y: number; cx: number; cy: number }) =>
      patch(buildDeck({ slides: [{ xml: slideXml(pic(10, 'rIdWide', b)) }] }))
        .add('ppt/media/image1.png', img)
        .defaultType('png', 'image/png')
        .rel('ppt/slides/slide1.xml', 'rIdWide', REL.image, '../media/image1.png')
        .bytes();

    it('crops a slightly stretched full-bleed picture to fill, keeping the box', () => {
      // 1000x600 image (1.667) on a 16:9 slide (1.778): 6.7 % too wide, trim top and bottom
      const bytes = full(makePng(1000, 600, { noise: false }), {
        x: 0,
        y: 0,
        cx: 12192000,
        cy: 6858000,
      });
      const r = fixStretchedImages(bytes);
      expect(r.verify.ok).toBe(true);
      const out = reopen(r.bytes);
      expect(out.resolveShape('s1-10').bounds.value).toEqual({
        x: 0,
        y: 0,
        cx: 12192000,
        cy: 6858000,
      });
      const c = out.pictureInfo('s1-10')!.srcRect;
      expect(c.l).toBe(0);
      expect(c.r).toBe(0);
      expect(c.t).toBeGreaterThan(3000);
      expect(c.t).toBe(c.b);
      expect(r.report.fixed[0]!.reason).toBe('croppedToFill');
      expect(fixStretchedImages(r.bytes).changes).toEqual([]);
    });

    it('fits a strongly stretched full-bleed picture instead of cutting much of it', () => {
      const bytes = full(makePng(800, 600, { noise: false }), {
        x: 0,
        y: 0,
        cx: 12192000,
        cy: 6858000,
      });
      const r = fixStretchedImages(bytes);
      const out = reopen(r.bytes);
      expect(out.resolveShape('s1-10').bounds.value).toEqual({
        x: 1524000,
        y: 0,
        cx: 9144000,
        cy: 6858000,
      });
      expect(r.report.fixed[0]!.reason).toBe('aspectRestored');
    });
  });
});
