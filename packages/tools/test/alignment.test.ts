import { describe, expect, it } from 'vitest';
import { analyseAlignment, fixAlignment, planAlignment, ToolError } from '../src/index.js';
import { connector } from '../../pptx-core/test/helpers/edit-decks.js';
import { bytesOf, deckOf, para, reopen, run, shapeAt, titlePh } from './helpers.js';

const at = (id: number, x: number, y: number, cx = 2000000, cy = 1000000, opts = {}) =>
  shapeAt(id, { x, y, cx, cy }, opts);

const slide = (): string =>
  titlePh(para(run('Plan'))) +
  at(20, 1000000, 1000000) +
  at(21, 1030000, 2500000) +
  // a row of three with slightly uneven gaps (500000, 580000)
  at(30, 1000000, 4500000, 1500000) +
  at(31, 3000000, 4500000, 1500000) +
  at(32, 5080000, 4500000, 1500000) +
  // a rotated anchor, a locked shape and a movable one sharing a left edge
  at(40, 7000000, 1000000, 2000000, 1000000, { xfrmAttrs: ' rot="5400000"' }) +
  at(41, 7010000, 2500000, 2000000, 1000000, { nvExtra: '<a:spLocks noMove="1"/>' }) +
  at(42, 7030000, 3700000) +
  // nearly aligned (0.077 in apart)
  at(50, 9500000, 5800000, 1000000, 500000) +
  at(51, 9570000, 6400000, 1000000, 400000) +
  connector(60, 'bentConnector3', { x: 3000000, y: 1500000, cx: 100000, cy: 1000000 }, 21, 20);

const boundsIn = (bytes: Uint8Array, id: string) => reopen(bytes).resolveShape(id).bounds.value!;

describe('analyseAlignment', () => {
  it('snaps edges to the median or a fixed anchor and evens out gaps', () => {
    const a = analyseAlignment(deckOf([slide()]));
    expect(a.moves.map((m) => [m.shapeId, m.x, m.y])).toEqual([
      ['s1-21', 1000000, undefined],
      ['s1-31', 3040000, undefined],
      ['s1-42', 7000000, undefined],
    ]);
    expect(a.moves[0]!.why).toEqual(['Left edge aligned (moved 0.03 in)']);
    expect(a.moves[1]!.why[0]).toMatch(/^Spacing evened out in a row of 3/);
    expect(a.kept.map((k) => [k.id, k.reason])).toEqual([['s1-41', 'locked']]);
    expect(a.unsure.map((u) => [u.id, u.reason])).toEqual([['s1-50', 'nearlyAligned']]);
    expect(a.unsure[0]!.signals).toMatchObject({ edge: 'left', offsetEmu: 70000, other: 's1-51' });
    expect(planAlignment(a).expectedBounds.get('s1-21')).toEqual({ x: 1000000 });
  });

  it('validates the tolerance and flags uneven gaps beyond the limit', () => {
    const deck = deckOf([
      at(30, 1000000, 4500000, 1500000) +
        at(31, 3000000, 4500000, 1500000) +
        at(32, 5300000, 4500000, 1500000),
    ]);
    expect(() => analyseAlignment(deck, { tolerance: -1 })).toThrow(ToolError);
    const a = analyseAlignment(deck);
    expect(a.moves).toEqual([]);
    expect(a.unsure.map((u) => [u.reason, u.signals?.direction])).toEqual([['unevenGaps', 'row']]);
  });

  it('leaves a deliberate pair-plus-one row alone (gaps 0.1 in and 0.35 in)', () => {
    const IN = 914400;
    const w = 1500000;
    const deck = deckOf([
      at(30, 1000000, 4500000, w) +
        at(31, 1000000 + w + 0.1 * IN, 4500000, w) +
        at(32, 1000000 + 2 * w + 0.45 * IN, 4500000, w),
    ]);
    const a = analyseAlignment(deck);
    expect(a.moves).toEqual([]);
    expect(a.unsure.map((u) => u.reason)).toEqual(['unevenGaps']);
  });

  it('skips a group without a position of its own with a note', () => {
    const group =
      '<p:grpSp><p:nvGrpSpPr><p:cNvPr id="70" name="Loose group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
      at(71, 1020000, 4000000) +
      '</p:grpSp>';
    const input = bytesOf([at(20, 1000000, 1000000) + at(21, 1030000, 2500000) + group]);
    const r = fixAlignment(input);
    expect(r.verify.ok).toBe(true);
    expect(r.report.fixed.map((f) => f.id)).toEqual(['s1-21']);
    expect(r.report.notes).toEqual([
      'Slide 1: the group "Loose group" has no position of its own, so it was left where it is',
    ]);
  });

  it('evens out a column and ignores full-slide, hidden and inherited-position shapes', () => {
    const hidden =
      '<p:sp><p:nvSpPr><p:cNvPr id="70" name="Hidden" hidden="1"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="1010000" y="100000"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr></p:sp>';
    const a = analyseAlignment(
      deckOf([
        at(10, 0, 0, 12192000, 6858000) +
          hidden +
          at(30, 1000000, 1000000, 1500000, 800000) +
          at(31, 1000000, 2360000, 1500000, 800000) +
          at(32, 1000000, 3800000, 1500000, 800000),
      ]),
    );
    expect(a.moves.map((m) => [m.shapeId, m.y])).toEqual([['s1-31', 2400000]]);
    expect(a.moves[0]!.why[0]).toMatch(/column of 3/);
  });
});

describe('fixAlignment', () => {
  it('moves shapes, keeps connectors honest and verifies', () => {
    const input = bytesOf([slide()]);
    const copy = input.slice();
    const result = fixAlignment(input);
    expect(input).toEqual(copy);
    expect(result.verify.ok).toBe(true);
    expect(boundsIn(result.bytes, 's1-21').x).toBe(1000000);
    expect(boundsIn(result.bytes, 's1-31').x).toBe(3040000);
    expect(boundsIn(result.bytes, 's1-40').x).toBe(7000000);
    expect(boundsIn(result.bytes, 's1-41').x).toBe(7010000);
    expect(result.report.fixed.map((f) => [f.id, f.reason])).toEqual([
      ['s1-21', 'moved'],
      ['s1-31', 'moved'],
      ['s1-42', 'moved'],
    ]);
    expect(result.report.unsure.map((u) => u.reason)).toEqual([
      'nearlyAligned',
      'connectorNotFollowed',
    ]);
    expect(result.report.unsure[1]).toMatchObject({ id: 's1-21', slide: 1 });
  });

  it('is idempotent', () => {
    const first = fixAlignment(bytesOf([slide()]));
    const second = fixAlignment(first.bytes);
    expect(second.changes).toEqual([]);
    expect(second.report.fixed).toEqual([]);
  });
});

describe('fixAlignment run twice', () => {
  it('changes nothing the second time: a shape already sharing an edge stays', async () => {
    const { tbox } = await import('./helpers.js');
    const t = (s: string) => para(run(s, ' sz="1200"'));
    // B's left edge is 2 pt off A's, its right edge 1 pt off once the left one is fixed
    const input = bytesOf([
      tbox(5, { x: 100, y: 100, w: 200, h: 40 }, t('Box A')) +
        tbox(6, { x: 102, y: 200, w: 199, h: 40 }, t('Box B')),
    ]);
    const first = fixAlignment(input);
    expect(first.report.fixed.length).toBeGreaterThan(0);
    const second = fixAlignment(first.bytes);
    expect(second.report.fixed).toEqual([]);
    expect(second.changes).toEqual([]);
  });
});
