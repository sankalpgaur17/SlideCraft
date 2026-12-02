import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  createPictureDeck,
  ErrorCode,
  fitPicture,
  loadDeck,
  openPackage,
  verifyPackage,
} from '../src/index.js';
import type { PictureDeckOptions, PictureDeckPage } from '../src/index.js';
import { makeJpeg, makePng } from './helpers/images.js';

const W169 = { cx: 12192000, cy: 6858000 };
const png = makePng(40, 30);
const jpg = makeJpeg(30, 40);
const page = (over: Partial<PictureDeckPage> = {}): PictureDeckPage => ({
  image: { bytes: png, contentType: 'image/png', widthPx: 40, heightPx: 30 },
  ...over,
});

describe('createPictureDeck', () => {
  const bytes = createPictureDeck({
    slideSize: W169,
    title: 'Report & plan',
    pages: [
      page({ notes: 'First line\n\nThird <line> & more' }),
      page({
        image: { bytes: jpg, contentType: 'image/jpeg', widthPx: 30, heightPx: 40 },
        altText: 'Chart "Q3"',
      }),
      page({ notes: '   ' }),
    ],
  });
  const files = unzipSync(bytes);
  const text = (n: string): string => strFromU8(files[n]!);

  it('builds a package that passes verifyPackage and opens with loadDeck', () => {
    const report = verifyPackage(bytes);
    expect(report.problems).toEqual([]);
    expect(report.slideCount).toBe(3);
    const deck = loadDeck(openPackage(bytes));
    expect(deck.slideSize).toEqual(W169);
    expect(deck.slides.map((s) => s.shapes.map((sh) => [sh.kind, sh.altText]))).toEqual([
      [['picture', 'Page 1']],
      [['picture', 'Chart "Q3"']],
      [['picture', 'Page 3']],
    ]);
    expect(deck.warnings).toEqual([]);
    expect(openPackage(bytes).kind).toBe('pptx');
  });

  it('stores the images unchanged with matching content types', () => {
    expect(files['ppt/media/image1.png']).toEqual(png);
    expect(files['ppt/media/image2.jpeg']).toEqual(jpg);
    const pkg = openPackage(bytes);
    expect(pkg.contentType('/ppt/media/image1.png')).toBe('image/png');
    expect(pkg.contentType('/ppt/media/image2.jpeg')).toBe('image/jpeg');
  });

  it('places the picture full-bleed or letterboxed', () => {
    const deck = loadDeck(openPackage(bytes));
    const b = (i: number) => deck.resolveShape(deck.slides[i]!.shapes[0]!.id).bounds.value;
    // 4:3 image on 16:9: full height, centred horizontally
    expect(b(0)).toEqual({ x: 1524000, y: 0, cx: 9144000, cy: 6858000 });
    // portrait 3:4
    expect(b(1)).toEqual({ x: 3524250, y: 0, cx: 5143500, cy: 6858000 });
  });

  it('adds notes pages only for pages with notes, with the text escaped', () => {
    const deck = loadDeck(openPackage(bytes));
    expect(deck.slides.map((s) => s.notesText)).toEqual([
      'First line\n\nThird <line> & more',
      null,
      null,
    ]);
    expect(files['ppt/notesMasters/notesMaster1.xml']).toBeDefined();
    expect(files['ppt/notesSlides/notesSlide2.xml']).toBeUndefined();
  });

  it('writes the title and slide count to the document properties', () => {
    expect(text('docProps/core.xml')).toContain('<dc:title>Report &amp; plan</dc:title>');
    expect(text('docProps/app.xml')).toContain('<Slides>3</Slides>');
  });

  it('leaves the notes master out when no page has notes', () => {
    const out = createPictureDeck({ slideSize: W169, pages: [page()] });
    const f = unzipSync(out);
    expect(f['ppt/notesMasters/notesMaster1.xml']).toBeUndefined();
    expect(strFromU8(f['ppt/presentation.xml']!)).not.toContain('notesMasterIdLst');
    expect(strFromU8(f['[Content_Types].xml']!)).not.toContain('jpeg');
    expect(verifyPackage(out).problems).toEqual([]);
    expect(strFromU8(f['docProps/core.xml']!)).not.toContain('dc:title');
  });

  it('drops characters XML cannot hold from alt text and notes', () => {
    const out = createPictureDeck({
      slideSize: W169,
      pages: [page({ altText: 'a\u0001b', notes: 'x\u0000y' })],
    });
    const deck = loadDeck(openPackage(out));
    expect(deck.slides[0]!.shapes[0]!.altText).toBe('ab');
    expect(deck.slides[0]!.notesText).toBe('xy');
  });

  it('rejects invalid options with OP_INVALID', () => {
    const bad: Array<Partial<PictureDeckOptions>> = [
      { slideSize: { cx: 100, cy: 6858000 }, pages: [page()] },
      { slideSize: { cx: 12192000.5, cy: 6858000 }, pages: [page()] },
      { slideSize: W169, pages: [] },
      { slideSize: W169, pages: Array.from({ length: 5001 }, () => page()) },
      { slideSize: W169, pages: [page({ image: { ...page().image, bytes: new Uint8Array() } })] },
      {
        slideSize: W169,
        pages: [page({ image: { ...page().image, contentType: 'image/gif' as 'image/png' } })],
      },
      { slideSize: W169, pages: [page({ image: { ...page().image, widthPx: 0 } })] },
    ];
    for (const o of bad)
      expect(() => createPictureDeck(o as PictureDeckOptions)).toThrow(
        expect.objectContaining({ code: ErrorCode.OP_INVALID }),
      );
  });
});

describe('fitPicture', () => {
  it('fills the slide when the aspect matches', () => {
    expect(fitPicture(W169, 1920, 1080)).toEqual({ x: 0, y: 0, ...W169 });
  });
  it('letterboxes a wide image vertically', () => {
    expect(fitPicture({ cx: 9144000, cy: 6858000 }, 1600, 900)).toEqual({
      x: 0,
      y: 857250,
      cx: 9144000,
      cy: 5143500,
    });
  });
});
