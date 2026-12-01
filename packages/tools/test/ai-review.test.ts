import { describe, expect, it } from 'vitest';
import { FakeProvider } from '../src/ai/fake-provider.js';
import type { AiResponse } from '../src/ai/provider.js';
import { buildFixBrief, MAX_BRIEF_CHARS, REVIEW_SYSTEM, reviewFix } from '../src/ai/review.js';
import type { FixBrief } from '../src/ai/review.js';

const reply = (output: unknown): AiResponse => ({
  output,
  usage: { inputTokens: 50, outputTokens: 5 },
  model: 'fake',
});
const brief = (): FixBrief =>
  buildFixBrief({
    runs: [
      { runId: 'a', slide: 1, text: 'Title', role: 'heading', before: 'Arial', after: 'Georgia' },
      {
        runId: 'b',
        slide: 2,
        text: 'x'.repeat(300),
        role: 'body',
        before: 'Times',
        after: 'Arial',
      },
    ],
    kept: ['k'],
    unsure: ['u'],
    changes: [{ id: 'c1', summary: 'Slide 1 title font', targets: ['a'] }],
  });

describe('buildFixBrief', () => {
  it('groups runs per slide, shortens text and stays within the size limit', () => {
    const b = brief();
    expect(b.truncated).toBe(false);
    expect(b.slides.map((s) => s.slide)).toEqual([1, 2]);
    expect(b.slides[1]!.runs[0]!.text).toHaveLength(80);
    expect(b.changes).toEqual([{ changeId: 'c1', summary: 'Slide 1 title font', runs: ['a'] }]);

    const many = buildFixBrief({
      runs: Array.from({ length: 3000 }, (_, i) => ({
        runId: `r${i}`,
        slide: 1 + Math.floor(i / 25),
        text: 'y'.repeat(80),
        role: 'body',
        before: 'Times',
        after: 'Arial',
      })),
      kept: [],
      unsure: [],
      changes: Array.from({ length: 500 }, (_, i) => ({
        id: `c${i}`,
        summary: 'z'.repeat(100),
        targets: [],
      })),
    });
    expect(many.truncated).toBe(true);
    expect(JSON.stringify(many).length).toBeLessThanOrEqual(MAX_BRIEF_CHARS);
    expect(many.slides.every((s) => s.runs.length <= 20)).toBe(true);
  });
});

describe('reviewFix', () => {
  it('returns validated findings from one call', async () => {
    const findings = [
      { changeId: 'c1', issue: 'heading font looks wrong here', action: 'revert' },
      { runId: 'b', issue: 'check this', action: 'flag' },
    ];
    const ai = new FakeProvider([reply({ findings })]);
    const out = await reviewFix(ai, brief());
    expect(out.findings).toEqual(findings);
    expect(out.calls).toBe(1);
    expect(ai.requests[0]!.task).toBe('reviewFontFix');
    expect(ai.requests[0]!.system).toBe(REVIEW_SYSTEM);
    expect(REVIEW_SYSTEM).toContain('data');
  });

  it('rejects unknown ids and a revert without a change id, then falls back', async () => {
    const ai = new FakeProvider([
      reply({ findings: [{ changeId: 'c9', issue: 'x', action: 'revert' }] }),
      reply({ findings: [{ runId: 'b', issue: 'x', action: 'revert' }] }),
    ]);
    const out = await reviewFix(ai, brief());
    expect(out.findings).toEqual([]);
    expect(ai.requests[1]!.input).toMatchObject({
      previousErrors: ['$.findings[0].changeId: unknown id "c9"'],
    });
    expect(out.notes.join(' ')).toContain('revert needs a changeId');
  });

  it('rejects an unknown run id', async () => {
    const ai = new FakeProvider(() =>
      reply({ findings: [{ runId: 'nope', issue: 'x', action: 'flag' }] }),
    );
    const out = await reviewFix(ai, brief());
    expect(out.notes.join(' ')).toContain('unknown id "nope"');
  });

  it('a provider error → no findings and a note', async () => {
    const out = await reviewFix(new FakeProvider(() => new Error('down')), brief());
    expect(out).toMatchObject({ findings: [], calls: 1 });
    expect(out.notes.join(' ')).toContain('down');
  });
});
