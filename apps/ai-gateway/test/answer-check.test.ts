import { describe, expect, it } from 'vitest';
import { answerProblems } from '../src/answer-check.js';

describe('the gateway check of a free answer', () => {
  const input = { settings: {}, items: [{ id: 'a' }, { id: 'b' }] };

  it('accepts answers that use the ids sent, each once (some may be missing)', () => {
    expect(answerProblems({ items: [{ id: 'b' }, { id: 'a' }] }, { input })).toEqual([]);
    expect(answerProblems({ items: [{ id: 'a' }] }, { input })).toEqual([]);
    expect(answerProblems({ items: [] }, { input })).toEqual([]);
  });

  it('refuses unknown and repeated ids', () => {
    expect(
      answerProblems({ items: [{ id: 'a' }, { id: 'zz' }, { id: 'a' }, { x: 1 }] }, { input }),
    ).toEqual(['$.items[1].id: unknown id "zz"', '$.items[2].id: duplicate id "a"']);
  });

  it('says nothing about requests or answers without an id list', () => {
    expect(answerProblems({ items: [{ id: 'zz' }] }, { input: { text: 'x' } })).toEqual([]);
    expect(
      answerProblems({ items: [{ id: 'zz' }] }, { input: { items: [{ text: 'x' }] } }),
    ).toEqual([]);
    expect(answerProblems({ findings: [] }, { input })).toEqual([]);
    expect(answerProblems(null, { input: null })).toEqual([]);
  });
});
