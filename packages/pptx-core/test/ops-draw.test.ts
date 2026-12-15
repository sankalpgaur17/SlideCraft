import { describe, expect, it } from 'vitest';
import {
  beginEdit,
  insertSlideCopy,
  loadDeck,
  openPackage,
  PptxError,
  validateOperation,
  verifyEdit,
  verifyPackage,
  writePackage,
} from '../src/index.js';
import type { Deck, DrawExpect, DrawShape, EditExpectations, Operation } from '../src/index.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import { slideXml } from './helpers/shape-deck.js';
import { setPartBytes } from '../src/internal.js';
import { notesXml } from './helpers/structure-decks.js';

const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));
const para = (t: string) => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${t}</a:t></a:r></a:p>`;
const TITLE = sp({
  id: 2,
  name: 'Title 1',
  ph: { type: 'title' },
  xfrm: { x: 600000, y: 300000, cx: 10000000, cy: 900000 },
  inner: txBody(para('Our process')),
});
const BODY = sp({
  id: 3,
  name: 'Content 2',
  ph: { idx: 1 },
  xfrm: { x: 600000, y: 1400000, cx: 10000000, cy: 4500000 },
  inner: txBody(
    para('Plan: agree the scope') + para('Build: ship in 6 weeks') + para('Grow: $1.2m'),
  ),
});
const SECTIONS =
  '<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">' +
  '<p14:section name="Intro" id="{11111111-1111-1111-1111-111111111111}"><p14:sldIdLst><p14:sldId id="256"/></p14:sldIdLst></p14:section>' +
  '<p14:section name="Rest" id="{22222222-2222-2222-2222-222222222222}"><p14:sldIdLst><p14:sldId id="257"/></p14:sldIdLst></p14:section>' +
  '</p14:sectionLst></p:ext></p:extLst>';

const deckBytes = (sections = false) =>
  buildDeck({
    slides: [
      { xml: slideXml(TITLE + BODY), notes: notesXml('Say hello\nThen the plan') },
      { xml: slideXml(TITLE) },
    ],
    ...(sections
      ? {
          presentation: (lst: string) =>
            `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
            '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>' +
            lst +
            `<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>${SECTIONS}</p:presentation>`,
        }
      : {}),
  });

const SHAPES: DrawShape[] = [
  {
    name: 'Badge 1',
    geometry: 'ellipse',
    bounds: { x: 1000000, y: 2000000, cx: 600000, cy: 600000 },
    fill: { scheme: 'accent1' },
    text: {
      anchor: 'ctr',
      paragraphs: [{ text: '1', size: 18, bold: true, colour: { scheme: 'lt1' }, align: 'ctr' }],
    },
  },
  {
    name: 'Connector',
    geometry: 'line',
    bounds: { x: 1600000, y: 2300000, cx: 2000000, cy: 0 },
    line: { colour: { scheme: 'tx1', lumMod: 50, lumOff: 50 }, width: 19050, tailEnd: 'triangle' },
  },
  {
    name: 'Card',
    geometry: 'roundRect',
    bounds: { x: 1000000, y: 3000000, cx: 3000000, cy: 1500000 },
    adjust: { adj: 8000 },
    fill: { scheme: 'accent1', lumMod: 20, lumOff: 80 },
    line: null,
    text: {
      insets: { l: 91440, t: 91440, r: 91440, b: 91440 },
      paragraphs: [
        { text: 'Plan', size: 16, bold: true, colour: { scheme: 'tx1' }, font: 'major' },
        { text: 'agree the scope\nin 2 weeks', size: 12, colour: { scheme: 'tx1', lumMod: 75 } },
      ],
    },
  },
  {
    name: 'Label',
    geometry: 'textBox',
    bounds: { x: 4500000, y: 3000000, cx: 2000000, cy: 500000 },
    text: {
      paragraphs: [{ text: 'مرحبا', size: 12, colour: { scheme: 'tx1' }, rtl: true, align: 'r' }],
    },
  },
];

const draw = (
  slide = 1,
  group: { name: string; altText?: string } | null = {
    name: 'Infographic',
    altText: 'Process with 3 steps',
  },
): Operation => ({
  op: 'addShapes',
  slide,
  group,
  shapes: SHAPES,
});

const drawExpect = (op: Operation): DrawExpect => {
  const o = op as Extract<Operation, { op: 'addShapes' }>;
  return { group: o.group, shapes: o.shapes };
};

const slidePart = (n: number) => `/ppt/slides/slide${n}.xml`;
const allow =
  (...parts: string[]) =>
  (p: string) =>
    parts.some((x) => x.toLowerCase() === p.toLowerCase());

describe('addShapes', () => {
  it('draws a group of native shapes that reads back as shapes, text and theme colours', () => {
    const input = deckBytes();
    const deck = reopen(input);
    const edit = beginEdit(deck);
    const [rec] = edit.apply([draw()]);
    expect(rec!.summary).toBe('Slide 1: added group "Infographic" of 4 shapes');
    const out = edit.write();
    expect(verifyPackage(out).ok).toBe(true);
    const b = reopen(out);
    const group = b.slides[0]!.shapes.at(-1)!;
    expect(group.kind).toBe('group');
    expect(group.altText).toBe('Process with 3 steps');
    expect(group.children.map((c) => c.kind)).toEqual(['shape', 'connector', 'shape', 'shape']);
    expect(group.children.map((c) => c.nvId)).toEqual([5, 6, 7, 8]);
    const card = group.children[2]!;
    expect(card.paragraphs.map((p) => p.runs.map((r) => r.text).join(''))).toEqual([
      'Plan',
      'agree the scope\nin 2 weeks',
    ]);
    expect(b.resolveShape(card.id).bounds.value).toEqual(SHAPES[2]!.bounds);
    const run = b.resolveRun(card.paragraphs[0]!.runs[0]!.id);
    expect(run.size.value).toBe(16);
    expect(run.bold.value).toBe(true);
    expect(b.resolveParagraph(group.children[3]!.paragraphs[0]!.id).rtl.value).toBe(true);
    const xml = new TextDecoder().decode(openPackage(out).getBytes(slidePart(1)));
    expect(xml).toContain(
      '<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 8000"/>',
    );
    expect(xml).toContain(
      '<a:schemeClr val="accent1"><a:lumMod val="20000"/><a:lumOff val="80000"/>',
    );
    expect(xml).toContain('<a:latin typeface="+mj-lt"/>');
    expect(xml).toContain('<a:tailEnd type="triangle" w="med" len="med"/>');
    expect(xml).toContain('<p:cNvSpPr txBox="1"/>');

    const expectations: EditExpectations = {
      allowedParts: allow(slidePart(1)),
      expectedAddedShapes: new Map([[1, [drawExpect(draw())]]]),
    };
    expect(verifyEdit(input, out, expectations).differences).toEqual([]);
  });

  it('the verifier refuses other text, bounds or shapes than planned', () => {
    const input = deckBytes();
    const edit = beginEdit(reopen(input));
    edit.apply([draw()]);
    const out = edit.write();
    const wrongText = structuredClone(SHAPES);
    wrongText[2]!.text!.paragraphs[1]!.text = 'agree the scope\nin 3 weeks';
    const wrongBounds = structuredClone(SHAPES);
    wrongBounds[0]!.bounds.x += 10;
    const cases: DrawExpect[][] = [
      [{ group: { name: 'Infographic', altText: 'Process with 3 steps' }, shapes: wrongText }],
      [{ group: { name: 'Infographic', altText: 'Process with 3 steps' }, shapes: wrongBounds }],
      [
        {
          group: { name: 'Infographic', altText: 'Process with 3 steps' },
          shapes: SHAPES.slice(1),
        },
      ],
      [],
    ];
    for (const want of cases) {
      const r = verifyEdit(input, out, {
        allowedParts: allow(slidePart(1)),
        expectedAddedShapes: new Map([[1, want]]),
      });
      expect(r.ok).toBe(false);
    }
    // and without the expectation the new group is a structural change
    expect(verifyEdit(input, out, { allowedParts: allow(slidePart(1)) }).ok).toBe(false);
  });

  it('never reuses the id of a shape deleted earlier in the edit', () => {
    // the body (id 3) is the slide's last shape and has its highest id
    const input = deckBytes();
    const edit = beginEdit(reopen(input));
    edit.apply([{ op: 'deleteShape', id: 's1-3' }, draw()]);
    const out = edit.write();
    const group = reopen(out).slides[0]!.shapes.at(-1)!;
    expect(group.nvId).toBeGreaterThan(3);
    for (const c of group.children) expect(c.nvId).toBeGreaterThan(3);
    const r = verifyEdit(input, out, {
      allowedParts: allow(slidePart(1)),
      expectedAddedShapes: new Map([[1, [drawExpect(draw())]]]),
      deletedShapes: new Set(['s1-3']),
    });
    expect(r.differences).toEqual([]);
  });

  it('the verifier finds a drawn group that took the id of a deleted shape', () => {
    const input = deckBytes();
    const edit = beginEdit(reopen(input));
    edit.apply([{ op: 'deleteShape', id: 's1-3' }, draw()]);
    const pkg = openPackage(edit.write());
    const xml = new TextDecoder().decode(pkg.getBytes(slidePart(1)));
    const id = reopen(writePackage(pkg)).slides[0]!.shapes.at(-1)!.nvId;
    // as another writer may do: the group takes the deleted body's id 3
    setPartBytes(
      pkg,
      slidePart(1),
      new TextEncoder().encode(
        xml.replace(`<p:cNvPr id="${id}" name="Infographic"`, '<p:cNvPr id="3" name="Infographic"'),
      ),
    );
    const out = writePackage(pkg);
    expect(reopen(out).slides[0]!.shapes.at(-1)!.nvId).toBe(3);
    const r = verifyEdit(input, out, {
      allowedParts: allow(slidePart(1)),
      expectedAddedShapes: new Map([[1, [drawExpect(draw())]]]),
      deletedShapes: new Set(['s1-3']),
    });
    expect(r.differences).toEqual([]);
  });

  it('draws loose shapes when no group is asked for, and undo removes them', () => {
    const input = deckBytes();
    const deck = reopen(input);
    const edit = beginEdit(deck);
    edit.apply([draw(2, null)]);
    expect(deck.slides[1]!.shapes.length).toBe(1 + SHAPES.length);
    edit.undoAll();
    expect(deck.slides[1]!.shapes.length).toBe(1);
    const again = beginEdit(reopen(input));
    again.apply([draw(2, null)]);
    const out = again.write();
    const r = verifyEdit(input, out, {
      allowedParts: allow(slidePart(2)),
      expectedAddedShapes: new Map([[2, [drawExpect(draw(2, null))]]]),
    });
    expect(r.differences).toEqual([]);
  });

  it('validates the drawing', () => {
    const deck = reopen(deckBytes());
    const bad = (o: unknown) => validateOperation(o, deck).ok;
    expect(bad(draw())).toBe(true);
    expect(bad({ ...draw(), slide: 9 })).toBe(false);
    expect(bad({ ...draw(), shapes: [] })).toBe(false);
    expect(bad({ ...draw(), shapes: [{ ...SHAPES[0], geometry: 'star5' }] })).toBe(false);
    expect(bad({ ...draw(), shapes: [{ ...SHAPES[0], fill: { scheme: 'purple' } }] })).toBe(false);
    expect(bad({ ...draw(), shapes: [{ ...SHAPES[1], line: null }] })).toBe(false);
    expect(bad({ ...draw(), shapes: [{ ...SHAPES[0], adjust: { foo: 1 } }] })).toBe(false);
    expect(bad({ ...draw(), shapes: [{ ...SHAPES[0], extra: 1 }] })).toBe(false);
    const text = structuredClone(SHAPES[3]!);
    text.text!.paragraphs[0]!.size = 0;
    expect(bad({ ...draw(), shapes: [text] })).toBe(false);
    expect(() => beginEdit(deck).apply([{ ...draw(), slide: 0 }])).toThrow(PptxError);
  });
});

describe('insertSlideCopy', () => {
  it('adds a copy after the slide with the kept shapes, layout, notes and section', () => {
    const input = deckBytes(true);
    const pkg = openPackage(input);
    const r = insertSlideCopy(pkg, 1, new Set([2]));
    expect(r.index).toBe(2);
    expect(r.notesPart).not.toBeNull();
    const mid = writePackage(pkg);
    expect(verifyPackage(mid).ok).toBe(true);
    const b = reopen(mid);
    expect(b.slides.map((s) => s.shapes.map((x) => x.name))).toEqual([
      ['Title 1', 'Content 2'],
      ['Title 1'],
      ['Title 1'],
    ]);
    expect(b.slides[1]!.layoutPart).toBe(b.slides[0]!.layoutPart);
    expect(b.notesParagraphs(2).map((p) => p.text)).toEqual(['Say hello', 'Then the plan']);
    expect(b.sections.map((s) => [s.name, s.slideIndexes])).toEqual([
      ['Intro', [1, 2]],
      ['Rest', [3]],
    ]);
    // the original's notes page still belongs to slide 1
    expect(b.notesParagraphs(1).map((p) => p.text)).toEqual(['Say hello', 'Then the plan']);

    const keep = new Set(['s1-2']);
    const expectations: EditExpectations = {
      allowedParts: () => false,
      insertedSlides: [{ at: 2, from: 1, keep }],
    };
    expect(verifyEdit(input, mid, expectations).differences).toEqual([]);

    // drawing on the new slide, verified in one go
    const deck = reopen(mid);
    const edit = beginEdit(deck);
    edit.apply([draw(2)]);
    const out = edit.write();
    const full: EditExpectations = {
      ...expectations,
      expectedAddedShapes: new Map([[2, [drawExpect(draw(2))]]]),
    };
    expect(verifyEdit(input, out, full).differences).toEqual([]);
    // the copy must not lose a shape it was meant to keep, nor change one
    expect(
      verifyEdit(input, out, {
        ...full,
        insertedSlides: [{ at: 2, from: 1, keep: new Set(['s1-2', 's1-3']) }],
      }).ok,
    ).toBe(false);
    expect(verifyEdit(input, out, { allowedParts: () => false }).ok).toBe(false);
  });

  it('refuses a slide that does not exist', () => {
    expect(() => insertSlideCopy(openPackage(deckBytes()), 5, new Set())).toThrow(PptxError);
  });
});
