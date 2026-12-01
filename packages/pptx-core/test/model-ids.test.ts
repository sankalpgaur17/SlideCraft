import { describe, expect, it } from 'vitest';
import { cellOwnerId, paragraphId, parseId, runId, shapeId } from '../src/model/ids.js';

describe('ids', () => {
  it('builds ids', () => {
    expect(shapeId(4, 12, 1)).toBe('s4-12');
    expect(shapeId(4, 12, 2)).toBe('s4-12~2');
    expect(runId(paragraphId(cellOwnerId('s2-7', 1, 0), 0), 3)).toBe('s2-7/c1,0/p0/r3');
  });

  it('round-trips through parseId', () => {
    expect(parseId('s4-12')).toEqual({ slideIndex: 4, shapeKey: '12' });
    expect(parseId('s4-12~2')).toEqual({ slideIndex: 4, shapeKey: '12~2' });
    expect(parseId('s2-7/c1,0')).toEqual({ slideIndex: 2, shapeKey: '7', cell: [1, 0] });
    expect(parseId('s2-7/p3')).toEqual({ slideIndex: 2, shapeKey: '7', paragraph: 3 });
    expect(parseId('s2-7/c1,0/p0/r3')).toEqual({
      slideIndex: 2,
      shapeKey: '7',
      cell: [1, 0],
      paragraph: 0,
      run: 3,
    });
    expect(parseId(runId(paragraphId('s1-5~3', 2), 4))).toEqual({
      slideIndex: 1,
      shapeKey: '5~3',
      paragraph: 2,
      run: 4,
    });
  });

  it('rejects malformed ids', () => {
    for (const bad of ['x', '', 's1', 's1-', 's1-7/r1', 's1-7/p0/p1', 's-1-7']) {
      expect(parseId(bad)).toBeNull();
    }
  });
});
