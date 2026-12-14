import { describe, expect, it } from 'vitest';
import {
  beginEdit,
  ErrorCode,
  fromBase64,
  loadDeck,
  openPackage,
  PptxError,
  sniffPicture,
  toBase64,
  validateOperation,
  verifyEdit,
  verifyPackage,
} from '../src/index.js';
import type { Deck, EditExpectations, Operation, PictureExpect } from '../src/index.js';
import { serializeXml } from '../src/xml/serialize.js';
import { buildDeck, DEFAULT_LAYOUT, sp, txBody } from './helpers/deck-builder.js';
import { makeJpeg, makePng } from './helpers/images.js';
import { slideXml } from './helpers/shape-deck.js';

const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));

function snapshot(deck: Deck): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of deck.pkg.listParts())
    if (p.endsWith('.xml') || p.endsWith('.rels')) out.set(p, serializeXml(deck.pkg.getXml(p)));
  return out;
}

const TITLE = sp({
  id: 2,
  name: 'Title 1',
  ph: { type: 'title' },
  inner: txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Solar farms</a:t></a:r></a:p>'),
});
const BODY = sp({
  id: 3,
  name: 'Text 2',
  xfrm: { x: 500000, y: 1500000, cx: 5000000, cy: 3000000 },
  inner: txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Clean power for every roof</a:t></a:r></a:p>'),
});
const DECK = buildDeck({ slides: [{ xml: slideXml(TITLE + BODY) }, { xml: slideXml(TITLE) }] });

const JPEG = makeJpeg(64, 48);
const PNG_BYTES = makePng(20, 20);
const BOUNDS = { x: 6200000, y: 1500000, cx: 5000000, cy: 3750000 };
const CROP = { l: 0, t: 12500, r: 0, b: 12500 };

const picOp = (o: Partial<Extract<Operation, { op: 'addPicture' }>> = {}): Operation => ({
  op: 'addPicture',
  slide: 1,
  bounds: BOUNDS,
  image: { data: toBase64(JPEG), contentType: 'image/jpeg' },
  srcRect: CROP,
  altText: 'Solar panels on a roof at sunset',
  ...o,
});

const expectPic = (o: Partial<PictureExpect> = {}): PictureExpect => ({
  bounds: BOUNDS,
  bytes: JPEG,
  contentType: 'image/jpeg',
  srcRect: CROP,
  altText: 'Solar panels on a roof at sunset',
  ...o,
});

const allowSlide1: EditExpectations['allowedParts'] = (p) =>
  p === '/ppt/slides/slide1.xml' || p === '/ppt/slides/_rels/slide1.xml.rels';

function roundTrip(bytes: Uint8Array, ops: Operation[]) {
  const deck = reopen(bytes);
  const before = snapshot(deck);
  const edit = beginEdit(deck);
  const records = edit.apply(ops);
  const out = edit.write();
  expect(verifyPackage(out).problems).toEqual([]);
  edit.undoAll();
  expect(snapshot(deck)).toEqual(before);
  expect(deck.pkg.listParts().some((p) => p.startsWith('/ppt/media/'))).toBe(false);
  return { out, records, deck: reopen(out) };
}

describe('base64', () => {
  it('round-trips bytes of every length and refuses bad input', () => {
    for (let n = 0; n < 8; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 73 + n) & 255);
      expect(fromBase64(toBase64(b))).toEqual(b);
    }
    expect(toBase64(new TextEncoder().encode('Man'))).toBe('TWFu');
    expect(toBase64(new TextEncoder().encode('Ma'))).toBe('TWE=');
    expect(fromBase64('TWE')).toBeNull();
    expect(fromBase64('TW!u')).toBeNull();
    expect(fromBase64('T=Fu')).toBeNull();
  });
});

describe('addPicture validation', () => {
  const errs = (o: Record<string, unknown>) => {
    const r = validateOperation({ ...(picOp() as object), ...o });
    return r.ok ? [] : r.errors.map((e) => `${e.path}: ${e.message}`);
  };
  it('accepts a picture and refuses broken ones', () => {
    expect(errs({})).toEqual([]);
    expect(errs({ srcRect: undefined })).toEqual([]);
    expect(errs({ altText: ' ' })[0]).toMatch(/^altText: must not be empty/);
    expect(errs({ altText: 'a\u0001' })[0]).toMatch(/control/);
    expect(errs({ bounds: { ...BOUNDS, cy: 0 } })[0]).toMatch(/width and a height/);
    expect(errs({ srcRect: { l: 60000, t: 0, r: 50000, b: 0 } })[0]).toMatch(/visible/);
    expect(errs({ srcRect: null })[0]).toMatch(/must be an object/);
    expect(errs({ image: { data: 'abc', contentType: 'image/jpeg' } })[0]).toMatch(/base64/);
    expect(errs({ image: { data: toBase64(JPEG), contentType: 'image/gif' } })[0]).toMatch(
      /one of/,
    );
    // the bytes must be what the type says
    expect(errs({ image: { data: toBase64(PNG_BYTES), contentType: 'image/jpeg' } })[0]).toMatch(
      /must be a image\/jpeg image/,
    );
    expect(errs({ image: { data: '', contentType: 'image/png' } })[0]).toMatch(/base64 of at most/);
    expect(errs({ name: 'x'.repeat(256) })[0]).toMatch(/^name:/);
    expect(errs({ extra: 1 })[0]).toMatch(/extra: is not allowed/);
    expect(sniffPicture(PNG_BYTES)).toBe('image/png');
    expect(sniffPicture(JPEG)).toBe('image/jpeg');
    expect(sniffPicture(new Uint8Array([1, 2, 3]))).toBeNull();
  });
  it('checks the slide number against the deck', () => {
    const deck = reopen(DECK);
    expect(validateOperation(picOp({ slide: 3 }), deck).ok).toBe(false);
    try {
      beginEdit(deck).apply([picOp({ slide: 3 })]);
      throw new Error('expected a refusal');
    } catch (e) {
      expect(e).toBeInstanceOf(PptxError);
      expect((e as PptxError).code).toBe(ErrorCode.OP_INVALID);
    }
  });
});

describe('addPicture', () => {
  it('adds a cropped picture with alt text, verified exactly and undoable', () => {
    const { out, records, deck } = roundTrip(DECK, [picOp()]);
    expect(records[0]!.summary).toBe('Slide 1: picture added (Picture 3)');
    expect(records[0]!.notes).toEqual(['Media part /ppt/media/image1.jpeg']);
    const pic = deck.slides[0]!.shapes.at(-1)!;
    expect(pic.kind).toBe('picture');
    expect(pic.altText).toBe('Solar panels on a roof at sunset');
    expect(pic.nvId).toBe(4);
    expect(deck.resolveShape(pic.id).bounds.value).toEqual(BOUNDS);
    const info = deck.pictureInfo(pic.id)!;
    expect(info).toMatchObject({
      imagePart: '/ppt/media/image1.jpeg',
      srcRect: CROP,
      mode: 'stretch',
    });
    expect(deck.pkg.contentType('/ppt/media/image1.jpeg')).toBe('image/jpeg');
    expect(deck.pkg.getBytes('/ppt/media/image1.jpeg')).toEqual(JPEG);
    const xml = serializeXml(deck.pkg.getXml('/ppt/slides/slide1.xml'));
    expect(xml).toContain('<a:picLocks noChangeAspect="1"/>');
    expect(xml).toContain('<a:srcRect t="12500" b="12500"/>');
    const ok = verifyEdit(DECK, out, {
      allowedParts: allowSlide1,
      expectedPictures: new Map([[1, [expectPic()]]]),
    });
    expect(ok.differences).toEqual([]);
  });

  it('adds PNGs and two pictures to one slide with unique names and ids', () => {
    const second = { x: 500000, y: 4700000, cx: 3000000, cy: 1500000 };
    const { out, deck } = roundTrip(DECK, [
      picOp({ srcRect: undefined }),
      picOp({
        bounds: second,
        image: { data: toBase64(PNG_BYTES), contentType: 'image/png' },
        srcRect: undefined,
        altText: 'Logo',
        name: 'Photo',
      }),
    ]);
    const pics = deck.slides[0]!.shapes.filter((s) => s.kind === 'picture');
    expect(pics.map((p) => [p.nvId, p.name])).toEqual([
      [4, 'Picture 3'],
      [5, 'Photo'],
    ]);
    expect(deck.pictureInfo(pics[1]!.id)!.imagePart).toBe('/ppt/media/image1.png');
    const e = verifyEdit(DECK, out, {
      allowedParts: allowSlide1,
      expectedPictures: new Map([
        [
          1,
          [
            expectPic({ srcRect: undefined }),
            expectPic({
              bounds: second,
              bytes: PNG_BYTES,
              contentType: 'image/png',
              srcRect: undefined,
              altText: 'Logo',
            }),
          ],
        ],
      ]),
    });
    expect(e.differences).toEqual([]);
  });

  it('is refused by the verifier when anything differs from what was expected', () => {
    const { out } = roundTrip(DECK, [picOp()]);
    const diff = (x: Partial<PictureExpect>) =>
      verifyEdit(DECK, out, {
        allowedParts: allowSlide1,
        expectedPictures: new Map([[1, [expectPic(x)]]]),
      }).differences.map((d) => d.detail);
    expect(diff({ bounds: { ...BOUNDS, x: 1 } })[0]).toMatch(/^picture bounds/);
    expect(diff({ altText: 'Other' })[0]).toMatch(/^alt text/);
    expect(diff({ srcRect: undefined })[0]).toMatch(/^picture crop/);
    expect(diff({ bytes: makeJpeg(10, 10) })[0]).toMatch(/image bytes differ/);
    expect(diff({ contentType: 'image/png' })[0]).toMatch(/image type/);
    // no expectation: the added picture and its part are differences
    expect(verifyEdit(DECK, out, { allowedParts: allowSlide1 }).ok).toBe(false);
    // wrong count
    const two = verifyEdit(DECK, out, {
      allowedParts: allowSlide1,
      expectedPictures: new Map([[1, [expectPic(), expectPic()]]]),
    });
    expect(two.differences[0]!.detail).toBe('1 pictures added (expected 2)');
    // another slide changed is still refused
    const other = roundTrip(DECK, [picOp({ slide: 2 })]).out;
    expect(
      verifyEdit(DECK, other, {
        allowedParts: () => false,
        expectedPictures: new Map([[1, [expectPic()]]]),
      }).ok,
    ).toBe(false);
  });

  it('keeps every original shape: moving one is still caught', () => {
    const deck = reopen(DECK);
    const edit = beginEdit(deck);
    edit.apply([picOp(), { op: 'setShapeBounds', id: 's1-3', x: 0 }]);
    const out = edit.write();
    const r = verifyEdit(DECK, out, {
      allowedParts: allowSlide1,
      expectedPictures: new Map([[1, [expectPic()]]]),
    });
    expect(r.ok).toBe(false);
    expect(r.differences.some((d) => d.where.startsWith('s1-3'))).toBe(true);
  });
});

describe('Deck.templateShapeBounds', () => {
  const LOGO =
    '<p:pic><p:nvPicPr><p:cNvPr id="9" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill/>' +
    '<p:spPr><a:xfrm><a:off x="11000000" y="100000"/><a:ext cx="900000" cy="400000"/></a:xfrm></p:spPr></p:pic>';
  const HIDDEN = sp({ id: 10, name: 'Hidden', xfrm: { x: 1, y: 2, cx: 3, cy: 4 } }).replace(
    'name="Hidden"',
    'name="Hidden" hidden="1"',
  );
  const layout = DEFAULT_LAYOUT.replace('</p:spTree>', `${LOGO}${HIDDEN}</p:spTree>`);
  it('lists the layout shapes a slide shows, not placeholders or hidden ones', () => {
    const deck = reopen(
      buildDeck({
        layouts: [layout],
        slides: [
          { xml: slideXml(TITLE) },
          { xml: slideXml(TITLE).replace('<p:sld ', '<p:sld showMasterSp="0" ') },
        ],
      }),
    );
    expect(deck.templateShapeBounds(1)).toEqual([
      { x: 11000000, y: 100000, cx: 900000, cy: 400000 },
    ]);
    expect(deck.templateShapeBounds(2)).toEqual([]);
    expect(deck.templateShapeBounds(9)).toEqual([]);
  });
});
