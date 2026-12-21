import { AllProvidersFailed, ProviderError } from '@slidecraft/ai-providers';
import { FakeProvider } from '@slidecraft/tools/ai';
import type { AiRequest, AiResponse } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import type { Env } from '../src/config.js';
import { createHandler, type HandlerDeps } from '../src/handler.js';
import { allowedOrigins } from '../src/origins.js';
import worker from '../src/index.js';

const SITE = 'https://slidedeck.in';
const URL_COMPLETE = 'https://ai.test/v1/complete';
const URL_HEALTH = 'https://ai.test/v1/health';

const aiReq = (over: Partial<AiRequest> = {}): AiRequest => ({
  task: 'tightenText',
  system: 'Shorten.',
  input: { items: [{ id: 'p1', text: 'A long sentence.' }] },
  outputSchema: { type: 'object', properties: {}, additionalProperties: true },
  maxOutputTokens: 300,
  ...over,
});

const answer: AiResponse = {
  output: { items: [] },
  usage: { inputTokens: 5, outputTokens: 2 },
  model: 'm',
  provider: 'groq',
};

function post(body: unknown, headers: Record<string, string> = {}, url = URL_COMPLETE): Request {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: SITE, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const DEV: Env = { AI_MODE: 'dev', DEV_TOKEN: 'secret-token' };
const devHeaders = { 'x-dev-token': 'secret-token' };

function setup(deps: Partial<HandlerDeps> = {}, script: (AiResponse | Error)[] = [answer]) {
  const fake = new FakeProvider(script);
  const logs: string[] = [];
  const handle = createHandler({ chain: () => fake, log: (m) => logs.push(m), ...deps });
  return { handle, fake, logs };
}

const body = async (res: Response) => (await res.json()) as Record<string, unknown>;

describe('routes and methods', () => {
  it('unknown path → 404; wrong methods → 405 with Allow', async () => {
    const { handle } = setup();
    expect((await handle(new Request('https://ai.test/'), {})).status).toBe(404);
    const getComplete = await handle(new Request(URL_COMPLETE, { headers: { origin: SITE } }), DEV);
    expect(getComplete.status).toBe(405);
    expect(getComplete.headers.get('allow')).toBe('POST, OPTIONS');
    const postHealth = await handle(post({}, {}, URL_HEALTH), DEV);
    expect(postHealth.status).toBe(405);
    expect(postHealth.headers.get('allow')).toBe('GET, OPTIONS');
  });

  it('every JSON answer is no-store, nosniff', async () => {
    const { handle } = setup();
    const res = await handle(post(aiReq()), {});
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
  });
});

describe('modes', () => {
  it('closed by default (and for unknown values): 402 AI_NOT_SWITCHED_ON, chain untouched', async () => {
    const { handle, fake } = setup();
    for (const env of [{}, { AI_MODE: 'open' }, { AI_MODE: 'closed', DEV_TOKEN: 'x' }]) {
      const res = await handle(post(aiReq(), devHeaders), env);
      expect(res.status).toBe(402);
      expect(await body(res)).toEqual({ error: 'AI_NOT_SWITCHED_ON' });
    }
    expect(fake.requests).toHaveLength(0);
  });

  it('dev: needs X-Dev-Token equal to DEV_TOKEN', async () => {
    const noProvider: AiResponse = { ...answer };
    delete noProvider.provider;
    const { handle, fake } = setup({}, [answer, noProvider]);
    expect((await handle(post(aiReq()), DEV)).status).toBe(401);
    expect((await handle(post(aiReq(), { 'x-dev-token': 'secret-tokeN' }), DEV)).status).toBe(401);
    expect((await handle(post(aiReq(), { 'x-dev-token': 'x' }), DEV)).status).toBe(401);
    // no DEV_TOKEN configured: dev mode stays shut
    expect((await handle(post(aiReq(), { 'x-dev-token': '' }), { AI_MODE: 'dev' })).status).toBe(
      401,
    );
    // a pass token sent along (a browser that holds a pass) changes nothing in dev mode
    const res = await handle(post(aiReq(), { ...devHeaders, 'x-pass-token': 'x'.repeat(43) }), {
      ...DEV,
      AI_MODE: ' DEV ',
    });
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({
      output: { items: [] },
      usage: { inputTokens: 5, outputTokens: 2 },
      model: 'm',
      provider: 'groq',
    });
    expect(fake.requests[0]).toEqual(aiReq());
    // without an Origin (curl) dev mode works with the token
    const noOrigin = new Request(URL_COMPLETE, {
      method: 'POST',
      headers: devHeaders,
      body: JSON.stringify(aiReq()),
    });
    const r2 = await handle(noOrigin, DEV);
    expect(r2.status).toBe(200);
    expect(r2.headers.get('access-control-allow-origin')).toBeNull();
    expect((await body(r2)).provider).toBeNull();
  });

  it('pass: browser origin required, entitlement stub denies, a granting one lets through', async () => {
    const PASS: Env = { AI_MODE: 'pass', GATEWAY_ENV: 'production' };
    const { handle } = setup();
    const noOrigin = new Request(URL_COMPLETE, { method: 'POST', body: JSON.stringify(aiReq()) });
    expect((await handle(noOrigin, PASS)).status).toBe(403);
    const denied = await handle(post(aiReq()), PASS);
    expect(denied.status).toBe(402);
    expect(await body(denied)).toEqual({
      error: 'PASS_REQUIRED',
      reason: 'passes are not on sale yet',
    });
    const seen: AiRequest[] = [];
    const granted = setup({
      entitlements: {
        check: ({ aiRequest }) => {
          seen.push(aiRequest);
          return Promise.resolve({ allowed: true });
        },
      },
    });
    expect((await granted.handle(post(aiReq()), PASS)).status).toBe(200);
    expect(seen).toHaveLength(1);
  });
});

describe('origins and CORS', () => {
  it('allows only the site and www by default (no wildcard); refuses others with 403', async () => {
    const { handle } = setup({}, Array(4).fill(answer) as AiResponse[]);
    for (const origin of ['https://slidedeck.in', 'https://WWW.slidedeck.in']) {
      const res = await handle(post(aiReq(), { origin, ...devHeaders }), DEV);
      expect(res.status, origin).toBe(200);
      expect(res.headers.get('access-control-allow-origin')).toBe(origin);
      expect(res.headers.get('access-control-expose-headers')).toBe('retry-after');
      expect(res.headers.get('vary')).toBe('Origin');
    }
    for (const origin of [
      'https://evil.test',
      'http://slidedeck.in',
      'https://slidedeck.slidedeck.workers.dev',
      'https://pr-12-slidedeck.slidedeck.workers.dev',
      'https://a.b.slidedeck.workers.dev',
      'https://slidedeck.in.evil.test',
      'https://x.slidedeck.workers.dev.evil.test',
    ]) {
      const res = await handle(post(aiReq(), { origin, ...devHeaders }), DEV);
      expect(res.status, origin).toBe(403);
      expect(await body(res)).toEqual({ error: 'ORIGIN_NOT_ALLOWED' });
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    }
  });

  it('ALLOWED_ORIGINS adds exact origins; wildcards and paths are ignored', async () => {
    const { handle } = setup({}, Array(3).fill(answer) as AiResponse[]);
    const env = {
      ...DEV,
      ALLOWED_ORIGINS:
        ' https://staging.test/ , https://*.workers.dev, https://x.test/path, http://localhost:3000,',
    };
    expect((await handle(post(aiReq(), devHeaders), env)).status).toBe(200);
    const res = await handle(post(aiReq(), { ...devHeaders, origin: 'https://staging.test' }), env);
    expect(res.status).toBe(200);
    expect(
      (await handle(post(aiReq(), { ...devHeaders, origin: 'http://localhost:3000' }), env)).status,
    ).toBe(200);
    for (const origin of ['https://a.workers.dev', 'https://x.test'])
      expect((await handle(post(aiReq(), { ...devHeaders, origin }), env)).status, origin).toBe(
        403,
      );
    expect(allowedOrigins(env.ALLOWED_ORIGINS)).toEqual([
      'https://slidedeck.in',
      'https://www.slidedeck.in',
      'https://staging.test',
      'http://localhost:3000',
    ]);
  });

  it('answers preflights for allowed origins (both routes), refuses others', async () => {
    const { handle } = setup();
    const pre = (url: string, origin: string) =>
      handle(new Request(url, { method: 'OPTIONS', headers: { origin } }), {});
    const ok = await pre(URL_COMPLETE, SITE);
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(ok.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS');
    // the same in every mode, so a browser that holds a pass never fails its preflight (I4)
    expect(ok.headers.get('access-control-allow-headers')).toBe(
      'content-type, x-dev-token, x-pass-token',
    );
    expect(ok.headers.get('access-control-max-age')).toBe('600');
    expect((await pre(URL_HEALTH, SITE)).headers.get('access-control-allow-methods')).toBe(
      'GET, OPTIONS',
    );
    expect((await pre(URL_COMPLETE, 'https://evil.test')).status).toBe(403);
  });
});

describe('limits and validation', () => {
  it('rate limits per IP with Retry-After, refilling over time', async () => {
    const clock = { t: 0 };
    const { handle } = setup({ now: () => clock.t }, Array(5).fill(answer) as AiResponse[]);
    const env = { ...DEV, RATE_LIMIT_PER_MINUTE: '2' };
    const from = (ip: string) => post(aiReq(), { ...devHeaders, 'cf-connecting-ip': ip });
    expect((await handle(from('1.1.1.1'), env)).status).toBe(200);
    expect((await handle(from('1.1.1.1'), env)).status).toBe(200);
    const limited = await handle(from('1.1.1.1'), env);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('30');
    expect(await body(limited)).toEqual({ error: 'RATE_LIMITED' });
    expect((await handle(from('2.2.2.2'), env)).status).toBe(200);
    clock.t = 30_000;
    expect((await handle(from('1.1.1.1'), env)).status).toBe(200);
  });

  it('refuses bodies over the cap by Content-Length or by bytes read', async () => {
    const { handle, fake } = setup();
    const env = { ...DEV, MAX_BODY_BYTES: '100' };
    const big = post(aiReq({ input: 'x'.repeat(200) }), devHeaders);
    const res = await handle(big, env);
    expect(res.status).toBe(413);
    expect(await body(res)).toEqual({ error: 'TOO_LARGE', maxBytes: 100 });
    // a streamed body without Content-Length is counted while reading
    const chunks = ['{"a":"', 'y'.repeat(80), 'y'.repeat(80), '"}'];
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
        c.close();
      },
    });
    const streamed = new Request(URL_COMPLETE, {
      method: 'POST',
      headers: { origin: SITE, ...devHeaders },
      body: stream,
      duplex: 'half',
    } as RequestInit);
    expect((await handle(streamed, env)).status).toBe(413);
    // pictures count: the default cap is 4 MB
    const pic = { mediaType: 'image/png', dataBase64: 'A'.repeat(4 * 1024 * 1024) };
    expect((await handle(post(aiReq({ images: [pic] }), devHeaders), DEV)).status).toBe(413);
    expect(fake.requests).toHaveLength(0);
  });

  it('bad JSON → 400 BAD_JSON; an empty body too', async () => {
    const { handle } = setup();
    expect(await body(await handle(post('{nope', devHeaders), DEV))).toEqual({
      error: 'BAD_JSON',
    });
    const empty = new Request(URL_COMPLETE, { method: 'POST', headers: devHeaders });
    expect((await handle(empty, DEV)).status).toBe(400);
  });

  it('a wrong request shape → 400 BAD_REQUEST with details', async () => {
    const { handle } = setup();
    const res = await handle(
      post(
        {
          task: 'hack',
          system: '',
          outputSchema: { type: 'array' },
          maxOutputTokens: 9000,
          tier: 'huge',
          images: [{ mediaType: 'image/svg+xml', dataBase64: 'PHN2Zz4=' }],
          extra: 1,
        },
        devHeaders,
      ),
      DEV,
    );
    expect(res.status).toBe(400);
    expect(await body(res)).toEqual({
      error: 'BAD_REQUEST',
      details: [
        'extra: unexpected field',
        'task: unknown task',
        'system: expected text',
        'input: required',
        'outputSchema: expected a JSON Schema of type object',
        'maxOutputTokens: expected an integer from 1 to 8000',
        'tier: expected "fast" or "strong"',
        'images[0]: expected { mediaType: image/png|image/jpeg|image/gif|image/webp, dataBase64 }',
      ],
    });
    const more = [
      [[1], 'body: expected a JSON object'],
      [aiReq({ system: 'x'.repeat(20_001) }), 'system: longer than 20000 characters'],
      [{ ...aiReq(), images: 'no' }, 'images: expected at most 6 pictures'],
      [
        aiReq({ images: [{ mediaType: 'image/png', dataBase64: 'A'.repeat(1_400_000) }] }),
        'images[0]: larger than 1000000 bytes',
      ],
      [{ ...aiReq(), escalate: 'yes' }, 'escalate: expected true or false'],
      [
        { ...aiReq(), task: 'slideEdit', maxOutputTokens: 4001 },
        'maxOutputTokens: at most 4000 for slideEdit',
      ],
      [
        aiReq({ images: [{ mediaType: 'image/png', dataBase64: 'not base64!' }] }),
        'images[0]: expected { mediaType: image/png|image/jpeg|image/gif|image/webp, dataBase64 }',
      ],
      [{ ...aiReq(), maxOutputTokens: 1.5 }, 'maxOutputTokens: expected an integer from 1 to 8000'],
      [{ ...aiReq(), sensitive: 'no' }, 'sensitive: expected true or false'],
    ] as const;
    for (const [b, detail] of more) {
      const r = await handle(post(b, devHeaders), DEV);
      expect((await body(r)).details).toEqual([detail]);
    }
    const okPics = aiReq({
      task: 'altText',
      tier: 'fast',
      images: [{ mediaType: 'image/jpeg', dataBase64: '/9j/4AAQ' }],
    });
    expect((await handle(post(okPics, devHeaders), DEV)).status).toBe(200);
  });
});

describe('provider outcomes', () => {
  it('all providers failed → 503 with per-provider reasons (no messages)', async () => {
    const failed = new AllProvidersFailed([
      { provider: 'groq', reason: 'quota', message: 'secret-ish vendor text' },
      { provider: 'openrouter', reason: 'rate_limit', message: 'x' },
    ]);
    const { handle } = setup({}, [failed]);
    const res = await handle(post(aiReq(), devHeaders), DEV);
    expect(res.status).toBe(503);
    expect(await body(res)).toEqual({
      error: 'AI_UNAVAILABLE',
      providers: [
        { provider: 'groq', reason: 'quota' },
        { provider: 'openrouter', reason: 'rate_limit' },
      ],
    });
  });

  it('bad_request from a vendor → 502; anything else → 500, logged without content', async () => {
    const { handle, logs } = setup({}, [
      new ProviderError('bad_request', 'flagged'),
      new TypeError('boom'),
    ]);
    expect((await handle(post(aiReq(), devHeaders), DEV)).status).toBe(502);
    const res = await handle(post(aiReq(), devHeaders), DEV);
    expect(res.status).toBe(500);
    expect(await body(res)).toEqual({ error: 'INTERNAL' });
    expect(logs).toEqual(['ai-gateway: unexpected error (TypeError)']);
    const odd = setup({}, []);
    // a non-Error rejection
    odd.fake.complete = () => Promise.reject('weird' as unknown as Error);
    await odd.handle(post(aiReq(), devHeaders), DEV);
    expect(odd.logs).toEqual(['ai-gateway: unexpected error (string)']);
  });
});

describe('worker entry', () => {
  it('the default export serves requests (closed without config)', async () => {
    const res = await worker.fetch(post(aiReq()), {});
    expect(res.status).toBe(402);
    const health = await worker.fetch(new Request(URL_HEALTH), {});
    expect(await body(health)).toEqual({ ok: true, mode: 'closed', ready: false });
  });
});

describe('health', () => {
  const health = (handle: ReturnType<typeof setup>['handle'], env: Env, h = {}) =>
    handle(new Request(URL_HEALTH, { headers: { origin: SITE, ...h } }), env).then(body);

  it('says whether this caller may use AI; details only with the dev token', async () => {
    const { handle } = setup();
    expect(await health(handle, {})).toEqual({ ok: true, mode: 'closed', ready: false });
    expect(await health(handle, DEV)).toEqual({ ok: true, mode: 'dev', ready: false, scan: true });
    expect(await health(handle, DEV, { 'x-dev-token': 'wrong' })).toEqual({
      ok: true,
      mode: 'dev',
      ready: false,
      scan: true,
    });
    const full = await health(
      handle,
      { ...DEV, ALLOWED_ORIGINS: 'https://staging.test' },
      devHeaders,
    );
    expect(full).toMatchObject({
      ok: true,
      mode: 'dev',
      ready: true,
      allowMayLog: false,
      origins: ['https://slidedeck.in', 'https://www.slidedeck.in', 'https://staging.test'],
    });
    expect(full.providers).toBeInstanceOf(Array);
    // closed: never ready, even with the token
    expect(
      await health(handle, { AI_MODE: 'closed', DEV_TOKEN: 'secret-token' }, devHeaders),
    ).toMatchObject({ mode: 'closed', ready: false });
  });

  it('pass: ready only when the entitlements say so', async () => {
    const PASS: Env = { AI_MODE: 'pass', GATEWAY_ENV: 'production' };
    expect(await health(setup().handle, PASS)).toEqual({
      ok: true,
      mode: 'pass',
      ready: false,
      scan: true,
    });
    const yes = setup({
      entitlements: {
        check: () => Promise.resolve({ allowed: true }),
        ready: () => Promise.resolve(true),
      },
    });
    expect(await health(yes.handle, PASS)).toEqual({
      ok: true,
      mode: 'pass',
      ready: true,
      scan: true,
    });
    const noReady = setup({ entitlements: { check: () => Promise.resolve({ allowed: true }) } });
    expect((await health(noReady.handle, PASS)).ready).toBe(false);
  });

  it('dev token guesses are rate limited, on health and on completions', async () => {
    const { handle } = setup();
    const env = { ...DEV, RATE_LIMIT_PER_MINUTE: '2' };
    const ip = { 'cf-connecting-ip': '9.9.9.9', 'x-dev-token': 'guess' };
    expect((await handle(new Request(URL_HEALTH, { headers: ip }), env)).status).toBe(200);
    expect((await handle(post(aiReq(), ip), env)).status).toBe(401);
    expect((await handle(new Request(URL_HEALTH, { headers: ip }), env)).status).toBe(429);
    expect((await handle(post(aiReq(), ip), env)).status).toBe(429);
    // without a token, health is not counted
    expect(
      (await handle(new Request(URL_HEALTH, { headers: { 'cf-connecting-ip': '9.9.9.9' } }), env))
        .status,
    ).toBe(200);
  });
});

describe('beta: free models only', () => {
  it('BETA_FREE_ONLY marks every request not sensitive, so the free models may answer', async () => {
    const { handle, fake } = setup();
    const res = await handle(post(aiReq(), devHeaders), { ...DEV, BETA_FREE_ONLY: 'true' });
    expect(res.status).toBe(200);
    expect(fake.requests[0]?.sensitive).toBe(false);
  });
});
