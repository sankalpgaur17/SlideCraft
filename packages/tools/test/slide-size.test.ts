import { describe, expect, it } from 'vitest';
import { verifyPackage } from '@slidecraft/pptx-core';
import {
  analyseSlideSize,
  aspectOf,
  convertSlideSize,
  SLIDE_SIZES,
  ToolError,
} from '../src/index.js';
import {
  buildDeck,
  DEFAULT_LAYOUT,
  sp,
  txBody,
} from '../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { para, reopen, run } from './helpers.js';
import { deck43, rect } from './helpers/slide-size-deck.js';

describe('aspectOf and options', () => {
  it('names the two slide shapes and refuses other targets', () => {
    expect(aspectOf(SLIDE_SIZES['16:9'])).toBe('16:9');
    expect(aspectOf({ cx: 9144000, cy: 5143500 })).toBe('16:9');
    expect(aspectOf(SLIDE_SIZES['4:3'])).toBe('4:3');
    expect(aspectOf({ cx: 7560000, cy: 10692000 })).toBe('other');
    expect(() => convertSlideSize(deck43(), { to: '21:9' as never })).toThrow(ToolError);
    expect(() => analyseSlideSize(reopen(deck43()), undefined as never)).toThrow(/16:9/);
  });
});

describe('convertSlideSize 4:3 → 16:9', () => {
  const input = deck43();
  const result = convertSlideSize(input, { to: '16:9' });
  const out = reopen(result.bytes);
  const b = (id: string) => out.resolveShape(id).bounds.value;
  const dx = (12192000 - 9144000) / 2;

  it('changes the size and moves every shape by the rules; verified', () => {
    expect(verifyPackage(result.bytes).ok).toBe(true);
    expect(result.verify.ok).toBe(true);
    expect(out.slideSize).toEqual({ cx: 12192000, cy: 6858000 });
    // placeholders stretch with the layout (inherited and own)
    expect(b('s1-2')).toEqual({ x: 1117600, y: 365125, cx: 14020800, cy: 1325563 });
    expect(b('s1-3')).toEqual({ x: 609600, y: 1600200, cx: 10972800, cy: 4525963 });
    // text box, picture and group keep their size and are re-centred
    expect(b('s1-4')).toEqual({ x: 500000 + dx, y: 2000000, cx: 4000000, cy: 400000 });
    expect(b('s1-6')).toEqual({ x: 7000000 + dx, y: 3000000, cx: 2000000, cy: 1000000 });
    expect(b('s1-7')!.x).toBe(1000000 + dx);
    expect(b('s1-8')).toEqual({ x: 1200000 + dx, y: 5200000, cx: 400000, cy: 200000 });
    // the full-width bar stretches; a rotated one does not
    expect(b('s1-5')).toEqual({ x: 0, y: 6400000, cx: 12192000, cy: 200000 });
    expect(b('s1-11')!.cx).toBe(9144000);
    // the line between two moved boxes moves with them
    expect(b('s1-9')).toEqual({ x: 4500000 + dx, y: 2200000, cx: 1000000, cy: 0 });
    // the picture placeholder keeps its proportions inside its stretched box
    const pic = b('s1-12')!;
    expect(pic.cx / pic.cy).toBeCloseTo(1, 5);
    expect(pic.cx).toBe(2000000);
    expect(Math.abs(pic.x + pic.cx / 2 - (7000000 * 4) / 3)).toBeLessThan(2);
  });

  it('reports the slides, the stretched background and no shape off the slide', () => {
    const r = result.report;
    expect(r.fixed.map((f) => f.text)).toEqual(['10.00 × 7.50 in → 13.33 × 7.50 in', 'Slide 1']);
    expect(r.fixed[1]!.detail).toBe(
      '2 shapes stretched with the layout, 6 shapes re-centred, 1 shape stretched, 1 shape fitted at its proportions',
    );
    expect(r.unsure.map((u) => u.reason)).toEqual(['backgroundStretched']);
    expect(r.kept).toEqual([]);
  });
});

describe('convertSlideSize 16:9 → 4:3', () => {
  it('lists shapes that would fall off the slide and keeps unknown positions', () => {
    const input = buildDeck({
      slides: [
        {
          xml: slideXml(
            rect(4, 11000000, 1000000, 1000000, 500000) +
              rect(5, 0, 0, 12192000, 300000) +
              sp({ id: 6, name: 'Floating', inner: txBody(para(run('x'))) }),
          ),
        },
      ],
    });
    const r = convertSlideSize(input, { to: '4:3' });
    const out = reopen(r.bytes);
    expect(out.slideSize).toEqual(SLIDE_SIZES['4:3']);
    expect(out.resolveShape('s1-4').bounds.value!.x).toBe(11000000 - 1524000);
    expect(out.resolveShape('s1-5').bounds.value!.cx).toBe(9144000);
    expect(r.report.unsure.map((u) => [u.id, u.reason])).toEqual([['s1-4', 'offSlide']]);
    expect(r.report.kept.map((k) => [k.id, k.reason])).toEqual([['s1-6', 'unknownPosition']]);
  });

  it('leaves a deck that already has the size unchanged', () => {
    const input = buildDeck({
      layouts: [DEFAULT_LAYOUT],
      slides: [{ xml: slideXml(rect(4, 0, 0, 10, 10)) }],
    });
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.changes).toEqual([]);
    expect(r.report.notes).toEqual([
      'The slides are already 16:9 (13.33 × 7.50 in); nothing changed.',
    ]);
    expect(r.report.fixed).toEqual([]);
  });
});
