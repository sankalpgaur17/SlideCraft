import { describe, expect, it } from 'vitest';
import {
  estimateFit,
  FitGate,
  fitItems,
  fitRegressions,
  fitSnapshot,
  textWidthPt,
  unchangedResult,
} from '../src/index.js';
import type { FixReport } from '../src/index.js';
import { bytesOf, deckOf, para, run, tbox, words } from './helpers.js';

const PT = 12700;
const sz = (pt: number, bold = false): string => ` sz="${pt * 100}"${bold ? ' b="1"' : ''}`;

const latin = (f: string) => `<a:latin typeface="${f}"/>`;
const heading = (t: string, pt = 15, font = 'Calibri') => para(run(t, sz(pt, true), latin(font)));
const CARD = { x: 50, y: 108, w: 126, h: 29 };

describe('estimateFit', () => {
  it('fits a short heading in a tight card box on one line', () => {
    const deck = deckOf([tbox(5, CARD, heading('1  Overview'))]);
    const e = estimateFit(deck, 's1-5')!;
    expect(e.fits).toBe(true);
    expect(e.lines).toBe(1);
    expect(e.paragraphLines).toEqual([1]);
    expect(e.needPt).toBeCloseTo(18, 5);
    expect(e.availablePt).toBeCloseTo(29 * 0.92, 5);
    expect(e.widthPt).toBeCloseTo(126 * 0.92, 5);
  });

  it('does not fit a long heading that wraps in the same box', () => {
    const deck = deckOf([tbox(5, CARD, heading('Owner and approver alerts by email'))]);
    const e = estimateFit(deck, 's1-5')!;
    expect(e.fits).toBe(false);
    expect(e.lines).toBeGreaterThan(1);
  });

  it('measures Cambria wider than Calibri, bold wider than regular, unknown fonts wide', () => {
    const t = 'Four key numbers';
    expect(textWidthPt(t, 'Cambria', true, 15)).toBeGreaterThan(
      textWidthPt(t, 'Calibri', true, 15),
    );
    expect(textWidthPt(t, 'Calibri', true, 15)).toBeGreaterThan(
      textWidthPt(t, 'Calibri', false, 15),
    );
    expect(textWidthPt(t, 'Some Brand Font', false, 15)).toBeGreaterThan(
      textWidthPt(t, 'Arial', false, 15),
    );
    expect(textWidthPt('ABC', 'Calibri', false, 10)).toBeGreaterThan(
      textWidthPt('abc', 'Calibri', false, 10),
    );
    expect(textWidthPt('iii', 'Courier New', false, 10)).toBeCloseTo(18, 5);
    expect(textWidthPt('日本', 'Calibri', false, 10)).toBe(20);
    expect(textWidthPt('a b', 'Calibri', false, 10, 1)).toBeGreaterThan(
      textWidthPt('a b', 'Calibri', false, 10),
    );
    // a heading that just fits in Calibri wraps in Cambria
    const box = { ...CARD, w: 118 };
    const deck = deckOf([tbox(5, box, heading('3  Master Upload'))]);
    const runId = 's1-5/p0/r0';
    expect(estimateFit(deck, 's1-5')!.fits).toBe(true);
    const cambria = estimateFit(deck, 's1-5', {
      runs: new Map([[runId, { font: 'Cambria' }]]),
    })!;
    expect(cambria.lines).toBe(2);
    expect(cambria.fits).toBe(false);
  });

  it('answers what-if sizes, fonts and boxes', () => {
    const deck = deckOf([tbox(5, CARD, heading('1  Overview'))]);
    const runs = new Map([['s1-5/p0/r0', { size: 24 }]]);
    expect(estimateFit(deck, 's1-5', { runs })!.fits).toBe(false);
    expect(estimateFit(deck, 's1-5', { runs, bounds: { cy: 60 * PT } })!.fits).toBe(true);
    expect(
      estimateFit(deck, 's1-5', { runs: new Map([['s1-5/p0/r0', { bold: false }]]) })!.fits,
    ).toBe(true);
    // no margin: borderline text counts as fitting
    expect(estimateFit(deck, 's1-5', { margin: 0 })!.availablePt).toBe(29);
  });

  it('honours normAutofit font scale and line reduction', () => {
    const long = para(run('word '.repeat(40), sz(14)));
    const plain = deckOf([tbox(5, { x: 0, y: 0, w: 200, h: 60 }, long)]);
    expect(estimateFit(plain, 's1-5')!.fits).toBe(false);
    const shrunk = deckOf([
      tbox(
        5,
        { x: 0, y: 0, w: 200, h: 60 },
        long,
        'lIns="0" tIns="0" rIns="0" bIns="0"',
        '<a:normAutofit fontScale="40000" lnSpcReduction="20000"/>',
      ),
    ]);
    expect(estimateFit(shrunk, 's1-5')!.fits).toBe(true);
  });

  it('keeps wrap="none" text on one line and checks its width', () => {
    const text = para(run('A label far wider than its little box', sz(14)));
    const deck = deckOf([
      tbox(
        5,
        { x: 0, y: 0, w: 60, h: 30 },
        text,
        'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"',
      ) +
        tbox(
          6,
          { x: 0, y: 100, w: 400, h: 30 },
          text,
          'wrap="none" lIns="0" tIns="0" rIns="0" bIns="0"',
        ),
    ]);
    const narrow = estimateFit(deck, 's1-5')!;
    expect(narrow.lines).toBe(1);
    expect(narrow.fits).toBe(false);
    expect(narrow.area.w).toBeGreaterThan(60);
    expect(estimateFit(deck, 's1-6')!.fits).toBe(true);
  });

  it('adds up paragraphs, line breaks, spacing and indents', () => {
    const paras =
      para(run('First', sz(10))) +
      `<a:p><a:pPr><a:lnSpc><a:spcPts val="2000"/></a:lnSpc><a:spcBef><a:spcPts val="600"/></a:spcBef></a:pPr>${run('Second', sz(10))}<a:br><a:rPr lang="en-US"/></a:br>${run('line', sz(10))}</a:p>` +
      `<a:p><a:pPr marL="${100 * PT}" indent="0"><a:spcAft><a:spcPct val="50000"/></a:spcAft></a:pPr>${run('Indented words that wrap', sz(10))}</a:p>` +
      '<a:p><a:endParaRPr lang="en-US"/></a:p>';
    const deck = deckOf([tbox(5, { x: 0, y: 0, w: 160, h: 200 }, paras)]);
    const e = estimateFit(deck, 's1-5')!;
    expect(e.paragraphLines).toEqual([1, 2, 3, 1]);
    // 12 + (2 × 20 + 6) + (3 × 12 + 5) + 12 (the empty paragraph takes the last size)
    expect(e.needPt).toBeCloseTo(12 + 46 + 41 + 12, 5);
    expect(e.lines).toBe(7);
  });

  it('breaks a word longer than the line between letters', () => {
    const deck = deckOf([
      tbox(5, { x: 0, y: 0, w: 40, h: 200 }, para(run('x'.repeat(40), sz(10)))),
    ]);
    expect(estimateFit(deck, 's1-5')!.lines).toBeGreaterThan(4);
  });

  it('breaks Japanese text between any two characters, filling each line', () => {
    // 10 full-width characters of 10 pt in a 46 pt line (42.3 pt after the margin): 4 per line
    const deck = deckOf([
      tbox(5, { x: 0, y: 0, w: 46, h: 200 }, para(run('ab 四半期の業績と見通し', sz(10)))),
    ]);
    expect(estimateFit(deck, 's1-5')!.lines).toBe(3);
  });

  it('measures Devanagari letters wider than Latin ones; combining signs take no width', () => {
    expect(textWidthPt('नमस्ते', 'Calibri', false, 10)).toBeGreaterThan(
      textWidthPt('abcd', 'Calibri', false, 10),
    );
    expect(textWidthPt('क्', 'Calibri', false, 10)).toBe(textWidthPt('क', 'Calibri', false, 10));
  });

  it('places the text area by the vertical anchor; growing boxes always fit', () => {
    const p = para(run('Hi', sz(10)));
    const at = (anchor: string, kids = '') =>
      estimateFit(
        deckOf([
          tbox(
            5,
            { x: 0, y: 0, w: 100, h: 100 },
            p,
            `lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"`,
            kids,
          ),
        ]),
        's1-5',
      )!.area;
    expect(at('t').y).toBe(0);
    expect(at('b').y).toBeCloseTo(88, 5);
    expect(at('ctr').y).toBeCloseTo(44, 5);
    const grow = estimateFit(
      deckOf([
        tbox(
          5,
          { x: 0, y: 0, w: 20, h: 5 },
          para(run('word '.repeat(30), sz(20))),
          'anchor="b"',
          '<a:spAutoFit/>',
        ),
      ]),
      's1-5',
    )!;
    expect(grow.fits).toBe(true);
    expect(grow.area.y).toBeCloseTo(3.6, 5);
  });

  it('cannot judge rotated, vertical, empty or table shapes', () => {
    const t = para(run('Text', sz(10)));
    const deck = deckOf([
      tbox(5, CARD, t, 'lIns="0"', '', ' rot="5400000"') +
        tbox(6, CARD, t, 'vert="vert270"') +
        tbox(7, CARD, '<a:p><a:r><a:rPr lang="en-US"/><a:t> </a:t></a:r></a:p>') +
        tbox(8, CARD, t, 'lIns="0"', '', ' rot="10800000"'),
    ]);
    expect(estimateFit(deck, 's1-5')).toBeNull();
    expect(estimateFit(deck, 's1-6')).toBeNull();
    expect(estimateFit(deck, 's1-7')).toBeNull();
    expect(estimateFit(deck, 's1-8')).not.toBeNull();
  });
});

describe('fit report', () => {
  const two = (headingText: string, gap = 3) =>
    bytesOf([
      tbox(5, CARD, heading(headingText)) +
        tbox(
          6,
          { ...CARD, y: CARD.y + CARD.h + gap, h: 54 },
          para(run('Body text under it', sz(12))),
        ),
    ]);

  it('lists text shapes and overlapping text areas', () => {
    const snap = fitSnapshot(
      deckOf([
        tbox(5, CARD, heading('1  Overview')) +
          tbox(6, { ...CARD, y: CARD.y + 10 }, heading('Other')),
      ]),
    );
    expect([...snap.shapes.keys()]).toEqual(['s1-5', 's1-6']);
    expect(snap.shapes.get('s1-5')).toMatchObject({
      slide: 1,
      text: '1 Overview',
      fits: true,
      lines: 1,
    });
    expect([...snap.overlaps.keys()]).toEqual(['s1-5|s1-6']);
    expect(snap.overlaps.get('s1-5|s1-6')).toBeGreaterThan(0);
  });

  it('finds text that no longer fits, wraps or newly overlaps', () => {
    const before = new FitGate(two('1  Overview')).before;
    const after = new FitGate(two('1  Overview of everything we run today')).before;
    const regs = fitRegressions(before, after);
    expect(regs.map((r) => [r.shapeId, r.kind, r.other])).toEqual([
      ['s1-5', 'overflow', undefined],
      ['s1-5', 'overlap', 's1-6'],
      ['s1-6', 'overlap', 's1-5'],
    ]);
    // the same deck has no regressions against itself
    expect(fitRegressions(before, before)).toEqual([]);
  });

  it('flags smaller text that puts more words under a card that already covered it', () => {
    // a body box running under a card on its right; at a smaller size more of its words sit there
    const body = (pt: number) =>
      tbox(5, { x: 30, y: 100, w: 620, h: 200 }, para(run(words(60, 'pipeline'), sz(pt))));
    const card = tbox(6, { x: 520, y: 100, w: 160, h: 60 }, para(run('Revenue grew 18%', sz(12))));
    const deck = (pt: number) => fitSnapshot(deckOf([body(pt) + card]));
    const regs = fitRegressions(deck(24), deck(20));
    expect(regs.map((r) => [r.shapeId, r.kind, r.other])).toContainEqual([
      's1-5',
      'overlap',
      's1-6',
    ]);
    // the card itself did not change, so only the body is blamed
    expect(regs.filter((r) => r.shapeId === 's1-6')).toEqual([]);
  });

  it('flags any change to text already under a card (the estimate cannot vouch for it)', () => {
    // LibreOffice wraps fonts differently: a small nudge of a body already under a card can put
    // more words under it even when the estimate says fewer, so no change is accepted there
    const body = (y: number, colour = '1F4E79') =>
      tbox(
        5,
        { x: 30, y, w: 620, h: 200 },
        para(
          run(
            words(30, 'pipeline'),
            sz(20),
            `<a:solidFill><a:srgbClr val="${colour}"/></a:solidFill>`,
          ),
        ),
      );
    const card = tbox(6, { x: 520, y: 100, w: 160, h: 60 }, para(run('Revenue grew 18%', sz(12))));
    const deck = (y: number, colour?: string) => fitSnapshot(deckOf([body(y, colour) + card]));
    const moved = fitRegressions(deck(100), deck(104));
    expect(moved.map((r) => [r.shapeId, r.kind, r.other])).toEqual([['s1-5', 'overlap', 's1-6']]);
    // a colour change in place is fine
    expect(fitRegressions(deck(100), deck(100, '44546A'))).toEqual([]);
  });

  it('flags one-line text that wraps although it still fits', () => {
    const tall = { ...CARD, h: 80 };
    const before = fitSnapshot(deckOf([tbox(5, tall, heading('Owner alerts'))]));
    const after = fitSnapshot(deckOf([tbox(5, tall, heading('Owner and approver alerts'))]));
    expect(fitRegressions(before, after)).toMatchObject([{ shapeId: 's1-5', kind: 'moreLines' }]);
  });

  it('counts text that already overlapped other text and now overlaps it clearly more', () => {
    // a card already sitting on the last line of a body; bigger body text runs further under it
    const body = { x: 50, y: 100, w: 300, h: 120 };
    const card = { x: 60, y: 120, w: 150, h: 120 };
    const words = 'Revenue grew strongly this year across every region we serve today';
    const at = (pt: number) =>
      fitSnapshot(
        deckOf([tbox(5, body, para(run(words, sz(pt)))) + tbox(6, card, para(run(words, sz(10))))]),
      );
    const before = at(12);
    expect(before.overlaps.has('s1-5|s1-6')).toBe(true);
    expect(fitRegressions(before, at(12))).toEqual([]);
    expect(fitRegressions(before, at(20)).map((r) => [r.shapeId, r.kind])).toEqual([
      ['s1-5', 'overlap'],
      ['s1-6', 'overlap'],
    ]);
  });

  it('measures overlaps paragraph by paragraph: a short line beside a card does not count', () => {
    const body = { x: 50, y: 100, w: 400, h: 120 };
    const card = { x: 300, y: 100, w: 140, h: 40 };
    const snap = (first: string) =>
      fitSnapshot(
        deckOf([
          tbox(5, body, para(run(first, sz(14))) + para(run('Second line', sz(14)))) +
            tbox(6, card, para(run('Card', sz(12)))),
        ]),
      );
    expect(snap('Short').overlaps.size).toBe(0);
    const long = snap('A much longer first line that runs under the card on the right');
    expect([...long.overlaps.keys()]).toEqual(['s1-5|s1-6']);
    expect(fitRegressions(snap('Short'), long).map((r) => [r.shapeId, r.kind])).toEqual([
      ['s1-5', 'overlap'],
      ['s1-6', 'overlap'],
    ]);
  });

  it('counts text moving onto vertical text the estimate cannot judge, blaming the moved text', () => {
    const vert = tbox(
      6,
      { x: 300, y: 100, w: 40, h: 200 },
      para(run('Vertical label', sz(12))),
      'vert="eaVert" wrap="square"',
    );
    const at = (t: string) =>
      fitSnapshot(deckOf([tbox(5, { x: 50, y: 100, w: 300, h: 40 }, para(run(t, sz(14)))) + vert]));
    const before = at('Short');
    expect(before.obstacles?.has('s1-6')).toBe(true);
    const after = at('A much longer line that runs onto the label');
    expect(fitRegressions(before, after).map((r) => [r.shapeId, r.kind, r.other])).toEqual([
      ['s1-5', 'overlap', 's1-6'],
    ]);
  });

  it('ignores text that overflowed before and does not overflow more', () => {
    const before = fitSnapshot(
      deckOf([tbox(5, CARD, heading('Owner and approver alerts by email'))]),
    );
    expect(fitRegressions(before, before)).toEqual([]);
    expect(fitRegressions(before, { shapes: new Map(), overlaps: new Map() })).toEqual([]);
  });
});

describe('FitGate', () => {
  const ok = bytesOf([
    tbox(5, CARD, heading('1  Overview')) + tbox(6, { ...CARD, x: 300 }, heading('2  Data')),
  ]);
  const bad = bytesOf([
    tbox(5, CARD, heading('1  Overview of everything we run')) +
      tbox(6, { ...CARD, x: 300 }, heading('2  Data')),
  ]);
  const report = (): FixReport => ({ fixed: [], kept: [], unsure: [], notes: [] });

  it('re-runs leaving out the shapes that got worse, and lists them for review', async () => {
    const calls: string[][] = [];
    const runOnce = (ex: ReadonlySet<string>) => {
      calls.push([...ex]);
      return { bytes: ex.has('s1-5') ? ok : bad, report: report() };
    };
    const g = new FitGate(ok).guard(runOnce)!;
    expect(calls).toEqual([[], ['s1-5']]);
    expect(g.fit).toMatchObject({ shapes: 2, regressions: [] });
    expect(g.fit.excluded.map((r) => r.shapeId)).toEqual(['s1-5']);
    expect(g.result.report.unsure).toEqual([
      {
        id: 's1-5',
        slide: 1,
        text: '1 Overview of everything we run',
        reason: 'wouldNotFit',
        detail: 'Left as it was: the change would make its text no longer fit the box',
      },
    ]);
    const a = await new FitGate(ok).guardAsync(async (ex) => runOnce(ex));
    expect(a!.fit.excluded).toHaveLength(1);
  });

  it('gives up when leaving shapes out does not help', async () => {
    const gate = new FitGate(ok);
    expect(gate.guard(() => ({ bytes: bad, report: report() }))).toBeNull();
    expect(await gate.guardAsync(() => ({ bytes: bad, report: report() }))).toBeNull();
  });

  it('describes each kind once per shape', () => {
    const items = fitItems([
      { shapeId: 'a', slide: 1, text: 'A', kind: 'overlap', other: 'b' },
      { shapeId: 'a', slide: 1, text: 'A', kind: 'overflow' },
      { shapeId: 'c', slide: 2, text: 'C', kind: 'moreLines' },
    ]);
    expect(items.map((i) => [i.id, i.reason, i.signals])).toEqual([
      ['a', 'wouldOverlap', { other: 'b' }],
      ['c', 'wouldWrap', undefined],
    ]);
  });

  it('returns an unchanged copy when no change is safe', () => {
    const r = unchangedResult(ok, report());
    expect(r.bytes).not.toBe(ok);
    expect(r.bytes).toEqual(ok);
    expect(r.changes).toEqual([]);
    expect(r.verify.ok).toBe(true);
    expect(r.report.notes[0]).toMatch(/No changes were made/);
  });
});
