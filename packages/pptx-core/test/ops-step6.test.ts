import { describe, expect, it } from 'vitest';
import {
  beginEdit,
  ErrorCode,
  loadDeck,
  openPackage,
  PptxError,
  validateOperation,
  verifyPackage,
} from '../src/index.js';
import type { Deck, Operation } from '../src/index.js';
import { serializeXml } from '../src/xml/serialize.js';
import { patch } from './helpers/opc-patch.js';
import {
  buildEditDeck,
  footerPh,
  group,
  picture,
  FOOTER_LAYOUT,
  rect,
  run,
  slideNumberPh,
  TITLE_LAYOUT,
} from './helpers/edit-decks.js';
import { DEFAULT_LAYOUT } from './helpers/deck-builder.js';

const SLIDE1 = '/ppt/slides/slide1.xml';
const SLIDE2 = '/ppt/slides/slide2.xml';
const THEME = '/ppt/theme/theme1.xml';
const MASTER = '/ppt/slideMasters/slideMaster1.xml';

const open = (bytes = buildEditDeck()): Deck => loadDeck(openPackage(bytes));
const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));

function snapshot(deck: Deck): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of deck.pkg.listParts())
    if (p.endsWith('.xml')) out.set(p, serializeXml(deck.pkg.getXml(p)));
  return out;
}

function expectCode(fn: () => unknown, code: string): PptxError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PptxError);
    expect((e as PptxError).code).toBe(code);
    return e as PptxError;
  }
  throw new Error('expected a PptxError');
}

const xmlOf = (deck: Deck, part: string): string => serializeXml(deck.pkg.getXml(part));

/** Applies ops, checks the written output opens cleanly, then undoes all and compares XML. */
function roundTrip(deck: Deck, ops: Operation[]): { out: Deck; bytes: Uint8Array } {
  const before = snapshot(deck);
  const edit = beginEdit(deck);
  edit.apply(ops);
  const bytes = edit.write();
  expect(verifyPackage(bytes).ok).toBe(true);
  const out = reopen(bytes);
  edit.undoAll();
  expect(snapshot(deck)).toEqual(before);
  return { out, bytes };
}

describe('validateOperation (step 6 operations)', () => {
  const bad = (op: unknown): string[] => {
    const r = validateOperation(op);
    return r.ok ? [] : r.errors.map((e) => `${e.path}: ${e.message}`);
  };

  it('accepts well-formed operations and leaves out optional fields', () => {
    const ops: unknown[] = [
      { op: 'setFontSize', target: { kind: 'run', id: 's1-4/p0/r0' }, size: 20 },
      { op: 'setColour', target: { kind: 'runText', id: 'x' }, colour: { scheme: 'accent2' } },
      {
        op: 'setColour',
        target: { kind: 'shapeLine', id: 'x' },
        colour: { srgb: 'a0b1c2' },
        keepTransforms: true,
      },
      { op: 'setThemeColours', theme: THEME, colours: { accent1: '112233' } },
      { op: 'setShapeBounds', id: 's1-4', x: -5 },
      { op: 'setPictureFit', id: 'p', bounds: { x: 0, y: 0, cx: 1, cy: 1 }, srcRect: null },
      { op: 'replaceText', runId: 'r', from: 0, to: 1, text: 'a\tb' },
      { op: 'replaceInParagraph', paragraphId: 'p', start: 1, end: 1, text: '' },
      { op: 'setAltText', id: 's', text: null },
      { op: 'deleteShape', id: 's' },
      { op: 'setFooterElements', slides: [1], footerText: null, skipTitleSlides: true },
    ];
    for (const op of ops) expect(bad(op)).toEqual([]);
  });

  it('rejects bad fields with paths', () => {
    expect(bad({ op: 'setFontSize', target: { kind: 'run', id: 'x' }, size: 0.5 })).toEqual([
      'size: must be a number of points from 1 to 400',
    ]);
    expect(bad({ op: 'setFontSize', target: { kind: 'run', id: 'x' }, size: 1.004 })).toEqual([]);
    expect(
      bad({ op: 'setColour', target: { kind: 'shape', id: 'x' }, colour: { scheme: 'phClr' } }),
    ).toEqual([
      'target.kind: must be "runText", "shapeFill" or "shapeLine"',
      expect.stringMatching(/^colour.scheme: must be one of/),
    ]);
    expect(bad({ op: 'setColour', target: { kind: 'runText', id: 'x' }, colour: {} })).toEqual([
      'colour: must be { scheme } or { srgb }',
    ]);
    expect(
      bad({ op: 'setColour', target: { kind: 'runText', id: 'x' }, colour: { srgb: '12345' } }),
    ).toEqual(['colour.srgb: must be a six-digit hex colour (RRGGBB)']);
    expect(bad({ op: 'setThemeColours', theme: THEME, colours: {} })).toEqual([
      'colours: must be an object with at least one colour',
    ]);
    expect(bad({ op: 'setThemeColours', theme: THEME, colours: { tx1: '000000' } })).toEqual([
      expect.stringMatching(/^colours.tx1: must be one of dk1/),
    ]);
    expect(bad({ op: 'setShapeBounds', id: 's' })).toEqual([
      ': must set at least one of x, y, cx, cy',
    ]);
    expect(bad({ op: 'setShapeBounds', id: 's', cx: -1, y: 1.5 })).toEqual([
      'y: must be an integer -2147483648 to 2147483647',
      'cx: must be an integer 0 to 2147483647',
    ]);
    expect(
      bad({
        op: 'setPictureFit',
        id: 'p',
        bounds: { x: 0, y: 0, cx: 1, cy: 1 },
        srcRect: { l: 60000, t: 0, r: 40000, b: 0 },
      }),
    ).toEqual(['srcRect: must leave part of the image visible (l + r and t + b < 100000)']);
    expect(bad({ op: 'setPictureFit', id: 'p', bounds: { x: 0 }, srcRect: 3 })).toEqual([
      'bounds.y: is required',
      'bounds.cx: is required',
      'bounds.cy: is required',
      'srcRect: must be an object or null',
    ]);
    expect(bad({ op: 'replaceText', runId: 'r', from: 2, to: 1, text: 'x' })).toEqual([
      'to: must not be less than from',
    ]);
    expect(bad({ op: 'replaceText', runId: 'r', from: 0, to: 1, text: 'a\nb' })).toEqual([
      'text: must not contain control or non-XML characters',
    ]);
    expect(bad({ op: 'replaceText', runId: 'r', from: 0, to: 1, text: 5 })).toEqual([
      'text: must be a string',
    ]);
    expect(
      bad({ op: 'replaceText', runId: 'r', from: 0, to: 1, text: 'x'.repeat(100001) }),
    ).toEqual(['text: must be at most 100000 characters']);
    expect(bad({ op: 'replaceInParagraph', paragraphId: 'p', start: 3, end: 1, text: '' })).toEqual(
      ['end: must not be less than start'],
    );
    expect(bad({ op: 'setFooterElements', slides: [1] })).toEqual([
      ': must set at least one of slideNumber, footerText, date',
    ]);
    expect(bad({ op: 'setFooterElements', slides: [], date: 'yes' })).toEqual([
      'slides: must be a non-empty array of slide numbers',
      'date: must be true or false',
    ]);
    expect(bad({ op: 'setFooterElements', slides: [0], date: true })).toEqual([
      'slides[0]: must be a positive integer',
    ]);
    const deck = open();
    const r = validateOperation({ op: 'setFooterElements', slides: [3], date: true }, deck);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.message).toBe('must be a slide number from 1 to 2');
  });
});

describe('setFontSize', () => {
  it('sets a run size, creating a:rPr when missing', () => {
    const deck = open();
    const edit = beginEdit(deck);
    const [c] = edit.apply([
      { op: 'setFontSize', target: { kind: 'run', id: 's1-4/p0/r0' }, size: 20.5 },
      { op: 'setFontSize', target: { kind: 'run', id: 's1-2/p0/r0' }, size: 40 },
    ]);
    expect(c!.summary).toBe('Slide 1 run s1-4/p0/r0: size 24 pt → 20.5 pt');
    expect(c!.targets).toEqual(['s1-4/p0/r0']);
    expect(c!.notes).toEqual([]);
    expect(deck.resolveRun('s1-4/p0/r0').size).toMatchObject({ value: 20.5, source: 'run' });
    expect(deck.resolveRun('s1-2/p0/r0').size).toMatchObject({ value: 40, source: 'run' });
    expect(deck.resolveRun('s1-4/p0/r1').size.value).toBe(24);
  });

  it('sets a level size and reports its inheritors; origin follows the chain', () => {
    const deck = open();
    const origin = deck.sizeOrigin('s1-2/p0/r0');
    expect(origin).toMatchObject({
      kind: 'level',
      part: MASTER,
      owner: 'masterTextStyle',
      level: 0,
    });
    expect(deck.sizeOrigin('s1-4/p0/r0')).toEqual({ kind: 'run', id: 's1-4/p0/r0' });
    expect(deck.sizeOrigin('s1-4/p0/r3')).toMatchObject({ owner: 'presentationDefault' });
    const inh = deck.sizeInheritors(origin!);
    expect(inh).toEqual(['s1-2/p0/r0', 's2-2/p0/r0']);
    expect(deck.sizeInheritors(origin!)).toEqual(inh); // cached copy
    expect(deck.sizeInheritors({ kind: 'run', id: 's1-4/p0/r0' })).toEqual(['s1-4/p0/r0']);
    expect(deck.sizeInheritors({ kind: 'run', id: 's1-4/p0/r3' })).toEqual([]);
    expect(
      deck.sizeInheritors({
        ...(origin as { kind: 'level' } & typeof origin),
        path: [99],
      } as never),
    ).toEqual([]);
    expect(deck.sizeInheritors({ ...(origin as object), part: '/nope.xml' } as never)).toEqual([]);
    const { out } = roundTrip(open(), [{ op: 'setFontSize', target: origin!, size: 36 }]);
    expect(out.resolveRun('s2-2/p0/r0').size.value).toBe(36);
    const edit = beginEdit(deck);
    const [c] = edit.apply([{ op: 'setFontSize', target: origin!, size: 36 }]);
    expect(c!.targets).toEqual(inh);
    expect(c!.summary).toMatch(/^Master text style level 1 .*: size 44 pt → 36 pt$/);
  });

  it('refuses a level target that is not a run-properties holder', () => {
    const deck = open();
    expectCode(
      () =>
        beginEdit(deck).apply([
          {
            op: 'setFontSize',
            target: { kind: 'level', part: MASTER, path: [0], owner: 'master', level: null },
            size: 12,
          },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
    expectCode(
      () =>
        beginEdit(deck).apply([
          { op: 'setFontSize', target: { kind: 'run', id: 's1-4/p0/r9' }, size: 12 },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
  });
});

describe('setColour', () => {
  it('recolours run text, replacing an existing fill and keeping transforms on request', () => {
    const deck = open();
    roundTrip(deck, [
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's1-4/p0/r0' },
        colour: { srgb: 'ff0000' },
      },
    ]);
    const edit = beginEdit(deck);
    const [a, b] = edit.apply([
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's1-4/p0/r0' },
        colour: { srgb: 'ff0000' },
      },
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's1-4/p0/r1' },
        colour: { scheme: 'accent2' },
      },
    ]);
    expect(a!.after).toContain(
      '<a:rPr lang="en-US" sz="2400" b="1"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:rPr>',
    );
    expect(a!.summary).toBe('Slide 1 run s1-4/p0/r0: text colour #000000 → #FF0000');
    expect(b!.summary).toContain('→ theme colour accent2');
    expect(deck.resolveRun('s1-4/p0/r1').colour.value!.rgb).toBe('ED7D31');
    // replace an existing fill, with and without its transforms
    edit.apply([
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's1-4/p0/r1' },
        colour: { scheme: 'accent1' },
        keepTransforms: true,
      },
    ]);
    expect(deck.resolveRun('s1-4/p0/r1').colour.value!.rgb).toBe('4472C4');
    const lum = open(
      buildEditDeck({
        slide2: rect(
          6,
          0,
          0,
          10,
          10,
          '',
          `<a:p>${run('x', '<a:rPr><a:solidFill><a:schemeClr val="accent1"><a:lumMod val="50000"/></a:schemeClr></a:solidFill></a:rPr>')}</a:p>`,
        ),
      }),
    );
    const e2 = beginEdit(lum);
    e2.apply([
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's2-6/p0/r0' },
        colour: { scheme: 'accent2' },
        keepTransforms: true,
      },
    ]);
    expect(lum.resolveRun('s2-6/p0/r0').colour.value!.transforms).toEqual([
      { name: 'lumMod', val: 50000 },
    ]);
    e2.apply([
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's2-6/p0/r0' },
        colour: { srgb: '00FF00' },
      },
    ]);
    expect(lum.resolveRun('s2-6/p0/r0').colour.value).toMatchObject({
      rgb: '00FF00',
      transforms: [],
    });
    // a run without rPr gets one
    const bare = open(
      buildEditDeck({ slide2: rect(6, 0, 0, 10, 10, '', '<a:p><a:r><a:t>y</a:t></a:r></a:p>') }),
    );
    const [c] = beginEdit(bare).apply([
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's2-6/p0/r0' },
        colour: { srgb: '0000FF' },
      },
    ]);
    expect(c!.after).toBe(
      '<a:r><a:rPr><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:rPr><a:t>y</a:t></a:r>',
    );
  });

  it('refuses line breaks and missing runs', () => {
    const deck = open();
    expectCode(
      () =>
        beginEdit(deck).apply([
          {
            op: 'setColour',
            target: { kind: 'runText', id: 's1-4/p0/r2' },
            colour: { srgb: '000000' },
          },
        ]),
      ErrorCode.OP_INVALID,
    );
  });

  it('recolours a shape fill and outline (creating a:ln over a style line)', () => {
    const deck = open();
    const { out } = roundTrip(deck, [
      { op: 'setColour', target: { kind: 'shapeFill', id: 's1-4' }, colour: { scheme: 'accent6' } },
      { op: 'setColour', target: { kind: 'shapeFill', id: 's1-5' }, colour: { srgb: '123456' } },
      { op: 'setColour', target: { kind: 'shapeLine', id: 's1-4' }, colour: { srgb: 'ABCDEF' } },
      { op: 'setColour', target: { kind: 'shapeLine', id: 's1-5' }, colour: { srgb: '654321' } },
      { op: 'setColour', target: { kind: 'shapeLine', id: 's1-10' }, colour: { srgb: '111111' } },
    ]);
    expect(out.resolveShape('s1-4').fill.value).toMatchObject({
      type: 'solid',
      colour: { rgb: '70AD47' },
    });
    expect(out.resolveShape('s1-5').fill.value).toMatchObject({ colour: { rgb: '123456' } });
    expect(out.resolveShape('s1-4').outline.value).toMatchObject({
      width: 12700,
      fill: { colour: { rgb: 'ABCDEF' } },
    });
    expect(out.resolveShape('s1-5').outline.value!.fill).toMatchObject({
      colour: { rgb: '654321' },
    });
    expect(out.resolveShape('s1-10').outline.value!.fill).toMatchObject({
      colour: { rgb: '111111' },
    });
    const xml = xmlOf(out, SLIDE1);
    // fill sits after the geometry and before the line
    expect(xml).toContain(
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="123456"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="654321"/></a:solidFill></a:ln></p:spPr>',
    );
    const [c] = beginEdit(deck).apply([
      { op: 'setColour', target: { kind: 'shapeFill', id: 's1-4' }, colour: { scheme: 'accent6' } },
    ]);
    expect(c!.summary).toBe('Slide 1 shape s1-4: fill #4472C4 → theme colour accent6');
    expect(c!.targets).toEqual(['s1-4']);
  });

  it('refuses fills of non-shapes and shapes without properties', () => {
    const deck = open();
    expectCode(
      () =>
        beginEdit(deck).apply([
          {
            op: 'setColour',
            target: { kind: 'shapeFill', id: 's1-10' },
            colour: { srgb: '000000' },
          },
        ]),
      ErrorCode.OP_INVALID,
    );
    expectCode(
      () =>
        beginEdit(deck).apply([
          {
            op: 'setColour',
            target: { kind: 'shapeLine', id: 's1-8' },
            colour: { srgb: '000000' },
          },
        ]),
      ErrorCode.OP_INVALID,
    );
    expectCode(
      () =>
        beginEdit(deck).apply([
          {
            op: 'setColour',
            target: { kind: 'shapeLine', id: 's1-99' },
            colour: { srgb: '000000' },
          },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
    const noSpPr = open(
      buildEditDeck({
        slide2: '<p:sp><p:nvSpPr><p:cNvPr id="6" name="x"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr></p:sp>',
      }),
    );
    expectCode(
      () =>
        beginEdit(noSpPr).apply([
          {
            op: 'setColour',
            target: { kind: 'shapeFill', id: 's2-6' },
            colour: { srgb: '000000' },
          },
        ]),
      ErrorCode.OP_INVALID,
    );
  });
});

describe('setThemeColours', () => {
  it('replaces scheme colours (including system colours) and recolours theme references', () => {
    const deck = open();
    const { out } = roundTrip(deck, [
      { op: 'setThemeColours', theme: THEME, colours: { accent1: '0f0f0f', dk1: '202020' } },
    ]);
    expect(out.resolveShape('s1-4').fill.value).toMatchObject({ colour: { rgb: '0F0F0F' } });
    expect(out.resolveRun('s1-2/p0/r0').colour.value!.rgb).toBe('202020');
    const [c] = beginEdit(deck).apply([
      { op: 'setThemeColours', theme: THEME, colours: { accent1: '0f0f0f', dk1: '202020' } },
    ]);
    expect(c!.summary).toBe('Theme colours: accent1 #4472C4 → #0F0F0F, dk1 #000000 → #202020');
    expect(c!.targets).toEqual([]);
  });

  it('refuses themes without a colour scheme or slot', () => {
    const deck = open();
    const doc = deck.pkg.getXml(THEME);
    const els = doc.root.children.filter((c) => c.type === 'element');
    const te = els[0] as { children: unknown[] };
    const scheme = te.children[0] as { children: Array<{ type: string }> };
    scheme.children = scheme.children.filter((_, i) => i !== 11); // drop folHlink
    deck.invalidate();
    expectCode(
      () =>
        beginEdit(deck).apply([
          { op: 'setThemeColours', theme: THEME, colours: { folHlink: '000000' } },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
    te.children = [];
    deck.invalidate();
    expectCode(
      () =>
        beginEdit(deck).apply([
          { op: 'setThemeColours', theme: THEME, colours: { accent1: '000000' } },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
  });
});

describe('setShapeBounds', () => {
  it('moves a shape and its attached straight connector; reports the elbow connector', () => {
    const deck = open();
    const edit = beginEdit(deck);
    const [c] = edit.apply([{ op: 'setShapeBounds', id: 's1-5', x: 6000000, y: 2000000 }]);
    expect(c!.targets).toEqual(['s1-5', 's1-6']);
    expect(c!.notes).toEqual([
      'Connector s1-7 attached to s1-5 was not moved: it is not a straight connector',
    ]);
    expect(c!.summary).toMatch(
      /^Slide 1 shape s1-5: \(5000000, 1000000\) 2000000×1000000 → \(6000000, 2000000\) 2000000×1000000 \(connectors s1-6 follow\)$/,
    );
    expect(deck.resolveShape('s1-5').bounds.value).toEqual({
      x: 6000000,
      y: 2000000,
      cx: 2000000,
      cy: 1000000,
    });
    // the connector end (left middle of s1-5) follows: (5000000,1500000) → (6000000,2500000)
    const r = deck.resolveShape('s1-6');
    expect(r.bounds.value).toEqual({ x: 4000000, y: 1500000, cx: 2000000, cy: 1000000 });
    expect([r.flipH, r.flipV]).toEqual([false, false]);
  });

  it('flips a straight connector when its end passes its start', () => {
    const deck = open();
    beginEdit(deck).apply([
      { op: 'setShapeBounds', id: 's1-5', x: 0, y: 0, cx: 1000000, cy: 1000000 },
    ]);
    const r = deck.resolveShape('s1-6');
    // end (5000000,1500000) maps to (0, 500000); start stays (4000000,1500000)
    expect(r.bounds.value).toEqual({ x: 0, y: 500000, cx: 4000000, cy: 1000000 });
    expect([r.flipH, r.flipV]).toEqual([true, true]);
    // moving the start shape back flips nothing further
    beginEdit(deck).apply([{ op: 'setShapeBounds', id: 's1-4', x: 1000000 }]);
  });

  it('converts slide coordinates into group space for group children', () => {
    const deck = open();
    expect(deck.resolveShape('s1-9').bounds.value).toEqual({
      x: 200000,
      y: 4200000,
      cx: 400000,
      cy: 200000,
    });
    const { out } = roundTrip(deck, [
      { op: 'setShapeBounds', id: 's1-9', x: 1000000, y: 4500001, cx: 300000 },
    ]);
    const b = out.resolveShape('s1-9').bounds.value!;
    expect(b.x).toBe(1000000);
    expect(Math.abs(b.y - 4500001)).toBeLessThanOrEqual(1);
    expect(b.cx).toBe(300000);
    expect(b.cy).toBe(200000);
    expect(xmlOf(out, SLIDE1)).toContain(
      '<a:off x="500000" y="250001"/><a:ext cx="150000" cy="100000"/>',
    );
  });

  it('moves a group (children follow through the group mapping)', () => {
    const deck = open();
    beginEdit(deck).apply([{ op: 'setShapeBounds', id: 's1-8', x: 1000000, cx: 4000000 }]);
    expect(deck.resolveShape('s1-9').bounds.value).toEqual({
      x: 1400000,
      y: 4200000,
      cx: 800000,
      cy: 200000,
    });
  });

  it('creates an xfrm for a placeholder that inherits its position, keeping inherited rotation', () => {
    const deck = open();
    expect(deck.resolveShape('s1-2').bounds.source).toBe('master');
    const { out } = roundTrip(deck, [{ op: 'setShapeBounds', id: 's1-2', y: 100000 }]);
    expect(out.resolveShape('s1-2').bounds).toMatchObject({
      source: 'shape',
      value: { x: 838200, y: 100000, cx: 10515600, cy: 1325563 },
    });
    expect(xmlOf(out, SLIDE1)).toContain(
      '<p:spPr><a:xfrm><a:off x="838200" y="100000"/><a:ext cx="10515600" cy="1325563"/></a:xfrm></p:spPr>',
    );
    const rotLayout = DEFAULT_LAYOUT.replace(
      '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/>',
      '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm rot="600000"><a:off x="1" y="2"/><a:ext cx="3" cy="4"/></a:xfrm></p:spPr>',
    );
    const rd = open(buildEditDeck({ layouts: [rotLayout] }));
    beginEdit(rd).apply([{ op: 'setShapeBounds', id: 's1-2', cx: 30 }]);
    expect(rd.resolveShape('s1-2').rotation.value).toBe(10);
    expect(rd.resolveShape('s1-2').bounds.value).toEqual({ x: 1, y: 2, cx: 30, cy: 4 });
  });

  it('handles graphic frames, missing off/ext children and the connector edge cases', () => {
    const frame =
      '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="20" name="T"/><p:cNvGraphicFramePr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvGraphicFramePr>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid><a:gridCol w="10"/></a:tblGrid><a:tr h="10"><a:tc><a:txBody><a:bodyPr/><a:p/></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>';
    const partial =
      '<p:sp><p:nvSpPr><p:cNvPr id="21" name="P"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:ext cx="5" cy="6"/></a:xfrm></p:spPr></p:sp>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="22" name="Q"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="5" y="6"/></a:xfrm></p:spPr></p:sp>';
    const conns =
      rect(30, 0, 0, 0, 100) +
      '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="31" name="Rot"/><p:cNvCxnSpPr><a:stCxn id="30" idx="0"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm rot="5400000"><a:off x="0" y="0"/><a:ext cx="10" cy="10"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom></p:spPr></p:cxnSp>' +
      '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="32" name="NoPos"/><p:cNvCxnSpPr><a:endCxn id="30" idx="0"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:prstGeom prst="line"><a:avLst/></a:prstGeom></p:spPr></p:cxnSp>' +
      '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="33" name="Free"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr/></p:cxnSp>' +
      '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="34" name="Line"/><p:cNvCxnSpPr><a:stCxn id="30" idx="0"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm><a:off x="0" y="50"/><a:ext cx="100" cy="0"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom></p:spPr></p:cxnSp>' +
      group(
        40,
        '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="41" name="InGroup"/><p:cNvCxnSpPr><a:stCxn id="30" idx="0"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="10" cy="10"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom></p:spPr></p:cxnSp>',
      );
    const layout = DEFAULT_LAYOUT.replace(
      '<p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>',
      '<p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="7" y="8"/><a:ext cx="9" cy="10"/></a:xfrm></p:spPr>',
    );
    const deck = open(buildEditDeck({ slide2: frame + partial + conns, layouts: [layout] }));
    const edit = beginEdit(deck);
    const [, , , c] = edit.apply([
      { op: 'setShapeBounds', id: 's2-20', x: 100 },
      { op: 'setShapeBounds', id: 's2-21', x: 1 },
      { op: 'setShapeBounds', id: 's2-22', cy: 2 },
      { op: 'setShapeBounds', id: 's2-30', x: 10, cx: 0 },
    ]);
    expect(deck.resolveShape('s2-20').bounds.value).toEqual({ x: 100, y: 8, cx: 9, cy: 10 });
    expect(deck.resolveShape('s2-21').bounds.value).toEqual({ x: 1, y: 0, cx: 5, cy: 6 });
    expect(deck.resolveShape('s2-22').bounds.value).toEqual({ x: 5, y: 6, cx: 0, cy: 2 });
    expect(c!.notes).toEqual([
      'Connector s2-31 attached to s2-30 was not moved: it is rotated',
      'Connector s2-32 attached to s2-30 was not moved: its position is unknown',
      'Connector s2-41 attached to s2-30 was not moved: it is inside a group',
    ]);
    // zero-width source: the connector start translates
    expect(deck.resolveShape('s2-34').bounds.value).toEqual({ x: 10, y: 50, cx: 90, cy: 0 });
    const xml = xmlOf(deck, SLIDE2);
    expect(xml).toContain(
      '</p:nvGraphicFramePr><p:xfrm><a:off x="100" y="8"/><a:ext cx="9" cy="10"/></p:xfrm>',
    );
    expect(xml).toContain('<a:xfrm><a:off x="1" y="0"/><a:ext cx="5" cy="6"/></a:xfrm>');
    expect(xml).toContain('<a:xfrm><a:off x="5" y="6"/><a:ext cx="0" cy="2"/></a:xfrm>');
    const bytes = edit.write();
    expect(verifyPackage(bytes).ok).toBe(true);
  });

  it('refuses shapes without a position and children of rotated groups', () => {
    const deck = open(
      buildEditDeck({
        slide2:
          '<p:sp><p:nvSpPr><p:cNvPr id="6" name="x"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/></p:sp>' +
          group(7, rect(8, 0, 0, 10, 10, '')).replace('<a:xfrm>', '<a:xfrm rot="60000">'),
      }),
    );
    expectCode(
      () => beginEdit(deck).apply([{ op: 'setShapeBounds', id: 's2-6', x: 1 }]),
      ErrorCode.OP_INVALID,
    );
    expectCode(
      () => beginEdit(deck).apply([{ op: 'setShapeBounds', id: 's2-8', x: 1 }]),
      ErrorCode.OP_INVALID,
    );
  });
});

describe('setPictureFit', () => {
  it('moves a picture and sets, changes or removes its crop', () => {
    const deck = open();
    const { out } = roundTrip(deck, [
      {
        op: 'setPictureFit',
        id: 's1-10',
        bounds: { x: 7250000, y: 3000000, cx: 1500000, cy: 1000000 },
        srcRect: { l: 1000, t: 0, r: 2000, b: 0 },
      },
    ]);
    expect(out.resolveShape('s1-10').bounds.value).toEqual({
      x: 7250000,
      y: 3000000,
      cx: 1500000,
      cy: 1000000,
    });
    expect(xmlOf(out, SLIDE1)).toContain(
      '<a:blip r:embed="rIdImg"/><a:srcRect l="1000" r="2000"/><a:stretch>',
    );
    const cropped = open(buildEditDeck());
    const edit = beginEdit(cropped);
    edit.apply([
      {
        op: 'setPictureFit',
        id: 's1-10',
        bounds: { x: 1, y: 2, cx: 3, cy: 4 },
        srcRect: { l: 0, t: 5, r: 0, b: 5 },
      },
    ]);
    const [c] = edit.apply([
      {
        op: 'setPictureFit',
        id: 's1-10',
        bounds: { x: 1, y: 2, cx: 3, cy: 4 },
        srcRect: { l: 7, t: 0, r: 0, b: 0 },
      },
    ]);
    expect(c!.summary).toBe('Slide 1 picture s1-10: (1, 2) 3×4 → (1, 2) 3×4; crop l=7 t=0 r=0 b=0');
    expect(xmlOf(cropped, SLIDE1)).toContain('<a:srcRect l="7"/>');
    const [d] = edit.apply([
      { op: 'setPictureFit', id: 's1-10', bounds: { x: 1, y: 2, cx: 3, cy: 4 }, srcRect: null },
    ]);
    expect(d!.summary).toContain('; crop removed');
    expect(xmlOf(cropped, SLIDE1)).not.toContain('srcRect');
    edit.apply([
      { op: 'setPictureFit', id: 's1-10', bounds: { x: 1, y: 2, cx: 3, cy: 4 }, srcRect: null },
    ]);
    edit.apply([{ op: 'setPictureFit', id: 's1-10', bounds: { x: 1, y: 2, cx: 3, cy: 4 } }]);
  });

  it('refuses non-pictures and pictures without an image fill', () => {
    const deck = open(
      buildEditDeck({
        slide2:
          '<p:pic><p:nvPicPr><p:cNvPr id="6" name="x"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1" cy="1"/></a:xfrm></p:spPr></p:pic>',
      }),
    );
    const bounds = { x: 0, y: 0, cx: 1, cy: 1 };
    expectCode(
      () => beginEdit(deck).apply([{ op: 'setPictureFit', id: 's1-4', bounds }]),
      ErrorCode.OP_INVALID,
    );
    expectCode(
      () => beginEdit(deck).apply([{ op: 'setPictureFit', id: 's2-6', bounds, srcRect: null }]),
      ErrorCode.OP_INVALID,
    );
  });
});

describe('replaceText and replaceInParagraph', () => {
  it('replaces part of a run, keeping its formatting', () => {
    const deck = open();
    const { out } = roundTrip(deck, [
      { op: 'replaceText', runId: 's1-4/p0/r0', from: 3, to: 6, text: '15 %' },
    ]);
    expect(out.getRun('s1-4/p0/r0').text).toBe('Up 15 %');
    expect(out.resolveRun('s1-4/p0/r0').bold.value).toBe(true);
    const [c] = beginEdit(deck).apply([
      { op: 'replaceText', runId: 's1-4/p0/r0', from: 0, to: 6, text: '' },
    ]);
    expect(c!.summary).toBe('Slide 1 run s1-4/p0/r0: "Up 12%" → ""');
    expect(c!.after).toBe('<a:r><a:rPr lang="en-US" sz="2400" b="1"/><a:t/></a:r>');
    // a run without a:t gets one
    const d2 = open(
      buildEditDeck({ slide2: rect(6, 0, 0, 1, 1, '', '<a:p><a:r><a:rPr/></a:r></a:p>') }),
    );
    beginEdit(d2).apply([{ op: 'replaceText', runId: 's2-6/p0/r0', from: 0, to: 0, text: 'new' }]);
    expect(d2.getRun('s2-6/p0/r0').text).toBe('new');
  });

  it('refuses fields, breaks, out-of-range offsets and split surrogate pairs', () => {
    const deck = open(
      buildEditDeck({
        slide2: rect(
          6,
          0,
          0,
          1,
          1,
          '',
          `<a:p>${run('a😀b')}<a:fld id="{1}" type="slidenum"><a:t>2</a:t></a:fld></a:p>`,
        ),
      }),
    );
    const r = (runId: string, from: number, to: number) => () =>
      beginEdit(deck).apply([{ op: 'replaceText', runId, from, to, text: 'x' }]);
    expectCode(r('s1-4/p0/r2', 0, 0), ErrorCode.OP_INVALID);
    expectCode(r('s2-6/p0/r1', 0, 1), ErrorCode.OP_INVALID);
    expectCode(r('s2-6/p0/r0', 0, 9), ErrorCode.OP_INVALID);
    expectCode(r('s2-6/p0/r0', 2, 2), ErrorCode.OP_INVALID);
    expectCode(r('s2-6/p0/r0', 0, 2), ErrorCode.OP_INVALID);
    beginEdit(deck).apply([{ op: 'replaceText', runId: 's2-6/p0/r0', from: 1, to: 3, text: '-' }]);
    expect(deck.getRun('s2-6/p0/r0').text).toBe('a-b');
  });

  it('replaces across runs: first run keeps its formatting, emptied runs go, breaks and fields outside stay', () => {
    // "Up 12%" + " on $4.5m" + "\n" + "Next"
    const deck = open();
    const { out } = roundTrip(deck, [
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 3, end: 15, text: '20% on $5m' },
    ]);
    const runs = out.getParagraph('s1-4/p0').runs;
    expect(runs.map((r) => [r.kind, r.text])).toEqual([
      ['text', 'Up 20% on $5m'],
      ['break', '\n'],
      ['text', 'Next'],
    ]);
    expect(out.resolveRun('s1-4/p0/r0').bold.value).toBe(true);
    // partial second run keeps its remainder and formatting
    const d2 = open();
    const [c] = beginEdit(d2).apply([
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 4, end: 10, text: 'X' },
    ]);
    expect(c!.targets).toEqual(['s1-4/p0/r0', 's1-4/p0/r1', 's1-4/p0/r2', 's1-4/p0/r3']);
    expect(c!.summary).toBe('Slide 1 paragraph s1-4/p0: "2% on " → "X"');
    expect(d2.getParagraph('s1-4/p0').runs.map((r) => r.text)).toEqual([
      'Up 1X',
      '$4.5m',
      '\n',
      'Next',
    ]);
    expect(d2.resolveRun('s1-4/p0/r1').bold.value).toBe(false);
  });

  it('removes breaks and fields wholly inside the range; inserts at a boundary', () => {
    const deck = open();
    beginEdit(deck).apply([
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 14, end: 17, text: ' ' },
    ]);
    expect(deck.getParagraph('s1-4/p0').runs.map((r) => r.text)).toEqual([
      'Up 12%',
      ' on $4.5 ',
      'ext',
    ]);
    const d2 = open();
    beginEdit(d2).apply([
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 6, end: 6, text: '!' },
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 0, end: 0, text: '>' },
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 22, end: 22, text: '<' },
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 18, end: 18, text: '^' },
    ]);
    expect(d2.getParagraph('s1-4/p0').runs.map((r) => r.text)).toEqual([
      '>Up 12%!',
      ' on $4.5m',
      '\n',
      '^Next<',
    ]);
    // a range that starts on a field-only paragraph boundary uses the next text run
    const d3 = open(
      buildEditDeck({
        slide2: rect(
          6,
          0,
          0,
          1,
          1,
          '',
          `<a:p><a:fld id="{1}" type="slidenum"><a:t>2</a:t></a:fld>${run('ab')}</a:p>`,
        ),
      }),
    );
    beginEdit(d3).apply([
      { op: 'replaceInParagraph', paragraphId: 's2-6/p0', start: 1, end: 1, text: '-' },
    ]);
    expect(d3.getParagraph('s2-6/p0').runs.map((r) => r.text)).toEqual(['2', '-ab']);
  });

  it('refuses ranges that cut a field, hold no text run or do not fit', () => {
    const deck = open(
      buildEditDeck({
        slide2: rect(
          6,
          0,
          0,
          1,
          1,
          '',
          `<a:p>${run('ab')}<a:fld id="{1}" type="datetime1"><a:t>1/2/26</a:t></a:fld></a:p><a:p><a:br/></a:p>`,
        ),
      }),
    );
    const r = (paragraphId: string, start: number, end: number) => () =>
      beginEdit(deck).apply([{ op: 'replaceInParagraph', paragraphId, start, end, text: 'x' }]);
    expectCode(r('s2-6/p0', 1, 4), ErrorCode.OP_INVALID);
    expectCode(r('s2-6/p1', 0, 1), ErrorCode.OP_INVALID);
    expectCode(r('s2-6/p0', 0, 99), ErrorCode.OP_INVALID);
    expectCode(r('s2-6/p9', 0, 0), ErrorCode.OP_TARGET_NOT_FOUND);
  });
});

describe('setAltText', () => {
  it('sets and removes alt text', () => {
    const deck = open();
    const { out } = roundTrip(deck, [
      { op: 'setAltText', id: 's1-10', text: 'Sales chart & "trend"' },
      { op: 'setAltText', id: 's1-4', text: null },
    ]);
    expect(out.getShape('s1-10').altText).toBe('Sales chart & "trend"');
    const [c] = beginEdit(deck).apply([{ op: 'setAltText', id: 's1-10', text: null }]);
    expect(c!.summary).toBe('Slide 1 shape s1-10: alt text removed');
    expect(deck.getShape('s1-10').altText).toBeNull();
    const odd = open(buildEditDeck({ slide2: '<p:sp><p:spPr/></p:sp>' }));
    expectCode(
      () => beginEdit(odd).apply([{ op: 'setAltText', id: 's2-0', text: 'x' }]),
      ErrorCode.OP_INVALID,
    );
  });
});

describe('deleteShape', () => {
  it('removes a shape, its animation timing and connector links; prunes its media at write', () => {
    const deck = open();
    const edit = beginEdit(deck);
    const [a, b] = edit.apply([
      { op: 'deleteShape', id: 's1-5' },
      { op: 'deleteShape', id: 's1-10' },
    ]);
    expect(a!.notes).toEqual(['Slide animations removed: they targeted a removed shape']);
    expect(a!.after).toBe('');
    expect(a!.before).toContain('name="Box 5"');
    expect(a!.summary).toBe('Slide 1: removed shape s1-5 "Box 5"');
    expect(b!.notes).toEqual([]);
    const xml = xmlOf(deck, SLIDE1);
    expect(xml).not.toContain('<p:timing');
    expect(xml).not.toContain('<a:endCxn');
    expect(xml).toContain('<a:stCxn id="4" idx="3"/>');
    const bytes = edit.write();
    expect(verifyPackage(bytes).ok).toBe(true);
    const out = reopen(bytes);
    expect(out.pkg.hasPart('/ppt/media/image1.png')).toBe(false);
    expect(out.pkg.relationships(SLIDE1).map((r) => r.id)).toEqual(['rId1']);
    expect(out.slides[0]!.shapes.map((s) => s.id)).toEqual([
      's1-2',
      's1-4',
      's1-6',
      's1-7',
      's1-8',
    ]);
    // the session still holds the picture: undo restores everything
    edit.undo(b!.id);
    expect(xmlOf(deck, SLIDE1)).toContain('r:embed="rIdImg"');
    expect(reopen(edit.write()).pkg.hasPart('/ppt/media/image1.png')).toBe(true);
    edit.undoAll();
    expect(xmlOf(deck, SLIDE1)).toContain('<p:timing');
  });

  it('keeps media still used elsewhere; removes group children and alternate content wrappers', () => {
    const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
    const alt =
      `<mc:AlternateContent xmlns:mc="${MC}"><mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14">` +
      rect(12, 0, 0, 1, 1, '') +
      `</mc:Choice><mc:Fallback>${rect(12, 0, 0, 1, 1, '')}</mc:Fallback></mc:AlternateContent>`;
    const deck = open(buildEditDeck({ slide2: alt }));
    const before = snapshot(deck);
    const edit = beginEdit(deck);
    edit.apply([
      { op: 'deleteShape', id: 's2-12' },
      { op: 'deleteShape', id: 's1-9' },
    ]);
    expect(xmlOf(deck, SLIDE2)).not.toContain('AlternateContent');
    expect(deck.getShape('s1-8').children).toEqual([]);
    edit.undoAll();
    expect(snapshot(deck)).toEqual(before);
  });

  it('keeps a relationship that another shape still uses', () => {
    // a second picture uses the same image on slide 1
    const two = open(
      patchSlide1(buildEditDeck(), (x) =>
        x.replace('</p:spTree>', `${picture(11, 'rIdImg')}</p:spTree>`),
      ),
    );
    const edit = beginEdit(two);
    edit.apply([{ op: 'deleteShape', id: 's1-10' }]);
    const out = reopen(edit.write());
    expect(out.pkg.hasPart('/ppt/media/image1.png')).toBe(true);
  });
});

function patchSlide1(bytes: Uint8Array, f: (xml: string) => string): Uint8Array {
  const p = patch(bytes);
  return p.setText('ppt/slides/slide1.xml', f(p.text('ppt/slides/slide1.xml'))).bytes();
}

describe('setShapeBounds on groups', () => {
  const grp = (xfrm: string) =>
    '<p:grpSp><p:nvGrpSpPr><p:cNvPr id="70" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    `<p:grpSpPr>${xfrm}</p:grpSpPr>` +
    '<p:sp><p:nvSpPr><p:cNvPr id="71" name="In"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="100" y="100"/><a:ext cx="500" cy="500"/></a:xfrm></p:spPr></p:sp>' +
    '</p:grpSp>';
  const withGroup = (xfrm: string) =>
    open(patchSlide1(buildEditDeck(), (x) => x.replace('</p:spTree>', `${grp(xfrm)}</p:spTree>`)));

  it('moves a group through its grpSpPr transform', () => {
    const deck = withGroup(
      '<a:xfrm><a:off x="1000" y="1000"/><a:ext cx="500" cy="500"/><a:chOff x="100" y="100"/><a:chExt cx="500" cy="500"/></a:xfrm>',
    );
    const edit = beginEdit(deck);
    edit.apply([{ op: 'setShapeBounds', id: 's1-70', x: 2000 }]);
    const out = reopen(edit.write());
    expect(out.resolveShape('s1-70').bounds.value).toMatchObject({ x: 2000, y: 1000 });
    expect(out.resolveShape('s1-71').bounds.value).toMatchObject({ x: 2000, y: 1000 });
  });

  it('refuses a group without a position of its own with a typed error', () => {
    const deck = withGroup('');
    const e = expectCode(
      () => beginEdit(deck).apply([{ op: 'setShapeBounds', id: 's1-70', x: 2000 }]),
      'OP_INVALID',
    );
    expect(e.message).toMatch(/no known position/);
  });
});

describe('setFooterElements', () => {
  const twoLayouts = (o: Parameters<typeof buildEditDeck>[0] = {}) =>
    open(buildEditDeck({ layouts: [DEFAULT_LAYOUT, FOOTER_LAYOUT, TITLE_LAYOUT], ...o }));

  it('adds slide numbers from layout placeholders, footer text and dates; sets master flags', () => {
    const deck = twoLayouts({ slideLayouts: [1, 1] });
    const edit = beginEdit(deck);
    const cs = edit.apply([
      {
        op: 'setFooterElements',
        slides: [1, 2],
        slideNumber: true,
        footerText: 'ACME — confidential',
        date: true,
      },
    ]);
    expect(cs.map((c) => c.part)).toEqual([SLIDE1, SLIDE2, MASTER]);
    expect(cs[0]!.summary).toBe('Slide 1: added slide number, added footer, added date');
    expect(cs[0]!.notes).toEqual([]);
    expect(cs[2]!.after).toBe('<p:hf hdr="0"/>');
    const s2 = deck.slides[1]!.shapes;
    const nums = s2.filter((s) => s.placeholder?.type === 'sldNum');
    expect(nums).toHaveLength(1);
    expect(nums[0]!.placeholder).toMatchObject({ idx: 12, sz: 'quarter' });
    expect(nums[0]!.paragraphs[0]!.runs[0]).toMatchObject({
      kind: 'field',
      fieldType: 'slidenum',
      text: '2',
    });
    const ftr = s2.find((s) => s.placeholder?.type === 'ftr')!;
    expect(ftr.paragraphs[0]!.runs[0]!.text).toBe('ACME — confidential');
    const dt = s2.find((s) => s.placeholder?.type === 'dt')!;
    expect(dt.paragraphs[0]!.runs[0]).toMatchObject({
      fieldType: 'datetimeFigureOut',
      text: '12/3/2026',
    });
    // position comes from the layout (no xfrm on the slide)
    expect(deck.resolveShape(nums[0]!.id).bounds.source).toBe('master');
    expect(nums[0]!.id).toBe('s2-5');
    const bytes = edit.write();
    expect(verifyPackage(bytes).ok).toBe(true);
    const ids = reopen(bytes).slides[0]!.shapes.map((s) => s.nvId);
    expect(new Set(ids).size).toBe(ids.length);
    // the whole op undoes together
    const before = cs[1]!.id;
    expect(edit.undo(before).sort()).toEqual(cs.map((c) => c.id).sort());
  });

  it('falls back to the master position, then a default one, and reports it', () => {
    const deck = open();
    const [c] = beginEdit(deck).apply([
      { op: 'setFooterElements', slides: [1], slideNumber: true },
    ]);
    expect(c!.notes).toEqual([
      'Slide 1: the layout has no slide number placeholder; placed at the master position',
    ]);
    const sn = deck.slides[0]!.shapes.find((s) => s.placeholder?.type === 'sldNum')!;
    expect(deck.resolveShape(sn.id).bounds).toMatchObject({
      source: 'shape',
      value: { x: 8610600, y: 6356350, cx: 2743200, cy: 365125 },
    });
    const bare = open(
      buildEditDeck({
        layouts: [DEFAULT_LAYOUT],
      }),
    );
    // strip the master's footer placeholders
    const mdoc = bare.pkg.getXml(MASTER);
    const tree = mdoc.root.children.find((x) => x.type === 'element') as {
      children: Array<{ type: string; children?: unknown[] }>;
    };
    const spTree = tree.children.find(
      (x) => x.type === 'element' && (x as { name?: string }).name === 'p:spTree',
    ) as { children: unknown[] };
    spTree.children = spTree.children.slice(0, 4); // nvGrpSpPr, grpSpPr, title, body
    bare.invalidate();
    const [d] = beginEdit(bare).apply([
      { op: 'setFooterElements', slides: [2], date: true, footerText: 'f' },
    ]);
    expect(d!.notes).toEqual([
      'Slide 2: neither layout nor master has a footer placeholder; placed at a default position',
      'Slide 2: neither layout nor master has a date placeholder; placed at a default position',
    ]);
    const dt = bare.slides[1]!.shapes.find((s) => s.placeholder?.type === 'dt')!;
    expect(dt.paragraphs[0]!.runs[0]).toMatchObject({ fieldType: 'datetime1', text: '' });
    expect(bare.resolveShape(dt.id).bounds.value!.y).toBe(Math.round(0.92685 * 6858000));
  });

  it('skips title slides when asked, removes elements and updates existing footer text', () => {
    const deck = twoLayouts({
      slideLayouts: [2, 1],
      slide2: slideNumberPh(20, 2) + footerPh(21, 'Old'),
    });
    const edit = beginEdit(deck);
    const cs = edit.apply([
      {
        op: 'setFooterElements',
        slides: [1, 2],
        slideNumber: true,
        footerText: 'New',
        skipTitleSlides: true,
      },
    ]);
    expect(cs.map((c) => c.part)).toEqual([SLIDE2, MASTER]);
    expect(cs[0]!.summary).toBe('Slide 2: footer text set');
    const ftr = deck.slides[1]!.shapes.find((s) => s.placeholder?.type === 'ftr')!;
    expect(ftr.paragraphs.map((p) => p.runs.map((r) => r.text))).toEqual([['New']]);
    expect(deck.resolveRun(`${ftr.id}/p0/r0`).size.value).toBe(10);
    expect(deck.resolveParagraph(`${ftr.id}/p0`).alignment.value).toBe('ctr');
    // same text again: nothing to do
    expect(edit.apply([{ op: 'setFooterElements', slides: [2], footerText: 'New' }])).toEqual([]);
    const rm = edit.apply([
      { op: 'setFooterElements', slides: [1, 2], slideNumber: false, footerText: null },
    ]);
    expect(rm[0]!.summary).toBe('Slide 2: removed slide number, removed footer');
    expect(rm[0]!.targets).toEqual(['s2-20', 's2-21']);
    expect(rm[1]!.after).toBe('<p:hf hdr="0" dt="0" sldNum="0" ftr="0"/>');
    expect(deck.slides[1]!.shapes.some((s) => s.placeholder?.type === 'sldNum')).toBe(false);
    expect(verifyPackage(edit.write()).ok).toBe(true);
  });

  it('adds to title slides without the option and keeps an existing p:hf in schema order', () => {
    const deck = twoLayouts({ slideLayouts: [2, 0] });
    const edit = beginEdit(deck);
    edit.apply([{ op: 'setFooterElements', slides: [1], slideNumber: true }]);
    expect(xmlOf(deck, MASTER)).toMatch(
      /<\/p:sldLayoutIdLst><p:hf hdr="0" ftr="0" dt="0"\/><p:txStyles>/,
    );
    edit.apply([{ op: 'setFooterElements', slides: [1], date: true }]);
    expect(xmlOf(deck, MASTER)).toContain('<p:hf hdr="0" ftr="0"/>');
    // removing what no slide has creates no p:hf
    const d2 = open();
    expect(d2.slides[0]!.shapes.some((s) => s.placeholder?.type === 'dt')).toBe(false);
    expect(beginEdit(d2).apply([{ op: 'setFooterElements', slides: [1], date: false }])).toEqual(
      [],
    );
  });

  it('places new placeholders before the shape tree extension list', () => {
    const deck = open(
      patchSlide1(buildEditDeck(), (x) =>
        x.replace('</p:spTree>', '<p:extLst><p:ext uri="{X}"/></p:extLst></p:spTree>'),
      ),
    );
    beginEdit(deck).apply([{ op: 'setFooterElements', slides: [1], footerText: 'f' }]);
    expect(xmlOf(deck, SLIDE1)).toMatch(
      /<\/p:sp><p:extLst><p:ext uri="\{X\}"\/><\/p:extLst><\/p:spTree>/,
    );
  });
});

describe('session with multi-change operations', () => {
  it('undoes later related changes and whole operations together', () => {
    const deck = open();
    const before = snapshot(deck);
    const edit = beginEdit(deck);
    const [a] = edit.apply([{ op: 'setShapeBounds', id: 's1-4', x: 0 }]);
    const [b] = edit.apply([
      { op: 'replaceText', runId: 's1-4/p0/r0', from: 0, to: 2, text: 'Down' },
    ]);
    const [c] = edit.apply([
      { op: 'setColour', target: { kind: 'shapeFill', id: 's1-5' }, colour: { srgb: '000000' } },
    ]);
    // the xfrm and the run text are unrelated elements: undo touches only the bounds change
    expect(edit.undo(a!.id)).toEqual([a!.id]);
    expect(edit.changes().map((x) => x.id)).toEqual([b!.id, c!.id]);
    // a later change inside an earlier one's element goes with it
    const [d] = edit.apply([
      { op: 'setFontSize', target: { kind: 'run', id: 's1-4/p0/r0' }, size: 9 },
    ]);
    const [e] = edit.apply([
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's1-4/p0/r0' },
        colour: { srgb: '000000' },
      },
    ]);
    expect(edit.undo(d!.id)).toEqual([e!.id, d!.id]);
    edit.undoAll();
    expect(snapshot(deck)).toEqual(before);
  });

  it('rolls back a failing call with new operations', () => {
    const deck = open();
    const before = snapshot(deck);
    expectCode(
      () =>
        beginEdit(deck).apply([
          { op: 'deleteShape', id: 's1-5' },
          { op: 'setFooterElements', slides: [1, 2], slideNumber: true },
          { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 0, end: 1, text: 'x' },
          { op: 'setShapeBounds', id: 's1-404', x: 1 },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
    expect(snapshot(deck)).toEqual(before);
  });

  it('reports a broken undo when the deck was changed outside the session', () => {
    const deck = open();
    const edit = beginEdit(deck);
    const [c] = edit.apply([{ op: 'deleteShape', id: 's1-5' }]);
    // put the removed element back behind the session's back
    const spTree = (
      deck.pkg.getXml(SLIDE1).root.children.find((x) => x.type === 'element') as {
        children: Array<{ type: string; name?: string; children: unknown[] }>;
      }
    ).children.find((x) => x.name === 'p:spTree')!;
    spTree.children = [];
    expectCode(() => edit.undo(c!.id), ErrorCode.EDIT_UNDO_FAILED);
  });

  it('builds the text body for a footer without one', () => {
    const noBody =
      '<p:sp><p:nvSpPr><p:cNvPr id="20" name="F"/><p:cNvSpPr/><p:nvPr><p:ph type="ftr" idx="11"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>';
    const deck = open(buildEditDeck({ slide2: noBody }));
    beginEdit(deck).apply([{ op: 'setFooterElements', slides: [2], footerText: 'x' }]);
    expect(deck.getShape('s2-20').paragraphs[0]!.runs[0]!.text).toBe('x');
  });
});

describe('namespace prefixes', () => {
  const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const withPrefix = (prefix: string, decl: string): Uint8Array =>
    patchSlide1(buildEditDeck(), (x) =>
      x.replace(`xmlns:a="${A}"`, decl).replace(/<(\/?)a:/g, `<$1${prefix}`),
    );

  it('writes DrawingML elements with the prefix the part uses', () => {
    const deck = open(withPrefix('dml:', `xmlns:dml="${A}"`));
    const { out } = roundTrip(deck, [
      { op: 'setColour', target: { kind: 'shapeFill', id: 's1-5' }, colour: { srgb: '123456' } },
      { op: 'setColour', target: { kind: 'shapeLine', id: 's1-9' }, colour: { srgb: '654321' } },
      { op: 'setShapeBounds', id: 's1-2', y: 5 },
      { op: 'setFooterElements', slides: [1], slideNumber: true },
    ]);
    const xml = xmlOf(out, SLIDE1);
    expect(xml).toContain('<dml:solidFill><dml:srgbClr val="123456"/></dml:solidFill>');
    expect(xml).toContain(
      '<dml:ln><dml:solidFill><dml:srgbClr val="654321"/></dml:solidFill></dml:ln>',
    );
    expect(xml).toContain('<dml:xfrm><dml:off x="838200" y="5"/>');
    expect(xml).not.toMatch(/<a:/);
    expect(out.resolveShape('s1-5').fill.value).toMatchObject({ colour: { rgb: '123456' } });
  });

  it('uses a default-namespace declaration and refuses parts without DrawingML', () => {
    const deck = open(
      patchSlide1(buildEditDeck(), (x) =>
        x.replace(
          '<p:sp><p:nvSpPr><p:cNvPr id="5" name="Box 5"/>',
          `<p:sp xmlns="${A}"><p:nvSpPr><p:cNvPr id="5" name="Box 5"/>`,
        ),
      ),
    );
    beginEdit(deck).apply([
      { op: 'setColour', target: { kind: 'shapeFill', id: 's1-5' }, colour: { srgb: '123456' } },
    ]);
    expect(xmlOf(deck, SLIDE1)).toContain('</a:prstGeom><a:solidFill>');
    const bare = open(
      patchSlide1(buildEditDeck(), (x) =>
        x.replace(
          '</p:spTree>',
          '<p:sp><p:nvSpPr><p:cNvPr id="50" name="N" xmlns:a="urn:other"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr xmlns:a="urn:other"/></p:sp></p:spTree>',
        ),
      ),
    );
    const dflt = open(withPrefix('', `xmlns="${A}"`));
    beginEdit(dflt).apply([
      { op: 'setColour', target: { kind: 'shapeFill', id: 's1-5' }, colour: { srgb: '123456' } },
    ]);
    expect(xmlOf(dflt, SLIDE1)).toContain(
      '</prstGeom><solidFill><srgbClr val="123456"/></solidFill>',
    );
    expectCode(
      () =>
        beginEdit(bare).apply([
          {
            op: 'setColour',
            target: { kind: 'shapeFill', id: 's1-50' },
            colour: { srgb: '123456' },
          },
        ]),
      ErrorCode.OP_INVALID,
    );
  });
});
