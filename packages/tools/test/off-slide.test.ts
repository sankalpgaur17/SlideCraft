import { describe, expect, it } from 'vitest';
import { analyseOffSlide, fixOffSlide } from '../src/index.js';
import { buildDeck } from '../../pptx-core/test/helpers/deck-builder.js';
import { connector } from '../../pptx-core/test/helpers/edit-decks.js';
import { GP, NSDECL } from '../../pptx-core/test/helpers/shape-deck.js';
import { timing } from '../../pptx-core/test/helpers/structure-decks.js';
import { reopen, shapeAt } from './helpers.js';

const W = 12192000;
const H = 6858000;
const sld = (tree: string, tail = ''): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld>${tail}</p:sld>`;
const text = (t: string) => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${t}</a:t></a:r></a:p>`;

function deckBytes(): Uint8Array {
  const s1 = sld(
    shapeAt(10, { x: W + 100000, y: 1000000, cx: 2000000, cy: 500000 }, { paras: text('Right') }) +
      shapeAt(11, { x: 1000000, y: -900000, cx: 2000000, cy: 800000 }, { paras: text('Above') }) +
      shapeAt(
        12,
        { x: W - 1000000, y: 1000000, cx: 2000000, cy: 500000 },
        { paras: text('Half') },
      ) +
      shapeAt(
        13,
        { x: -3000000, y: 2000000, cx: 2000000, cy: 500000 },
        { xfrmAttrs: ' rot="5400000"' },
      ) +
      shapeAt(
        14,
        { x: -3000000, y: 3000000, cx: 2000000, cy: 500000 },
        { nvExtra: '<a:spLocks noMove="1"/>' },
      ) +
      shapeAt(15, { x: -3000000, y: 4000000, cx: 2000000, cy: 500000 }) + // animated
      connector(16, 'line', { x: W + 10000, y: 100000, cx: 500000, cy: 0 }, null, null) +
      shapeAt(17, { x: 20000000, y: 9000000, cx: 2000000, cy: 500000 }, { nvExtra: '' }) +
      shapeAt(18, { x: 2000000, y: 3000000, cx: 3000000, cy: 1000000 }, { paras: text('One') }) +
      shapeAt(19, { x: 2500000, y: 3200000, cx: 3000000, cy: 1000000 }, { paras: text('Two') }),
    timing([15]),
  );
  return buildDeck({ slides: [{ xml: s1 }] });
}

describe('shapes off the slide', () => {
  it('lists shapes fully outside the slide for review, never moves them, reports overlaps', () => {
    const a = analyseOffSlide(reopen(deckBytes()));
    expect(a.outside.map((m) => m.shapeId)).toEqual(['s1-10', 's1-11', 's1-17']);
    expect(a.outside[0]!.bounds).toMatchObject({ x: W + 100000, y: 1000000 });
    expect(a.kept.map((k) => [k.shapeId, k.reason])).toEqual([
      ['s1-13', 'rotated'],
      ['s1-14', 'locked'],
      ['s1-15', 'animated'],
      ['s1-16', 'connector'],
    ]);
    // overlaps are checked where the shapes are; the half-off box overlaps nothing
    expect(a.overlaps.map((o) => [o.a, o.b])).toEqual([['s1-18', 's1-19']]);
  });

  it('changes nothing, leaves the input alone and lists the decisions', () => {
    const input = deckBytes();
    const copy = input.slice();
    const r = fixOffSlide(input);
    expect(input).toEqual(copy);
    expect(r.verify.ok).toBe(true);
    expect(r.changes).toEqual([]);
    expect(r.report.fixed).toEqual([]);
    expect(r.report.unsure.map((u) => [u.id, u.reason])).toEqual([
      ['s1-10', 'offSlide'],
      ['s1-11', 'offSlide'],
      ['s1-17', 'offSlide'],
      ['s1-18', 'overlap'],
    ]);
    expect(r.report.unsure[0]!.detail).toMatch(/outside the slide/);
    const deck = reopen(r.bytes);
    expect(deck.resolveShape('s1-10').bounds.value).toMatchObject({ x: W + 100000 });
    expect(deck.resolveShape('s1-11').bounds.value).toMatchObject({ x: 1000000, y: -900000 });
  });

  it('a shape bigger than the slide but overlapping it is not outside', () => {
    const big = buildDeck({
      slides: [{ xml: sld(shapeAt(10, { x: -5, y: 0, cx: W * 2, cy: H * 2 })) }],
    });
    expect(analyseOffSlide(reopen(big)).outside).toEqual([]);
  });
});
