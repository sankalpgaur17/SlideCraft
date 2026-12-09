import { describe, expect, it } from 'vitest';
import { FakeProvider } from '../src/index.js';
import { JUDGE_BATCH_ITEMS, judgeItems, MAX_JUDGE_ITEMS } from '../src/ai/judge.js';
import type { JudgeItem } from '../src/ai/judge.js';
import { addAiReport, emptyAiReport, runJudged } from '../src/ai/judged.js';
import type { JudgeCandidate } from '../src/ai/judged.js';
import { emptyReport } from '../src/fixers/common.js';
import { judgeProvider } from './helpers/judge.js';

const item = (id: string, extra: Partial<JudgeItem> = {}): JudgeItem => ({
  id,
  kind: 'colourAccent',
  slide: 1,
  facts: { rgb: 'FF0000' },
  ...extra,
});

describe('judgeItems', () => {
  it('returns the AI decisions, reports usage and passes sensitive through', async () => {
    const p = judgeProvider((it) =>
      it.id === 'a'
        ? { decision: 'apply', reason: 'Close to the theme red' }
        : { decision: 'keep' },
    );
    const r = await judgeItems(p, [item('a'), item('b')], { sensitive: false });
    expect(r.decisions.get('a')).toEqual({
      decision: 'apply',
      reason: 'Close to the theme red',
      source: 'ai',
    });
    expect(r.decisions.get('b')).toMatchObject({ decision: 'keep', source: 'ai' });
    expect(r.info.usage).toEqual({ inputTokens: 100, outputTokens: 20, calls: 1 });
    expect(r.info.providers).toEqual(['fake']);
    const req = p.requests[0]!;
    expect(req.task).toBe('judgeItems');
    expect(req.tier).toBe('strong');
    expect(req.sensitive).toBe(false);
    expect(req.system).toMatch(/untrusted/);
    const input = req.input as { settings: { kinds: Record<string, string> } };
    expect(Object.keys(input.settings.kinds)).toEqual(['colourAccent']);
  });

  it('leaves sensitive unset by default and clips long facts', async () => {
    const p = judgeProvider(() => ({ decision: 'keep' }));
    await judgeItems(p, [item('a', { facts: { text: 'x'.repeat(500), n: 1 / 3, bad: NaN } })]);
    expect('sensitive' in p.requests[0]!).toBe(false);
    const sent = (p.requests[0]!.input as { items: Array<{ facts: Record<string, unknown> }> })
      .items[0]!.facts;
    expect((sent.text as string).length).toBe(200);
    expect(sent.n).toBe(0.333);
    expect(sent.bad).toBeNull();
  });

  it('treats missing answers, unknown ids and bad choices as keep after one retry', async () => {
    const p = new FakeProvider((req) => {
      const items = (req.input as { items: Array<{ id: string }> }).items;
      return {
        output: {
          items: [
            { id: 'nope', decision: 'apply', reason: 'x' },
            ...items
              .filter((i) => i.id === 'c')
              .map((i) => ({ id: i.id, decision: 'apply', choice: 'huge', reason: 'x' })),
          ],
        },
        usage: { inputTokens: 1, outputTokens: 1 },
        model: 'm',
      };
    });
    const r = await judgeItems(p, [item('a'), item('c', { choices: ['title', 'body'] })]);
    expect(p.requests).toHaveLength(2);
    expect((p.requests[1]!.input as { previousErrors: string[] }).previousErrors.join(' ')).toMatch(
      /unknown id/,
    );
    expect(r.decisions.get('a')).toMatchObject({ decision: 'keep', source: 'default' });
    expect(r.decisions.get('c')).toMatchObject({ decision: 'keep', source: 'default' });
  });

  it('accepts a valid choice and rejects an empty reason', async () => {
    const p = judgeProvider((it) =>
      it.id === 'c' ? { decision: 'apply', choice: 'title' } : { decision: 'keep', reason: ' ' },
    );
    const r = await judgeItems(p, [item('c', { choices: ['title', 'body'] }), item('d')]);
    expect(r.decisions.get('c')).toMatchObject({
      decision: 'apply',
      choice: 'title',
      source: 'ai',
    });
    expect(r.decisions.get('d')!.source).toBe('default');
  });

  it('falls back to keep for every item when the provider fails', async () => {
    const p = new FakeProvider([new Error('boom')]);
    const r = await judgeItems(p, [item('a'), item('b')]);
    expect(r.info.failed).toBe(true);
    expect(
      [...r.decisions.values()].every((d) => d.decision === 'keep' && d.source === 'default'),
    ).toBe(true);
  });

  it('keeps the answers of earlier batches when a later batch fails', async () => {
    const answered = judgeProvider(() => ({ decision: 'apply', reason: 'fine' }));
    let n = 0;
    const p = {
      complete: (req: Parameters<typeof answered.complete>[0]) =>
        ++n === 1 ? answered.complete(req) : Promise.reject(new Error('quota exhausted')),
    };
    const many = Array.from({ length: JUDGE_BATCH_ITEMS + 2 }, (_, i) => item(`i${i}`));
    const r = await judgeItems(p, many);
    expect(r.decisions.get('i0')).toEqual({ decision: 'apply', reason: 'fine', source: 'ai' });
    expect(r.decisions.get(`i${JUDGE_BATCH_ITEMS}`)!.source).toBe('default');
    expect(r.decisions.get(`i${JUDGE_BATCH_ITEMS}`)!.reason).toMatch(/could not be reached/);
    expect(r.info.failed).toBe(false);
    expect(r.info.unanswered).toBe(2);
  });

  it('stops at the run deadline: later items keep the rules’ choice, earlier answers stand', async () => {
    const clock = { t: 0 };
    const inner = judgeProvider(() => ({ decision: 'apply', reason: 'fine' }));
    const p = {
      deadline: { at: 1000, now: () => clock.t },
      complete: (req: Parameters<typeof inner.complete>[0]) => {
        clock.t += 2000;
        return inner.complete(req);
      },
    };
    const many = Array.from({ length: JUDGE_BATCH_ITEMS + 2 }, (_, i) => item(`i${i}`));
    const r = await judgeItems(p, many);
    expect(inner.requests).toHaveLength(1);
    expect(r.decisions.get('i0')!.source).toBe('ai');
    const late = r.decisions.get(`i${JUDGE_BATCH_ITEMS}`)!;
    expect(late.source).toBe('default');
    expect(late.reason).toMatch(/ran out of time/i);
    expect(r.info.failed).toBe(false);
    expect(r.info.timedOut).toBe(2);
  });

  it('falls back to keep when the output breaks the schema twice', async () => {
    const p = new FakeProvider(() => ({
      output: { items: [{ id: 'a', decision: 'maybe', reason: 'x' }] },
      usage: { inputTokens: 1, outputTokens: 1 },
      model: 'm',
    }));
    const r = await judgeItems(p, [item('a')]);
    expect(p.requests).toHaveLength(2);
    expect(r.decisions.get('a')!.source).toBe('default');
  });

  it('batches items and caps a run', async () => {
    const p = judgeProvider(() => ({ decision: 'keep' }));
    const many = Array.from({ length: MAX_JUDGE_ITEMS + 5 }, (_, i) => item(`i${i}`));
    const r = await judgeItems(p, many);
    expect(p.requests.length).toBe(Math.ceil(MAX_JUDGE_ITEMS / JUDGE_BATCH_ITEMS));
    expect(r.decisions.size).toBe(MAX_JUDGE_ITEMS + 5);
    expect(r.decisions.get(`i${MAX_JUDGE_ITEMS}`)!.source).toBe('default');
    expect(r.info.notes.join(' ')).toMatch(/over the AI limit/);
  });

  it('makes no call without items and refuses duplicate ids', async () => {
    const p = judgeProvider(() => ({ decision: 'keep' }));
    expect((await judgeItems(p, [])).decisions.size).toBe(0);
    expect(p.requests).toHaveLength(0);
    await expect(judgeItems(p, [item('a'), item('a')])).rejects.toThrow(/duplicate/);
  });
});

describe('runJudged', () => {
  const cand = (id: string, extra: Partial<JudgeCandidate> = {}): JudgeCandidate => ({
    ...item(id),
    text: id,
    match: (it) => it.id === id,
    ...extra,
  });
  const runWith = (approved: ReadonlyMap<string, unknown>) => {
    const report = emptyReport();
    for (const id of ['a', 'b', 'n', 'm'])
      (approved.has(id) ? report.fixed : report.unsure).push({
        id,
        slide: 1,
        text: id,
        reason: 'r',
        detail: 'd',
      });
    return { report };
  };

  it('files decisions in the groups with the AI reason', async () => {
    const p = judgeProvider((it) =>
      it.id === 'a' || it.id === 'n'
        ? { decision: 'apply', reason: 'R' }
        : it.id === 'm'
          ? null
          : { decision: 'keep', reason: 'looks like a deliberate accent' },
    );
    const r = await runJudged(
      { provider: p },
      [cand('a'), cand('b'), cand('n', { onApply: 'note' }), cand('m')],
      runWith,
    );
    expect(r.report.fixed.map((f) => [f.id, f.detail])).toEqual([['a', 'd (AI: R)']]);
    expect(r.report.kept).toEqual([
      {
        id: 'b',
        slide: 1,
        text: 'b',
        reason: 'aiKept',
        detail: 'Kept: looks like a deliberate accent',
      },
    ]);
    expect(r.report.unsure.map((u) => [u.id, u.detail])).toEqual([
      ['n', 'd (AI: R)'],
      ['m', 'd'],
    ]);
    expect(r.report.ai!.decisions.map((d) => [d.id, d.outcome, d.source])).toEqual([
      ['a', 'fixed', 'ai'],
      ['b', 'kept', 'ai'],
      ['n', 'unsure', 'ai'],
      ['m', 'unsure', 'default'],
    ]);
    expect(r.report.ai).toMatchObject({ used: true, calls: 2, providers: ['fake'] });
  });

  it('notes the keep of an explain-only item without moving it', async () => {
    const p = judgeProvider(() => ({ decision: 'keep', reason: 'clear' }));
    const r = await runJudged({ provider: p }, [cand('b', { onKeep: 'note' })], runWith);
    expect(r.report.unsure.find((u) => u.id === 'b')!.detail).toBe('d (AI: clear)');
  });

  it('falls back to the rules-only run when the approved run throws', async () => {
    const p = judgeProvider(() => ({ decision: 'apply' }));
    const r = await runJudged({ provider: p }, [cand('a')], (approved) => {
      if (approved.size) throw new Error('verify failed');
      return runWith(approved);
    });
    expect(r.report.fixed).toEqual([]);
    expect(r.report.ai!.notes.join(' ')).toMatch(/could not be applied/);
    expect(r.report.ai!.decisions[0]!.outcome).toBe('unsure');
  });

  it('rethrows a rules-only failure and skips the call without candidates', async () => {
    const p = judgeProvider(() => ({ decision: 'keep' }));
    await expect(
      runJudged({ provider: p }, [cand('a')], () => {
        throw new Error('bad deck');
      }),
    ).rejects.toThrow('bad deck');
    const r = await runJudged({ provider: p }, [], runWith);
    expect(r.report.ai).toEqual(emptyAiReport());
  });

  it('adds reports together', () => {
    const a = emptyAiReport();
    addAiReport(a, {
      ...emptyAiReport(),
      used: true,
      calls: 2,
      usage: { inputTokens: 3, outputTokens: 4 },
      providers: ['x'],
      models: ['m'],
      notes: ['n'],
    });
    addAiReport(a, { ...emptyAiReport(), providers: ['x'], models: ['m'], failed: true });
    expect(a).toMatchObject({
      used: true,
      calls: 2,
      providers: ['x'],
      models: ['m'],
      failed: true,
    });
  });
});
