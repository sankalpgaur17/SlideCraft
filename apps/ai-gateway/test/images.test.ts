import { FakeProvider } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import type { Env } from '../src/config.js';
import { createHandler } from '../src/handler.js';
import {
  canonicalSrc,
  fetchImage,
  IMAGES,
  parsePhoto,
  parseSearch,
  SearchCache,
  sniffImage,
} from '../src/images.js';
import { FakeMailer } from '../src/mail/mailer.js';
import { FakePaymentProvider } from '../src/payments/fake.js';
import { signWebhook } from '../src/payments/standard-webhooks.js';
import { MemoryPassStore } from '../src/pass/memory-store.js';
import { USAGE_WINDOW_MS } from '../src/pass/plans.js';
import { PassService } from '../src/pass/service.js';

const SITE = 'https://slidedeck.in';
const GW = 'https://ai.test';
const T0 = Date.UTC(2027, 0, 15, 8);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const KEY = 'pexels-key';
const DEV: Env = { AI_MODE: 'dev', DEV_TOKEN: 'dev-token', PEXELS_API_KEY: KEY };
const photoJson = (n: number) => ({
  id: n,
  width: 4000,
  height: 3000,
  photographer: `Ann\u0000 ${n}`,
  alt: 'Solar panels',
  src: { original: `https://images.pexels.com/photos/${n}/pexels-photo-${n}.jpeg` },
});

/** A fake upstream: records every request; answers by host. */
function upstream(over: (url: string) => Response | null = () => null) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const o = over(url);
    if (o) return Promise.resolve(o);
    const u = new URL(url);
    if (u.hostname === 'api.pexels.com')
      return Promise.resolve(
        new Response(JSON.stringify({ photos: [photoJson(11), photoJson(12)] }), {
          headers: { 'content-type': 'application/json' },
        }),
      );
    return Promise.resolve(new Response(JPEG, { headers: { 'content-type': 'image/jpeg' } }));
  };
  return { calls, fetch };
}

function world(env: Env = DEV, over?: (url: string) => Response | null) {
  const clock = { t: T0 };
  const store = new MemoryPassStore();
  const payments = new FakePaymentProvider();
  const logs: string[] = [];
  const service = new PassService({
    store,
    secret: 'test-pass-signing-secret-0123456789abcdef',
    siteUrl: SITE,
    now: () => clock.t,
    payments,
    mailer: new FakeMailer(),
    ownerEmail: null,
    log: (m) => logs.push(m),
  });
  const up = upstream(over);
  const fake = new FakeProvider([]);
  const handle = createHandler({
    now: () => clock.t,
    chain: () => fake,
    passes: () => service,
    fetch: up.fetch,
    log: (m) => logs.push(m),
  });
  let ip = 0;
  const call = (
    path: string,
    body: unknown,
    o: { headers?: Record<string, string>; env?: Env; method?: string; ip?: string } = {},
  ) =>
    handle(
      new Request(`${GW}${path}`, {
        method: o.method ?? 'POST',
        headers: {
          'content-type': 'application/json',
          origin: SITE,
          'cf-connecting-ip': o.ip ?? `10.1.0.${++ip % 250}`,
          ...o.headers,
        },
        ...(o.method === 'GET' || o.method === 'OPTIONS'
          ? {}
          : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
      }),
      o.env ?? env,
    );
  const buy = async (plan: string, period = 'month') => {
    const PASS: Env = { AI_MODE: 'pass', GATEWAY_ENV: 'production', PEXELS_API_KEY: KEY };
    await call(
      '/v1/checkout',
      { plan, period, currency: 'INR', email: 'a@example.com' },
      { env: PASS },
    );
    const co = payments.checkouts.at(-1)!;
    const session = new URL(co.returnUrl).searchParams.get('session')!;
    const ev = JSON.stringify({
      type: 'paid',
      paymentRef: `pay_${payments.checkouts.length}`,
      email: 'a@example.com',
      plan,
      period,
      metadata: co.metadata,
    });
    const id = `msg_${payments.checkouts.length}`;
    const stamp = String(Math.floor(clock.t / 1000));
    await handle(
      new Request(`${GW}/v1/webhooks/dodo`, {
        method: 'POST',
        headers: {
          'webhook-id': id,
          'webhook-timestamp': stamp,
          'webhook-signature': await signWebhook(payments.secret, id, stamp, ev),
        },
        body: ev,
      }),
      PASS,
    );
    const claim = await call('/v1/pass/claim', { session }, { env: PASS });
    return ((await claim.json()) as { token: string }).token;
  };
  return { clock, store, service, up, handle, call, buy, logs };
}

const dev = { 'x-dev-token': 'dev-token' };
const json = async (r: Response) => (await r.json()) as Record<string, unknown>;

describe('request checks', () => {
  it('search queries are short plain words; photo addresses are Pexels photos only', () => {
    expect(parseSearch({ query: '  Solar   Panels ', orientation: 'landscape' })).toEqual({
      ok: true,
      value: { query: 'solar panels', orientation: 'landscape' },
    });
    expect(parseSearch({ query: 'café-terrasse' }).ok).toBe(true);
    for (const b of [
      null,
      [],
      { query: 'a' },
      { query: 'x'.repeat(81) },
      { query: 'sales 2026' },
      { query: 'http://evil' },
      { query: 'naked people' },
      { query: 'ok words', orientation: 'wide' },
      { query: 'ok words', extra: 1 },
      { query: 5 },
    ])
      expect(parseSearch(b).ok, JSON.stringify(b)).toBe(false);
    expect(parsePhoto({ src: 'https://images.pexels.com/photos/12/pexels-photo-12.jpeg' }).ok).toBe(
      true,
    );
    for (const src of [
      'https://images.pexels.com/photos/12/pexels-photo-12.jpeg?w=99999',
      'https://images.pexels.com.evil.test/photos/12/a.jpeg',
      'http://images.pexels.com/photos/12/a.jpeg',
      'https://images.pexels.com/photos/12/../../a.jpeg',
      'https://api.pexels.com/v1/search',
      'https://images.pexels.com/photos/12/a.gif',
      'https://169.254.169.254/latest',
    ])
      expect(parsePhoto({ src }).ok, src).toBe(false);
    expect(parsePhoto(null).ok).toBe(false);
    expect(parsePhoto({ src: 'x', more: 1 }).ok).toBe(false);
    expect(canonicalSrc('https://images.pexels.com/photos/1/a-1.png?auto=x')).toBe(
      'https://images.pexels.com/photos/1/a-1.png',
    );
    expect(canonicalSrc('https://evil.test/photos/1/a.png')).toBeNull();
    expect(canonicalSrc(3)).toBeNull();
  });

  it('knows image bytes by their magic numbers', () => {
    expect(sniffImage(JPEG)).toBe('image/jpeg');
    expect(sniffImage(PNG)).toBe('image/png');
    const webp = new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ');
    expect(sniffImage(webp)).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('<svg></svg>'))).toBeNull();
  });

  it('fetchImage refuses other hosts, redirects, wrong types, fake bytes and big files', async () => {
    const ok =
      (body: BodyInit, type: string, extra: Record<string, string> = {}) =>
      () =>
        Promise.resolve(new Response(body, { headers: { 'content-type': type, ...extra } }));
    const url = 'https://images.pexels.com/photos/1/a.jpeg';
    await expect(
      fetchImage(ok(JPEG, 'image/jpeg'), 'https://evil.test/a.jpeg', 99),
    ).rejects.toThrow('host not allowed');
    await expect(
      fetchImage(
        () => Promise.resolve(new Response(null, { status: 302, headers: { location: 'x' } })),
        url,
        99,
      ),
    ).rejects.toThrow('status 302');
    await expect(fetchImage(ok('<svg/>', 'image/svg+xml'), url, 99)).rejects.toThrow(
      'not an image',
    );
    await expect(fetchImage(ok('<html>', 'image/jpeg'), url, 99)).rejects.toThrow('not an image');
    await expect(fetchImage(ok(PNG, 'image/jpeg'), url, 99)).rejects.toThrow('not an image');
    await expect(
      fetchImage(ok(JPEG, 'image/jpeg', { 'content-length': '5000' }), url, 99),
    ).rejects.toThrow('too large');
    await expect(
      fetchImage(ok(new Uint8Array(200).fill(0xff), 'image/jpeg'), url, 99),
    ).rejects.toThrow('too large');
    await expect(fetchImage(() => Promise.reject(new Error('x')), url, 99)).rejects.toThrow(
      'fetch failed',
    );
    const got = await fetchImage(ok(JPEG, 'image/jpeg; charset=binary'), url, 99);
    expect(got.type).toBe('image/jpeg');
    // asks for no redirects
    let init: RequestInit | undefined;
    await fetchImage(
      (_u, i) => {
        init = i;
        return ok(JPEG, 'image/jpeg')();
      },
      url,
      99,
    );
    expect(init?.redirect).toBe('manual');
  });

  it('the search cache expires and drops its oldest entries', () => {
    const clock = { t: 0 };
    const c = new SearchCache(() => clock.t);
    c.put('a', []);
    expect(c.get('a')).toEqual([]);
    clock.t = IMAGES.cacheTtlMs;
    expect(c.get('a')).toBeNull();
    for (let i = 0; i < IMAGES.cacheEntries + 5; i++) c.put(`k${i}`, []);
    expect(c.size).toBe(IMAGES.cacheEntries);
    expect(c.get('k0')).toBeNull();
    expect(c.get('missing')).toBeNull();
  });
});

describe('/v1/images/* in dev and closed mode', () => {
  it('closed: 402; dev without the token: 401; no key: 503 and health says images false', async () => {
    const w = world();
    expect((await w.call('/v1/images/search', { query: 'solar' }, { env: {} })).status).toBe(402);
    expect((await w.call('/v1/images/search', { query: 'solar' })).status).toBe(401);
    const noKey = await w.call(
      '/v1/images/search',
      { query: 'solar' },
      { headers: dev, env: { AI_MODE: 'dev', DEV_TOKEN: 'dev-token' } },
    );
    expect(noKey.status).toBe(503);
    expect(await json(noKey)).toEqual({ error: 'IMAGES_UNAVAILABLE' });
    const h = await w.call('/v1/health', null, {
      method: 'GET',
      env: { AI_MODE: 'dev', DEV_TOKEN: 'dev-token' },
    });
    expect(await json(h)).toMatchObject({ images: false });
    const h2 = await w.call('/v1/health', null, { method: 'GET', headers: dev });
    expect(await json(h2)).toMatchObject({ ready: true, images: true });
    expect(w.up.calls).toEqual([]);
  });

  it('searches Pexels with the key, returns data: thumbnails, caches the answer', async () => {
    const w = world();
    const res = await w.call(
      '/v1/images/search',
      { query: 'Solar panels', orientation: 'portrait' },
      { headers: dev },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE);
    const b = (await json(res)) as { photos: Record<string, unknown>[] };
    expect(b.photos).toEqual([
      {
        id: '11',
        width: 4000,
        height: 3000,
        photographer: 'Ann 11',
        alt: 'Solar panels',
        src: 'https://images.pexels.com/photos/11/pexels-photo-11.jpeg',
        thumb: `data:image/jpeg;base64,${btoa(String.fromCharCode(...JPEG))}`,
      },
      expect.objectContaining({ id: '12' }),
    ]);
    const api = w.up.calls[0]!;
    expect(api.url).toBe(
      'https://api.pexels.com/v1/search?query=solar+panels&per_page=4&orientation=portrait',
    );
    expect(api.init.headers).toEqual({ authorization: KEY });
    // thumbnails from the image host, never with the key
    expect(w.up.calls.slice(1).map((c) => c.url)).toEqual([
      'https://images.pexels.com/photos/11/pexels-photo-11.jpeg?auto=compress&cs=tinysrgb&w=320',
      'https://images.pexels.com/photos/12/pexels-photo-12.jpeg?auto=compress&cs=tinysrgb&w=320',
    ]);
    expect(w.up.calls.slice(1).every((c) => JSON.stringify(c.init.headers) === '{}')).toBe(true);
    // the same search again: from the cache
    const again = await w.call(
      '/v1/images/search',
      { query: 'solar  panels', orientation: 'portrait' },
      { headers: dev },
    );
    expect(((await json(again)) as { photos: unknown[] }).photos).toHaveLength(2);
    expect(w.up.calls).toHaveLength(3);
  });

  it('drops results with odd addresses or sizes and photos whose thumbnail fails', async () => {
    const w = world(DEV, (url) => {
      if (url.startsWith('https://api.pexels.com'))
        return new Response(
          JSON.stringify({
            photos: [
              photoJson(1),
              { ...photoJson(2), src: { original: 'https://evil.test/photos/2/a.jpeg' } },
              { ...photoJson(3), width: 0 },
              null,
              photoJson(4),
            ],
          }),
        );
      if (url.includes('/photos/4/')) return new Response('nope', { status: 404 });
      return null;
    });
    const res = await w.call('/v1/images/search', { query: 'roofs' }, { headers: dev });
    expect(((await json(res)) as { photos: { id: string }[] }).photos.map((p) => p.id)).toEqual([
      '1',
    ]);
  });

  it('upstream trouble: 503 IMAGES_UNAVAILABLE, with Retry-After when Pexels is busy', async () => {
    const busy = world(
      DEV,
      () => new Response('', { status: 429, headers: { 'retry-after': '30' } }),
    );
    const r1 = await busy.call('/v1/images/search', { query: 'roofs' }, { headers: dev });
    expect(r1.status).toBe(503);
    expect(r1.headers.get('retry-after')).toBe('30');
    expect(busy.logs).toContain('ai-gateway: images failed (busy)');
    for (const body of [
      'not json',
      JSON.stringify({ nope: 1 }),
      'x'.repeat(IMAGES.maxApiBytes + 1),
    ]) {
      const w = world(DEV, (u) => (u.startsWith('https://api') ? new Response(body) : null));
      const r = await w.call('/v1/images/search', { query: 'roofs' }, { headers: dev });
      expect(r.status).toBe(503);
      expect(r.headers.get('retry-after')).toBeNull();
    }
  });

  it('downloads the chosen photo as checked bytes; refuses anything else', async () => {
    const w = world();
    const src = 'https://images.pexels.com/photos/11/pexels-photo-11.jpeg';
    const res = await w.call('/v1/images/photo', { src }, { headers: dev });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG);
    expect(w.up.calls.map((c) => c.url)).toEqual([
      `${src}?auto=compress&cs=tinysrgb&fm=jpg&w=1600`,
    ]);
    expect(
      (await w.call('/v1/images/photo', { src: 'https://evil.test/x.jpeg' }, { headers: dev }))
        .status,
    ).toBe(400);
    expect((await w.call('/v1/images/photo', '{bad', { headers: dev })).status).toBe(400);
    expect(
      (
        await w.call(
          '/v1/images/photo',
          { src: src + 'x'.repeat(IMAGES.maxBodyBytes) },
          { headers: dev },
        )
      ).status,
    ).toBe(413);
    expect(w.up.calls).toHaveLength(1);
    const html = world(
      DEV,
      () => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
    );
    expect((await html.call('/v1/images/photo', { src }, { headers: dev })).status).toBe(503);
  });

  it('per-IP hourly limits in dev mode and a global hourly fuse on Pexels calls', async () => {
    const w = world();
    const ip = '7.7.7.7';
    for (let i = 0; i < IMAGES.searchesPerHour; i++) {
      w.clock.t += 2_500; // under the per-minute rate
      expect(
        (await w.call('/v1/images/search', { query: 'roofs' }, { headers: dev, ip })).status,
        `search ${i}`,
      ).toBe(200);
    }
    const over = await w.call('/v1/images/search', { query: 'roofs' }, { headers: dev, ip });
    expect(over.status).toBe(429);
    expect(over.headers.get('retry-after')).toBeTruthy();
    const capped = world({ ...DEV, PEXELS_HOURLY_CAP: '2' });
    for (const q of ['aa', 'bb'])
      expect((await capped.call('/v1/images/search', { query: q }, { headers: dev })).status).toBe(
        200,
      );
    const fuse = await capped.call('/v1/images/search', { query: 'cc' }, { headers: dev });
    expect(fuse.status).toBe(429);
    expect(await json(fuse)).toEqual({ error: 'IMAGES_BUSY' });
    // cached searches use no Pexels call
    expect((await capped.call('/v1/images/search', { query: 'aa' }, { headers: dev })).status).toBe(
      200,
    );
  });

  it('answers CORS preflights and refuses other origins and methods', async () => {
    const w = world();
    const pre = await w.call('/v1/images/photo', null, { method: 'OPTIONS' });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS');
    expect(pre.headers.get('access-control-allow-headers')).toContain('x-pass-token');
    expect((await w.call('/v1/images/search', null, { method: 'GET', headers: dev })).status).toBe(
      405,
    );
    const other = await w.call(
      '/v1/images/search',
      { query: 'roofs' },
      { headers: { ...dev, origin: 'https://evil.test' } },
    );
    expect(other.status).toBe(403);
  });
});

describe('/v1/images/* in pass mode', () => {
  const PASS: Env = { AI_MODE: 'pass', GATEWAY_ENV: 'production', PEXELS_API_KEY: KEY };

  it('needs an active Max pass; a search is one run of addImages, no tokens', async () => {
    const w = world(PASS);
    expect((await w.call('/v1/images/search', { query: 'roofs' })).status).toBe(401);
    const premium = await w.buy('premium');
    const low = await w.call(
      '/v1/images/search',
      { query: 'roofs' },
      { headers: { 'x-pass-token': premium } },
    );
    expect(low.status).toBe(403);
    expect(await json(low)).toEqual({ error: 'PLAN_TOO_LOW', needed: 'max' });
    const max = await w.buy('max');
    const h = { 'x-pass-token': max };
    expect((await w.call('/v1/images/search', { query: 'roofs' }, { headers: h })).status).toBe(
      200,
    );
    expect((await w.call('/v1/images/search', { query: 'solar' }, { headers: h })).status).toBe(
      200,
    );
    const id = [...w.store.passes.keys()].at(-1)!;
    const u = await w.store.usage(id, w.clock.t, USAGE_WINDOW_MS);
    expect({ runs: u.runs, tokens: u.tokens }).toEqual({ runs: 1, tokens: 0 });
    const src = 'https://images.pexels.com/photos/11/pexels-photo-11.jpeg';
    expect((await w.call('/v1/images/photo', { src }, { headers: h })).status).toBe(200);
    // a wrong token
    expect(
      (await w.call('/v1/images/photo', { src }, { headers: { 'x-pass-token': 'x'.repeat(43) } }))
        .status,
    ).toBe(401);
    // expired
    w.clock.t += 40 * 86_400_000;
    expect((await w.call('/v1/images/photo', { src }, { headers: h })).status).toBe(402);
  });

  it('hourly photo limit per pass; payments-test also needs the dev token', async () => {
    const w = world(PASS);
    const h = { 'x-pass-token': await w.buy('max') };
    const src = 'https://images.pexels.com/photos/11/pexels-photo-11.jpeg';
    let last = 200;
    for (let i = 0; i <= IMAGES.photosPerHour; i++) {
      // stay under the per-minute device rate
      w.clock.t += 2_500;
      last = (await w.call('/v1/images/photo', { src }, { headers: h })).status;
      if (last !== 200) break;
    }
    expect(last).toBe(429);
    const test = { ...PASS, GATEWAY_ENV: 'payments-test', DEV_TOKEN: 'dev-token' };
    expect((await w.call('/v1/images/photo', { src }, { headers: h, env: test })).status).toBe(401);
    // without a pass service: no pass
    const bare = createHandler({ passes: () => null, fetch: w.up.fetch });
    const r = await bare(
      new Request(`${GW}/v1/images/search`, {
        method: 'POST',
        headers: { origin: SITE, 'content-type': 'application/json' },
        body: JSON.stringify({ query: 'roofs' }),
      }),
      PASS,
    );
    expect(r.status).toBe(402);
  });
});
