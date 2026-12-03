import { describe, expect, it } from 'vitest';
import {
  beginEdit,
  ErrorCode,
  loadDeck,
  openPackage,
  PptxError,
  validateOperation,
  verifyEdit,
} from '../src/index.js';
import type { Deck, EditExpectations } from '../src/index.js';
import { buildTextPartDeck } from './helpers/text-part-decks.js';
import { buildEditDeck } from './helpers/edit-decks.js';
import { buildDeck, DEFAULT_LAYOUT, DEFAULT_MASTER } from './helpers/deck-builder.js';
import { slideXml } from './helpers/shape-deck.js';
import { patch } from './helpers/opc-patch.js';
import { setPartXml } from '../src/internal.js';
import type { XmlElement } from '../src/xml/tree.js';

const NOTES = '/ppt/notesSlides/notesSlide1.xml';
const CHART = '/ppt/charts/chart1.xml';
const SLIDE1 = '/ppt/slides/slide1.xml';

const open = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PptxError);
    return (e as PptxError).code;
  }
  throw new Error('expected a PptxError');
}

describe('part paragraphs (notes, chart titles)', () => {
  it('lists notes body paragraphs with runs, breaks and fields', () => {
    const deck = open(buildTextPartDeck());
    const ps = deck.notesParagraphs(1);
    expect(ps.map((p) => p.text)).toEqual(['Thank Acme team', 'Acme\nnext', '1']);
    expect(ps[1]!.runs.map((r) => r.kind)).toEqual(['text', 'break', 'text']);
    expect(ps[2]!.runs[0]!.kind).toBe('field');
    expect(ps[0]!.part).toBe(NOTES);
    expect(ps[0]!.id).toBe(`${NOTES}#${ps[0]!.path.join('.')}`);
    expect(deck.notesParagraphs(2)).toEqual([]);
    expect(deck.notesParagraphs(9)).toEqual([]);
  });

  it('lists rich chart and axis titles, not cell-linked titles', () => {
    const deck = open(buildTextPartDeck());
    const chart = deck.getShape('s1-4');
    expect(chart.chartPart).toBe(CHART);
    expect(deck.chartTitleParagraphs(CHART).map((p) => p.text)).toEqual([
      'Sales 2026 Acme',
      'Revenue (Acme)',
    ]);
    expect(deck.chartTitleParagraphs('/ppt/charts/none.xml')).toEqual([]);
  });

  it('reads picture info and shape locks', () => {
    const deck = open(buildTextPartDeck());
    expect(deck.pictureInfo('s1-5')).toEqual({
      imagePart: '/ppt/media/image1.png',
      srcRect: { l: 10000, t: 0, r: 5000, b: 0 },
      fillRect: { l: 0, t: 0, r: 0, b: 0 },
      mode: 'stretch',
    });
    expect(deck.getShape('s1-5')).toMatchObject({ noMove: true, noResize: false });
    expect(deck.getShape('s1-3')).toMatchObject({ noMove: false, noResize: false });
    expect(deck.pictureInfo('s1-3')).toBeNull();
    const edit = open(buildEditDeck());
    expect(edit.pictureInfo('s1-10')).toMatchObject({
      srcRect: { l: 0, t: 0, r: 0, b: 0 },
      mode: 'stretch',
    });
    // stretch insets (a:fillRect l/t/r/b)
    const inset = open(
      patch(buildEditDeck())
        .replace('ppt/slides/slide1.xml', /<a:fillRect\/>/, '<a:fillRect l="5000" b="-2000"/>')
        .bytes(),
    );
    expect(inset.pictureInfo('s1-10')!.fillRect).toEqual({ l: 5000, t: 0, r: 0, b: -2000 });
  });
});

describe('replaceInPartParagraph', () => {
  it('validates its fields', () => {
    expect(
      validateOperation({
        op: 'replaceInPartParagraph',
        part: NOTES,
        path: [0, 1],
        start: 0,
        end: 1,
        text: 'x',
      }).ok,
    ).toBe(true);
    const bad = validateOperation({
      op: 'replaceInPartParagraph',
      part: '',
      path: [],
      start: 3,
      end: 1,
      text: 'x',
    });
    expect(bad.ok).toBe(false);
    const reversed = validateOperation({
      op: 'replaceInPartParagraph',
      part: NOTES,
      path: [1],
      start: 3,
      end: 1,
      text: 'x',
    });
    expect(reversed.ok ? [] : reversed.errors.map((e) => e.path)).toEqual(['end']);
  });

  it('replaces notes text across runs keeping the first run formatting, and undoes', () => {
    const input = buildTextPartDeck();
    const deck = open(input);
    const [p0, p1] = deck.notesParagraphs(1);
    const edit = beginEdit(deck);
    const recs = edit.apply([
      {
        op: 'replaceInPartParagraph',
        part: NOTES,
        path: [...p0!.path],
        start: 4,
        end: 10,
        text: 'X',
      },
      {
        op: 'replaceInPartParagraph',
        part: NOTES,
        path: [...p1!.path],
        start: 0,
        end: 4,
        text: 'Beta',
      },
    ]);
    expect(recs[0]!.summary).toContain('Notes paragraph');
    expect(recs[0]!.targets).toEqual([p0!.id]);
    expect(deck.notesParagraphs(1).map((p) => p.text)).toEqual(['ThanX team', 'Beta\nnext', '1']);
    const bytes = edit.write();
    const ok = verifyEdit(input, bytes, {
      allowedParts: () => false,
      expectedPartText: new Map([
        [p0!.id, 'ThanX team'],
        [p1!.id, 'Beta\nnext'],
      ]),
    });
    expect(ok.differences).toEqual([]);
    edit.undoAll();
    expect(deck.notesParagraphs(1).map((p) => p.text)).toEqual([
      'Thank Acme team',
      'Acme\nnext',
      '1',
    ]);
  });

  it('replaces chart title text', () => {
    const input = buildTextPartDeck();
    const deck = open(input);
    const [t] = deck.chartTitleParagraphs(CHART);
    const edit = beginEdit(deck);
    const [rec] = edit.apply([
      {
        op: 'replaceInPartParagraph',
        part: CHART,
        path: [...t!.path],
        start: 11,
        end: 15,
        text: 'Zen',
      },
    ]);
    expect(rec!.summary).toContain('Chart title');
    const bytes = edit.write();
    expect(open(bytes).chartTitleParagraphs(CHART)[0]!.text).toBe('Sales 2026 Zen');
    expect(
      verifyEdit(input, bytes, {
        allowedParts: () => false,
        expectedPartText: new Map([[t!.id, 'Sales 2026 Zen']]),
      }).ok,
    ).toBe(true);
  });

  it('refuses other parts, missing paragraphs and ranges through fields', () => {
    const deck = open(buildTextPartDeck());
    const fld = deck.notesParagraphs(1)[2]!;
    const apply =
      (part: string, path: number[], start = 0, end = 1) =>
      () =>
        beginEdit(deck).apply([
          { op: 'replaceInPartParagraph', part, path, start, end, text: 'y' },
        ]);
    expect(code(apply(SLIDE1, [0]))).toBe(ErrorCode.OP_INVALID);
    expect(code(apply(NOTES, [0, 0]))).toBe(ErrorCode.OP_TARGET_NOT_FOUND);
    expect(code(apply(NOTES, [...fld.path]))).toBe(ErrorCode.OP_INVALID);
    expect(code(apply(NOTES, [...fld.path], 0, 9))).toBe(ErrorCode.OP_INVALID);
    expect(code(apply('/ppt/missing.xml', [0]))).toBe(ErrorCode.OP_INVALID);
  });
});

describe('verifyEdit: part text and alt text', () => {
  const input = buildTextPartDeck();

  function edited(ops: unknown[]): Uint8Array {
    const edit = beginEdit(open(input));
    edit.apply(ops);
    return edit.write();
  }

  it('catches wrong text, changes outside the paragraphs and new formatting', () => {
    const deck = open(input);
    const [p0, p1] = deck.notesParagraphs(1);
    const bytes = edited([
      {
        op: 'replaceInPartParagraph',
        part: NOTES,
        path: [...p0!.path],
        start: 0,
        end: 5,
        text: 'Hi',
      },
    ]);
    const base: EditExpectations = { allowedParts: () => false };
    const wrong = verifyEdit(input, bytes, {
      ...base,
      expectedPartText: new Map([[p0!.id, 'nope']]),
    });
    expect(wrong.differences.map((d) => d.kind)).toEqual(['text']);
    // the change is in p0, but only p1 is declared: the part changed outside it
    const outside = verifyEdit(input, bytes, {
      ...base,
      expectedPartText: new Map([[p1!.id, 'Acme\nnext']]),
    });
    expect(outside.differences.map((d) => d.detail)).toContain(
      'part changed outside the expected paragraphs',
    );
    // undeclared: the notes part may not change
    expect(verifyEdit(input, bytes, base).differences[0]!.detail).toContain('not allowed');
    // a missing paragraph path
    const missing = verifyEdit(input, bytes, {
      ...base,
      expectedPartText: new Map([
        [p0!.id, 'Hi Acme team'],
        [`${NOTES}#0.0.0.0.0`, 'x'],
      ]),
    });
    expect(missing.differences.map((d) => d.kind)).toContain('paragraphs');
    expect(
      verifyEdit(input, bytes, {
        ...base,
        expectedPartText: new Map([
          [p0!.id, 'Hi Acme team'],
          ['no-hash', 'x'],
        ]),
      }).ok,
    ).toBe(true);
  });

  it('catches a removed break and changed run formatting in a declared paragraph', () => {
    const deck = open(input);
    const [p0, p1] = deck.notesParagraphs(1);
    const noBreak = edited([
      {
        op: 'replaceInPartParagraph',
        part: NOTES,
        path: [...p1!.path],
        start: 0,
        end: 9,
        text: 'Z',
      },
    ]);
    expect(
      verifyEdit(input, noBreak, {
        allowedParts: () => false,
        expectedPartText: new Map([[p1!.id, 'Z']]),
      }).differences.map((d) => d.kind),
    ).toEqual(['runs']);
    // a run property changed behind the session's back inside the declared paragraph
    const out = open(input);
    const e2 = beginEdit(out);
    e2.apply([
      {
        op: 'replaceInPartParagraph',
        part: NOTES,
        path: [...p0!.path],
        start: 0,
        end: 5,
        text: 'Hey',
      },
    ]);
    const doc = out.pkg.getXml(NOTES);
    let p: XmlElement = doc.root;
    for (const i of p0!.path) p = p.children[i] as XmlElement;
    const r0 = p.children.find((c) => c.type === 'element' && c.name === 'a:r') as XmlElement;
    (r0.children[0] as XmlElement).attrs.push(['b', '1']);
    setPartXml(out.pkg, NOTES, doc);
    const bold = verifyEdit(input, e2.write(), {
      allowedParts: () => false,
      expectedPartText: new Map([[p0!.id, 'Hey Acme team']]),
    });
    expect(bold.differences.map((d) => d.detail)).toEqual([
      'formatting of a text run is not one the paragraph had',
    ]);
  });

  it('compares alt text: declared changes pass, others are caught', () => {
    const bytes = edited([{ op: 'setAltText', id: 's1-5', text: 'Zen logo' }]);
    const allowed = (p: string) => p === SLIDE1;
    expect(
      verifyEdit(input, bytes, {
        allowedParts: allowed,
        expectedAltText: new Map([['s1-5', 'Zen logo']]),
      }).ok,
    ).toBe(true);
    const caught = verifyEdit(input, bytes, { allowedParts: allowed });
    expect(caught.differences.map((d) => d.detail)).toEqual(['alt text "Acme logo" → "Zen logo"']);
    const wrong = verifyEdit(input, bytes, {
      allowedParts: allowed,
      expectedAltText: new Map([['s1-5', null]]),
    });
    expect(wrong.differences[0]!.detail).toContain('(expected null)');
  });
});

describe('deck helpers for the fix tools', () => {
  it('exposes theme colours, colour map, part bytes, title slides and layout placeholders', () => {
    const deck = open(buildTextPartDeck());
    expect(deck.themeColours({ slide: 1 })!.get('accent1')).toBe('4472C4');
    expect(deck.themeColours({ master: '/ppt/slideMasters/slideMaster1.xml' })!.get('dk1')).toBe(
      '000000',
    );
    expect(deck.themeColours({ slide: 9 })).toBeNull();
    expect(deck.themePartOf('/ppt/slideMasters/slideMaster1.xml')).toBe('/ppt/theme/theme1.xml');
    expect(deck.themePartOf('/ppt/none.xml')).toBeNull();
    expect(deck.colourMap(1).get('tx1')).toBe('dk1');
    expect(deck.partBytes('/ppt/media/image1.png')[1]).toBe(0x50);
    expect(deck.isTitleSlide(1)).toBe(false);
    expect(deck.isTitleSlide(9)).toBe(false);
    expect(deck.layoutPlaceholderTypes(1)).toEqual(['title', 'obj']);
    expect(deck.layoutPlaceholderTypes(9)).toEqual([]);
    expect(deck.drawnTemplateText()).toEqual([]);
  });

  it('lists layouts and masters that draw their own text (not placeholders)', () => {
    const conf =
      '<p:sp><p:nvSpPr><p:cNvPr id="40" name="Confidential"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr>' +
      '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Confidential</a:t></a:r></a:p></p:txBody></p:sp>';
    const blank = conf.replace('<a:t>Confidential</a:t>', '<a:t> </a:t>');
    const at = (xml: string, add: string) => xml.replace('<p:sp>', `${add}<p:sp>`);
    const slides = [{ xml: slideXml('') }];
    const master = open(buildDeck({ slides, master: at(DEFAULT_MASTER, conf) }));
    expect(master.drawnTemplateText()).toEqual(['/ppt/slideMasters/slideMaster1.xml']);
    const layout = open(buildDeck({ slides, layouts: [at(DEFAULT_LAYOUT, blank + conf)] }));
    expect(layout.drawnTemplateText()).toEqual(['/ppt/slideLayouts/slideLayout1.xml']);
    expect(
      open(buildDeck({ slides, master: at(DEFAULT_MASTER, blank) })).drawnTemplateText(),
    ).toEqual([]);
  });
});
