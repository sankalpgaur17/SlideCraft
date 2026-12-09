import { describe, expect, it, vi } from 'vitest';
import { loadDeck, openPackage, readChartData, verifyPackage } from '@slidecraft/pptx-core';
import type { AiEdit, AiRequest, ChartPlan, FixReport } from '@slidecraft/tools';
import { gatewayConfig } from '@/features/ai-tools/config';
import {
  AI_SOFT_DEADLINE_MS,
  codeForStatus,
  GatewayError,
  GatewayProvider,
  gatewayReady,
  retryAfterMs,
} from '@/features/ai-tools/gateway';
import type { GatewayConfig } from '@/features/ai-tools/gateway';
import { slidesOption } from '@/features/ai-tools/engine';
import {
  accepted,
  chartKey,
  editKey,
  finalReport,
  refused,
  reviewItems,
  skippedItem,
} from '@/features/ai-tools/review';
import { runJob } from '@/features/file-tools/engine';
import type { EngineDeps } from '@/features/file-tools/engine';
import type { AiChoices } from '@/features/ai-tools/protocol';
import type { ToolResult } from '@/features/file-tools/protocol';
import { AI_TIMEOUT_MS } from '@/features/fix-fonts/client';
import { buildDeck, sp, txBody } from '../../../../packages/pptx-core/test/helpers/deck-builder';
import { slideXml } from '../../../../packages/pptx-core/test/helpers/shape-deck';
import { r } from '../../../../packages/tools/test/helpers/ai-deck';
import { nodeCodec } from '../../../../packages/tools/test/helpers/node-codec';
import { buildAiDeck, buildChartDeck, healthy, mockAnswer, NOTE5, TEXT } from './ai-mock';

const REQ: AiRequest = {
  task: 'tightenText',
  system: 'Shorten.',
  input: { items: [{ id: 'a', text: 'Some words here' }] },
  outputSchema: { type: 'object' },
  maxOutputTokens: 100,
};

const LONG =
  'Our revenue grew by 12% in Q3 thanks to the very strong demand from new customers in India';
const SHORTER = 'Revenue grew 12% in Q3 on strong demand from new customers in India';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/** A provider whose gateway says it is ready on /v1/health; `fetch` sees only the rest. */
const gp = (config: GatewayConfig, fetch: (url: string, init: RequestInit) => Promise<Response>) =>
  new GatewayProvider(config, healthy(fetch));

describe('GatewayProvider', () => {
  it('posts the request to <url>/v1/complete and returns the answer', async () => {
    const fetch = vi.fn(async () =>
      json(200, {
        output: { items: [] },
        usage: { inputTokens: 5, outputTokens: 2 },
        model: 'm',
        provider: 'p',
      }),
    );
    const res = await gp({ url: 'https://ai.example' }, fetch).complete(REQ);
    expect(res).toEqual({
      output: { items: [] },
      usage: { inputTokens: 5, outputTokens: 2 },
      model: 'm',
      provider: 'p',
    });
    const [url, init] = fetch.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe('https://ai.example/v1/complete');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('omit');
    expect(JSON.parse(init.body as string)).toEqual(REQ);
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
  });

  it('sends the dev token only when one is set', async () => {
    const fetch = vi.fn(async () => json(200, { output: {}, usage: {}, model: 'm' }));
    const res = await gp({ url: 'https://ai.example', devToken: 't0k' }, fetch).complete(REQ);
    expect(res.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(res).not.toHaveProperty('provider');
    expect((fetch.mock.calls[0]! as unknown as [string, RequestInit])[1].headers).toEqual({
      'content-type': 'application/json',
      'x-dev-token': 't0k',
    });
  });

  it.each([
    [402, 'AI_NOT_SWITCHED_ON', 'AI_NOT_SWITCHED_ON'],
    [401, 'PASS_REQUIRED', 'PASS_REQUIRED'],
    [402, 'PASS_EXPIRED', 'PASS_EXPIRED'],
    [403, 'PLAN_TOO_LOW', 'PLAN_TOO_LOW'],
    [429, 'LIMIT_REACHED', 'LIMIT_REACHED'],
    [401, 'DEV_TOKEN_REQUIRED', 'AI_NOT_SWITCHED_ON'],
    [429, 'RATE_LIMITED', 'AI_BUSY'],
    [413, 'TOO_LARGE', 'AI_TOO_LARGE'],
    [502, 'AI_REQUEST_REFUSED', 'AI_REFUSED'],
    [503, 'AI_UNAVAILABLE', 'AI_UNAVAILABLE'],
    [403, 'ORIGIN_NOT_ALLOWED', 'AI_UNAVAILABLE'],
    [400, 'BAD_REQUEST', 'AI_UNAVAILABLE'],
  ])('maps %i %s to %s and remembers it', async (status, error, code) => {
    const provider = gp({ url: 'https://ai.example' }, async () => json(status, { error }));
    const err = await provider.complete(REQ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GatewayError);
    expect((err as GatewayError).code).toBe(code);
    expect((err as GatewayError).status).toBe(status);
    expect(provider.lastError).toBe(err);
    expect(codeForStatus(status, error)).toBe(code);
  });

  it('maps a network failure and an unreadable answer', async () => {
    const offline = gp({ url: 'https://ai.example' }, async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(offline.complete(REQ)).rejects.toMatchObject({ code: 'AI_NETWORK', status: null });
    const html = gp(
      { url: 'https://ai.example' },
      async () => new Response('<html>', { status: 200 }),
    );
    await expect(html.complete(REQ)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    const noOutput = gp({ url: 'https://ai.example' }, async () => json(200, { usage: {} }));
    await expect(noOutput.complete(REQ)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
  });

  it('never logs, and keeps deck text out of its errors', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const secret = { ...REQ, input: { items: [{ id: 'a', text: 'TOP SECRET plan' }] } };
    const ok = gp({ url: 'https://ai.example' }, async () =>
      json(200, { output: {}, usage: {}, model: 'm' }),
    );
    await ok.complete(secret);
    const bad = gp({ url: 'https://ai.example' }, async () =>
      json(503, { error: 'AI_UNAVAILABLE' }),
    );
    const err = (await bad.complete(secret).catch((e: unknown) => e)) as Error;
    expect(err.message).not.toContain('SECRET');
    for (const s of spies) {
      expect(s).not.toHaveBeenCalled();
      s.mockRestore();
    }
  });
});

describe('gateway readiness (GET /v1/health)', () => {
  const health = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    vi.fn(async (url: string) => {
      if (!url.endsWith('/v1/health')) throw new Error(`unexpected call to ${url}`);
      return json(status, body, headers);
    });

  it('asks health first (with the dev token), once per provider, then posts', async () => {
    const calls: [string, RequestInit][] = [];
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return url.endsWith('/v1/health')
        ? json(200, { ok: true, mode: 'dev', ready: true })
        : json(200, { output: {}, usage: {}, model: 'm' });
    });
    const p = new GatewayProvider({ url: 'https://ai.example', devToken: 't0k' }, fetch);
    await p.complete(REQ);
    await p.complete(REQ);
    expect(calls.map(([u, i]) => [u, i.method])).toEqual([
      ['https://ai.example/v1/health', 'GET'],
      ['https://ai.example/v1/complete', 'POST'],
      ['https://ai.example/v1/complete', 'POST'],
    ]);
    expect(calls[0]![1]).toMatchObject({
      headers: { 'x-dev-token': 't0k' },
      credentials: 'omit',
      cache: 'no-store',
    });
    expect(calls[0]![1].body).toBeUndefined();
  });

  it.each<[string, ReturnType<typeof health> | (() => Promise<Response>), string]>([
    ['closed', health(200, { ok: true, mode: 'closed', ready: false }), 'AI_NOT_SWITCHED_ON'],
    [
      'dev without the token',
      health(200, { ok: true, mode: 'dev', ready: false }),
      'AI_NOT_SWITCHED_ON',
    ],
    [
      'an old gateway (no ready field)',
      health(200, { ok: true, mode: 'dev' }),
      'AI_NOT_SWITCHED_ON',
    ],
    ['404', health(404, { error: 'NOT_FOUND' }), 'AI_NOT_SWITCHED_ON'],
    ['busy', health(429, { error: 'RATE_LIMITED' }, { 'retry-after': '3' }), 'AI_BUSY'],
    ['failing', health(503, { error: 'X' }), 'AI_UNAVAILABLE'],
    [
      'offline',
      async () => {
        throw new TypeError('Failed to fetch');
      },
      'AI_NETWORK',
    ],
  ])('%s: no deck text is sent', async (_name, fetch, code) => {
    const p = new GatewayProvider({ url: 'https://ai.example' }, fetch);
    await expect(p.complete(REQ)).rejects.toMatchObject({ code });
    expect(p.lastError?.code).toBe(code);
    const ready = await gatewayReady({ url: 'https://ai.example' }, fetch);
    expect(ready?.code).toBe(code);
  });

  it('a busy health answer keeps its wait and is asked again next time', async () => {
    let n = 0;
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/v1/health'))
        return ++n === 1
          ? json(429, { error: 'RATE_LIMITED' }, { 'retry-after': '3' })
          : json(200, { ready: true });
      return json(200, { output: {}, usage: {}, model: 'm' });
    });
    const p = new GatewayProvider({ url: 'https://ai.example' }, fetch);
    await expect(p.complete(REQ)).rejects.toMatchObject({ code: 'AI_BUSY', retryAfterMs: 3000 });
    await expect(p.complete(REQ)).resolves.toMatchObject({ model: 'm' });
  });

  it('reads Retry-After in seconds or as a date; keeps it on a 429 answer', async () => {
    expect(retryAfterMs(null)).toBeUndefined();
    expect(retryAfterMs('2')).toBe(2000);
    expect(retryAfterMs('soon')).toBeUndefined();
    expect(retryAfterMs(new Date(10_000).toUTCString(), 4000)).toBe(6000);
    expect(retryAfterMs(new Date(0).toUTCString(), 4000)).toBe(0);
    const p = gp({ url: 'https://ai.example' }, async () =>
      json(429, { error: 'RATE_LIMITED' }, { 'retry-after': '7' }),
    );
    await expect(p.complete(REQ)).rejects.toMatchObject({ code: 'AI_BUSY', retryAfterMs: 7000 });
  });
});

describe('gatewayConfig', () => {
  const storage = (items: Record<string, string>) => ({ getItem: (k: string) => items[k] ?? null });
  const origin = 'https://slidedeck.in';

  it('is off without a configured gateway', () => {
    expect(gatewayConfig({ buildUrl: '', origin, storage: storage({}) })).toBeNull();
    expect(gatewayConfig({ buildUrl: '', origin, storage: null })).toBeNull();
  });

  it('uses the build-time gateway, with the dev token when one is stored', () => {
    expect(
      gatewayConfig({ buildUrl: 'https://ai.example/', origin, storage: storage({}) }),
    ).toEqual({ url: 'https://ai.example' });
    expect(
      gatewayConfig({
        buildUrl: 'https://ai.example',
        origin,
        storage: storage({ 'slidedeck.devToken': ' abc ' }),
      }),
    ).toEqual({ url: 'https://ai.example', devToken: 'abc' });
  });

  it('honours the test gateway only on the site’s own origin', () => {
    const cfg = (test: string, buildUrl = '') =>
      gatewayConfig({ buildUrl, origin, storage: storage({ 'slidedeck.aiGatewayTest': test }) });
    expect(cfg('/__e2e-ai')).toEqual({ url: 'https://slidedeck.in/__e2e-ai' });
    expect(cfg('https://evil.example/x')).toBeNull();
    expect(cfg('https://evil.example/x', 'https://ai.example')).toEqual({
      url: 'https://ai.example',
    });
    expect(cfg('/x?y=1')).toBeNull();
  });

  it('survives storage that throws', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
    };
    expect(gatewayConfig({ buildUrl: 'https://ai.example', origin, storage: throwing })).toEqual({
      url: 'https://ai.example',
    });
  });
});

describe('review logic', () => {
  const edits: AiEdit[] = [
    { kind: 'paragraph', id: 's2-3/p0', slide: 2, before: 'b2', after: 'a2' },
    { kind: 'notes', id: 'notes:1', slide: 1, before: '', after: 'n1' },
    { kind: 'altText', id: 's1-4', slide: 1, before: null, after: null, decorative: true },
    { kind: 'paragraph', id: 's1-2/p0', slide: 1, before: 'b1', after: 'a1' },
  ];

  it('lists proposals in slide order with before and after', () => {
    expect(reviewItems(edits).map((i) => [i.key, i.slide, i.what, i.before, i.after])).toEqual([
      ['notes:notes:1', 1, 'Speaker notes', '', 'n1'],
      ['altText:s1-4', 1, 'Alt text', '', 'Marked decorative (screen readers skip it)'],
      ['paragraph:s1-2/p0', 1, 'Text', 'b1', 'a1'],
      ['paragraph:s2-3/p0', 2, 'Text', 'b2', 'a2'],
    ]);
    expect(reviewItems(edits.slice(0, 1), true)[0]!.what).toBe('Title');
  });

  it('keeps the accepted proposals in their order and reports the skipped ones as kept', () => {
    const skipped = new Set([editKey(edits[1]!), editKey(edits[3]!)]);
    expect(accepted(edits, editKey, skipped)).toEqual([edits[0], edits[2]]);
    const run: FixReport = {
      fixed: [],
      kept: [{ id: 'k', slide: 1, text: 'k', reason: 'alreadyTight', detail: 'd' }],
      unsure: [
        { id: 'u', slide: 1, text: 'u', reason: 'numbersChanged', detail: 'Left unchanged' },
      ],
      notes: ['run note'],
    };
    const apply: FixReport = {
      fixed: [{ id: 's2-3/p0', slide: 2, text: 'b2', reason: 'tightenText', detail: 'd' }],
      kept: [],
      unsure: [{ id: 'v', slide: 2, text: 'v', reason: 'verifyFailed', detail: 'x' }],
      notes: ['apply note'],
    };
    const r = finalReport(run, apply, [skippedItem(edits[3]!)]);
    expect(r.fixed).toEqual(apply.fixed);
    expect(r.kept.map((i) => i.reason)).toEqual(['alreadyTight', 'skippedByYou']);
    expect(r.unsure.map((i) => i.id)).toEqual(['u', 'v']);
    expect(r.notes).toEqual(['apply note']);
    expect(refused(r).map((i) => i.reason)).toEqual(['numbersChanged', 'verifyFailed']);
    expect(chartKey({ tableId: 's1-3' } as ChartPlan)).toBe('chart:s1-3');
  });

  it('turns a slide range into the tools’ slides option', () => {
    expect(slidesOption({ all: true })).toEqual({});
    expect(slidesOption({ all: false, from: 4, to: 2 })).toEqual({ slides: [2, 3, 4] });
  });
});

// ── The worker engine end to end, with the scripted gateway ─────────────────────────────

const mockFetch = (status = 200) =>
  vi.fn(async (_url: string, init: RequestInit) =>
    status === 200
      ? json(200, mockAnswer(JSON.parse(init.body as string) as AiRequest))
      : json(
          status,
          { error: status === 402 ? 'AI_NOT_SWITCHED_ON' : 'X' },
          status === 429 ? { 'retry-after': '0' } : {},
        ),
  );

const deps = (fetch: NonNullable<EngineDeps['fetch']>): EngineDeps => ({
  codec: () => nodeCodec,
  renderPdf: async () => [],
  fetch: healthy(fetch),
});

const gateway = { url: 'https://ai.example' };
const all = { all: true } as const;

async function propose(choices: AiChoices, bytes = buildAiDeck(), fetch = mockFetch()) {
  const file = { name: 'Deck.pptx', bytes };
  const r = await runJob({ tool: 'ai', file, choices, gateway }, deps(fetch), () => {});
  if (r.summary.tool !== 'ai') throw new Error('not an ai summary');
  expect(r.download).toBeNull();
  return { file, summary: r.summary, fetch };
}

const textOf = (bytes: Uint8Array, id: string) =>
  loadDeck(openPackage(bytes))
    .getParagraph(id)
    .runs.map((r) => r.text)
    .join('');

function output(r: ToolResult): Uint8Array {
  expect(r.download).not.toBeNull();
  expect(verifyPackage(r.download!.bytes).ok).toBe(true);
  return r.download!.bytes;
}

describe('AI jobs in the worker engine', () => {
  it('Tighten text: proposals, refusals, then only the accepted ones applied and verified', async () => {
    const { file, summary, fetch } = await propose({
      tool: 'tighten',
      slides: all,
      strength: 'medium',
      keepLength: false,
    });
    expect(summary.edits.map((e) => e.id)).toEqual(['s1-3/p0', 's1-3/p4']);
    expect(refused(summary.report).map((i) => [i.id, i.reason])).toEqual([
      ['s1-6/p0', 'numbersChanged'],
    ]);
    expect(summary.ai.usage.calls).toBe(fetch.mock.calls.length);
    const before = file.bytes.slice();
    const r = await runJob(
      { tool: 'aiApply', file, aiTool: 'tighten', edits: [summary.edits[0]!] },
      deps(fetch),
      () => {},
    );
    expect(file.bytes).toEqual(before);
    expect(r.download!.name).toBe('Deck-tighten-text.pptx');
    const out = output(r);
    expect(textOf(out, 's1-3/p0')).toBe(
      summary.edits[0]!.kind === 'paragraph' && summary.edits[0]!.after,
    );
    expect(textOf(out, 's1-3/p4')).toBe(`${TEXT.linkA}${TEXT.linkB}${TEXT.linkC}`);
    expect(r.summary).toMatchObject({ tool: 'aiApply', applied: 1 });
  });

  it('nothing accepted: no download', async () => {
    const { file } = await propose({ tool: 'titles', slides: all });
    const r = await runJob(
      { tool: 'aiApply', file, aiTool: 'titles', edits: [] },
      deps(mockFetch()),
      () => {},
    );
    expect(r.download).toBeNull();
  });

  it.each([
    [{ tool: 'tone', slides: all, tone: 'formal' } as AiChoices, ['s1-3/p0'], 's1-6/p0'],
    [{ tool: 'titles', slides: all } as AiChoices, ['s1-2/p0'], 's5-2/p0'],
    [
      {
        tool: 'notes',
        slides: all,
        length: 'short',
        language: 'en',
        overwrite: false,
      } as AiChoices,
      ['notes:5'],
      'notes:4',
    ],
  ])('%o proposes and refuses as scripted', async (choices, ids, refusedId) => {
    const { file, summary } = await propose(choices);
    expect(summary.edits.map((e) => e.id)).toEqual(ids);
    expect(refused(summary.report).map((i) => i.id)).toContain(refusedId);
    const aiTool = choices.tool as 'tone';
    const r = await runJob(
      { tool: 'aiApply', file, aiTool, edits: summary.edits },
      deps(mockFetch()),
      () => {},
    );
    output(r);
    if (choices.tool === 'notes')
      expect(
        loadDeck(openPackage(r.download!.bytes))
          .notesParagraphs(5)
          .map((p) => p.text),
      ).toEqual(NOTE5.split('\n'));
  });

  it('Translate: French with notes and alt text, on slides 1 to 2', async () => {
    const { file, summary } = await propose({
      tool: 'translate',
      slides: { all: false, from: 1, to: 2 },
      to: 'fr',
      from: '',
      notes: true,
      altText: true,
    });
    const ids = summary.edits.map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(['s1-2/p0', 's1-3/p0', 'notes:1', 's2-4']));
    expect(summary.report.unsure.length).toBeGreaterThan(0);
    const r = await runJob(
      { tool: 'aiApply', file, aiTool: 'translate', edits: summary.edits },
      deps(mockFetch()),
      () => {},
    );
    expect(textOf(output(r), 's1-2/p0')).toBe('Résultats trimestriels');
  });

  it('Alt text: the photo described, the tiny picture refused', async () => {
    const { summary } = await propose({
      tool: 'altText',
      slides: all,
      language: 'en',
      overwrite: false,
    });
    expect(summary.edits.map((e) => e.id)).toEqual(['s2-2']);
    expect(refused(summary.report).map((i) => i.id)).toContain('s2-3');
  });

  it('Data to chart: two charts proposed, one refused; one accepted is added and verified', async () => {
    const { file, summary } = await propose(
      { tool: 'chart', slides: all, replaceTable: false },
      buildChartDeck(),
    );
    expect(summary.charts.map((c) => [c.slide, c.spec.chartType])).toEqual([
      [1, 'column'],
      [2, 'bar'],
    ]);
    expect(refused(summary.report).map((i) => [i.slide, i.reason])).toEqual([
      [3, 'numbersChanged'],
    ]);
    const r = await runJob(
      { tool: 'chartApply', file, plans: [summary.charts[1]!] },
      deps(mockFetch()),
      () => {},
    );
    expect(r.download!.name).toBe('Deck-data-to-chart.pptx');
    const deck = loadDeck(openPackage(output(r)));
    expect(deck.slides[0]!.shapes.some((s) => s.kind === 'chart')).toBe(false);
    const chart = deck.slides[1]!.shapes.find((s) => s.kind === 'chart')!;
    expect(chart).toBeDefined();
    expect(r.summary).toMatchObject({ applied: 1 });
    expect(r.summary.tool === 'aiApply' && r.summary.report.fixed.map((f) => f.slide)).toEqual([2]);
    expect(readChartData).toBeTypeOf('function');
  });

  it('Data to chart: replacing the table removes it', async () => {
    const { file, summary } = await propose(
      { tool: 'chart', slides: { all: false, from: 1, to: 1 }, replaceTable: true },
      buildChartDeck(),
    );
    const r = await runJob(
      { tool: 'chartApply', file, plans: summary.charts },
      deps(mockFetch()),
      () => {},
    );
    const shapes = loadDeck(openPackage(output(r))).slides[0]!.shapes;
    expect(shapes.some((s) => s.kind === 'table')).toBe(false);
    expect(shapes.some((s) => s.kind === 'chart')).toBe(true);
  });

  it('at the soft deadline the batches answered are kept, the rest listed, and they apply', async () => {
    expect(AI_SOFT_DEADLINE_MS).toBeLessThan(AI_TIMEOUT_MS);
    // 14 slides with one long paragraph each: two batches (12 items, then 2)
    const bytes = buildDeck({
      slides: Array.from({ length: 14 }, (_, i) => ({
        xml: slideXml(sp({ id: 2, name: `Box ${i}`, inner: txBody(`<a:p>${r(LONG)}</a:p>`) })),
      })),
    });
    const clock = { t: 1_000_000 };
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      // the first answer takes 250 s of (fake) time, past the 240 s soft deadline
      clock.t += 250_000;
      const req = JSON.parse(init.body as string) as AiRequest;
      const items = (req.input as { items: { id: string }[] }).items;
      return json(200, {
        output: { items: items.map((i) => ({ id: i.id, text: SHORTER })) },
        usage: { inputTokens: 5, outputTokens: 2 },
        model: 'm',
      });
    });
    const file = { name: 'Deck.pptx', bytes };
    const r1 = await runJob(
      {
        tool: 'ai',
        file,
        choices: { tool: 'tighten', slides: all, strength: 'medium', keepLength: false },
        gateway,
      },
      { ...deps(fetch), now: () => clock.t },
      () => {},
    );
    if (r1.summary.tool !== 'ai') throw new Error('not an ai summary');
    // the second batch is never asked: it could end after the browser's hard kill
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(r1.summary.edits).toHaveLength(12);
    expect(r1.summary.ai.timedOut).toBe(2);
    const late = r1.summary.report.unsure.filter((u) => u.reason === 'timeUp');
    expect(late.map((u) => u.slide)).toEqual([13, 14]);
    expect(late[0]!.detail).toBe('Left unchanged: ran out of time, run again for the rest');
    const r2 = await runJob(
      { tool: 'aiApply', file, aiTool: 'tighten', edits: r1.summary.edits },
      deps(fetch),
      () => {},
    );
    const out = loadDeck(openPackage(output(r2)));
    const text = (n: number) =>
      out.slides[n]!.shapes[0]!.paragraphs[0]!.runs.map((x) => x.text).join('');
    expect(text(0)).toBe(SHORTER);
    expect(text(11)).toBe(SHORTER);
    expect(text(12)).toBe(LONG);
  });

  it('a closed, busy or unreachable gateway fails the job with its code', async () => {
    const run = (fetch: NonNullable<EngineDeps['fetch']>) =>
      runJob(
        {
          tool: 'ai',
          file: { name: 'D.pptx', bytes: buildAiDeck() },
          choices: { tool: 'titles', slides: all },
          gateway,
        },
        deps(fetch),
        () => {},
      );
    await expect(run(mockFetch(402))).rejects.toMatchObject({ code: 'AI_NOT_SWITCHED_ON' });
    // busy: asked again once after its retry-after, then given up
    const busy = mockFetch(429);
    await expect(run(busy)).rejects.toMatchObject({ code: 'AI_BUSY' });
    expect(busy).toHaveBeenCalledTimes(2);
    await expect(
      run(async () => {
        throw new TypeError('offline');
      }),
    ).rejects.toMatchObject({ code: 'AI_NETWORK' });
  });
});

describe('ai-gateway.json', () => {
  it('accepts an https gateway (http only on localhost) and nothing else', async () => {
    const { parseGatewayUrl, AI_GATEWAY_URL } = await import('../../scripts/ai-gateway-config.mjs');
    expect(AI_GATEWAY_URL).toBe('https://slidedeck-ai-staging.slidedeck.workers.dev');
    expect(parseGatewayUrl('')).toBe('');
    expect(parseGatewayUrl('https://ai.example/')).toBe('https://ai.example');
    expect(parseGatewayUrl('https://ai.example/base/')).toBe('https://ai.example/base');
    expect(parseGatewayUrl('http://localhost:8787')).toBe('http://localhost:8787');
    for (const bad of ['http://ai.example', 'ftp://x', 'nope', 'https://a.example/?k=1', 5])
      expect(() => parseGatewayUrl(bad)).toThrow();
  });
});
