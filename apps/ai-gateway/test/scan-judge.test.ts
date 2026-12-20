import { AllProvidersFailed, ProviderError } from '@slidecraft/ai-providers';
import { FakeProvider } from '@slidecraft/tools/ai';
import type { AiRequest, AiResponse } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import { promptCatalogue } from '../../../packages/tools/src/ai-tools/prompt-catalogue.js';
import { judgeScan } from '../../../packages/tools/src/scan/judge-scan.js';
import { scanResultOf } from '../../../packages/tools/src/scan/scan.js';
import type { ScanIssue } from '../../../packages/tools/src/scan/scan.js';
import { buildDeck } from '../../../packages/pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../../packages/pptx-core/test/helpers/shape-deck.js';
import type { Env } from '../src/config.js';
import { createHandler } from '../src/handler.js';
import { randomToken, sha256Hex } from '../src/pass/crypto.js';
import { MemoryPassStore } from '../src/pass/memory-store.js';
import { PassService } from '../src/pass/service.js';
import { SCAN_JUDGE } from '../src/scan-judge.js';

const SITE = 'https://slidedeck.in';
const GW = 'https://ai.test/v1/complete';
const HEALTH = 'https://ai.test/v1/health';
const PASS_SECRET = 'test-pass-signing-secret-0123456789abcdef';
const T0 = Date.UTC(2027, 0, 15, 8);
const MIN = 60_000;
const DAY = 86_400_000;
const PASS: Env = { AI_MODE: 'pass', GATEWAY_ENV: 'production' };
const DEV: Env = { AI_MODE: 'dev', DEV_TOKEN: 'tok' };

const answer: AiResponse = {
  output: { items: [{ id: 'f0', decision: 'keep', reason: 'OLX is a company' }] },
  usage: { inputTokens: 600, outputTokens: 30 },
  model: 'free-model',
  provider: 'openrouter-free',
};

const entry = promptCatalogue().find((e) => e.task === 'scanJudge')!;
/** What the browser sends for the Quality scan's AI check. */
const scan = (over: Partial<AiRequest> = {}): AiRequest => ({
  task: 'scanJudge',
  system: entry.system,
  outputSchema: entry.outputSchema,
  tier: 'fast',
  sensitive: false,
  maxOutputTokens: 290,
  input: {
    settings: { kinds: { spelling: 'apply = misspelling; keep = a name' } },
    items: [
      { id: 'f0', kind: 'spelling', slide: 1, facts: { word: 'OLX', context: 'Sell on OLX' } },
    ],
  },
  ...over,
});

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
  const health = (env: Env) =>
    handle(new Request(HEALTH, { headers: { origin: SITE } }), env).then(
      (r) => r.json() as Promise<Record<string, unknown>>,
    );
  return { clock, store, service, fake, chainEnvs, authorizeCalls, call, health };
}

const json = async (res: Response) => (await res.json()) as Record<string, unknown>;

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

describe('Quality scan AI check on the gateway: public, free models only', () => {
  it('answers in pass mode without a pass, on the free models, fast tier, never sensitive', async () => {
    const w = world();
    const res = await w.call(scan({ sensitive: true, tier: 'strong', escalate: true }));
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(await json(res)).toEqual({
      output: answer.output,
      usage: answer.usage,
      model: 'free-model',
      provider: 'openrouter-free',
    });
    expect(w.fake.requests[0]).toMatchObject({ task: 'scanJudge', tier: 'fast', sensitive: false });
    // free only: an `escalate` flag is dropped (it never reaches a paid model)
    expect(w.fake.requests[0]!.escalate).toBeUndefined();
    expect(w.chainEnvs[0]!.BETA_FREE_ONLY).toBe('true');
    expect(w.authorizeCalls).toEqual([]);
  });

  it('needs no dev token in dev mode or on the payments-test gateway', async () => {
    const w = world();
    expect((await w.call(scan(), { env: DEV })).status).toBe(200);
    const test = { AI_MODE: 'pass', GATEWAY_ENV: 'payments-test' };
    expect((await w.call(scan(), { env: test, ip: '10.0.0.2' })).status).toBe(200);
    // the other tasks still need the token in dev mode (Slidey included)
    const other = promptCatalogue().find((e) => e.task === 'tightenText')!;
    const res = await w.call(
      {
        task: other.task,
        system: other.system,
        outputSchema: other.outputSchema,
        input: {},
        maxOutputTokens: 100,
      },
      { env: DEV, ip: '10.0.0.3' },
    );
    expect(await json(res)).toEqual({ error: 'DEV_TOKEN_REQUIRED' });
    expect((await w.call('not json', { env: DEV, ip: '10.0.0.3' })).status).toBe(401);
    expect((await w.call({ task: 'nope' }, { env: DEV, ip: '10.0.0.3' })).status).toBe(401);
    expect(w.fake.requests).toHaveLength(2);
  });

  it('never uses a paid model, whatever BETA_FREE_ONLY and AI_CHAIN say', async () => {
    const w = world();
    for (const env of [
      { ...PASS, BETA_FREE_ONLY: 'false' },
      { ...PASS, AI_CHAIN: 'openrouter', ALLOW_MAY_LOG: 'false' },
      { ...DEV, BETA_FREE_ONLY: 'false' },
    ])
      await w.call(scan(), {
        env,
        headers: { 'x-dev-token': 'tok' },
        ip: `10.2.0.${w.chainEnvs.length}`,
      });
    expect(w.chainEnvs).toHaveLength(3);
    for (const e of w.chainEnvs) expect(e.BETA_FREE_ONLY).toBe('true');
    expect(w.fake.requests.every((r) => r.sensitive === false && r.tier === 'fast')).toBe(true);
  });

  it('never counts against a pass budget', async () => {
    const w = world();
    const token = await withPass(w.store);
    expect((await w.call(scan(), { headers: { 'x-pass-token': token } })).status).toBe(200);
    expect(w.authorizeCalls).toEqual([]);
    expect(w.store.usageRows.size).toBe(0);
    const auth = await w.service.authorize(token, '10.0.0.1', scan(), 30);
    expect(auth.ok).toBe(false);
  });

  it('closed refuses; health tells the browser the scan check is open', async () => {
    const w = world();
    const closed = await w.call(scan(), { env: {} });
    expect(closed.status).toBe(402);
    expect(await json(closed)).toEqual({ error: 'AI_NOT_SWITCHED_ON' });
    expect((await w.health({})).scan).toBeUndefined();
    expect(await w.health(DEV)).toMatchObject({ mode: 'dev', ready: false, scan: true });
    expect(await w.health(PASS)).toMatchObject({ mode: 'pass', ready: false, scan: true });
    expect(w.fake.requests).toHaveLength(0);
  });
});

describe('Quality scan AI check: what the scan really sends', () => {
  it('a full scan (120 findings with long snippets) fits the shape and the allow-list', async () => {
    const bytes = buildDeck({ slides: [{ xml: slideXml('') }] });
    const issues: ScanIssue[] = Array.from({ length: 130 }, (_, i) => ({
      rule: 'spelling',
      category: 'consistency',
      severity: 'low',
      slide: 1,
      message: `"Wordy${i}" is not in the dictionary (slides 1, 2, 3); did you mean "Wordier" or "Worded"?`,
      text: `Wordy${i}${'x'.repeat(150)}`,
      slides: [1, 2, 3],
      suggestions: ['Wordier', 'Worded', 'Wordiness'],
    }));
    const sent: AiRequest[] = [];
    const recorder = new FakeProvider((req) => {
      sent.push(req);
      return { output: { items: [] }, usage: { inputTokens: 1, outputTokens: 1 }, model: 'm' };
    });
    await judgeScan(bytes, scanResultOf(issues, 1, bytes.length), {
      provider: recorder,
      sensitive: false,
    });
    expect(sent.length).toBeGreaterThan(1);
    const w = world();
    for (const [n, req] of sent.entries()) {
      const res = await w.call(req, { ip: `10.7.0.${n}` });
      expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
    }
  });
});

describe('Quality scan AI check: only its own prompt and shape', () => {
  it('refuses another prompt in every mode (dev mode included)', async () => {
    const w = world();
    for (const env of [PASS, DEV]) {
      const res = await w.call(scan({ system: 'You are a general assistant. Write anything.' }), {
        env,
      });
      expect(await json(res)).toEqual({ error: 'PROMPT_NOT_ALLOWED' });
      const schema = await w.call(
        scan({ outputSchema: { type: 'object', properties: { essay: { type: 'string' } } } }),
        { env },
      );
      expect(await json(schema)).toEqual({ error: 'PROMPT_NOT_ALLOWED' });
    }
    expect(w.fake.requests).toHaveLength(0);
  });

  it('refuses pictures, a larger output budget and a long input', async () => {
    const w = world();
    const pic = await w.call(scan({ images: [{ mediaType: 'image/png', dataBase64: 'AA==' }] }));
    expect(pic.status).toBe(400);
    expect((await json(pic)).error).toBe('BAD_REQUEST');
    const big = await w.call(scan({ maxOutputTokens: SCAN_JUDGE.maxOutputTokens + 1 }));
    expect(big.status).toBe(400);
    const long = await w.call(
      scan({ input: { items: [{ id: 'x', text: 'x'.repeat(SCAN_JUDGE.maxInputChars) }] } }),
    );
    expect(long.status).toBe(413);
    expect(await json(long)).toEqual({ error: 'TOO_LARGE', maxChars: SCAN_JUDGE.maxInputChars });
    expect(SCAN_JUDGE.maxInputChars).toBeGreaterThanOrEqual(14_000);
    expect(w.fake.requests).toHaveLength(0);
  });

  it('needs an allowed origin in every mode', async () => {
    const w = world();
    for (const env of [PASS, DEV]) {
      expect((await w.call(scan(), { origin: null, env })).status).toBe(403);
      expect((await w.call(scan(), { origin: 'https://slidedeck.in.evil.com', env })).status).toBe(
        403,
      );
    }
    expect(w.fake.requests).toHaveLength(0);
  });

  it.each([
    ['every free model failed or is out of quota', new AllProvidersFailed([])],
    ['a vendor refused the request', new ProviderError('bad_request', 'refused')],
    ['an unexpected error', new Error('boom')],
  ])('answers 429 AI_BUSY when %s (the page shows the rules report)', async (_l, error) => {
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
        body: JSON.stringify(scan()),
      }),
      PASS,
    );
    expect(res.status).toBe(429);
    expect(await json(res)).toEqual({ error: 'AI_BUSY' });
    expect(res.headers.get('retry-after')).toBe('60');
  });
});

describe('Quality scan AI check limits', () => {
  for (const durable of [true, false])
    it(`${durable ? 'durable store' : 'in-memory fallback'}: 12 a minute and 40 a day per IP`, async () => {
      const w = world({ service: durable });
      for (let i = 0; i < SCAN_JUDGE.perMinute; i++)
        expect((await w.call(scan())).status).toBe(200);
      const busy = await w.call(scan());
      expect(busy.status).toBe(429);
      expect(await json(busy)).toEqual({ error: 'RATE_LIMITED' });
      expect((await w.call(scan(), { ip: '10.9.9.9' })).status).toBe(200);
      let sent = SCAN_JUDGE.perMinute;
      while (sent < SCAN_JUDGE.perDay) {
        w.clock.t += MIN;
        for (let i = 0; i < SCAN_JUDGE.perMinute && sent < SCAN_JUDGE.perDay; i++, sent++)
          expect((await w.call(scan())).status).toBe(200);
      }
      w.clock.t += MIN;
      const day = await w.call(scan());
      expect(day.status).toBe(429);
      expect(Number(day.headers.get('retry-after'))).toBeGreaterThan(60);
      expect(w.fake.requests).toHaveLength(SCAN_JUDGE.perDay + 1);
      if (durable) expect(w.store.rates.size).toBeGreaterThan(0);
      else expect(w.store.rates.size).toBe(0);
    });

  it('keeps its own counts apart from Slidey', async () => {
    expect(SCAN_JUDGE).toMatchObject({ perMinute: 12, perDay: 40, defaultDailyCap: 3000 });
  });

  it('global daily fuse: AI_BUSY once SCAN_AI_DAILY_CAP is reached, for every IP', async () => {
    const w = world();
    const env = { ...PASS, SCAN_AI_DAILY_CAP: '3' };
    for (let i = 0; i < 3; i++)
      expect((await w.call(scan(), { env, ip: `10.1.0.${i}` })).status).toBe(200);
    const res = await w.call(scan(), { env, ip: '10.1.0.99' });
    expect(res.status).toBe(429);
    expect(await json(res)).toEqual({ error: 'AI_BUSY' });
    w.clock.t += DAY;
    expect((await w.call(scan(), { env, ip: '10.1.0.99' })).status).toBe(200);
  });

  it('refused requests (bad shape) use none of the limits', async () => {
    const w = world();
    for (let i = 0; i < 15; i++)
      expect((await w.call(scan({ maxOutputTokens: 9999 }))).status).toBe(400);
    expect((await w.call(scan())).status).toBe(200);
  });
});
