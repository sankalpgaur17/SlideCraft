import { AllProvidersFailed, ProviderError } from '@slidecraft/ai-providers';
import { FakeProvider } from '@slidecraft/tools/ai';
import type { AiRequest, AiResponse } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import { promptCatalogue } from '../../../packages/tools/src/ai-tools/prompt-catalogue.js';
import { slideyRequest } from '../../../packages/tools/src/slidey/slidey.js';
import type { Env } from '../src/config.js';
import { createHandler } from '../src/handler.js';
import { randomToken, sha256Hex } from '../src/pass/crypto.js';
import { MemoryPassStore } from '../src/pass/memory-store.js';
import { PassService } from '../src/pass/service.js';
import { MemoryWindowLimiter } from '../src/rate-limit.js';
import { MemorySlideyCache } from '../src/slidey.js';
import { SLIDEY } from '../src/slidey.js';

const SITE = 'https://slidedeck.in';
const GW = 'https://ai.test/v1/complete';
const PASS_SECRET = 'test-pass-signing-secret-0123456789abcdef';
const T0 = Date.UTC(2027, 0, 15, 8);
const MIN = 60_000;
const DAY = 86_400_000;
const PASS: Env = { AI_MODE: 'pass', GATEWAY_ENV: 'production' };

const answer: AiResponse = {
  output: { reply: 'Try Fix fonts.', tools: ['fix-fonts'] },
  usage: { inputTokens: 900, outputTokens: 40 },
  model: 'free-model',
  provider: 'openrouter-free',
};

/** What the browser sends: the request `askSlidey` builds (a later turn: never cached). */
const slidey = (over: Partial<AiRequest> = {}): AiRequest => ({
  ...slideyRequest([
    { role: 'user', text: 'hello' },
    { role: 'assistant', text: 'Hi! What do you want to change?' },
    { role: 'user', text: 'fonts and colours look messy' },
  ]),
  ...over,
});
/** A first question (cacheable). */
const first = (text: string): AiRequest => slideyRequest([{ role: 'user', text }]);

function world(opts: { service?: boolean } = {}) {
  const clock = { t: T0 };
  const store = new MemoryPassStore();
  const service = new PassService({
    store,
    secret: PASS_SECRET,
    siteUrl: SITE,
    now: () => clock.t,
    payments: null,
    mailer: null,
    ownerEmail: null,
    log: () => {},
  });
  const authorizeCalls: string[] = [];
  const authorize = service.authorize.bind(service);
  service.authorize = (token, ip, r, perMinute) => {
    authorizeCalls.push(r.task);
    return authorize(token, ip, r, perMinute);
  };
  const fake = new FakeProvider(() => answer);
  const chainEnvs: Env[] = [];
  const handle = createHandler({
    now: () => clock.t,
    chain: (env) => {
      chainEnvs.push(env);
      return fake;
    },
    passes: () => (opts.service === false ? null : service),
    log: () => {},
  });
  const call = (
    body: unknown,
    o: { ip?: string; origin?: string | null; env?: Env; headers?: Record<string, string> } = {},
  ) => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'cf-connecting-ip': o.ip ?? '10.0.0.1',
      ...o.headers,
    };
    if (o.origin !== null) headers.origin = o.origin ?? SITE;
    return handle(
      new Request(GW, {
        method: 'POST',
        headers,
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
      o.env ?? PASS,
    );
  };
  return { clock, store, service, fake, chainEnvs, authorizeCalls, call };
}

const json = async (res: Response) => (await res.json()) as Record<string, unknown>;

/** A pass with one browser, written straight into the store. */
async function withPass(store: MemoryPassStore): Promise<string> {
  const token = randomToken();
  store.passes.set('p1', {
    id: 'p1',
    email: 'a@b.c',
    emailKey: 'a@b.c',
    plan: 'max',
    period: 'month',
    status: 'active',
    startsAt: T0 - DAY,
    expiresAt: T0 + 20 * DAY,
    provider: 'fake',
    providerRef: 'pay_1',
    createdAt: T0 - DAY,
  });
  store.payments.set('pay_1', {
    providerRef: 'pay_1',
    passId: 'p1',
    plan: 'max',
    period: 'month',
    durationMs: 30 * DAY,
    status: 'paid',
    createdAt: T0 - DAY,
    receiptSentAt: T0 - DAY,
  });
  store.devices.set('d1', {
    id: 'd1',
    passId: 'p1',
    tokenHash: await sha256Hex(token),
    label: 'Laptop',
    createdAt: T0 - DAY,
    lastSeenAt: T0 - DAY,
    revokedAt: null,
  });
  return token;
}

describe('Slidey on the gateway: public, no pass', () => {
  it('answers in pass mode without a pass, on the free models, fast tier, not sensitive', async () => {
    const w = world();
    const res = await w.call(slidey());
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(await json(res)).toEqual({
      output: answer.output,
      usage: answer.usage,
      model: 'free-model',
      provider: 'openrouter-free',
    });
    const sent = w.fake.requests[0]!;
    expect(sent).toMatchObject({ task: 'slidey', tier: 'fast', sensitive: false });
    expect(sent.images).toBeUndefined();
    expect(w.chainEnvs[0]!.BETA_FREE_ONLY).toBe('true');
    expect(w.authorizeCalls).toEqual([]);
  });

  it('works on the payments-test gateway without the dev token (it never reaches paid models)', async () => {
    const w = world();
    const env = { AI_MODE: 'pass', GATEWAY_ENV: 'payments-test' };
    expect((await w.call(slidey(), { env })).status).toBe(200);
    // the other tasks still need the token there
    const other = promptCatalogue().find((e) => e.task === 'tightenText')!;
    const res = await w.call(
      {
        task: other.task,
        system: other.system,
        outputSchema: other.outputSchema,
        input: {},
        maxOutputTokens: 100,
      },
      { env, ip: '10.0.0.2' },
    );
    expect(await json(res)).toEqual({ error: 'DEV_TOKEN_REQUIRED' });
  });

  it('the caller cannot ask for the strong tier', async () => {
    const w = world();
    expect((await w.call(slidey({ tier: 'strong' }))).status).toBe(200);
    expect(w.fake.requests[0]!.tier).toBe('fast');
  });

  it('never uses a paid model, whatever BETA_FREE_ONLY and AI_CHAIN say', async () => {
    const w = world();
    for (const env of [
      { ...PASS, BETA_FREE_ONLY: 'false' },
      { ...PASS, AI_CHAIN: 'openrouter', ALLOW_MAY_LOG: 'false' },
      { AI_MODE: 'dev', DEV_TOKEN: 'tok', BETA_FREE_ONLY: 'false' },
    ])
      await w.call(slidey(), {
        env,
        headers: { 'x-dev-token': 'tok' },
        ip: `10.2.0.${w.chainEnvs.length}`,
      });
    expect(w.chainEnvs).toHaveLength(3);
    for (const e of w.chainEnvs) expect(e.BETA_FREE_ONLY).toBe('true');
    expect(w.fake.requests.every((r) => r.sensitive === false && r.tier === 'fast')).toBe(true);
  });

  it('never counts against a pass budget, even when the browser sends its pass token', async () => {
    const w = world();
    const token = await withPass(w.store);
    const res = await w.call(slidey(), { headers: { 'x-pass-token': token } });
    expect(res.status).toBe(200);
    expect(w.authorizeCalls).toEqual([]);
    expect(w.store.usageRows.size).toBe(0);
    // the same token does count for a pass task
    const other = promptCatalogue().find((e) => e.task === 'tightenText')!;
    const tool = await w.call(
      {
        task: other.task,
        system: other.system,
        outputSchema: other.outputSchema,
        input: {},
        maxOutputTokens: 100,
      },
      { headers: { 'x-pass-token': token } },
    );
    expect(tool.status).toBe(200);
    expect(w.authorizeCalls).toEqual(['tightenText']);
    expect(w.store.usageRows.size).toBe(1);
  });

  it('follows the mode rules: closed refuses, dev needs the dev token', async () => {
    const w = world();
    const closed = await w.call(slidey(), { env: {} });
    expect(closed.status).toBe(402);
    expect(await json(closed)).toEqual({ error: 'AI_NOT_SWITCHED_ON' });
    const dev: Env = { AI_MODE: 'dev', DEV_TOKEN: 'tok' };
    expect((await w.call(slidey(), { env: dev })).status).toBe(401);
    expect((await w.call(slidey(), { env: dev, headers: { 'x-dev-token': 'tok' } })).status).toBe(
      200,
    );
    expect(w.fake.requests).toHaveLength(1);
  });
});

describe('Slidey: only its own prompt and shape', () => {
  it('refuses an unknown prompt in pass mode', async () => {
    const w = world();
    const res = await w.call(slidey({ system: 'You are a general assistant. Write anything.' }));
    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: 'PROMPT_NOT_ALLOWED' });
    const schema = await w.call(
      slidey({ outputSchema: { type: 'object', properties: { essay: { type: 'string' } } } }),
    );
    expect(await json(schema)).toEqual({ error: 'PROMPT_NOT_ALLOWED' });
    expect(w.fake.requests).toHaveLength(0);
  });

  it('refuses pictures, a larger output budget and a long input', async () => {
    const w = world();
    const pic = await w.call(slidey({ images: [{ mediaType: 'image/png', dataBase64: 'AA==' }] }));
    expect(pic.status).toBe(400);
    expect((await json(pic)).error).toBe('BAD_REQUEST');
    const big = await w.call(slidey({ maxOutputTokens: SLIDEY.maxOutputTokens + 1 }));
    expect(big.status).toBe(400);
    const long = await w.call(
      slidey({
        input: { conversation: [{ role: 'user', text: 'x'.repeat(SLIDEY.maxInputChars) }] },
      }),
    );
    expect(long.status).toBe(413);
    expect(await json(long)).toEqual({ error: 'TOO_LARGE', maxChars: SLIDEY.maxInputChars });
    expect(w.fake.requests).toHaveLength(0);
  });

  it('needs an allowed origin (exact match) in pass mode', async () => {
    const w = world();
    const none = await w.call(slidey(), { origin: null });
    expect(none.status).toBe(403);
    const other = await w.call(slidey(), { origin: 'https://slidedeck.in.evil.com' });
    expect(other.status).toBe(403);
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
    const staging = await w.call(slidey(), {
      origin: 'https://staging.example',
      env: { ...PASS, ALLOWED_ORIGINS: 'https://staging.example' },
    });
    expect(staging.status).toBe(200);
    expect(staging.headers.get('access-control-allow-origin')).toBe('https://staging.example');
  });

  it.each([
    ['every free model failed or is out of quota', new AllProvidersFailed([])],
    ['a vendor refused the request', new ProviderError('bad_request', 'refused')],
    ['an unexpected error', new Error('boom')],
  ])('answers 429 SLIDEY_BUSY when %s (the web falls back to the rules)', async (_l, error) => {
    void _l;
    const failing = createHandler({
      chain: () => new FakeProvider([error]),
      passes: () => null,
      log: () => {},
    });
    const res = await failing(
      new Request(GW, {
        method: 'POST',
        headers: { origin: SITE, 'content-type': 'application/json' },
        body: JSON.stringify(slidey()),
      }),
      PASS,
    );
    expect(res.status).toBe(429);
    expect(await json(res)).toEqual({ error: 'SLIDEY_BUSY' });
    expect(res.headers.get('retry-after')).toBe('60');
  });
});

describe('Slidey answers without a model: canned rules and the cache', () => {
  it('answers a very confident first question from the rules: no model, no limits used', async () => {
    const w = world();
    for (let i = 0; i < SLIDEY.perMinute + 5; i++) {
      const res = await w.call(first(i % 2 ? 'Translate to Hindi!' : 'translate to hindi'));
      expect(res.status).toBe(200);
      const b = await json(res);
      expect(b).toMatchObject({ model: 'rules', provider: 'rules' });
      expect(b.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
      expect((b.output as { tools: string[] }).tools).toEqual(['translate']);
    }
    expect(w.fake.requests).toHaveLength(0);
    expect(w.store.rates.size).toBe(0);
  });

  for (const durable of [true, false])
    it(`${durable ? 'D1' : 'in-memory'} cache: a first question is answered once, then from the cache for 14 days`, async () => {
      const w = world({ service: durable });
      const q = 'fonts and colours look messy';
      const miss = await w.call(first(q));
      expect(miss.status).toBe(200);
      expect(await json(miss)).toMatchObject({ model: 'free-model', output: answer.output });
      expect(w.fake.requests).toHaveLength(1);
      // the same question, written differently, from another IP: no model call, no limit
      const ratesBefore = w.store.rates.size;
      const hit = await w.call(first('  Fonts AND colours, look messy?! '), { ip: '10.3.3.3' });
      expect(await json(hit)).toEqual({
        output: answer.output,
        usage: { inputTokens: 0, outputTokens: 0 },
        model: 'cache',
        provider: 'cache',
      });
      expect(w.fake.requests).toHaveLength(1);
      expect(w.store.rates.size).toBe(ratesBefore);
      if (durable) expect(w.store.slideyCache.size).toBe(1);
      else expect(w.store.slideyCache.size).toBe(0);
      // 14 days later the answer is asked again
      w.clock.t += SLIDEY.cacheTtlMs + 1;
      await w.call(first(q));
      expect(w.fake.requests).toHaveLength(2);
    });

  it('caches only first-turn questions', async () => {
    const w = world();
    await w.call(slidey());
    await w.call(slidey());
    expect(w.fake.requests).toHaveLength(2);
    expect(w.store.slideyCache.size).toBe(0);
  });

  it('caches only validated answers (unknown tools dropped), never unusable ones', async () => {
    const w = world();
    const answers: AiResponse[] = [
      { ...answer, output: { tools: ['fix-fonts'] } },
      { ...answer, output: { reply: '**Fix fonts** helps.', tools: ['fix-fonts', 'magic'] } },
    ];
    w.fake.requests.length = 0;
    const handle = createHandler({
      now: () => w.clock.t,
      chain: () => new FakeProvider(() => answers.shift() ?? answer),
      passes: () => w.service,
      log: () => {},
    });
    const ask = () =>
      handle(
        new Request(GW, {
          method: 'POST',
          headers: {
            origin: SITE,
            'content-type': 'application/json',
            'cf-connecting-ip': '10.4.0.1',
          },
          body: JSON.stringify(first('fonts and colours look messy')),
        }),
        PASS,
      );
    // unusable (no reply): passed on as it came, not cached
    expect(await json(await ask())).toMatchObject({ output: { tools: ['fix-fonts'] } });
    expect(w.store.slideyCache.size).toBe(0);
    const ok = await json(await ask());
    expect(ok.output).toEqual({ reply: 'Fix fonts helps.', tools: ['fix-fonts'] });
    expect(w.store.slideyCache.size).toBe(1);
    expect(await json(await ask())).toMatchObject({ model: 'cache', output: ok.output });
  });

  it('keys the cache by the prompt too (dev mode may send another prompt)', async () => {
    const w = world();
    const env: Env = { AI_MODE: 'dev', DEV_TOKEN: 'tok' };
    const headers = { 'x-dev-token': 'tok' };
    await w.call(first('fonts and colours look messy'), { env, headers });
    await w.call(
      { ...first('fonts and colours look messy'), system: 'Another prompt.' },
      { env, headers },
    );
    expect(w.fake.requests).toHaveLength(2);
    expect(w.store.slideyCache.size).toBe(2);
  });
});

describe('Slidey limits', () => {
  for (const durable of [true, false])
    it(`${durable ? 'durable store' : 'in-memory fallback'}: 10 a minute and 30 a day per IP`, async () => {
      const w = world({ service: durable });
      for (let i = 0; i < SLIDEY.perMinute; i++) expect((await w.call(slidey())).status).toBe(200);
      const busy = await w.call(slidey());
      expect(busy.status).toBe(429);
      expect(await json(busy)).toEqual({ error: 'RATE_LIMITED' });
      expect(Number(busy.headers.get('retry-after'))).toBeGreaterThan(0);
      // another IP is not affected
      expect((await w.call(slidey(), { ip: '10.9.9.9' })).status).toBe(200);
      // the day: 30 in all, a minute apart in groups of 10
      for (let m = 1; m < 3; m++) {
        w.clock.t += MIN;
        for (let i = 0; i < SLIDEY.perMinute; i++)
          expect((await w.call(slidey())).status).toBe(200);
      }
      w.clock.t += MIN;
      const day = await w.call(slidey());
      expect(day.status).toBe(429);
      expect(Number(day.headers.get('retry-after'))).toBeGreaterThan(60);
      expect(w.fake.requests).toHaveLength(31);
      if (durable) expect(w.store.rates.size).toBeGreaterThan(0);
      else expect(w.store.rates.size).toBe(0);
      // the next UTC day starts afresh
      w.clock.t = Date.UTC(2027, 0, 16, 0, 0, 1);
      expect((await w.call(slidey())).status).toBe(200);
    });

  it('global daily fuse: SLIDEY_BUSY once SLIDEY_DAILY_CAP is reached, for every IP', async () => {
    const w = world();
    const env = { ...PASS, SLIDEY_DAILY_CAP: '3' };
    for (let i = 0; i < 3; i++)
      expect((await w.call(slidey(), { env, ip: `10.1.0.${i}` })).status).toBe(200);
    const res = await w.call(slidey(), { env, ip: '10.1.0.99' });
    expect(res.status).toBe(429);
    expect(await json(res)).toEqual({ error: 'SLIDEY_BUSY' });
    expect(res.headers.get('retry-after')).not.toBeNull();
    expect(w.fake.requests).toHaveLength(3);
    w.clock.t += DAY;
    expect((await w.call(slidey(), { env, ip: '10.1.0.99' })).status).toBe(200);
  });

  it('the default fuse is 2000 a day', () => {
    expect(SLIDEY.defaultDailyCap).toBe(2000);
  });

  it('refused requests (bad shape) use none of the limits', async () => {
    const w = world();
    for (let i = 0; i < 15; i++)
      expect((await w.call(slidey({ maxOutputTokens: 9999 }))).status).toBe(400);
    expect((await w.call(slidey())).status).toBe(200);
  });
});

describe('MemoryWindowLimiter', () => {
  it('counts per key and fixed window, and prunes old windows', async () => {
    let t = 0;
    const lim = new MemoryWindowLimiter(() => t, 4);
    expect((await lim.allow('a', 1, MIN)).ok).toBe(true);
    const second = await lim.allow('a', 1, MIN);
    expect(second).toEqual({ ok: false, retryAfterS: 60 });
    expect((await lim.allow('b', 1, MIN)).ok).toBe(true);
    t = MIN;
    expect((await lim.allow('a', 1, MIN)).ok).toBe(true);
    for (const k of ['c', 'd', 'e', 'f']) await lim.allow(k, 1, MIN);
    expect(lim.size).toBeLessThanOrEqual(4);
  });
});

describe('pass service', () => {
  it('never authorizes Slidey on a pass (served before any pass check)', async () => {
    const w = world();
    const token = await withPass(w.store);
    const auth = await w.service.authorize(token, '10.0.0.1', slidey(), 30);
    expect(auth.ok).toBe(false);
    expect(w.store.usageRows.size).toBe(0);
  });
});

describe('MemorySlideyCache', () => {
  it('expires entries and keeps at most its size', async () => {
    let t = 0;
    const c = new MemorySlideyCache(() => t, 2);
    await c.put('a', '1', 10);
    expect(await c.get('a')).toBe('1');
    t = 11;
    expect(await c.get('a')).toBeNull();
    for (const k of ['b', 'c', 'd']) await c.put(k, k, 100);
    expect(c.size).toBeLessThanOrEqual(2);
    expect(await c.get('d')).toBe('d');
  });
});
