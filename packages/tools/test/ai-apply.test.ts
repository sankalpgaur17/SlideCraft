import { describe, expect, it } from 'vitest';
import { applyAiEdits, fitScale, textWidth, tightenText } from '../src/index.js';
import type { AiEdit } from '../src/index.js';
import { batchItems } from '../src/ai-tools/run.js';
import { answering, buildAiDeck, TEXT } from './helpers/ai-deck.js';
import { reopen } from './helpers.js';

const input = buildAiDeck();

describe('applyAiEdits', () => {
  it('applies only the edits the user accepted', async () => {
    const provider = answering((item) => ({
      text:
        item.id === 's1-3/p0'
          ? 'Revenue grew 12% in Q3 on strong demand'
          : item.id === 's5-3/p0'
            ? 'Two new offices and twenty hires before the end of March 2027'
            : item.text,
    }));
    const res = await tightenText({ deck: input, provider });
    expect(res.edits.map((e) => e.id)).toEqual(['s1-3/p0', 's5-3/p0']);
    const one = applyAiEdits(input, [res.edits[1]!], { reason: 'tightenText' });
    expect(one.verify.ok).toBe(true);
    expect(one.applied.map((e) => e.id)).toEqual(['s5-3/p0']);
    const out = reopen(one.bytes);
    expect(out.getParagraph('s1-3/p0').runs[0]!.text).toBe(TEXT.growth);
  });

  it('lists edits the engine refuses and keeps the others', () => {
    const edits: AiEdit[] = [
      { kind: 'paragraph', id: 's1-3/p4', slide: 1, before: 'x', after: 'Link text dropped here' },
      { kind: 'paragraph', id: 's5-3/p0', slide: 5, before: TEXT.s5body, after: 'Short now' },
      { kind: 'paragraph', id: 's9-9/p0', slide: 9, before: 'x', after: 'y' },
    ];
    const res = applyAiEdits(input, edits, { reason: 'test' });
    expect(res.verify.ok).toBe(true);
    expect(res.report.fixed.map((f) => f.id)).toEqual(['s5-3/p0']);
    expect(res.report.unsure.map((u) => [u.id, u.reason])).toEqual([
      ['s1-3/p4', 'engineRefused'],
      ['s9-9/p0', 'engineRefused'],
    ]);
    expect(res.report.unsure[0]!.detail).toContain('website');
  });

  it('undoes an edit the verifier objects to and verifies the rest again', () => {
    const edits: AiEdit[] = [
      // inconsistent: marked decorative but with text (the verifier expects the text)
      { kind: 'altText', id: 's2-2', slide: 2, before: null, after: 'A photo', decorative: true },
      {
        kind: 'altText',
        id: 's2-3',
        slide: 2,
        before: null,
        after: 'A tiny square',
        decorative: false,
      },
    ];
    const res = applyAiEdits(input, edits, { reason: 'altText' });
    expect(res.verify.ok).toBe(true);
    expect(res.report.unsure.map((u) => [u.id, u.reason])).toEqual([['s2-2', 'verifyFailed']]);
    expect(res.applied.map((e) => e.id)).toEqual(['s2-3']);
    expect(reopen(res.bytes).getShape('s2-2').decorative).toBe(false);
  });

  it('shrinks boxes for longer text in 5 % steps from their current scale', () => {
    expect(fitScale('abcd', 'abcd')).toBeNull();
    expect(fitScale('abcdefghij', 'abcdefghijk')).toBe(95);
    expect(fitScale('abcd', 'abcdefgh')).toBe(70);
    expect(fitScale('abcd', 'abcdefgh', 90)).toBe(60);
    expect(fitScale('', 'abc')).toBeNull();
    expect(textWidth('ab\nc')).toBe(3);
    expect(textWidth('日本')).toBeCloseTo(3.8);
    expect(textWidth('a b')).toBe(2.5);
  });
});

describe('batchItems', () => {
  const item = (id: string, slide: number, size = 10, image = false) => ({
    id,
    slide,
    payload: { id, text: 'x'.repeat(size) },
    ...(image ? { image: { mediaType: 'image/png', dataBase64: 'AAAA' } } : {}),
  });
  it('packs whole slides and splits big ones', () => {
    const batches = batchItems(
      [
        item('a', 1),
        item('b', 1),
        item('c', 2),
        item('d', 3, 500),
        item('e', 3, 500),
        item('f', 4),
      ],
      { maxItems: 3, maxChars: 600 },
    );
    expect(batches.map((b) => b.map((i) => i.id))).toEqual([['a', 'b', 'c'], ['d'], ['e', 'f']]);
  });
  it('limits pictures per batch', () => {
    const batches = batchItems(
      [item('a', 1, 1, true), item('b', 1, 1, true), item('c', 1, 1, true)],
      { maxItems: 10, maxChars: 1000, maxImages: 2, maxImageBytes: 100 },
    );
    expect(batches.map((b) => b.length)).toEqual([2, 1]);
  });
});
