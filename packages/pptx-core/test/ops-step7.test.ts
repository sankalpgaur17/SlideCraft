import { patch } from './helpers/opc-patch.js';
import { describe, expect, it } from 'vitest';
import {
  aspectChange,
  beginEdit,
  cropForAspect,
  ErrorCode,
  FULL_EXTENT,
  loadDeck,
  mergeTextBoxesProblem,
  openPackage,
  PptxError,
  resizedBounds,
  validateOperation,
  verifyEdit,
  verifyPackage,
} from '../src/index.js';
import type { Deck, EditExpectations, Operation } from '../src/index.js';
import { serializeXml } from '../src/xml/serialize.js';
import { buildDeck, DEFAULT_LAYOUT, DEFAULT_MASTER, sp, txBody } from './helpers/deck-builder.js';
import { slideXml } from './helpers/shape-deck.js';
import { timing } from './helpers/structure-decks.js';

const SLIDE1 = '/ppt/slides/slide1.xml';
const MASTER = '/ppt/slideMasters/slideMaster1.xml';
const LAYOUT = '/ppt/slideLayouts/slideLayout1.xml';
const PRES = '/ppt/presentation.xml';

const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));
const xmlOf = (deck: Deck, part: string): string => serializeXml(deck.pkg.getXml(part));

function snapshot(deck: Deck): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of deck.pkg.listParts())
    if (p.endsWith('.xml')) out.set(p, serializeXml(deck.pkg.getXml(p)));
  return out;
}

function expectCode(fn: () => unknown, code: string, message?: RegExp): void {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PptxError);
    expect((e as PptxError).code).toBe(code);
    if (message) expect((e as PptxError).message).toMatch(message);
    return;
  }
  throw new Error('expected a PptxError');
}

/** Applies ops, checks the output opens cleanly, undoes all and compares the XML. */
function roundTrip(bytes: Uint8Array, ops: Operation[]) {
  const deck = reopen(bytes);
  const before = snapshot(deck);
  const edit = beginEdit(deck);
  const records = edit.apply(ops);
  const out = edit.write();
  expect(verifyPackage(out).problems).toEqual([]);
  edit.undoAll();
  expect(snapshot(deck)).toEqual(before);
  return { out, records, deck: reopen(out) };
}

const slidesOnly = (part: string) => /\/ppt\/slides\/slide\d+\.xml$/.test(part);

const run = (
  t: string,
  rPr = '<a:rPr lang="en-US" sz="2000"><a:latin typeface="Arial"/></a:rPr>',
) => `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;
const textBox = (
  id: number,
  y: number,
  text: string,
  o: { x?: number; rPr?: string; rot?: number; bodyPr?: string } = {},
) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr><a:xfrm${o.rot ? ` rot="${o.rot}"` : ''}><a:off x="${o.x ?? 500000}" y="${y}"/><a:ext cx="4000000" cy="400000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
  `<p:txBody><a:bodyPr${o.bodyPr ?? ' wrap="square"'}/><a:lstStyle/><a:p><a:pPr algn="l"/>${run(text, o.rPr)}</a:p></p:txBody></p:sp>`;

const PRES_43 = (sldIdLst: string): string =>
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
  '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>' +
  sldIdLst +
  '<p:sldSz cx="9144000" cy="6858000" type="screen4x3"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>';

/** Master with a full-width bar, a small logo box and a picture; layout title has its own xfrm. */
const MASTER_43 = DEFAULT_MASTER.replace(
  '</p:spTree>',
  '<p:sp><p:nvSpPr><p:cNvPr id="20" name="Bar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="6400000"/><a:ext cx="9144000" cy="100000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="21" name="Logo"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="8000000" y="100000"/><a:ext cx="900000" cy="300000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>' +
    '<p:pic><p:nvPicPr><p:cNvPr id="22" name="Wide picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill/><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="500000"/></a:xfrm></p:spPr></p:pic>' +
    '<p:grpSp><p:nvGrpSpPr><p:cNvPr id="23" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="10"/><a:chOff x="0" y="0"/><a:chExt cx="9144000" cy="10"/></a:xfrm></p:grpSpPr></p:grpSp>' +
    '</p:spTree>',
);
const LAYOUT_43 = DEFAULT_LAYOUT.replace(
  '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/>',
  '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="274638"/><a:ext cx="8229600" cy="1143000"/></a:xfrm></p:spPr>',
);

const deck43 = (body = textBox(4, 2000000, 'Hello')): Uint8Array =>
  buildDeck({
    master: MASTER_43,
    layouts: [LAYOUT_43],
    presentation: PRES_43,
    slides: [{ xml: slideXml(body) }],
  });

describe('validateOperation (step 7 operations)', () => {
  const bad = (op: unknown): string[] => {
    const r = validateOperation(op);
    return r.ok ? [] : r.errors.map((e) => `${e.path}: ${e.message}`);
  };

  it('accepts well-formed operations', () => {
    for (const op of [
      { op: 'setSlideSize', cx: 12192000, cy: 6858000 },
      { op: 'setPlaceholder', id: 's1-4', type: 'title' },
      { op: 'mergeTextBoxes', ids: ['s1-4', 's1-5'] },
      { op: 'setLang', runId: 's1-4/p0/r0', lang: 'hi-IN' },
      { op: 'setRunStyle', runId: 's1-4/p0/r0', bold: true },
      { op: 'setTableHeader', id: 's1-4', firstRow: false },
    ])
      expect(bad(op)).toEqual([]);
  });

  it('rejects bad fields with paths', () => {
    expect(bad({ op: 'setSlideSize', cx: 100, cy: 6858000 })).toEqual([
      'cx: must be an integer 914400 to 51206400',
    ]);
    expect(bad({ op: 'setPlaceholder', id: 's1-4', type: 'pic' })[0]).toMatch(
      /^type: must be one of/,
    );
    expect(bad({ op: 'mergeTextBoxes', ids: ['a'] })[0]).toMatch(/2 to 200 shape ids/);
    expect(bad({ op: 'mergeTextBoxes', ids: ['a', 'a'] })).toEqual([
      'ids: must not repeat a shape id',
    ]);
    expect(bad({ op: 'mergeTextBoxes', ids: ['a', ''] })).toEqual([
      'ids[1]: must be a non-empty string',
    ]);
    expect(bad({ op: 'setLang', runId: 'x', lang: 'english please' })).toEqual([
      'lang: must be a language tag such as en-US',
    ]);
    expect(bad({ op: 'setRunStyle', runId: 'x' })).toEqual([
      ': must set at least one of bold, italic',
    ]);
    expect(bad({ op: 'setTableHeader', id: 'x', firstRow: 1 })).toEqual([
      'firstRow: must be true or false',
    ]);
  });
});

describe('resizedBounds', () => {
  const from = { cx: 9144000, cy: 6858000 };
  const to = { cx: 12192000, cy: 6858000 };
  it('stretches placeholders, stretches full-width bars along that axis, re-centres the rest', () => {
    const b = { x: 1000000, y: 1000000, cx: 2000000, cy: 1000000 };
    expect(resizedBounds(b, from, to, { scale: true, stretchable: false })).toEqual({
      x: 1333333,
      y: 1000000,
      cx: 2666667,
      cy: 1000000,
    });
    expect(resizedBounds(b, from, to, { scale: false, stretchable: true })).toEqual({
      ...b,
      x: 2524000,
    });
    const bar = { x: 0, y: 0, cx: Math.ceil(9144000 * FULL_EXTENT), cy: 6858000 };
    expect(resizedBounds(bar, from, to, { scale: false, stretchable: true }).cx).toBe(
      Math.round((bar.cx * 4) / 3),
    );
    // a picture as wide never stretches
    expect(resizedBounds(bar, from, to, { scale: false, stretchable: false }).cx).toBe(bar.cx);
  });
});

describe('setSlideSize', () => {
  it('changes the slide size and fits masters and layouts; undo restores them', () => {
    const { out, records } = roundTrip(deck43(), [
      { op: 'setSlideSize', cx: 12192000, cy: 6858000 },
    ]);
    expect(records.map((r) => r.part)).toEqual([PRES, MASTER, LAYOUT]);
    expect(records[0]!.summary).toBe('Slide size 10 × 7.5 in → 13.33 × 7.5 in');
    const deck = reopen(out);
    expect(deck.slideSize).toEqual({ cx: 12192000, cy: 6858000 });
    expect(xmlOf(deck, PRES)).toContain('<p:sldSz cx="12192000" cy="6858000"/>');
    const master = xmlOf(deck, MASTER);
    // title placeholder 838200 → ×4/3
    expect(master).toContain('<a:off x="1117600" y="365125"/><a:ext cx="14020800" cy="1325563"/>');
    expect(master).toContain('<a:off x="0" y="6400000"/><a:ext cx="12192000" cy="100000"/>'); // bar
    expect(master).toContain('<a:off x="11048000" y="100000"/><a:ext cx="900000" cy="300000"/>'); // logo keeps its distance from the right edge
    expect(master).toContain('<a:off x="1524000" y="0"/><a:ext cx="9144000" cy="500000"/>'); // picture
    expect(master).toContain(
      '<a:off x="1524000" y="0"/><a:ext cx="9144000" cy="10"/><a:chOff x="0" y="0"/>',
    ); // group shifted only
    expect(xmlOf(deck, LAYOUT)).toContain('<a:off x="609600" y="274638"/><a:ext cx="10972800"');
    // the inherited title on a slide follows the layout
  });

  it('writes the preset type, and verifies only with the expected size', () => {
    const input = deck43();
    const deck = reopen(input);
    const edit = beginEdit(deck);
    edit.apply([{ op: 'setSlideSize', cx: 9144000, cy: 5143500 }]);
    const out = edit.write();
    expect(xmlOf(reopen(out), PRES)).toContain('type="screen16x9"');
    const allowed: EditExpectations = { allowedParts: () => true };
    const strict = verifyEdit(input, out, allowed);
    expect(strict.differences.map((d) => d.detail)).toContain(
      'slide size 9144000×6858000 → 9144000×5143500',
    );
    // the slide's own text box moved nowhere; the size is now expected
    const ok = verifyEdit(input, out, {
      ...allowed,
      expectedSlideSize: { cx: 9144000, cy: 5143500 },
    });
    expect(ok.differences).toEqual([]);
  });

  it('verifies that no master picture or shape ends past the new slide edge unless it did before', () => {
    const input = deck43();
    const edit = beginEdit(reopen(input));
    edit.apply([{ op: 'setSlideSize', cx: 12192000, cy: 6858000 }]);
    const out = edit.write();
    const expectations: EditExpectations = {
      allowedParts: () => true,
      expectedSlideSize: { cx: 12192000, cy: 6858000 },
    };
    expect(verifyEdit(input, out, expectations).differences).toEqual([]);
    const bad = patch(out)
      .replace(
        MASTER.slice(1),
        '<a:off x="11048000" y="100000"/>',
        '<a:off x="11800000" y="100000"/>',
      )
      .bytes();
    expect(verifyEdit(input, bad, expectations).differences.map((d) => d.detail)).toEqual([
      'Logo now reaches past the edge of the new slide',
    ]);
  });

  it('refuses a presentation without a slide size', () => {
    const bytes = deck43();
    const deck = reopen(bytes);
    const v = deck.pkg.getXml(PRES);
    v.root.children = v.root.children.filter(
      (c) => !(c.type === 'element' && c.name === 'p:sldSz'),
    );
    expectCode(
      () => beginEdit(deck).apply([{ op: 'setSlideSize', cx: 12192000, cy: 6858000 }]),
      ErrorCode.OP_INVALID,
      /no slide size/,
    );
  });
});

describe('picture fills and backgrounds when the slide size changes', () => {
  const BLIP = (extra = '<a:stretch><a:fillRect/></a:stretch>') =>
    `<a:blipFill><a:blip r:embed="rIdX"/>${extra}</a:blipFill>`;
  const banner = (id: number, fill: string) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Banner"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="2000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill}</p:spPr></p:sp>`;
  const bg = (fill: string) => `<p:bg><p:bgPr>${fill}<a:effectLst/></p:bgPr></p:bg>`;
  const withBg = (xml: string, fill: string) =>
    xml.replace(/<p:cSld([^>]*)>/, `<p:cSld$1>${bg(fill)}`);

  it('cropForAspect cuts evenly on top of an existing crop', () => {
    const none = { l: 0, t: 0, r: 0, b: 0 };
    expect(cropForAspect(none, 4 / 3)).toEqual({ l: 0, t: 12500, r: 0, b: 12500 });
    expect(cropForAspect(none, 3 / 4)).toEqual({ l: 12500, t: 0, r: 12500, b: 0 });
    expect(cropForAspect({ ...none, t: 10000 }, 2)).toEqual({ l: 0, t: 32500, r: 0, b: 22500 });
    expect(cropForAspect(none, 1)).toEqual(none);
    expect(aspectChange({ x: 0, y: 0, cx: 4, cy: 3 }, { x: 0, y: 0, cx: 16, cy: 9 })).toBeCloseTo(
      4 / 3,
    );
  });

  it('crops stretched picture fills of master shapes and every background; tiles stay', () => {
    const master = withBg(
      MASTER_43.replace(
        '</p:spTree>',
        `${banner(30, BLIP())}${banner(31, BLIP('<a:tile/>'))}</p:spTree>`,
      ),
      BLIP(),
    );
    const layout = withBg(LAYOUT_43, BLIP('<a:srcRect l="1000"/><a:stretch/>'));
    const bytes = buildDeck({
      master,
      layouts: [layout],
      presentation: PRES_43,
      slides: [{ xml: withBg(slideXml(textBox(4, 2000000, 'Hello')), BLIP('<a:tile/>')) }],
    });
    const { out, records } = roundTrip(bytes, [{ op: 'setSlideSize', cx: 12192000, cy: 6858000 }]);
    expect(records.map((r) => r.summary)).toEqual([
      'Slide size 10 × 7.5 in → 13.33 × 7.5 in',
      `${MASTER}: 11 shapes fitted to the new slide size, 2 picture fills cropped`,
      `${LAYOUT}: 1 shape fitted to the new slide size, 1 picture fill cropped`,
    ]);
    const m = xmlOf(reopen(out), MASTER);
    // the banner stretched to 16:9 width; its picture loses 12.5 % at top and bottom
    expect(m).toContain('<a:blip r:embed="rIdX"/><a:srcRect t="12500" b="12500"/><a:stretch>');
    expect(m.match(/srcRect/g)).toHaveLength(2); // banner + background, not the tile
    expect(xmlOf(reopen(out), LAYOUT)).toContain('<a:srcRect l="1000" t="12500" b="12500"/>');
    // the slide's own tiled background is left as it is
    expect(xmlOf(reopen(out), SLIDE1)).not.toContain('srcRect');
  });

  it('crops a slide background picture; verified with the expected crop', () => {
    const input = buildDeck({
      master: MASTER_43,
      layouts: [LAYOUT_43],
      presentation: PRES_43,
      slides: [{ xml: withBg(slideXml(textBox(4, 2000000, 'Hello')), BLIP()) }],
    });
    const { out, records } = roundTrip(input, [{ op: 'setSlideSize', cx: 12192000, cy: 6858000 }]);
    expect(records.at(-1)!.summary).toBe(
      'Slide 1: background picture cropped to the new slide shape',
    );
    expect(reopen(out).resolveBackground(1).value).toMatchObject({
      type: 'picture',
      crop: { t: 12500, b: 12500 },
    });
    const base: EditExpectations = {
      allowedParts: () => true,
      expectedSlideSize: { cx: 12192000, cy: 6858000 },
    };
    expect(verifyEdit(input, out, base).differences.map((d) => d.kind)).toEqual(['background']);
    expect(
      verifyEdit(input, out, {
        ...base,
        expectedBackgroundCrops: new Map([[1, { l: 0, t: 12500, r: 0, b: 12500 }]]),
      }).differences,
    ).toEqual([]);
  });

  it('setPictureFit moves and crops a shape filled with a picture; verified', () => {
    const input = deck43(banner(5, BLIP()));
    const { out, records } = roundTrip(input, [
      {
        op: 'setPictureFit',
        id: 's1-5',
        bounds: { x: 0, y: 0, cx: 12192000, cy: 2000000 },
        srcRect: { l: 0, t: 12500, r: 0, b: 12500 },
      },
    ]);
    expect(records[0]!.summary).toMatch(/^Slide 1 shape s1-5: .*; crop l=0 t=12500 r=0 b=12500$/);
    expect(reopen(out).pictureInfo('s1-5')).toMatchObject({
      srcRect: { l: 0, t: 12500, r: 0, b: 12500 },
      mode: 'stretch',
    });
    const want: EditExpectations = {
      allowedParts: slidesOnly,
      expectedBounds: new Map([['s1-5', { cx: 12192000 }]]),
    };
    expect(verifyEdit(input, out, want).differences.map((d) => d.detail)).toEqual([
      'crop {"l":0,"t":0,"r":0,"b":0} → {"l":0,"t":12500,"r":0,"b":12500}',
    ]);
    expect(
      verifyEdit(input, out, {
        ...want,
        expectedCrops: new Map([['s1-5', { l: 0, t: 12500, r: 0, b: 12500 }]]),
      }).ok,
    ).toBe(true);
    // a shape without a picture fill is refused
    expectCode(
      () =>
        beginEdit(reopen(deck43())).apply([
          { op: 'setPictureFit', id: 's1-4', bounds: { x: 0, y: 0, cx: 1, cy: 1 } },
        ]),
      ErrorCode.OP_INVALID,
      /not a picture or a shape filled with one/,
    );
  });
});

const titled = (body: string, layout = DEFAULT_LAYOUT) =>
  buildDeck({ layouts: [layout], slides: [{ xml: slideXml(body) }] });

describe('setPlaceholder', () => {
  it('promotes a text box to the title placeholder, keeping its box settings', () => {
    const input = titled(textBox(4, 300000, 'Quarterly results'));
    const { out, records } = roundTrip(input, [
      { op: 'setPlaceholder', id: 's1-4', type: 'title' },
    ]);
    expect(records[0]!.summary).toBe(
      'Slide 1 shape s1-4 "TextBox 4": now the slide\'s title placeholder',
    );
    const deck = reopen(out);
    expect(deck.getShape('s1-4').placeholder?.type).toBe('title');
    const xml = xmlOf(deck, SLIDE1);
    expect(xml).toContain('<p:nvPr><p:ph type="title"/></p:nvPr>');
    expect(xml).toContain('<p:cNvSpPr/>');
    expect(xml).toContain(
      '<a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="t" anchorCtr="0" vert="horz" rtlCol="0"><a:noAutofit/></a:bodyPr>',
    );
    // explicit run formatting: the look does not change
    const ok = verifyEdit(input, out, {
      allowedParts: slidesOnly,
      expectedPlaceholders: new Map([['s1-4', 'title']]),
    });
    expect(ok.differences).toEqual([]);
    const strict = verifyEdit(input, out, { allowedParts: slidesOnly });
    expect(strict.differences.map((d) => d.detail)).toEqual(['placeholder null → "title:null"']);
  });

  it('pins character spacing, kerning and the size of empty paragraphs', () => {
    const layout = DEFAULT_LAYOUT.replace(
      '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>',
      '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle><a:lvl1pPr><a:defRPr spc="-100" kern="0"/></a:lvl1pPr></a:lstStyle>',
    );
    const input = titled(
      textBox(4, 300000, 'Quarterly results').replace(
        '</a:p></p:txBody>',
        '</a:p><a:p></a:p><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody>',
      ),
      layout,
    );
    const before = reopen(input);
    const look = (d: Deck) => [
      d.resolveRun('s1-4/p0/r0').charSpacing.value,
      d.resolveRun('s1-4/p0/r0').kern.value,
      d.endParagraphSize('s1-4/p1').value,
      d.endParagraphSize('s1-4/p2').value,
    ];
    expect(look(before)).toEqual([0, 12, 18, 18]);
    const { deck } = roundTrip(input, [{ op: 'setPlaceholder', id: 's1-4', type: 'title' }]);
    expect(look(deck)).toEqual([0, 12, 18, 18]);
    expect(xmlOf(deck, SLIDE1)).toContain('<a:p><a:pPr');
    expect(xmlOf(deck, SLIDE1)).toContain('<a:endParaRPr sz="1800"/></a:p>');
  });

  it('copies the layout idx, keeps an autofit setting and inserts after a text warp', () => {
    const input = titled(
      textBox(4, 3000000, 'Body', {
        bodyPr: '><a:prstTxWarp prst="textNoShape"><a:avLst/></a:prstTxWarp></a:bodyPr',
      }).replace('</a:bodyPr/>', '</a:bodyPr>') +
        textBox(5, 300000, 'T', { bodyPr: '><a:normAutofit/></a:bodyPr' }).replace(
          '</a:bodyPr/>',
          '</a:bodyPr>',
        ),
      DEFAULT_LAYOUT.replace('<p:ph idx="1"/>', '<p:ph type="body" idx="1"/>'),
    );
    const { deck } = roundTrip(input, [
      { op: 'setPlaceholder', id: 's1-4', type: 'body' },
      { op: 'setPlaceholder', id: 's1-5', type: 'title' },
    ]);
    const xml = xmlOf(deck, SLIDE1);
    expect(xml).toContain('<p:ph type="body" idx="1"/>');
    expect(xml).toContain('</a:prstTxWarp><a:noAutofit/>');
    expect(xml.match(/Autofit/g)).toHaveLength(2); // the normAutofit box got no second one
  });

  it('refuses shapes it cannot promote', () => {
    const body =
      textBox(4, 300000, 'A') +
      sp({ id: 5, name: 'Title', ph: { type: 'title' }, inner: txBody('<a:p/>') }) +
      '<p:pic><p:nvPicPr><p:cNvPr id="6" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill/><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="10" cy="10"/></a:xfrm></p:spPr></p:pic>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="7" name="No text"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="10" cy="10"/></a:xfrm></p:spPr></p:sp>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="8" name="No xfrm"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/>' +
      txBody('<a:p/>') +
      '</p:sp>' +
      `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="9" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${textBox(10, 0, 'In group')}</p:grpSp>`;
    const deck = reopen(titled(body));
    const tryOp = (id: string, type = 'title', re?: RegExp) =>
      expectCode(
        () => beginEdit(deck).apply([{ op: 'setPlaceholder', id, type }]),
        ErrorCode.OP_INVALID,
        re,
      );
    tryOp('s1-4', 'title', /already has a title placeholder/);
    tryOp('s1-4', 'subTitle', /has no subTitle placeholder/);
    tryOp('s1-5', 'title', /already a placeholder/);
    tryOp('s1-6', 'title', /is a picture/);
    tryOp('s1-7', 'title', /no text body/);
    tryOp('s1-8', 'body', /no position of its own/);
    tryOp('s1-10', 'title', /inside a group/);
    expectCode(
      () => beginEdit(deck).apply([{ op: 'setPlaceholder', id: 's1-99', type: 'title' }]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
  });
});

describe('mergeTextBoxes', () => {
  const lines = (extra = '') =>
    titled(
      textBox(4, 1000000, 'First line') +
        textBox(5, 1400000, 'Second line', { x: 500010 }) +
        `<p:sp><p:nvSpPr><p:cNvPr id="6" name="TextBox 6"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="500000" y="1800000"/><a:ext cx="5000000" cy="400000"/></a:xfrm></p:spPr>` +
        `<p:txBody><a:bodyPr/><a:lstStyle/><a:p>${run('Third <a:br/>')}</a:p><a:p>${run('Fourth')}</a:p></p:txBody></p:sp>`.replace(
          '<a:t>Third <a:br/></a:t>',
          '<a:t>Third</a:t></a:r><a:br><a:rPr lang="en-US"/></a:br><a:r><a:rPr lang="en-US" sz="2000"><a:latin typeface="Arial"/></a:rPr><a:t>line</a:t>',
        ) +
        extra,
    );

  it('appends paragraphs in order, removes the other boxes and takes the union of their bounds', () => {
    const input = lines();
    const { out, records } = roundTrip(input, [
      { op: 'mergeTextBoxes', ids: ['s1-4', 's1-5', 's1-6'] },
    ]);
    expect(records[0]!.summary).toBe('Slide 1: text boxes s1-5, s1-6 merged into s1-4');
    expect(records[0]!.targets).toEqual(['s1-4', 's1-5', 's1-6']);
    const deck = reopen(out);
    expect(deck.slides[0]!.shapes.map((s) => s.id)).toEqual(['s1-4']);
    const s = deck.getShape('s1-4');
    expect(s.paragraphs.map((p) => p.runs.map((r) => r.text).join(''))).toEqual([
      'First line',
      'Second line',
      'Third\nline',
      'Fourth',
    ]);
    expect(deck.resolveShape('s1-4').bounds.value).toEqual({
      x: 500000,
      y: 1000000,
      cx: 5000000,
      cy: 1200000,
    });
    const expect0: EditExpectations = {
      allowedParts: slidesOnly,
      expectedMerges: new Map([['s1-4', ['s1-5', 's1-6']]]),
      expectedBounds: new Map([['s1-4', { cy: 1200000, cx: 5000000 }]]),
    };
    expect(verifyEdit(input, out, expect0).differences).toEqual([]);
    // without the merge expectation the paragraphs and the removed boxes are reported
    const kinds = verifyEdit(input, out, { allowedParts: slidesOnly }).differences.map(
      (d) => d.kind,
    );
    expect(kinds).toContain('shapes');
  });

  it('reports merged text whose formatting changed', () => {
    const input = lines();
    const deck = reopen(input);
    const edit = beginEdit(deck);
    edit.apply([
      { op: 'mergeTextBoxes', ids: ['s1-4', 's1-5'] },
      { op: 'setRunStyle', runId: 's1-4/p1/r0', bold: true },
    ]);
    const out = edit.write();
    const r = verifyEdit(input, out, {
      allowedParts: slidesOnly,
      expectedMerges: new Map([['s1-4', ['s1-5']]]),
      expectedBounds: new Map([['s1-4', { cy: 800000, cx: 4000010 }]]),
    });
    expect(r.differences.map((d) => `${d.where} ${d.detail}`)).toEqual([
      's1-5/p0/r0 bold false → true',
    ]);
    expect(
      verifyEdit(input, out, {
        allowedParts: slidesOnly,
        expectedMerges: new Map([['s1-4', ['s1-5']]]),
        expectedBounds: new Map([['s1-4', { cy: 800000, cx: 4000010 }]]),
        expectedRunProps: new Map([['s1-5/p0/r0', { bold: true }]]),
      }).ok,
    ).toBe(true);
  });

  it('refuses boxes on other slides, animated, rotated or placeholder shapes', () => {
    const rotated = textBox(7, 3000000, 'R', { rot: 5400000 });
    const bytes = buildDeck({
      slides: [
        {
          xml: slideXml(
            textBox(4, 1000000, 'A') +
              textBox(5, 1400000, 'B') +
              rotated +
              sp({
                id: 8,
                name: 'Body',
                ph: { idx: 1 },
                xfrm: { x: 0, y: 0, cx: 1, cy: 1 },
                inner: txBody('<a:p/>'),
              }),
          ).replace('</p:sld>', `${timing([5])}</p:sld>`),
        },
        { xml: slideXml(textBox(4, 1000000, 'Other')) },
      ],
    });
    const deck = reopen(bytes);
    const tryOp = (ids: string[], re: RegExp) =>
      expectCode(
        () => beginEdit(deck).apply([{ op: 'mergeTextBoxes', ids }]),
        ErrorCode.OP_INVALID,
        re,
      );
    tryOp(['s1-4', 's2-4'], /on one slide/);
    tryOp(['s1-4', 's1-5'], /s1-5 is animated/);
    tryOp(['s1-4', 's1-7'], /is rotated/);
    tryOp(['s1-4', 's1-8'], /already a placeholder/);
    // the kept box may not be animated either: its effect would play for every line
    tryOp(['s1-5', 's1-4'], /s1-5 is animated/);
    expect(mergeTextBoxesProblem(deck, ['s1-5', 's1-4'])).toMatch(/s1-5 is animated/);
    expect(mergeTextBoxesProblem(deck, ['s1-4', 's2-4'])).toMatch(/on one slide/);
    expect(xmlOf(deck, SLIDE1)).toContain('spid="5"');
  });

  const yellow = '<a:solidFill><a:srgbClr val="FFFF00"/></a:solidFill>';
  const styled = (fill4: string, fill5: string, extra5 = '/>') =>
    titled(
      textBox(4, 1000000, 'A').replace('<a:noFill/>', fill4) +
        textBox(5, 1400000, 'B')
          .replace('<a:noFill/>', fill5)
          .replace('name="TextBox 5"/>', `name="TextBox 5"${extra5}`),
    );

  it('refuses boxes drawn differently, and boxes that would lose alt text or a link', () => {
    for (const [f4, f5] of [
      ['<a:noFill/>', yellow],
      [yellow, '<a:noFill/>'],
      [
        '<a:noFill/><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>',
        '<a:noFill/>',
      ],
    ]) {
      const deck = reopen(styled(f4!, f5!));
      expect(mergeTextBoxesProblem(deck, ['s1-4', 's1-5'])).toMatch(/drawn differently/);
      expectCode(
        () => beginEdit(deck).apply([{ op: 'mergeTextBoxes', ids: ['s1-4', 's1-5'] }]),
        ErrorCode.OP_INVALID,
        /drawn differently/,
      );
    }
    // same fill on both, or none on either (with or without a geometry): fine
    expect(mergeTextBoxesProblem(reopen(styled(yellow, yellow)), ['s1-4', 's1-5'])).toBeNull();
    const bare = reopen(
      titled(
        textBox(4, 1000000, 'A') +
          textBox(5, 1400000, 'B').replace('<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>', ''),
      ),
    );
    expect(mergeTextBoxesProblem(bare, ['s1-4', 's1-5'])).toBeNull();
    const alt = reopen(styled('<a:noFill/>', '<a:noFill/>', ' descr="Logo text"/>'));
    expect(mergeTextBoxesProblem(alt, ['s1-4', 's1-5'])).toMatch(/s1-5 has alt text/);
    const link = reopen(
      styled(
        '<a:noFill/>',
        '<a:noFill/>',
        '><a:hlinkClick r:id="" action="ppaction://hlinkshowjump?jump=nextslide"/></p:cNvPr>',
      ),
    );
    expect(mergeTextBoxesProblem(link, ['s1-4', 's1-5'])).toMatch(/click or hover action/);
  });

  it('verifyEdit blocks a merge whose boxes were drawn differently', () => {
    const plain = styled('<a:noFill/>', '<a:noFill/>');
    const deck = reopen(plain);
    const edit = beginEdit(deck);
    edit.apply([{ op: 'mergeTextBoxes', ids: ['s1-4', 's1-5'] }]);
    const out = edit.write();
    const want: EditExpectations = {
      allowedParts: slidesOnly,
      expectedMerges: new Map([['s1-4', ['s1-5']]]),
      expectedBounds: new Map([['s1-4', { cy: 800000 }]]),
    };
    expect(verifyEdit(plain, out, want).differences).toEqual([]);
    // the same output against an original whose second box had a yellow strip
    const r = verifyEdit(styled('<a:noFill/>', yellow), out, want);
    expect(r.differences.map((d) => `${d.where} ${d.detail}`)).toEqual([
      's1-5 merged into s1-4 but drawn differently (fill, outline, effects or style)',
    ]);
  });
});

describe('setLang and setRunStyle', () => {
  const input = titled(textBox(4, 1000000, 'नमस्ते', { rPr: '<a:rPr sz="2000"/>' }));

  it('set the language and bold/italic of runs, verified per run', () => {
    const { out, records } = roundTrip(input, [
      { op: 'setLang', runId: 's1-4/p0/r0', lang: 'hi-IN' },
      { op: 'setRunStyle', runId: 's1-4/p0/r0', bold: true, italic: false },
    ]);
    expect(records.map((r) => r.summary)).toEqual([
      'Slide 1 run s1-4/p0/r0: language en-US → hi-IN',
      'Slide 1 run s1-4/p0/r0: bold, not italic',
    ]);
    expect(records.map((r) => r.targets)).toEqual([['s1-4/p0/r0'], ['s1-4/p0/r0']]);
    const deck = reopen(out);
    const r = deck.resolveRun('s1-4/p0/r0');
    expect([r.lang.value, r.bold.value, r.italic.value]).toEqual(['hi-IN', true, false]);
    const props = new Map([['s1-4/p0/r0', { lang: 'hi-IN', bold: true, italic: false }]]);
    expect(verifyEdit(input, out, { allowedParts: slidesOnly, expectedRunProps: props }).ok).toBe(
      true,
    );
    const wrong = verifyEdit(input, out, {
      allowedParts: slidesOnly,
      expectedRunProps: new Map([['s1-4/p0/r0', { lang: 'mr-IN' }]]),
    });
    expect(wrong.differences.map((d) => d.detail)).toEqual([
      'bold false → true',
      'lang "en-US" → "hi-IN" (expected "mr-IN")',
    ]);
  });

  it('creates a missing rPr and refuses line breaks', () => {
    const bytes = titled(textBox(4, 0, 'x').replace(/<a:r><a:rPr[^]*?<\/a:rPr>/, '<a:br/><a:r>'));
    const { deck } = roundTrip(bytes, [{ op: 'setLang', runId: 's1-4/p0/r1', lang: 'fr-FR' }]);
    expect(xmlOf(deck, SLIDE1)).toContain('<a:r><a:rPr lang="fr-FR"/><a:t>x</a:t></a:r>');
    expectCode(
      () =>
        beginEdit(reopen(bytes)).apply([{ op: 'setRunStyle', runId: 's1-4/p0/r0', bold: true }]),
      ErrorCode.OP_INVALID,
      /line break/,
    );
  });
});

describe('setTableHeader', () => {
  const table = (tblPr: string) =>
    '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Table 3"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' +
    '<p:xfrm><a:off x="0" y="0"/><a:ext cx="2000" cy="2000"/></p:xfrm>' +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>${tblPr}<a:tblGrid><a:gridCol w="1000"/></a:tblGrid>` +
    `<a:tr h="1000"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${run('Head', '<a:rPr lang="en-US" b="1"/>')}</a:p></a:txBody><a:tcPr/></a:tc></a:tr>` +
    `<a:tr h="1000"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${run('Cell')}</a:p></a:txBody><a:tcPr/></a:tc></a:tr>` +
    '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';

  it('sets and clears the header-row flag, verified per table', () => {
    const input = titled(table(''));
    const { out, records } = roundTrip(input, [
      { op: 'setTableHeader', id: 's1-4', firstRow: true },
    ]);
    expect(records[0]!.summary).toBe('Slide 1 table s1-4: header row on');
    expect(xmlOf(reopen(out), SLIDE1)).toContain('<a:tbl><a:tblPr firstRow="1"/>');
    expect(
      verifyEdit(input, out, {
        allowedParts: slidesOnly,
        expectedTableHeaders: new Map([['s1-4', true]]),
      }).differences,
    ).toEqual([]);
    expect(
      verifyEdit(input, out, { allowedParts: slidesOnly }).differences.map((d) => d.detail),
    ).toEqual(['table header row false → true']);
    const on = titled(table('<a:tblPr firstRow="1" bandRow="1"/>'));
    const { deck } = roundTrip(on, [{ op: 'setTableHeader', id: 's1-4', firstRow: false }]);
    expect(xmlOf(deck, SLIDE1)).toContain('<a:tblPr bandRow="1"/>');
  });

  it('Deck.tableHeaderRow reads the flag; null for other shapes', () => {
    expect(reopen(titled(table(''))).tableHeaderRow('s1-4')).toBe(false);
    expect(reopen(titled(table('<a:tblPr firstRow="true"/>'))).tableHeaderRow('s1-4')).toBe(true);
    expect(reopen(titled(textBox(4, 0, 'x'))).tableHeaderRow('s1-4')).toBeNull();
  });

  it('refuses shapes that are not tables', () => {
    expectCode(
      () =>
        beginEdit(reopen(titled(textBox(4, 0, 'x')))).apply([
          { op: 'setTableHeader', id: 's1-4', firstRow: true },
        ]),
      ErrorCode.OP_INVALID,
      /not a table/,
    );
  });
});

describe('Deck.textBodyKey', () => {
  it('serialises a text body’s settings, null without one', () => {
    const deck = reopen(
      titled(
        textBox(4, 0, 'a') +
          textBox(5, 0, 'b') +
          textBox(6, 0, 'c', { bodyPr: ' wrap="none"' }) +
          '<p:sp><p:nvSpPr><p:cNvPr id="7" name="Plain"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/></p:sp>',
      ),
    );
    expect(deck.textBodyKey('s1-4')).toBe('<a:bodyPr wrap="square"/><a:lstStyle/>');
    expect(deck.textBodyKey('s1-4')).toBe(deck.textBodyKey('s1-5'));
    expect(deck.textBodyKey('s1-6')).not.toBe(deck.textBodyKey('s1-4'));
    expect(deck.textBodyKey('s1-7')).toBeNull();
  });
});

describe('step 7 review: deck facts', () => {
  it('embedded fonts, background sources and master-shape visibility', () => {
    const bytes = buildDeck({
      presentation: (ids: string) =>
        PRES_43(ids).replace(
          '<p:sldSz',
          '<p:embeddedFontLst><p:embeddedFont><p:font typeface="Lato Bold"/></p:embeddedFont><p:embeddedFont><p:font/></p:embeddedFont></p:embeddedFontLst><p:sldSz',
        ),
      slides: [
        {
          xml: slideXml('', '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>'),
        },
        { xml: slideXml('').replace('<p:sld ', '<p:sld showMasterSp="0" ') },
        { xml: slideXml('', '<p:bg><p:bgPr><a:noFill/></p:bgPr></p:bg>') },
      ],
    });
    const deck = reopen(bytes);
    expect(deck.embeddedFonts()).toEqual(['Lato Bold']);
    expect(deck.backgroundSource(1)).toEqual({ part: SLIDE1, kind: 'reference' });
    expect(deck.backgroundSource(2)).toEqual({ part: MASTER, kind: 'reference' });
    expect(deck.backgroundSource(3)!.kind).toBe('fill');
    expect(deck.backgroundSource(9)).toBeNull();
    expect(deck.showsMasterShapes(SLIDE1)).toBe(true);
    expect(deck.showsMasterShapes('/ppt/slides/slide2.xml')).toBe(false);
    expect(deck.showsMasterShapes('/ppt/nothing.xml')).toBe(true);
    expect(reopen(deck43()).embeddedFonts()).toEqual([]);
  });

  it('shape style keys see effects, 3-D and the style effect reference', () => {
    const box = (id: number, y: number, extra: string, style = '') =>
      textBox(id, y, 'T').replace('<a:noFill/></p:spPr>', `<a:noFill/>${extra}</p:spPr>${style}`);
    const deck = reopen(
      titled(
        box(4, 0, '') +
          box(5, 500000, '<a:effectLst/>') +
          box(6, 1000000, '<a:effectLst><a:outerShdw blurRad="1"/></a:effectLst>') +
          box(
            7,
            1500000,
            '<a:scene3d><a:camera prst="orthographicFront"/><a:lightRig rig="flat" dir="t"/></a:scene3d>',
          ) +
          box(
            8,
            2000000,
            '',
            '<p:style><a:lnRef idx="0"><a:srgbClr val="000000"/></a:lnRef><a:fillRef idx="0"><a:srgbClr val="000000"/></a:fillRef><a:effectRef idx="2"><a:srgbClr val="000000"/></a:effectRef><a:fontRef idx="minor"/></p:style>',
          ),
      ),
    );
    const k = (id: string) => deck.shapeStyleKey(id);
    expect(k('s1-5')).toBe(k('s1-4'));
    for (const id of ['s1-6', 's1-7', 's1-8']) expect(k(id)).not.toBe(k('s1-4'));
  });

  it('tables: header borders of the style', () => {
    const table = (tblPr: string) =>
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>${tblPr}<a:tblGrid><a:gridCol w="100"/></a:tblGrid><a:tr h="100"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p/></a:txBody><a:tcPr/></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const style = (firstRow: string) =>
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{1}"><a:tblStyle styleId="{1}" styleName="S">' +
      `${firstRow}</a:tblStyle></a:tblStyleLst>`;
    const id = '<a:tblPr><a:tableStyleId>{1}</a:tableStyleId></a:tblPr>';
    const of = (tblPr: string, styles?: string) =>
      reopen(
        buildDeck({
          ...(styles ? { tableStyles: styles } : {}),
          slides: [{ xml: slideXml(table(tblPr) + textBox(5, 0, 'x')) }],
        }),
      );
    expect(of('').tableHeaderBorders('s1-4')).toBe('none');
    expect(of('').tableHeaderBorders('s1-5')).toBeNull();
    expect(of(id, style('')).tableHeaderBorders('s1-4')).toBe('none');
    expect(
      of(
        id,
        style(
          '<a:firstRow><a:tcStyle><a:tcBdr><a:left><a:ln/></a:left></a:tcBdr></a:tcStyle></a:firstRow>',
        ),
      ).tableHeaderBorders('s1-4'),
    ).toBe('visible');
    expect(
      of(
        id,
        style(
          '<a:firstRow><a:tcStyle><a:tcBdr><a:left><a:lnRef idx="0"/></a:left></a:tcBdr></a:tcStyle></a:firstRow>',
        ),
      ).tableHeaderBorders('s1-4'),
    ).toBe('none');
    expect(
      of('<a:tblPr><a:tableStyleId>{9}</a:tableStyleId></a:tblPr>', style('')).tableHeaderBorders(
        's1-4',
      ),
    ).toBe('unknown');
  });

  it('crops the picture fill of a layout placeholder that inherits its position', () => {
    const layout = LAYOUT_43.replace(
      '<p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>',
      '<p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:blipFill><a:blip r:embed="rIdX"/><a:stretch/></a:blipFill></p:spPr>',
    );
    const bytes = buildDeck({
      master: MASTER_43,
      layouts: [layout],
      presentation: PRES_43,
      slides: [{ xml: slideXml(textBox(4, 2000000, 'Hello')) }],
    });
    const { deck } = roundTrip(bytes, [{ op: 'setSlideSize', cx: 12192000, cy: 6858000 }]);
    expect(xmlOf(deck, LAYOUT)).toContain('<a:srcRect t="12500" b="12500"/>');
  });
});
