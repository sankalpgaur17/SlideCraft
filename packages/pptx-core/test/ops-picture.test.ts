import { describe, expect, it } from 'vitest';
import {
  beginEdit,
  loadDeck,
  openPackage,
  validateOperation,
  verifyEdit,
  verifyPackage,
} from '../src/index.js';
import type { Deck, Operation } from '../src/index.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import { slideXml } from './helpers/shape-deck.js';

const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));
// 1x1 PNG
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  )
    .split('')
    .map((c) => c.charCodeAt(0)),
);
const TITLE = sp({
  id: 2,
  name: 'Title 1',
  ph: { type: 'title' },
  xfrm: { x: 600000, y: 300000, cx: 10000000, cy: 900000 },
  inner: txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Hello</a:t></a:r></a:p>'),
});
const deckBytes = () => buildDeck({ slides: [{ xml: slideXml(TITLE) }, { xml: slideXml(TITLE) }] });
const pic = (over: Partial<Extract<Operation, { op: 'addPicture' }>> = {}): Operation => ({
  op: 'addPicture',
  slide: 1,
  name: 'Logo',
  altText: 'Company logo',
  bounds: { x: 10000000, y: 5800000, cx: 1200000, cy: 600000 },
  image: { bytes: PNG, contentType: 'image/png' },
  opacity: 60,
  ...over,
});
const slidePart = (n: number) => `/ppt/slides/slide${n}.xml`;
const allowed =
  (...parts: string[]) =>
  (p: string) =>
    parts.some(
      (x) =>
        p.toLowerCase() === x.toLowerCase() ||
        p.toLowerCase() === x.toLowerCase().replace('slides/', 'slides/_rels/') + '.rels',
    );

describe('addPicture', () => {
  it('adds a native picture with alt text, opacity and its own media part', () => {
    const input = deckBytes();
    const edit = beginEdit(reopen(input));
    const [rec] = edit.apply([pic()]);
    expect(rec!.summary).toBe('Slide 1: picture "Logo" added');
    const out = edit.write();
    expect(verifyPackage(out).ok).toBe(true);
    const b = reopen(out);
    const s = b.slides[0]!.shapes.at(-1)!;
    expect(s.kind).toBe('picture');
    expect(s.altText).toBe('Company logo');
    expect(b.pictureInfo(s.id)?.imagePart).toMatch(/^\/ppt\/media\/image\d+\.png$/);
    const r = verifyEdit(input, out, {
      allowedParts: allowed(slidePart(1)),
      partMayBeAdded: (p) => p.startsWith('/ppt/media/'),
      expectedAddedShapes: new Map([
        [
          1,
          [
            {
              group: null,
              shapes: [],
              picture: {
                name: 'Logo',
                altText: 'Company logo',
                bounds:
                  pic().op === 'addPicture'
                    ? { x: 10000000, y: 5800000, cx: 1200000, cy: 600000 }
                    : { x: 0, y: 0, cx: 0, cy: 0 },
                bytes: PNG,
                opacity: 60,
              },
            },
          ],
        ],
      ]),
    });
    expect(r.differences).toEqual([]);
  });

  it('is caught when the picture is wrong or unexpected', () => {
    const input = deckBytes();
    const edit = beginEdit(reopen(input));
    edit.apply([pic()]);
    const out = edit.write();
    const base = {
      allowedParts: allowed(slidePart(1)),
      partMayBeAdded: (p: string) => p.startsWith('/ppt/media/'),
    };
    const want = {
      name: 'Logo',
      altText: 'Company logo',
      bounds: { x: 10000000, y: 5800000, cx: 1200000, cy: 600000 },
      bytes: PNG,
      opacity: 60,
    };
    for (const bad of [
      { ...want, opacity: 100 },
      { ...want, name: 'x' },
      { ...want, bytes: new Uint8Array([1, 2, 3]) },
      { ...want, bounds: { ...want.bounds, x: 1 } },
    ])
      expect(
        verifyEdit(input, out, {
          ...base,
          expectedAddedShapes: new Map([[1, [{ group: null, shapes: [], picture: bad }]]]),
        }).ok,
      ).toBe(false);
    // without the expectation the media part and shape are unexpected
    expect(verifyEdit(input, out, { allowedParts: allowed(slidePart(1)) }).ok).toBe(false);
  });

  it('adds to a slide master and can be undone', () => {
    const input = deckBytes();
    const deck = reopen(input);
    const edit = beginEdit(deck);
    const [rec] = edit.apply([pic({ master: 1 })]);
    expect(rec!.summary).toBe('Slide master 1: picture "Logo" added');
    const out = edit.write();
    expect(verifyPackage(out).ok).toBe(true);
    const b = reopen(out);
    expect(
      b.partShapes(b.masterParts[0]!).some((s) => s.kind === 'picture' && s.name === 'Logo'),
    ).toBe(true);
    edit.undo(rec!.id);
    expect(verifyPackage(edit.write()).ok).toBe(true);
  });

  it('refuses bad input', () => {
    const deck = reopen(deckBytes());
    expect(validateOperation(pic({ slide: 9 }), deck).ok).toBe(false);
    expect(validateOperation(pic({ master: 3 }), deck).ok).toBe(false);
    expect(validateOperation(pic({ opacity: 0 }), deck).ok).toBe(false);
    expect(validateOperation(pic({ bounds: { x: 0, y: 0, cx: 0, cy: 5 } }), deck).ok).toBe(false);
    expect(
      validateOperation(
        pic({ image: { bytes: new Uint8Array(0), contentType: 'image/png' } }),
        deck,
      ).ok,
    ).toBe(false);
  });
});

describe('addPicture on many slides', () => {
  it('stores one picture once and undo keeps the shared part until the last use goes', () => {
    const input = deckBytes();
    const edit = beginEdit(reopen(input));
    const [a] = edit.apply([pic({ slide: 1 })]);
    const [b] = edit.apply([pic({ slide: 2 })]);
    const media = () =>
      reopen(edit.write())
        .pkg.listParts()
        .filter((p) => p.startsWith('/ppt/media/'));
    expect(media()).toHaveLength(1);
    edit.undo(b!.id);
    expect(media()).toHaveLength(1);
    edit.undo(a!.id);
    expect(media()).toHaveLength(0);
  });
});
