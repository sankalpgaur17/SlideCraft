import { describe, expect, it } from 'vitest';
import { applyAiEdits, fitScale, textWidth, tightenText } from '../src/index.js';
import type { AiEdit } from '../src/index.js';
import { FakeProvider } from '../src/ai/fake-provider.js';
import type { AiRequest } from '../src/ai/provider.js';
import { askItems, batchItems, newRunInfo, ProviderFailed } from '../src/ai-tools/run.js';
import type { AskConfig, AskItem } from '../src/ai-tools/run.js';
import { answering, buildAiDeck, TEXT } from './helpers/ai-deck.js';
import { bytesOf, para, reopen, run, tbox } from './helpers.js';
import { fitRegressions, fitSnapshotOf } from '../src/fit/report.js';

const input = buildAiDeck();

describe('applyAiEdits', () => {
  it('applies only the edits the user accepted', async () => {
    const provider = answering((item) => ({
      text:
        item.id === 's1-3/p0'
          ? 'Revenue grew 12% in Q3 on strong demand in India'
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

  it('shrinks a box only for the text it holds after refused edits', () => {
    const long = (n: number) => 'Longer words here and there '.repeat(n).trim();
    const edits: AiEdit[] = [
      // refused by the engine (the link text is gone), though much longer
      { kind: 'paragraph', id: 's1-3/p4', slide: 1, before: 'x', after: long(12), fit: true },
      {
        kind: 'paragraph',
        id: 's1-3/p0',
        slide: 1,
        before: TEXT.growth,
        after: `${TEXT.growth} now`,
        fit: true,
      },
    ];
    const res = applyAiEdits(input, edits, { reason: 'translate' });
    expect(res.verify.ok).toBe(true);
    expect(res.applied.map((e) => e.id)).toEqual(['s1-3/p0']);
    const fit = reopen(res.bytes).resolveShape('s1-3').autofit.value;
    // the small growth of p0 alone: a mild shrink, not the one planned for both texts
    expect(fit?.type === 'normal' ? fit.fontScale : 1).toBeGreaterThanOrEqual(0.9);
  });

  describe('fit check of translated text', () => {
    // a one-line box: Japanese text 1.6 times as wide needs about 65 %, not the 75 % the
    // length ratio suggests (the text would wrap onto a second line the box has no room for)
    const one = bytesOf([
      tbox(5, { x: 100, y: 100, w: 200, h: 30 }, para(run('Quarterly results', ' sz="2000"'))),
    ]);
    const ja = '四半期の業績と今後の見通しを';
    const edit: AiEdit = {
      kind: 'paragraph',
      id: 's1-5/p0',
      slide: 1,
      before: 'Quarterly results',
      after: ja,
      fit: true,
    };
    const worse = (out: Uint8Array) =>
      fitRegressions(fitSnapshotOf(one), fitSnapshotOf(out)).filter((r) => r.kind !== 'moreLines');

    it('shrinks further until the estimate says the text fits as before', () => {
      const res = applyAiEdits(one, [edit], { reason: 'translate' });
      expect(res.verify.ok).toBe(true);
      expect(res.applied.map((e) => e.id)).toEqual(['s1-5/p0']);
      const fit = reopen(res.bytes).resolveShape('s1-5').autofit.value;
      expect(fit?.type === 'normal' ? fit.fontScale : 1).toBeLessThanOrEqual(0.7);
      expect(worse(res.bytes)).toEqual([]);
      expect(res.report.notes.join(' ')).toMatch(/shrinks to (65|60)%/);
    });

    it('leaves the text in the original language when even the smallest scale overflows', () => {
      const res = applyAiEdits(one, [edit], { reason: 'translate', minFontScale: 70 });
      expect(res.verify.ok).toBe(true);
      expect(res.applied).toEqual([]);
      expect(res.report.unsure.map((u) => [u.id, u.reason])).toEqual([['s1-5/p0', 'tooLongToFit']]);
      expect(reopen(res.bytes).getParagraph('s1-5/p0').runs[0]!.text).toBe('Quarterly results');
      expect(res.changes).toEqual([]);
    });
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

describe('askItems', () => {
  const item = (id: string, slide: number, text = 'hello'): AskItem => ({
    id,
    slide,
    payload: { id, text },
  });
  const cfg = (o: Partial<AskConfig<{ id: string; text: string }>> = {}) => ({
    task: 'tightenText' as const,
    tier: 'fast' as const,
    system: 's',
    itemSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, text: { type: 'string' } },
      required: ['id', 'text'],
    },
    maxItems: 1,
    maxChars: 10_000,
    outputTokens: (list: readonly AskItem[]) =>
      list.reduce((n, i) => n + (i.payload.text as string).length, 0),
    check: () => null,
    timeoutMs: 1000,
    retryWaitMs: 1,
    ...o,
  });
  const echo = (req: AiRequest) => ({
    output: {
      items: (req.input as { items: { id: string; text: string }[] }).items.map((i) => ({
        id: i.id,
        text: i.text,
      })),
    },
    usage: { inputTokens: 1, outputTokens: 1 },
    model: 'm',
  });
  const busy = (status: number, retryAfterMs?: number) =>
    Object.assign(new Error(`busy ${status}`), { status, retryAfterMs });

  it('lists items too long for one answer without asking; budgets stay within the limit', async () => {
    const p = new FakeProvider(echo);
    const r = await askItems(
      p,
      [item('a', 1, 'x'.repeat(9000)), item('b', 2, 'y'.repeat(7999))],
      cfg({
        outputTokens: (l) => l.reduce((n, i) => n + (i.payload.text as string).length + 0.5, 0),
      }),
      newRunInfo(),
    );
    expect(r.rejected.get('a')!.reason).toBe('tooLong');
    expect(p.requests.map((q) => q.maxOutputTokens)).toEqual([8000]);
    expect(r.answers.has('b')).toBe(true);
  });

  it('turns Windows line ends in answers into plain line breaks before checking', async () => {
    const p = new FakeProvider(() => ({
      output: { items: [{ id: 'a', text: 'one\r\ntwo\rthree' }] },
      usage: { inputTokens: 1, outputTokens: 1 },
      model: 'm',
    }));
    const seen: string[] = [];
    const r = await askItems(
      p,
      [item('a', 1)],
      cfg({
        check: (_i, a) => {
          seen.push(a.text);
          return null;
        },
      }),
      newRunInfo(),
    );
    expect(seen).toEqual(['one\ntwo\nthree']);
    expect(r.answers.get('a')!.text).toBe('one\ntwo\nthree');
  });

  it('keeps batches within the output limit', () => {
    const batches = batchItems([item('a', 1, 'x'.repeat(5000)), item('b', 1, 'y'.repeat(5000))], {
      maxItems: 10,
      maxChars: 100_000,
      outputTokens: (l) => l.length * 5000,
    });
    expect(batches.map((b) => b.map((i) => i.id))).toEqual([['a'], ['b']]);
  });

  it('asks a busy provider again once per batch after its retry-after', async () => {
    let n = 0;
    const p = new FakeProvider((req) => {
      n++;
      if (n === 1) return busy(429, 2);
      if (n === 3) return busy(503, 2);
      return echo(req);
    });
    const info = newRunInfo();
    const res = await askItems(p, [item('a', 1), item('b', 2)], cfg(), info);
    expect([...res.answers.keys()]).toEqual(['a', 'b']);
    expect(p.requests).toHaveLength(4);
    expect(info.failed).toBe(false);
    expect(info.notes).toEqual([]);
  });

  it('gives up after a second busy answer and keeps the earlier batches', async () => {
    let n = 0;
    const p = new FakeProvider((req) => (++n >= 2 ? busy(429) : echo(req)));
    const info = newRunInfo();
    const e = await askItems(p, [item('a', 1), item('b', 2), item('c', 3)], cfg(), info).catch(
      (x: unknown) => x,
    );
    expect(e).toBeInstanceOf(ProviderFailed);
    expect([...(e as ProviderFailed).partial.answers.keys()]).toEqual(['a']);
    expect(p.requests).toHaveLength(3);
    expect(info.failed).toBe(true);
    expect(info.notes[0]).toContain('2 of 3 items were not answered');
  });

  it('does not retry a 503 without retry-after (every provider failed)', async () => {
    let n = 0;
    const p = new FakeProvider((req) => (++n === 1 ? busy(503) : echo(req)));
    const e = await askItems(p, [item('a', 1)], cfg(), newRunInfo()).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ProviderFailed);
    expect(p.requests).toHaveLength(1);
    let m = 0;
    const g = new FakeProvider((req) =>
      ++m === 1
        ? Object.assign(new Error('all providers failed'), { status: 503, code: 'AI_UNAVAILABLE' })
        : echo(req),
    );
    await expect(askItems(g, [item('a', 1)], cfg(), newRunInfo())).rejects.toBeInstanceOf(
      ProviderFailed,
    );
    expect(g.requests).toHaveLength(1);
  });

  describe('soft deadline (fake clock)', () => {
    /** A provider whose calls each take `step` ms of fake time, with the run's deadline. */
    const timed = (at: number, step: number, answer = echo) => {
      const clock = { t: 0 };
      const p = Object.assign(
        new FakeProvider((req) => {
          clock.t += step;
          return typeof answer === 'function' ? answer(req) : answer;
        }),
        { deadline: { at, now: () => clock.t } },
      );
      return { p, clock };
    };

    it('asks no new batch once the deadline has passed and lists the rest as time up', async () => {
      const { p } = timed(100, 60);
      const info = newRunInfo();
      const r = await askItems(p, [item('a', 1), item('b', 2), item('c', 3)], cfg(), info);
      expect([...r.answers.keys()]).toEqual(['a', 'b']);
      expect(r.rejected.get('c')).toEqual({
        reason: 'timeUp',
        detail: 'ran out of time, run again for the rest',
      });
      expect(p.requests).toHaveLength(2);
      expect(info.failed).toBe(false);
      expect(info.timedOut).toBe(1);
      expect(info.notes).toEqual([
        'Stopped asking the AI at the time limit: 1 of 3 items were not done, run again for the rest',
      ]);
    });

    it('stops before a busy wait that would pass the deadline', async () => {
      const clock = { t: 0 };
      const p = Object.assign(new FakeProvider(() => busy(429, 10_000)), {
        deadline: { at: 5000, now: () => clock.t },
      });
      const t = Date.now();
      const info = newRunInfo();
      const r = await askItems(p, [item('a', 1), item('b', 2)], cfg({ retryWaitMs: 10_000 }), info);
      expect(Date.now() - t).toBeLessThan(2000);
      expect(p.requests).toHaveLength(1);
      expect([...r.rejected.values()].map((x) => x.reason)).toEqual(['timeUp', 'timeUp']);
      expect(info.failed).toBe(false);
      expect(info.timedOut).toBe(2);
    });

    it('makes no repair call after the deadline: the first reasons stand', async () => {
      const { p } = timed(50, 60);
      const r = await askItems(
        p,
        [item('a', 1)],
        cfg({ check: () => ({ reason: 'empty', detail: 'text is empty' }) }),
        newRunInfo(),
      );
      expect(p.requests).toHaveLength(1);
      expect(r.rejected.get('a')!.reason).toBe('empty');
    });

    it('without a deadline every batch is asked', async () => {
      const p = new FakeProvider(echo);
      const r = await askItems(p, [item('a', 1), item('b', 2)], cfg(), newRunInfo());
      expect(r.answers.size).toBe(2);
    });
  });

  it('does not retry other errors, and caps the wait', async () => {
    const p = new FakeProvider([new Error('boom')]);
    await expect(askItems(p, [item('a', 1)], cfg(), newRunInfo())).rejects.toBeInstanceOf(
      ProviderFailed,
    );
    expect(p.requests).toHaveLength(1);
    let n = 0;
    const r = new FakeProvider((req) => (++n === 1 ? busy(429, 10_000_000) : echo(req)));
    const t = Date.now();
    await askItems(r, [item('a', 1)], cfg({ maxRetryWaitMs: 5 }), newRunInfo());
    expect(Date.now() - t).toBeLessThan(2000);
    expect(r.requests).toHaveLength(2);
  });
});
