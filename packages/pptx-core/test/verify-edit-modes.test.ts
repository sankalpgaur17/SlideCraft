import { describe, expect, it } from 'vitest';
import { beginEdit, loadDeck, openPackage, verifyEdit } from '../src/index.js';
import type { EditExpectations, Operation } from '../src/index.js';
import { DEFAULT_LAYOUT } from './helpers/deck-builder.js';
import { buildEditDeck, FOOTER_LAYOUT, rect } from './helpers/edit-decks.js';
import { patch } from './helpers/opc-patch.js';

const ORIGINAL = buildEditDeck();
const SLIDES: EditExpectations['allowedParts'] = (p) => p.startsWith('/ppt/slides/');

function edited(ops: Operation[], bytes = ORIGINAL): Uint8Array {
  const deck = loadDeck(openPackage(bytes));
  const edit = beginEdit(deck);
  edit.apply(ops);
  return edit.write();
}

const kinds = (r: ReturnType<typeof verifyEdit>): string[] =>
  r.differences.map((d) => `${d.kind} ${d.where}: ${d.detail}`);

const size = (id: string, pt: number): Operation => ({
  op: 'setFontSize',
  target: { kind: 'run', id },
  size: pt,
});

describe('verifyEdit modes', () => {
  it('font sizes: declared run sizes may change; anything else is caught', () => {
    const out = edited([size('s1-4/p0/r0', 20)]);
    const ok = verifyEdit(ORIGINAL, out, {
      allowedParts: SLIDES,
      expectedSizes: new Map([['s1-4/p0/r0', 20]]),
    });
    expect(kinds(ok)).toEqual([]);
    expect(ok.ok).toBe(true);
    // undeclared
    expect(kinds(verifyEdit(ORIGINAL, out, { allowedParts: SLIDES }))).toEqual([
      'property s1-4/p0/r0: size 24 → 20',
      'property s1-4/p0/r0: renderedSize 24 → 20',
    ]);
    // wrong value
    expect(
      kinds(
        verifyEdit(ORIGINAL, out, {
          allowedParts: SLIDES,
          expectedSizes: new Map([['s1-4/p0/r0', 18]]),
        }),
      ),
    ).toEqual(['property s1-4/p0/r0: size 24 → 20 (expected 18)']);
    // an extra, undeclared change
    const extra = edited([size('s1-4/p0/r0', 20), size('s1-4/p0/r1', 30)]);
    expect(
      kinds(
        verifyEdit(ORIGINAL, extra, {
          allowedParts: SLIDES,
          expectedSizes: new Map([['s1-4/p0/r0', 20]]),
        }),
      ),
    ).toEqual(['property s1-4/p0/r1: size 24 → 30', 'property s1-4/p0/r1: renderedSize 24 → 30']);
  });

  it('colours: declared run, fill and line colours may change', () => {
    const out = edited([
      {
        op: 'setColour',
        target: { kind: 'runText', id: 's1-4/p0/r0' },
        colour: { srgb: 'FF0000' },
      },
      { op: 'setColour', target: { kind: 'shapeFill', id: 's1-4' }, colour: { scheme: 'accent2' } },
      { op: 'setColour', target: { kind: 'shapeLine', id: 's1-4' }, colour: { srgb: '00FF00' } },
    ]);
    const exp: EditExpectations = {
      allowedParts: SLIDES,
      expectedRunColours: new Map([['s1-4/p0/r0', 'FF0000']]),
      expectedFillColours: new Map([['s1-4', 'ED7D31']]),
      expectedLineColours: new Map([['s1-4', '00FF00']]),
    };
    expect(kinds(verifyEdit(ORIGINAL, out, exp))).toEqual([]);
    expect(kinds(verifyEdit(ORIGINAL, out, { allowedParts: SLIDES }))).toHaveLength(3);
    // wrong expected values
    const wrong = verifyEdit(ORIGINAL, out, {
      allowedParts: SLIDES,
      expectedRunColours: new Map([['s1-4/p0/r0', '000000']]),
      expectedFillColours: new Map([['s1-4', '000000']]),
      expectedLineColours: new Map([['s1-4', '000000']]),
    });
    expect(kinds(wrong)).toEqual([
      expect.stringMatching(/^geometry s1-4: fill .* \(expected solid #000000\)$/),
      expect.stringMatching(/^geometry s1-4: outline .* \(expected solid #000000\)$/),
      'property s1-4/p0/r0: colour #000000 → #FF0000 (expected #000000)',
    ]);
    // a line width change is caught even when the line colour may change
    const wide = patch(out);
    wide.replace('ppt/slides/slide1.xml', '<a:ln w="12700">', '<a:ln w="25400">');
    expect(kinds(verifyEdit(ORIGINAL, wide.bytes(), exp))).toEqual([
      expect.stringMatching(/^geometry s1-4: outline .*"width":12700.*"width":25400/),
    ]);
  });

  it('bounds: declared shapes move, attached straight connectors follow; others are caught', () => {
    const out = edited([{ op: 'setShapeBounds', id: 's1-5', x: 6000000 }]);
    const exp: EditExpectations = {
      allowedParts: SLIDES,
      expectedBounds: new Map([['s1-5', { x: 6000000 }]]),
    };
    expect(kinds(verifyEdit(ORIGINAL, out, exp))).toEqual([]);
    expect(kinds(verifyEdit(ORIGINAL, out, { allowedParts: SLIDES }))).toEqual([
      expect.stringMatching(/^geometry s1-5: bounds/),
      expect.stringMatching(/^geometry s1-6: bounds/),
    ]);
    // a wrong target and an unrelated move are caught
    const wrong = verifyEdit(ORIGINAL, out, {
      allowedParts: SLIDES,
      expectedBounds: new Map([['s1-5', { x: 6000000, y: 0 }]]),
    });
    expect(kinds(wrong)).toEqual([expect.stringMatching(/^geometry s1-5: bounds .*\(expected/)]);
    const extra = edited([
      { op: 'setShapeBounds', id: 's1-5', x: 6000000 },
      { op: 'setShapeBounds', id: 's1-10', y: 0 },
    ]);
    expect(kinds(verifyEdit(ORIGINAL, extra, exp))).toEqual([
      expect.stringMatching(/^geometry s1-10: bounds/),
    ]);
    // a connector not attached to a moved shape may not move
    const conn = edited([
      { op: 'setShapeBounds', id: 's1-5', x: 6000000 },
      { op: 'setShapeBounds', id: 's1-7', x: 0 },
    ]);
    expect(kinds(verifyEdit(ORIGINAL, conn, exp))).toEqual([
      expect.stringMatching(/^geometry s1-7: bounds/),
    ]);
    // group children: rounding in group space is tolerated
    const child = edited([{ op: 'setShapeBounds', id: 's1-9', y: 4500001 }]);
    expect(
      kinds(
        verifyEdit(ORIGINAL, child, {
          allowedParts: SLIDES,
          expectedBounds: new Map([['s1-9', { y: 4500001 }]]),
        }),
      ),
    ).toEqual([]);
  });

  it('text: declared paragraphs may change text and run structure, not formatting', () => {
    const out = edited([
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 3, end: 15, text: '20% on $5m' },
    ]);
    const exp: EditExpectations = {
      allowedParts: SLIDES,
      expectedText: new Map([['s1-4/p0', 'Up 20% on $5m\nNext']]),
    };
    expect(kinds(verifyEdit(ORIGINAL, out, exp))).toEqual([]);
    expect(kinds(verifyEdit(ORIGINAL, out, { allowedParts: SLIDES }))).toEqual([
      'runs s1-4/p0: runs [4/p0/r0:text,4/p0/r1:text,4/p0/r2:break,4/p0/r3:text] → [4/p0/r0:text,4/p0/r1:break,4/p0/r2:text]',
    ]);
    expect(
      kinds(
        verifyEdit(ORIGINAL, out, {
          allowedParts: SLIDES,
          expectedText: new Map([['s1-4/p0', 'Up 20% on $6m\nNext']]),
        }),
      ),
    ).toEqual(['text s1-4/p0: text "Up 20% on $5m\\nNext" (expected "Up 20% on $6m\\nNext")']);
    // a formatting change inside the declared paragraph is caught
    const bolder = edited([
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 3, end: 15, text: '20% on $5m' },
      size('s1-4/p0/r2', 40),
    ]);
    expect(kinds(verifyEdit(ORIGINAL, bolder, exp))).toEqual([
      'runs s1-4/p0/r2: formatting of the text run is not one the paragraph had',
    ]);
    // a removed line break is caught (fields and breaks must stay in order)
    const nobr = edited([
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 15, end: 16, text: '' },
    ]);
    expect(
      kinds(
        verifyEdit(ORIGINAL, nobr, {
          allowedParts: SLIDES,
          expectedText: new Map([['s1-4/p0', 'Up 12% on $4.5m\nNext']]),
        }),
      ),
    ).toEqual([
      'text s1-4/p0: text "Up 12% on $4.5mNext" (expected "Up 12% on $4.5m\\nNext")',
      'runs s1-4/p0: line breaks and fields [break] → []',
    ]);
    // other paragraphs stay compared
    const other = edited([
      { op: 'replaceInParagraph', paragraphId: 's1-4/p0', start: 3, end: 15, text: '20% on $5m' },
      { op: 'replaceText', runId: 's1-4/p1/r0', from: 0, to: 1, text: 's' },
    ]);
    expect(kinds(verifyEdit(ORIGINAL, other, exp))).toEqual(['text s1-4/p1/r0: text changed']);
  });

  it('deleted shapes must be gone; their media may go when declared', () => {
    const out = edited([{ op: 'deleteShape', id: 's1-10' }]);
    const exp: EditExpectations = {
      allowedParts: (p) => p.startsWith('/ppt/slides/'),
      deletedShapes: new Set(['s1-10']),
      partMayGo: (p) => p.startsWith('/ppt/media/'),
    };
    expect(kinds(verifyEdit(ORIGINAL, out, exp))).toEqual([]);
    const counts = [
      'integrity : COUNT_CHANGED: partCount changed from 13 to 12',
      'integrity : COUNT_CHANGED: relationshipCount changed from 11 to 10',
      'part /ppt/media/image1.png: part removed',
    ];
    expect(
      kinds(
        verifyEdit(ORIGINAL, out, {
          allowedParts: exp.allowedParts,
          deletedShapes: new Set(['s1-10']),
        }),
      ),
    ).toEqual(counts);
    expect(kinds(verifyEdit(ORIGINAL, out, { allowedParts: () => true }))).toEqual([
      ...counts,
      expect.stringMatching(/^shapes slide 1: shapes/),
    ]);
    // declared but still there
    const none = edited([]);
    expect(kinds(verifyEdit(ORIGINAL, none, exp))).toEqual([
      'shapes s1-10: shape was expected to be deleted',
    ]);
    // another shape deleted too
    const two = edited([
      { op: 'deleteShape', id: 's1-10' },
      { op: 'deleteShape', id: 's1-9' },
    ]);
    expect(kinds(verifyEdit(ORIGINAL, two, exp))).toEqual([
      expect.stringMatching(/^shapes slide 1: shapes/),
    ]);
  });

  it('footer placeholders may change only on declared slides', () => {
    const base = buildEditDeck({ layouts: [FOOTER_LAYOUT, DEFAULT_LAYOUT] });
    const out = edited(
      [{ op: 'setFooterElements', slides: [1, 2], slideNumber: true, footerText: 'Hi' }],
      base,
    );
    const exp: EditExpectations = {
      allowedParts: (p) => p.startsWith('/ppt/slides/') || p.startsWith('/ppt/slideMasters/'),
      footerMayChange: () => true,
    };
    expect(kinds(verifyEdit(base, out, exp))).toEqual([]);
    expect(kinds(verifyEdit(base, out, { ...exp, footerMayChange: (i) => i === 1 }))).toEqual([
      expect.stringMatching(/^shapes slide 2: shapes/),
    ]);
    // a non-placeholder shape added on a footer slide is still caught
    const added = patch(out);
    added.replace('ppt/slides/slide1.xml', '</p:spTree>', `${rect(90, 0, 0, 1, 1, '')}</p:spTree>`);
    expect(kinds(verifyEdit(base, added.bytes(), exp))).toEqual([
      expect.stringMatching(/^shapes slide 1: shapes/),
    ]);
  });

  it('footer changes are limited to the placeholder kinds declared', () => {
    const base = buildEditDeck({ layouts: [FOOTER_LAYOUT, DEFAULT_LAYOUT] });
    const exp: EditExpectations = {
      allowedParts: (p) => p.startsWith('/ppt/slides/') || p.startsWith('/ppt/slideMasters/'),
      footerMayChange: () => true,
      footerTypes: new Set(['sldNum']),
    };
    const numbers = edited([{ op: 'setFooterElements', slides: [1], slideNumber: true }], base);
    expect(kinds(verifyEdit(base, numbers, exp))).toEqual([]);
    // a footer placeholder added as well is caught when only slide numbers were declared
    const both = edited(
      [{ op: 'setFooterElements', slides: [1], slideNumber: true, footerText: 'Hi' }],
      base,
    );
    expect(kinds(verifyEdit(base, both, exp))).toEqual([
      expect.stringMatching(/^shapes slide 1: shapes/),
    ]);
    expect(
      kinds(verifyEdit(base, both, { ...exp, footerTypes: new Set(['sldNum', 'ftr']) })),
    ).toEqual([]);
  });

  it('theme colour changes: theme references compare by reference, literal colours by value', () => {
    const out = edited([
      {
        op: 'setThemeColours',
        theme: '/ppt/theme/theme1.xml',
        colours: { accent1: '101010', dk1: '202020' },
      },
    ]);
    const theme = (p: string): boolean => p === '/ppt/theme/theme1.xml';
    expect(
      kinds(verifyEdit(ORIGINAL, out, { allowedParts: theme, themeColoursChanged: true })),
    ).toEqual([]);
    expect(kinds(verifyEdit(ORIGINAL, out, { allowedParts: theme })).length).toBeGreaterThan(0);
    const lit = edited([
      { op: 'setThemeColours', theme: '/ppt/theme/theme1.xml', colours: { accent1: '101010' } },
      { op: 'setColour', target: { kind: 'shapeLine', id: 's1-4' }, colour: { srgb: '00FF00' } },
    ]);
    expect(
      kinds(
        verifyEdit(ORIGINAL, lit, {
          allowedParts: (p) => theme(p) || SLIDES(p),
          themeColoursChanged: true,
        }),
      ),
    ).toEqual([expect.stringMatching(/^geometry s1-4: outline/)]);
  });

  it('picture crops: compared unless declared', () => {
    const fit: Operation = {
      op: 'setPictureFit',
      id: 's1-10',
      bounds: { x: 7250000, y: 3000000, cx: 1500000, cy: 1000000 },
      srcRect: { l: 1000, t: 0, r: 0, b: 0 },
    };
    const out = edited([fit]);
    const bounds = new Map([['s1-10', { x: 7250000, cx: 1500000 }]]);
    expect(
      kinds(
        verifyEdit(ORIGINAL, out, {
          allowedParts: SLIDES,
          expectedBounds: bounds,
          expectedCrops: new Map([['s1-10', { l: 1000, t: 0, r: 0, b: 0 }]]),
        }),
      ),
    ).toEqual([]);
    expect(
      kinds(verifyEdit(ORIGINAL, out, { allowedParts: SLIDES, expectedBounds: bounds })),
    ).toEqual(['geometry s1-10: crop {"l":0,"t":0,"r":0,"b":0} → {"l":1000,"t":0,"r":0,"b":0}']);
    expect(
      kinds(
        verifyEdit(ORIGINAL, out, {
          allowedParts: SLIDES,
          expectedBounds: bounds,
          expectedCrops: new Map([['s1-10', null]]),
        }),
      ),
    ).toEqual([
      'geometry s1-10: crop {"l":0,"t":0,"r":0,"b":0} → {"l":1000,"t":0,"r":0,"b":0} (expected {"l":0,"t":0,"r":0,"b":0})',
    ]);
  });
});
