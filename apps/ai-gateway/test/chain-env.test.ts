import type { FetchLike } from '@slidecraft/ai-providers';
import { AI_CALL_TIMEOUT_MS, GATEWAY_DEADLINE_MS } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODELS,
  type Env,
  FREE_STEP_TIMEOUT_MS,
  intVar,
  modeOf,
  OPENROUTER_FREE_FALLBACKS,
  OPENROUTER_FREE_MODELS,
  OPENROUTER_HAIKU,
} from '../src/config.js';
import { createHandler } from '../src/handler.js';
import { buildChain, chainOrder, configured, FREE_REASONING_TOKENS } from '../src/providers.js';
import { costUsd, D1SpendStore, paidCaps, SpendFuse } from '../src/spend.js';
import { sqliteD1 } from './helpers/sqlite-d1.js';

interface Call {
  url: string;
  body: Record<string, unknown>;
}

/** Fake vendor network: answers by host. */
function vendors(answer: (url: string, body: Record<string, unknown>) => Response) {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    calls.push({ url, body });
    return Promise.resolve(answer(url, body));
  };
  return { fetch, calls };
}

const chatOk = (
  model: string,
  content = '{"items":[]}',
  usage: Record<string, number> = { prompt_tokens: 1, completion_tokens: 1 },
) => new Response(JSON.stringify({ model, choices: [{ message: { content } }], usage }));

const SCHEMA = {
  type: 'object',
  properties: { items: { type: 'array' } },
  required: ['items'],
  additionalProperties: false,
};
const request = (task: string, extra: Record<string, unknown> = {}) =>
  new Request('https://ai.test/v1/complete', {
    method: 'POST',
    headers: { origin: 'https://slidedeck.in', 'x-dev-token': 't' },
    body: JSON.stringify({
      task,
      system: 'Do it.',
      input: { a: 1 },
      outputSchema: SCHEMA,
      maxOutputTokens: 100,
      ...extra,
    }),
  });

const ENV: Env = {
  AI_MODE: 'dev',
  DEV_TOKEN: 't',
  GROQ_API_KEY: 'gsk-secret',
  GROQ_NO_RETENTION: 'true',
  OPENROUTER_API_KEY: 'sk-or-secret',
};

/** The default chain as deployed (wrangler.jsonc): free first for `sensitive: false`, then Haiku. */
const FREE_FIRST: Env = {
  AI_MODE: 'dev',
  DEV_TOKEN: 't',
  OPENROUTER_API_KEY: 'sk-or-secret',
  ALLOW_MAY_LOG: 'true',
};

describe('chain built from the environment', () => {
  it('default chain openrouter-free,openrouter; only providers with keys are configured', () => {
    expect(chainOrder({})).toEqual(['openrouter-free', 'openrouter']);
    expect(chainOrder({ BETA_FREE_ONLY: 'true' })).toEqual(['openrouter-free']);
    expect(chainOrder({ AI_CHAIN: ' Anthropic, groq ,nope,groq, gemini,openrouter' })).toEqual([
      'anthropic',
      'groq',
      'gemini',
      'openrouter',
    ]);
    expect(configured({ OPENROUTER_API_KEY: 'k' })).toEqual([
      { name: 'openrouter-free', configured: true, privacy: 'may_log' },
      { name: 'openrouter', configured: true, privacy: 'no_retention' },
    ]);
    expect(configured({ AI_CHAIN: 'groq,openrouter', GROQ_API_KEY: ' ' })).toEqual([
      { name: 'groq', configured: false, privacy: 'may_log' },
      { name: 'openrouter', configured: false, privacy: 'no_retention' },
    ]);
    expect(buildChain({}).status()).toEqual([]);
    expect(
      buildChain({
        AI_CHAIN: 'groq,openrouter,gemini,anthropic',
        GROQ_API_KEY: 'a',
        OPENROUTER_API_KEY: 'b',
        GEMINI_API_KEY: 'c',
        ANTHROPIC_API_KEY: 'd',
      })
        .status()
        .map((s) => s.name),
    ).toEqual(['groq', 'openrouter', 'gemini', 'anthropic']);
  });

  it('the chain has an overall deadline below the browser wait', () => {
    const chain = buildChain(ENV);
    expect(chain.deadlineMs).toBe(GATEWAY_DEADLINE_MS);
    expect(AI_CALL_TIMEOUT_MS).toBeGreaterThanOrEqual(GATEWAY_DEADLINE_MS + 10_000);
  });

  it('direct Gemini and Groq (optional adapters) count as may_log unless the account is confirmed paid', () => {
    const env: Env = { AI_CHAIN: 'gemini,groq,anthropic', GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' };
    expect(configured(env).map((p) => p.privacy)).toEqual(['may_log', 'may_log', 'no_retention']);
    expect(
      configured({ ...env, GEMINI_NO_RETENTION: 'TRUE', GROQ_NO_RETENTION: 'true' }).map(
        (p) => p.privacy,
      ),
    ).toEqual(['no_retention', 'no_retention', 'no_retention']);
  });

  it('the one paid model is Haiku for every tier, Translate and pictures, with no retention', async () => {
    expect(Object.values(DEFAULT_MODELS.openrouter)).toEqual([
      OPENROUTER_HAIKU,
      OPENROUTER_HAIKU,
      OPENROUTER_HAIKU,
      OPENROUTER_HAIKU,
    ]);
    expect(OPENROUTER_HAIKU).toBe('anthropic/claude-haiku-5.5');
    expect(JSON.stringify(DEFAULT_MODELS)).not.toMatch(/sonnet|opus|gemini-3/i);
    const v = vendors((_url, body) => chatOk(body.model as string));
    const handle = createHandler({ fetch: v.fetch });
    // sensitive (absent or true): the free step is skipped, Haiku answers
    for (const [task, extra] of [
      ['tightenText', {}],
      ['translate', { sensitive: true }],
      ['dataToChart', {}],
      ['slideEdit', { images: [{ mediaType: 'image/png', dataBase64: 'iVBO' }] }],
    ] as const) {
      const res = await handle(request(task, extra), FREE_FIRST);
      expect(await res.json()).toMatchObject({ provider: 'openrouter' });
    }
    expect(v.calls.map((c) => c.body.model)).toEqual(Array(4).fill(OPENROUTER_HAIKU));
    for (const c of v.calls)
      expect(c.body.provider).toEqual({
        require_parameters: true,
        data_collection: 'deny',
        zdr: true,
      });
  });

  it('free first: a free answer that is fine is used and Haiku is never called', async () => {
    const v = vendors((_url, body) => chatOk(body.model as string));
    const handle = createHandler({ fetch: v.fetch });
    const res = await handle(request('tightenText', { sensitive: false }), FREE_FIRST);
    expect(await res.json()).toMatchObject({
      provider: 'openrouter-free',
      usage: { inputTokens: 1, outputTokens: 1 },
    });
    expect(v.calls.map((c) => c.body.model)).toEqual([OPENROUTER_FREE_MODELS.general]);
    // without ALLOW_MAY_LOG the free models are never used (Haiku answers)
    await handle(request('tightenText', { sensitive: false }), {
      ...FREE_FIRST,
      ALLOW_MAY_LOG: '',
    });
    expect(v.calls[1]!.body.model).toBe(OPENROUTER_HAIKU);
  });

  it('escalates to Haiku after a free failure, a timeout, an answer that fails the checks, or escalate: true', async () => {
    let free: 'fail' | 'bad-id' | 'slow' | 'ok' = 'fail';
    const timeouts: number[] = [];
    const v = vendors((_url, body) => {
      if (!String(body.model).endsWith(':free')) return chatOk(body.model as string);
      if (free === 'fail') return new Response('{}', { status: 503 });
      if (free === 'bad-id') return chatOk(body.model as string, '{"items":[{"id":"zz"}]}');
      return chatOk(body.model as string);
    });
    const fetch: FetchLike = (url, init) => {
      if (free === 'slow' && String(init.body).includes(':free')) {
        timeouts.push(1);
        return Promise.reject(new DOMException('timed out', 'TimeoutError'));
      }
      return v.fetch(url, init);
    };
    const handle = createHandler({ fetch, now: () => 0 });
    const ask = (extra: Record<string, unknown> = {}) =>
      handle(
        request('tightenText', { sensitive: false, input: { items: [{ id: 'a' }] }, ...extra }),
        FREE_FIRST,
      ).then((r) => r.json() as Promise<Record<string, unknown>>);
    // free model down (503 on all fallbacks): Haiku answers
    expect(await ask()).toMatchObject({ provider: 'openrouter' });
    // the free step cools down after an overload: Haiku again, without a free call
    free = 'bad-id';
    const calls = v.calls.length;
    expect(await ask()).toMatchObject({ provider: 'openrouter' });
    expect(v.calls.length).toBe(calls + 1);
    // a fresh gateway: the free answer uses an id that was never sent, so Haiku is asked
    const handle2 = createHandler({ fetch, now: () => 0 });
    const ask2 = (extra: Record<string, unknown> = {}) =>
      handle2(
        request('tightenText', { sensitive: false, input: { items: [{ id: 'a' }] }, ...extra }),
        FREE_FIRST,
      ).then((r) => r.json() as Promise<Record<string, unknown>>);
    const before = v.calls.length;
    expect(await ask2()).toMatchObject({ provider: 'openrouter' });
    expect(v.calls.slice(before).map((c) => c.body.model)).toEqual([
      OPENROUTER_FREE_MODELS.general,
      OPENROUTER_HAIKU,
    ]);
    // the tools say an earlier answer failed their checks: straight to Haiku
    free = 'ok';
    const n = v.calls.length;
    expect(await ask2({ escalate: true })).toMatchObject({ provider: 'openrouter' });
    expect(v.calls.slice(n).map((c) => c.body.model)).toEqual([OPENROUTER_HAIKU]);
    // a timed-out free attempt escalates too
    free = 'slow';
    const handle3 = createHandler({ fetch, now: () => 0 });
    const r3 = await handle3(request('tightenText', { sensitive: false }), FREE_FIRST);
    expect(await r3.json()).toMatchObject({ provider: 'openrouter' });
    expect(timeouts).toHaveLength(1);
  });

  it('the free step gets 15 s and checked answers only when Haiku follows', () => {
    expect(FREE_STEP_TIMEOUT_MS).toBe(15_000);
    const entries = (env: Env) =>
      (buildChain(env) as unknown as { entries: { name: string; timeoutMs?: number }[] }).entries;
    expect(entries(FREE_FIRST).map((e) => [e.name, e.timeoutMs])).toEqual([
      ['openrouter-free', 15_000],
      ['openrouter', undefined],
    ]);
    // free only (staging, Slidey, the scan check): the request's whole time, no escalation
    expect(entries({ ...FREE_FIRST, BETA_FREE_ONLY: 'true' }).map((e) => e.timeoutMs)).toEqual([
      undefined,
    ]);
  });

  it('BETA_FREE_ONLY answers everything with the free models outside pass mode', async () => {
    const v = vendors((_url, body) => chatOk(body.model as string));
    const handle = createHandler({ fetch: v.fetch });
    const env: Env = { ...ENV, BETA_FREE_ONLY: 'true', AI_CHAIN: 'groq,openrouter' };
    for (const extra of [{}, { sensitive: true }, { escalate: true }]) {
      const res = await handle(request('tightenText', extra), env);
      expect(await res.json()).toMatchObject({ provider: 'openrouter-free' });
    }
    expect(v.calls.every((c) => String(c.body.model).endsWith(':free'))).toBe(true);
  });

  it('each free model has three free fallbacks that OpenRouter tries in order', async () => {
    const v = vendors((_url, body) => chatOk(body.model as string));
    const handle = createHandler({ fetch: v.fetch });
    const env: Env = { ...ENV, BETA_FREE_ONLY: 'true' };
    await handle(request('tightenText'), env);
    await handle(request('translate'), env);
    await handle(
      request('altText', { images: [{ mediaType: 'image/png', dataBase64: 'iVBO' }] }),
      env,
    );
    const text = OPENROUTER_FREE_MODELS.general;
    const vision = OPENROUTER_FREE_MODELS.vision;
    expect(v.calls.map((c) => c.body.models)).toEqual([
      [text, ...OPENROUTER_FREE_FALLBACKS[text]!],
      [text, ...OPENROUTER_FREE_FALLBACKS[text]!],
      [vision, ...OPENROUTER_FREE_FALLBACKS[vision]!],
    ]);
    for (const fallbacks of Object.values(OPENROUTER_FREE_FALLBACKS)) {
      expect(fallbacks).toHaveLength(3);
      expect(fallbacks.every((m) => m.endsWith(':free'))).toBe(true);
    }
  });

  it('paid spend caps: over the daily or monthly cap Haiku is left out until the next day or month', async () => {
    const t = { now: Date.parse('2026-12-17T10:00:00Z') };
    const v = vendors((_url, body) =>
      chatOk(body.model as string, '{"items":[]}', {
        prompt_tokens: 1_000_000,
        completion_tokens: 0,
      }),
    );
    const handle = createHandler({ fetch: v.fetch, now: () => t.now });
    const env: Env = { ...FREE_FIRST, PAID_DAILY_CAP_USD: '0.25', PAID_MONTHLY_CAP_USD: '0.5' };
    const health = async () =>
      (
        (await (
          await handle(
            new Request('https://ai.test/v1/health', { headers: { 'x-dev-token': 't' } }),
            env,
          )
        ).json()) as { paidCapReached: boolean }
      ).paidCapReached;
    const ask = (extra: Record<string, unknown> = {}) => handle(request('tightenText', extra), env);
    expect(await health()).toBe(false);
    // 1M input tokens of Haiku: $0.10 each (no cost in the answer: tokens times the price)
    for (let i = 0; i < 3; i++) expect((await ask()).status).toBe(200);
    expect(await health()).toBe(true);
    // over the daily cap: a sensitive request has nobody left; one that may use the free models
    // is answered by them
    const refused = await ask();
    expect(refused.status).toBe(503);
    expect(await refused.json()).toMatchObject({
      error: 'AI_UNAVAILABLE',
      providers: [
        { provider: 'openrouter-free', reason: 'privacy' },
        { provider: 'openrouter', reason: 'skipped' },
      ],
    });
    const free = await ask({ sensitive: false, escalate: false });
    expect(await free.json()).toMatchObject({ provider: 'openrouter-free' });
    const haikuCalls = v.calls.filter((c) => c.body.model === OPENROUTER_HAIKU).length;
    expect(haikuCalls).toBe(3);
    // the next UTC day: the daily cap resets, the month has room for two more
    t.now += 24 * 3600_000;
    expect(await health()).toBe(false);
    expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(200);
    // the month's cap ($0.50) is reached
    expect(await health()).toBe(true);
    expect((await ask()).status).toBe(503);
    // a cost reported by OpenRouter wins over the token estimate
    const v2 = vendors((_url, body) =>
      chatOk(body.model as string, '{"items":[]}', {
        prompt_tokens: 1_000_000,
        completion_tokens: 0,
        cost: 0.3,
      }),
    );
    const h2 = createHandler({ fetch: v2.fetch, now: () => t.now });
    const e2: Env = { ...FREE_FIRST, PAID_DAILY_CAP_USD: '0.25' };
    expect((await h2(request('tightenText'), e2)).status).toBe(200);
    expect((await h2(request('tightenText'), e2)).status).toBe(503);
  });

  it('the spend fuse lives in D1 when the gateway has a database', async () => {
    const db = sqliteD1();
    const t = Date.parse('2026-12-17T10:00:00Z');
    const fuse = new SpendFuse(new D1SpendStore(db), { PAID_DAILY_CAP_USD: '0.002' }, () => t);
    expect(await fuse.reached()).toBe(false);
    // the free model's tokens cost nothing; Haiku: 10k in ($0.001) + 2k out ($0.001)
    await fuse.record([
      { provider: 'openrouter-free', usage: { inputTokens: 50_000, outputTokens: 9_000 } },
      { provider: 'openrouter', usage: { inputTokens: 10_000, outputTokens: 2_000 } },
    ]);
    expect(await new D1SpendStore(db).totals('2026-12-17', '2026-12-01')).toEqual({
      day: 0.002,
      month: 0.002,
    });
    expect(await fuse.reached()).toBe(true);
    // a database that cannot be read counts as over the cap (never an unbounded spend)
    const broken = new SpendFuse(
      { totals: () => Promise.reject(new Error('down')), add: () => Promise.resolve() },
      {},
      () => t,
    );
    expect(await broken.reached()).toBe(true);
    expect(paidCaps({})).toEqual({ daily: 1, monthly: 10 });
    expect(paidCaps({ PAID_DAILY_CAP_USD: 'x', PAID_MONTHLY_CAP_USD: '0' })).toEqual({
      daily: 1,
      monthly: 0,
    });
    expect(costUsd('openrouter', { inputTokens: 1, outputTokens: 1, costUsd: 0.5 })).toBe(0.5);
    expect(costUsd('openrouter-free', { inputTokens: 1e6, outputTokens: 1e6 })).toBe(0);
  });

  it('free models (reasoning models) get extra output tokens to think in', async () => {
    // live run 2026-12-13: Nemotron 3 Ultra spent the whole small budget of Better titles and
    // Alt text on reasoning and answered with empty content ("invalid answer twice (empty answer)")
    const v = vendors((_url, body) => chatOk(body.model as string));
    const req = {
      task: 'betterTitles' as const,
      system: 's',
      input: {},
      outputSchema: SCHEMA,
      maxOutputTokens: 100,
      sensitive: false,
    };
    await buildChain(
      { BETA_FREE_ONLY: 'true', OPENROUTER_API_KEY: 'k' },
      { fetch: v.fetch },
    ).complete(req);
    await buildChain(
      { AI_CHAIN: 'openrouter', OPENROUTER_API_KEY: 'k' },
      { fetch: v.fetch },
    ).complete(req);
    expect(v.calls.map((c) => c.body.max_tokens)).toEqual([100 + FREE_REASONING_TOKENS, 100]);
  });

  it('reads mode and numeric vars defensively', () => {
    expect(modeOf({})).toBe('closed');
    expect(modeOf({ AI_MODE: 'PASS' })).toBe('pass');
    expect(intVar(undefined, 5)).toBe(5);
    expect(intVar(' ', 5)).toBe(5);
    expect(intVar('0', 5)).toBe(5);
    expect(intVar('0', 5, 0)).toBe(0);
    expect(intVar('2.5', 5)).toBe(5);
    expect(intVar('12', 5)).toBe(12);
  });
});
