import { AllProvidersFailed, ProviderError } from '@slidecraft/ai-providers';
import { FakeProvider } from '@slidecraft/tools/ai';
import type { AiRequest, AiResponse } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import {
  ALT_BATCH_ITEMS,
  ALT_ITEM_SCHEMA,
  ALT_SYSTEM,
} from '../../../packages/tools/src/ai-tools/alt-text.js';
import { promptCatalogue } from '../../../packages/tools/src/ai-tools/prompt-catalogue.js';
import { itemsOutputSchema } from '../../../packages/tools/src/ai-tools/run.js';
import type { Env } from '../src/config.js';
import { createHandler } from '../src/handler.js';
import worker from '../src/index.js';
import { FakeMailer } from '../src/mail/mailer.js';
import { FakePaymentProvider } from '../src/payments/fake.js';
import { signWebhook } from '../src/payments/standard-webhooks.js';
import { passesFromEnv, paymentsFromEnv, siteUrl } from '../src/pass/from-env.js';
import { MemoryPassStore } from '../src/pass/memory-store.js';
import { USAGE_WINDOW_MS } from '../src/pass/plans.js';
import { cleanLabel, estimateTokens, PassService } from '../src/pass/service.js';
import { sqliteD1 } from './helpers/sqlite-d1.js';

const SITE = 'https://slidedeck.in';
const GW = 'https://ai.test';
const EMAIL = 'Ana.Buyer@Example.com';
const PASS_SECRET = 'test-pass-signing-secret-0123456789abcdef';
const T0 = Date.UTC(2027, 0, 15, 8);
const MIN = 60_000;
const DAY = 86_400_000;
const HOUR = 3_600_000;
const iso = (t: number) => new Date(t).toISOString();
const PASS: Env = { AI_MODE: 'pass', GATEWAY_ENV: 'production' };

const entry = (task: string) => {
  // the catalogue's tier and picture flag are the allow-list's, not part of a request
  const { tier: _t, images: _i, ...e } = promptCatalogue().find((x) => x.task === task)!;
  void _t;
  void _i;
  return e;
};
const aiReq = (task = 'tightenText', over: Partial<AiRequest> = {}): AiRequest => ({
  ...entry(task),
  input: { items: [{ id: 'p1', text: 'A long sentence.' }] },
  maxOutputTokens: 300,
  ...over,
});
const answer: AiResponse = {
  output: { items: [] },
  usage: { inputTokens: 50, outputTokens: 20 },
  model: 'm',
  provider: 'openrouter',
};

function world(opts: { payments?: boolean; mailer?: boolean; owner?: string } = {}) {
  const clock = { t: T0 };
  const store = new MemoryPassStore();
  const payments = new FakePaymentProvider();
  const mailer = new FakeMailer();
  const logs: string[] = [];
  const log = (m: string) => logs.push(m);
  const service = new PassService({
    store,
    secret: PASS_SECRET,
    siteUrl: SITE,
    now: () => clock.t,
    payments: opts.payments === false ? null : payments,
    mailer: opts.mailer === false ? null : mailer,
    ownerEmail: opts.owner ?? null,
    log,
  });
  const failures: (Error | AiResponse)[] = [];
  const fake = new FakeProvider(() => failures.shift() ?? answer);
  const chainEnvs: Env[] = [];
  const handle = createHandler({
    now: () => clock.t,
    chain: (e) => {
      chainEnvs.push(e);
      return fake;
    },
    passes: () => service,
    log,
  });
  let ipNo = 0;
  const call = (
    path: string,
    o: {
      method?: string;
      body?: unknown;
      token?: string;
      origin?: string | null;
      ip?: string;
      env?: Env;
      headers?: Record<string, string>;
    } = {},
  ) => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'cf-connecting-ip': o.ip ?? `10.0.0.${++ipNo % 250}`,
      ...o.headers,
    };
    if (o.origin !== null) headers.origin = o.origin ?? SITE;
    if (o.token) headers['x-pass-token'] = o.token;
    const method = o.method ?? (o.body === undefined ? 'GET' : 'POST');
    return handle(
      new Request(`${GW}${path}`, {
        method,
        headers,
        ...(o.body !== undefined
          ? { body: typeof o.body === 'string' ? o.body : JSON.stringify(o.body) }
          : {}),
      }),
      o.env ?? PASS,
    );
  };
  const webhook = async (event: object, id = `msg_${Math.random()}`, ts = clock.t) => {
    const body = JSON.stringify(event);
    const stamp = String(Math.floor(ts / 1000));
    return handle(
      new Request(`${GW}/v1/webhooks/dodo`, {
        method: 'POST',
        headers: {
          'webhook-id': id,
          'webhook-timestamp': stamp,
          'webhook-signature': await signWebhook(payments.secret, id, stamp, body),
        },
        body,
      }),
      PASS,
    );
  };
  /** Checkout, payment webhook and claim: a browser with a pass. */
  /** Checkout (with `X-Pass-Token` when `from` is given), payment webhook and claim. */
  const buy = async (plan = 'premium', period = 'month', email = EMAIL, from?: string) => {
    const res = await call('/v1/checkout', {
      body: { plan, period, currency: 'INR', email },
      ...(from ? { token: from } : {}),
    });
    expect(res.status).toBe(200);
    const co = payments.checkouts.at(-1)!;
    const session = new URL(co.returnUrl).searchParams.get('session')!;
    const ref = `pay_${payments.checkouts.length}_${Math.random()}`;
    await webhook({ type: 'paid', paymentRef: ref, email, plan, period, metadata: co.metadata });
    const claim = await call('/v1/pass/claim', { body: { session, label: 'Laptop' } });
    const json = (await claim.clone().json()) as Record<string, unknown>;
    return { session, ref, token: json.token as string, claim, json, metadata: co.metadata };
  };
  return {
    clock,
    store,
    payments,
    mailer,
    logs,
    service,
    fake,
    chainEnvs,
    failures,
    handle,
    call,
    webhook,
    buy,
    /** Runs and tokens of the `i`-th pass in its usage window now (not shown to users). */
    used: async (i = 0) => {
      const u = await store.usage([...store.passes.keys()][i]!, clock.t, USAGE_WINDOW_MS);
      return { runs: u.runs, tokens: u.tokens };
    },
  };
}

const body = async (res: Response) => (await res.json()) as Record<string, unknown>;

describe('checkout', () => {
  it('validates, then returns the provider url with a claim secret in the return address', async () => {
    const w = world();
    for (const b of [
      {},
      { plan: 'gold', period: 'day', currency: 'INR', email: EMAIL },
      { plan: 'max', period: 'week', currency: 'INR', email: EMAIL },
      { plan: 'max', period: 'day', currency: 'EUR', email: EMAIL },
      { plan: 'max', period: 'day', currency: 'INR', email: 'not an email' },
      [1],
    ])
      expect((await w.call('/v1/checkout', { body: b })).status, JSON.stringify(b)).toBe(400);
    expect((await w.call('/v1/checkout', { body: '{nope' })).status).toBe(400);
    const res = await w.call('/v1/checkout', {
      body: { plan: 'max', period: 'year', currency: 'USD', email: ` ${EMAIL} ` },
    });
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ url: 'https://pay.test/checkout/cks_1' });
    const co = w.payments.checkouts[0]!;
    expect(co).toMatchObject({ plan: 'max', period: 'year', currency: 'USD', email: EMAIL });
    expect(co.returnUrl).toMatch(/^https:\/\/slidedeck\.in\/pass\/welcome\?session=[\w-]{43}$/);
    expect(co.metadata).toEqual({
      plan: 'max',
      period: 'year',
      currency: 'USD',
      claim: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    // only the HMAC of the claim secret is stored
    const secret = new URL(co.returnUrl).searchParams.get('session')!;
    expect([...w.store.links.keys()].some((k) => k.includes(secret))).toBe(false);
  });

  it('503 PAYMENTS_UNAVAILABLE without a provider or when it fails; no limit per address', async () => {
    const off = world({ payments: false });
    const b = { plan: 'max', period: 'day', currency: 'INR', email: EMAIL };
    expect(await body(await off.call('/v1/checkout', { body: b }))).toEqual({
      error: 'PAYMENTS_UNAVAILABLE',
    });
    const w = world();
    w.payments.fail = true;
    const res = await w.call('/v1/checkout', { body: b });
    expect(res.status).toBe(503);
    expect(w.logs).toEqual(['pass: checkout failed (Error)']);
    w.payments.fail = false;
    // N2: checkouts that others start with an address never block its owner's purchase
    for (let i = 0; i < 8; i++)
      expect((await w.call('/v1/checkout', { body: b })).status, `checkout ${i}`).toBe(200);
  });

  it('checkouts are limited per IP too (10 an hour)', async () => {
    const w = world();
    const go = (i: number) =>
      w.call('/v1/checkout', {
        body: { plan: 'max', period: 'day', currency: 'INR', email: `u${i}@example.com` },
        ip: '4.4.4.4',
      });
    for (let i = 0; i < 10; i++) expect((await go(i)).status, `checkout ${i}`).toBe(200);
    expect((await go(10)).status).toBe(429);
    expect(
      (
        await w.call('/v1/checkout', {
          body: { plan: 'max', period: 'day', currency: 'INR', email: 'u11@example.com' },
          ip: '4.4.4.5',
        })
      ).status,
    ).toBe(200);
  });
});

describe('payment webhooks and claims', () => {
  it('claim waits for the payment, then binds this browser once', async () => {
    const w = world();
    await w.call('/v1/checkout', {
      body: { plan: 'premium', period: 'month', currency: 'INR', email: EMAIL },
    });
    const co = w.payments.checkouts[0]!;
    const session = new URL(co.returnUrl).searchParams.get('session')!;
    expect(await body(await w.call('/v1/pass/claim', { body: { session } }))).toEqual({
      pending: true,
    });
    const paid = await w.webhook({
      type: 'paid',
      paymentRef: 'pay_1',
      email: EMAIL,
      plan: 'premium',
      period: 'month',
      metadata: co.metadata,
    });
    expect(paid.status).toBe(200);
    expect(paid.headers.get('access-control-allow-origin')).toBeNull();
    // two tabs claiming at once: exactly one wins
    const [a, b] = await Promise.all([
      w.call('/v1/pass/claim', { body: { session, label: 'Tab A' } }),
      w.call('/v1/pass/claim', { body: { session, label: 'Tab B' } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const won = (await body(a.status === 200 ? a : b)) as {
      token: string;
      status: Record<string, unknown>;
    };
    expect(won.token).toMatch(/^[\w-]{43}$/);
    expect(won.status).toEqual({
      active: true,
      plan: 'premium',
      period: 'month',
      expiresAt: new Date(T0 + 30 * DAY).toISOString(),
      schedule: [{ plan: 'premium', until: new Date(T0 + 30 * DAY).toISOString() }],
      devices: { used: 1, max: 3 },
      usage: { percent: 0, windowEndsAt: null, windowHours: 6 },
    });
    expect(await body(await w.call('/v1/pass/claim', { body: { session } }))).toEqual({
      error: 'ALREADY_CLAIMED',
    });
    // the device token is stored hashed only
    expect([...w.store.devices.values()][0]!.tokenHash).not.toContain(won.token);
    // receipt to the address as given, with a one-time connect link in the fragment
    expect(w.mailer.sent).toHaveLength(1);
    expect(w.mailer.sent[0]!.to).toBe(EMAIL);
    expect(w.mailer.sent[0]!.text).toMatch(/https:\/\/slidedeck\.in\/pass\/connect#t=[\w-]{43}/);
  });

  it('unknown, malformed and expired claims are 404', async () => {
    const w = world();
    for (const session of [undefined, 'short', 'x'.repeat(43), 5])
      expect((await w.call('/v1/pass/claim', { body: { session } })).status).toBe(404);
    await w.call('/v1/checkout', {
      body: { plan: 'premium', period: 'day', currency: 'INR', email: EMAIL },
    });
    const session = new URL(w.payments.checkouts[0]!.returnUrl).searchParams.get('session')!;
    // the claim secret lives 2 hours
    w.clock.t += 2 * 60 * MIN + 1;
    expect((await w.call('/v1/pass/claim', { body: { session } })).status).toBe(404);
    const v = world();
    const b = await v.call('/v1/checkout', {
      body: { plan: 'premium', period: 'day', currency: 'INR', email: EMAIL },
    });
    expect(b.status).toBe(200);
    const co = v.payments.checkouts[0]!;
    const s2 = new URL(co.returnUrl).searchParams.get('session')!;
    v.clock.t += 119 * MIN;
    await v.webhook({
      type: 'paid',
      paymentRef: 'pay_1',
      email: EMAIL,
      plan: 'premium',
      period: 'day',
      metadata: co.metadata,
    });
    expect((await v.call('/v1/pass/claim', { body: { session: s2 } })).status).toBe(200);
    // single use
    expect((await v.call('/v1/pass/claim', { body: { session: s2 } })).status).toBe(409);
  });

  it('a claim of a refunded pass is 404', async () => {
    const w = world();
    await w.call('/v1/checkout', {
      body: { plan: 'premium', period: 'day', currency: 'INR', email: 'b@example.com' },
    });
    const co3 = w.payments.checkouts.at(-1)!;
    await w.webhook({
      type: 'paid',
      paymentRef: 'pay_3',
      email: 'b@example.com',
      plan: 'premium',
      period: 'day',
      metadata: co3.metadata,
    });
    await w.webhook({ type: 'refunded', paymentRef: 'pay_3' });
    const s3 = new URL(co3.returnUrl).searchParams.get('session')!;
    expect((await w.call('/v1/pass/claim', { body: { session: s3 } })).status).toBe(404);
  });

  it('webhooks: forged 401, duplicates once, stale 401, wrong method 405, errors retried', async () => {
    const w = world();
    const ev = {
      type: 'paid',
      paymentRef: 'pay_9',
      email: EMAIL,
      plan: 'premium',
      period: 'day',
      metadata: {},
    };
    const forged = await w.handle(
      new Request(`${GW}/v1/webhooks/dodo`, {
        method: 'POST',
        headers: { 'webhook-id': 'x', 'webhook-timestamp': '1', 'webhook-signature': 'v1,AAAA' },
        body: JSON.stringify(ev),
      }),
      PASS,
    );
    expect(forged.status).toBe(401);
    expect((await w.webhook(ev, 'msg_old', T0 - 10 * MIN)).status).toBe(401);
    expect(w.store.passes.size).toBe(0);
    expect(await body(await w.webhook(ev, 'msg_a'))).toEqual({ ok: true });
    expect(await body(await w.webhook(ev, 'msg_a'))).toEqual({ ok: true, duplicate: true });
    // the same payment in a new delivery changes nothing
    expect((await w.webhook(ev, 'msg_b')).status).toBe(200);
    expect(w.store.passes.size).toBe(1);
    expect(w.store.payments.size).toBe(1);
    expect(w.mailer.sent).toHaveLength(1);
    const get = await w.handle(new Request(`${GW}/v1/webhooks/dodo`), PASS);
    expect(get.status).toBe(405);
    // a foreign Origin header does not matter: the signature decides
    const big = await w.handle(
      new Request(`${GW}/v1/webhooks/dodo`, { method: 'POST', body: 'x'.repeat(70_000) }),
      PASS,
    );
    expect(big.status).toBe(413);
    // a failure while handling forgets the id, so the provider's retry is handled
    const breakOnce = w.store.createPass.bind(w.store);
    let broken = true;
    w.store.createPass = (...a) => {
      if (broken) {
        broken = false;
        return Promise.reject(new TypeError('db down'));
      }
      return breakOnce(...a);
    };
    const ev2 = { ...ev, paymentRef: 'pay_10', email: 'c@example.com' };
    expect((await w.webhook(ev2, 'msg_c')).status).toBe(500);
    expect(w.logs).toContain('pass: webhook handling failed (TypeError)');
    expect((await w.webhook(ev2, 'msg_c')).status).toBe(200);
    expect(w.store.passes.size).toBe(2);
    // ignored events are logged by name only
    await w.webhook({ type: 'ignored', name: 'payment.failed' });
    expect(w.logs).toContain('pass: webhook payment.failed ignored');
    // N3: a mail failure fails the delivery (the pass is kept), so the provider retries it
    w.mailer.fail = true;
    const ev3 = { ...ev, paymentRef: 'pay_11', email: 'd@example.com' };
    expect((await w.webhook(ev3, 'msg_d')).status).toBe(500);
    expect(w.logs).toContain('pass: receipt mail failed');
    expect(w.store.passes.size).toBe(3);
    w.mailer.fail = false;
    const sent = w.mailer.sent.length;
    expect((await w.webhook(ev3, 'msg_d')).status).toBe(200);
    expect(w.mailer.sent.length).toBe(sent + 1);
    expect(w.store.passes.size).toBe(3);
  });

  it('webhooks need a configured provider', async () => {
    const off = world({ payments: false });
    const res = await off.webhook({ type: 'refunded', paymentRef: 'x' });
    expect(await body(res)).toEqual({ error: 'PAYMENTS_UNAVAILABLE' });
    const none = createHandler({ passes: () => null });
    const r2 = await none(
      new Request(`${GW}/v1/webhooks/dodo`, { method: 'POST', body: '{}' }),
      PASS,
    );
    expect(r2.status).toBe(503);
  });

  it('B1: a purchase without the pass in the browser never touches an existing pass', async () => {
    const w = world();
    const owner = await w.buy('premium', 'month');
    const before = { ...[...w.store.passes.values()][0]! };
    // a stranger buys with the owner's address: the checkout answers the same as for anyone
    const res = await w.call('/v1/checkout', {
      body: { plan: 'max', period: 'day', currency: 'INR', email: EMAIL },
    });
    expect(Object.keys(await body(res))).toEqual(['url']);
    const co = w.payments.checkouts.at(-1)!;
    expect(co.metadata.pass).toBeUndefined();
    // even a forged pass id in the metadata from the provider would need our checkout; ours
    // only sets it for a browser that holds the pass
    await w.webhook({
      type: 'paid',
      paymentRef: 'pay_stranger',
      email: EMAIL,
      plan: 'max',
      period: 'day',
      metadata: co.metadata,
    });
    // the owner's pass is unchanged
    expect(w.store.passes.get(before.id)).toEqual(before);
    expect(w.store.passes.size).toBe(2);
    // the stranger's claim binds a browser to the new, separate pass only
    const session = new URL(co.returnUrl).searchParams.get('session')!;
    const claim = await body(await w.call('/v1/pass/claim', { body: { session } }));
    const st = claim.status as Record<string, unknown>;
    expect(st).toMatchObject({ plan: 'max', period: 'day', devices: { used: 1, max: 3 } });
    expect(st.expiresAt).toBe(new Date(T0 + DAY).toISOString());
    const dev = (await w.service.session(claim.token as string))!;
    expect(dev.pass.id).not.toBe(before.id);
    expect(await w.store.devicesOf(before.id)).toHaveLength(1);
    // the owner's browser still sees its own pass only
    expect(await body(await w.call('/v1/pass/status', { token: owner.token }))).toMatchObject({
      plan: 'premium',
      expiresAt: new Date(T0 + 30 * DAY).toISOString(),
    });
    // a bad X-Pass-Token on checkout is no pass: a separate one
    await w.call('/v1/checkout', {
      body: { plan: 'premium', period: 'day', currency: 'INR', email: EMAIL },
      token: 'x'.repeat(43),
    });
    expect(w.payments.checkouts.at(-1)!.metadata.pass).toBeUndefined();
    // the receipt of the new pass goes to the address typed, the owner gets nothing new
    expect(w.mailer.sent.map((m) => m.to)).toEqual([EMAIL, EMAIL]);
  });

  it('B1: the browser that holds the pass extends it; the claim adds no browser', async () => {
    const w = world();
    const owner = await w.buy('premium', 'month');
    const passId = (await w.service.session(owner.token))!.pass.id;
    w.clock.t += 10 * DAY;
    const ext = await w.buy('premium', 'month', 'other-typed@example.com', owner.token);
    expect(ext.metadata.pass).toBe(passId);
    expect(ext.claim.status).toBe(200);
    expect(ext.json.token).toBeUndefined();
    expect(ext.json.extended).toBe(true);
    expect(ext.json.status).toMatchObject({
      plan: 'premium',
      expiresAt: new Date(T0 + 60 * DAY).toISOString(),
      devices: { used: 1, max: 3 },
    });
    expect(w.store.passes.size).toBe(1);
    // the claim is single use too
    expect((await w.call('/v1/pass/claim', { body: { session: ext.session } })).status).toBe(409);
    // the receipt of an extension goes to the pass's own address
    expect(w.mailer.sent.at(-1)!.to).toBe(EMAIL);
    // a pass that ended before the payment arrived: the payment makes a new pass
    w.clock.t = T0 + 60 * DAY - 30 * MIN;
    const late = await w.call('/v1/checkout', {
      body: { plan: 'max', period: 'day', currency: 'INR', email: EMAIL },
      token: owner.token,
    });
    expect(late.status).toBe(200);
    const co = w.payments.checkouts.at(-1)!;
    expect(co.metadata.pass).toBe(passId);
    w.clock.t += 60 * MIN;
    await w.webhook({
      type: 'paid',
      paymentRef: 'pay_late',
      email: EMAIL,
      plan: 'max',
      period: 'day',
      metadata: co.metadata,
    });
    const session = new URL(co.returnUrl).searchParams.get('session')!;
    const claim = await body(await w.call('/v1/pass/claim', { body: { session } }));
    expect(claim.token).toMatch(/^[\w-]{43}$/);
    expect(w.store.passes.size).toBe(2);
    // an expired browser checks out without extending
    await w.call('/v1/checkout', {
      body: { plan: 'max', period: 'day', currency: 'INR', email: EMAIL },
      token: owner.token,
    });
    expect(w.payments.checkouts.at(-1)!.metadata.pass).toBeUndefined();
  });

  it('B2/M4: the plan in force and the expiry follow the payments still standing', async () => {
    const w = world();
    const { token, ref } = await w.buy('premium', 'month');
    w.clock.t += 10 * DAY;
    const up = await w.buy('max', 'day', EMAIL, token);
    // Max for that day, then Premium until the month ends
    let st = await body(await w.call('/v1/pass/status', { token }));
    expect(st).toMatchObject({ active: true, plan: 'max', period: 'day' });
    expect(st.expiresAt).toBe(new Date(T0 + 30 * DAY).toISOString());
    expect(st.schedule).toEqual([
      { plan: 'max', until: new Date(T0 + 11 * DAY).toISOString() },
      { plan: 'premium', until: new Date(T0 + 30 * DAY).toISOString() },
    ]);
    // refunding the upgrade takes Max back
    await w.webhook({ type: 'refunded', paymentRef: up.ref });
    st = await body(await w.call('/v1/pass/status', { token }));
    expect(st).toMatchObject({ active: true, plan: 'premium', period: 'month' });
    expect(st.expiresAt).toBe(new Date(T0 + 30 * DAY).toISOString());
    expect((await w.call('/v1/complete', { body: aiReq('translate'), token })).status).toBe(403);
    // twice, or unknown: nothing
    await w.webhook({ type: 'refunded', paymentRef: up.ref });
    await w.webhook({ type: 'refunded', paymentRef: 'unknown' });
    // refunding the last payment ends the pass and signs out every browser
    await w.webhook({ type: 'refunded', paymentRef: ref });
    expect((await w.call('/v1/pass/status', { token })).status).toBe(401);
    expect([...w.store.passes.values()][0]!.status).toBe('refunded');
    expect(w.logs).toContain('pass: payment refunded');
  });

  it('I3: an upgrade gives Max only for its own time; then the pass is Premium again', async () => {
    const w = world();
    const status = async (token: string) => body(await w.call('/v1/pass/status', { token }));
    const iso = (d: number) => new Date(T0 + d * DAY).toISOString();
    // Premium year + Max day
    const a = await w.buy('premium', 'year', 'a@example.com');
    w.clock.t = T0 + 10 * DAY;
    await w.buy('max', 'day', 'a@example.com', a.token);
    expect(
      (await w.call('/v1/complete', { body: aiReq('translate'), token: a.token })).status,
    ).toBe(200);
    w.clock.t = T0 + 11 * DAY + MIN;
    expect(await status(a.token)).toMatchObject({
      plan: 'premium',
      period: 'year',
      expiresAt: iso(365),
      schedule: [{ plan: 'premium', until: iso(365) }],
    });
    expect(
      (await w.call('/v1/complete', { body: aiReq('translate'), token: a.token })).status,
    ).toBe(403);
    // Premium year + Max month: Max for 30 days
    w.clock.t = T0;
    const b = await w.buy('premium', 'year', 'b@example.com');
    w.clock.t = T0 + 10 * DAY;
    await w.buy('max', 'month', 'b@example.com', b.token);
    expect((await status(b.token)).schedule).toEqual([
      { plan: 'max', until: iso(40) },
      { plan: 'premium', until: iso(365) },
    ]);
    // Premium year, then Max year: Max for a year from now
    w.clock.t = T0;
    const c = await w.buy('premium', 'year', 'c@example.com');
    w.clock.t = T0 + 10 * DAY;
    await w.buy('max', 'year', 'c@example.com', c.token);
    expect(await status(c.token)).toMatchObject({
      plan: 'max',
      period: 'year',
      expiresAt: iso(375),
      schedule: [{ plan: 'max', until: iso(375) }],
    });
    // the same plan again stacks after its own end; Premium bought on a Max pass starts after
    // the Max time (I1: none of it is lost)
    w.clock.t = T0;
    const d = await w.buy('max', 'month', 'd@example.com');
    w.clock.t = T0 + 10 * DAY;
    await w.buy('max', 'month', 'd@example.com', d.token);
    await w.buy('premium', 'month', 'd@example.com', d.token);
    expect(await status(d.token)).toMatchObject({
      plan: 'max',
      expiresAt: iso(90),
      schedule: [
        { plan: 'max', until: iso(60) },
        { plan: 'premium', until: iso(90) },
      ],
    });
    // the receipt names the plan, when its time starts and when it ends
    expect(w.mailer.sent.at(-1)!.text).toContain(
      `Your SlideDeck Premium time starts ${new Date(T0 + 60 * DAY).toUTCString()} and lasts until ${new Date(T0 + 90 * DAY).toUTCString()}`,
    );
  });

  it('I4: a refund or dispute that arrives before its payment is applied when it comes', async () => {
    const w = world();
    await w.call('/v1/checkout', {
      body: { plan: 'max', period: 'year', currency: 'INR', email: EMAIL },
    });
    const co = w.payments.checkouts[0]!;
    const paid = {
      type: 'paid',
      paymentRef: 'pay_early',
      email: EMAIL,
      plan: 'max',
      period: 'year',
      metadata: co.metadata,
    };
    // the refund comes first (the payment's own delivery failed and waits for a retry)
    expect((await w.webhook({ type: 'refunded', paymentRef: 'pay_early' })).status).toBe(200);
    expect((await w.webhook(paid)).status).toBe(200);
    expect(w.store.passes.size).toBe(0);
    expect(w.mailer.sent).toHaveLength(0);
    expect(w.logs).toContain('pass: payment reversed before it arrived (refunded)');
    const session = new URL(co.returnUrl).searchParams.get('session')!;
    expect(await body(await w.call('/v1/pass/claim', { body: { session } }))).toEqual({
      pending: true,
    });
    // a dispute first, on an extension: the held pass gets nothing
    const owner = await w.buy('premium', 'month');
    await w.webhook({ type: 'disputed', paymentRef: 'pay_ext' });
    await w.call('/v1/checkout', {
      body: { plan: 'max', period: 'year', currency: 'INR', email: EMAIL },
      token: owner.token,
    });
    await w.webhook({
      ...paid,
      paymentRef: 'pay_ext',
      metadata: w.payments.checkouts.at(-1)!.metadata,
    });
    expect(await body(await w.call('/v1/pass/status', { token: owner.token }))).toMatchObject({
      plan: 'premium',
      expiresAt: new Date(T0 + 30 * DAY).toISOString(),
    });
    expect(w.store.passes.size).toBe(1);
  });

  it('I2: a paid payment that makes no pass is recorded and the owner is mailed', async () => {
    const w = world({ owner: 'owner@example.com' });
    const ev = {
      type: 'ignored',
      name: 'payment.succeeded:mismatch',
      issue: {
        paymentRef: 'pay_eur',
        reason: 'mismatch',
        productId: 'pdt_1',
        currency: 'EUR',
        amount: 500,
      },
    };
    expect((await w.webhook(ev, 'msg_e1')).status).toBe(200);
    expect([...w.store.issues.values()]).toEqual([
      {
        paymentRef: 'pay_eur',
        reason: 'mismatch',
        productId: 'pdt_1',
        currency: 'EUR',
        amount: 500,
        createdAt: T0,
      },
    ]);
    expect(w.mailer.sent).toHaveLength(1);
    const mail = w.mailer.sent[0]!;
    expect(mail.to).toBe('owner@example.com');
    expect(mail.subject).toBe('SlideDeck: a payment made no pass');
    expect(mail.text).toContain('pay_eur');
    expect(mail.text).toContain('EUR');
    // the same payment again (a new delivery): recorded once, mailed once
    await w.webhook(ev, 'msg_e2');
    expect(w.store.issues.size).toBe(1);
    expect(w.mailer.sent).toHaveLength(1);
    // a failed alert mail never fails the webhook
    w.mailer.fail = true;
    expect(
      (await w.webhook({ ...ev, issue: { ...ev.issue, paymentRef: 'pay_x' } }, 'msg_e3')).status,
    ).toBe(200);
    expect(w.logs).toContain('pass: alert mail failed');
    expect(w.store.issues.size).toBe(2);
    // without an owner address: recorded, nothing mailed
    const quiet = world();
    await quiet.webhook(ev, 'msg_q');
    expect(quiet.store.issues.size).toBe(1);
    expect(quiet.mailer.sent).toHaveLength(0);
    expect(quiet.logs).toContain('pass: payment issue recorded (mismatch)');
  });

  it('B2: a dispute of any payment revokes the whole pass', async () => {
    const w = world();
    const a = await w.buy('premium', 'month');
    const b = await w.buy('premium', 'day', EMAIL, a.token);
    await w.webhook({ type: 'disputed', paymentRef: b.ref });
    const p = [...w.store.passes.values()][0]!;
    expect(p.status).toBe('revoked');
    expect(await w.store.devicesOf(p.id)).toEqual([]);
    expect((await w.call('/v1/pass/status', { token: a.token })).status).toBe(401);
    expect(w.logs).toContain('pass: payment disputed');
    // the other payment's refund later changes nothing back
    await w.webhook({ type: 'refunded', paymentRef: a.ref });
    expect(w.store.passes.get(p.id)!.status).toBe('revoked');
  });

  it('M1: a retried webhook after a failure still sends the receipt and attaches the claim', async () => {
    const w = world();
    await w.call('/v1/checkout', {
      body: { plan: 'premium', period: 'day', currency: 'INR', email: EMAIL },
    });
    const co = w.payments.checkouts[0]!;
    const ev = {
      type: 'paid',
      paymentRef: 'pay_r',
      email: EMAIL,
      plan: 'premium',
      period: 'day',
      metadata: co.metadata,
    };
    // the pass is written, then the handling fails before the receipt
    const mark = w.store.markReceipt.bind(w.store);
    let broken = true;
    w.store.markReceipt = (...a) => {
      if (broken) {
        broken = false;
        return Promise.reject(new TypeError('db down'));
      }
      return mark(...a);
    };
    expect((await w.webhook(ev, 'msg_r')).status).toBe(500);
    expect(w.mailer.sent).toHaveLength(0);
    expect((await w.webhook(ev, 'msg_r')).status).toBe(200);
    expect(w.mailer.sent).toHaveLength(1);
    const session = new URL(co.returnUrl).searchParams.get('session')!;
    expect((await w.call('/v1/pass/claim', { body: { session } })).status).toBe(200);
    // a failed mail is retried by the provider's next delivery, a sent one never twice
    w.mailer.fail = true;
    const ev2 = { ...ev, paymentRef: 'pay_s', metadata: {} };
    expect((await w.webhook(ev2, 'msg_s1')).status).toBe(500);
    w.mailer.fail = false;
    expect((await w.webhook(ev2, 'msg_s1')).status).toBe(200);
    await w.webhook(ev2, 'msg_s2');
    expect(w.mailer.sent).toHaveLength(2);
  });
});

describe('links, devices and status', () => {
  it('link request answers the same whether or not a pass exists; mails the stored address', async () => {
    const w = world();
    await w.buy();
    const sentBefore = w.mailer.sent.length;
    const none = await w.call('/v1/pass/link/request', { body: { email: 'nobody@example.com' } });
    const some = await w.call('/v1/pass/link/request', {
      body: { email: 'ANA.BUYER@example.com' },
    });
    expect(none.status).toBe(200);
    expect(await body(none)).toEqual(await body(some));
    expect(w.mailer.sent.length).toBe(sentBefore + 1);
    const mail = w.mailer.sent.at(-1)!;
    expect(mail.to).toBe(EMAIL);
    expect(mail.text.match(/connect#t=[\w-]{43}/g)).toHaveLength(2);
    // at most 3 mails an hour per address, silently
    await w.call('/v1/pass/link/request', { body: { email: EMAIL } });
    await w.call('/v1/pass/link/request', { body: { email: EMAIL } });
    expect((await w.call('/v1/pass/link/request', { body: { email: EMAIL } })).status).toBe(200);
    expect(w.mailer.sent.length).toBe(sentBefore + 3);
    expect((await w.call('/v1/pass/link/request', { body: { email: 'bad' } })).status).toBe(400);
    // an address with two separate passes gets links for each
    const two = world();
    await two.buy('premium', 'month');
    await two.buy('max', 'day');
    const n = two.mailer.sent.length;
    await two.call('/v1/pass/link/request', { body: { email: EMAIL } });
    expect(two.mailer.sent.length).toBe(n + 2);
    // with a Worker context the mail goes out after the answer
    const waits: Promise<unknown>[] = [];
    const res = await w.handle(
      new Request(`${GW}/v1/pass/link/request`, {
        method: 'POST',
        headers: { origin: SITE, 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'nobody2@example.com' }),
      }),
      PASS,
      { waitUntil: (p) => waits.push(p) },
    );
    expect(res.status).toBe(200);
    expect(waits).toHaveLength(1);
    await waits[0];
    // no mailer: nothing is sent, same answer
    const quiet = world({ mailer: false });
    expect((await quiet.call('/v1/pass/link/request', { body: { email: EMAIL } })).status).toBe(
      200,
    );
    const mailFail = world();
    await mailFail.buy();
    mailFail.mailer.fail = true;
    expect((await mailFail.call('/v1/pass/link/request', { body: { email: EMAIL } })).status).toBe(
      200,
    );
    expect(mailFail.logs).toContain('pass: link mail failed');
  });

  it('redeem: one time, active pass only, the manage link signs out the others', async () => {
    const w = world();
    const first = await w.buy();
    await w.call('/v1/pass/link/request', { body: { email: EMAIL } });
    const [connect, manage] = [
      ...w.mailer.sent.at(-1)!.text.matchAll(/connect#t=([\w-]{43})/g),
    ].map((m) => m[1]!);
    w.clock.t += MIN;
    for (const token of [undefined, 'x', 'y'.repeat(43)])
      expect(await body(await w.call('/v1/pass/link/redeem', { body: { token } }))).toEqual({
        error: 'BAD_LINK',
      });
    const ok = await body(
      await w.call('/v1/pass/link/redeem', {
        body: { token: connect, label: '<b>Phone</b>\u0007' },
      }),
    );
    expect(ok.token).toMatch(/^[\w-]{43}$/);
    expect(ok.status).toMatchObject({ devices: { used: 2, max: 3 } });
    expect((await w.call('/v1/pass/link/redeem', { body: { token: connect } })).status).toBe(400);
    const list = (await body(await w.call('/v1/pass/devices', { token: ok.token as string }))) as {
      devices: { label: string; current: boolean }[];
    };
    expect(list.devices.map((d) => [d.label, d.current])).toEqual([
      ['Laptop', false],
      ['bPhone/b', true],
    ]);
    const m = await body(await w.call('/v1/pass/link/redeem', { body: { token: manage } }));
    expect(m.signedOut).toBe(2);
    expect((await w.call('/v1/pass/status', { token: first.token })).status).toBe(401);
    expect((await w.call('/v1/pass/status', { token: m.token as string })).status).toBe(200);
    // links expire after 30 minutes
    await w.call('/v1/pass/link/request', { body: { email: EMAIL } });
    const late = /connect#t=([\w-]{43})/.exec(w.mailer.sent.at(-1)!.text)![1];
    w.clock.t += 31 * MIN;
    expect((await w.call('/v1/pass/link/redeem', { body: { token: late } })).status).toBe(400);
    // a pass that ended makes its links useless
    await w.call('/v1/pass/link/request', { body: { email: EMAIL } });
    const t2 = /connect#t=([\w-]{43})/.exec(w.mailer.sent.at(-1)!.text)![1];
    w.clock.t += 31 * DAY;
    expect((await w.call('/v1/pass/link/redeem', { body: { token: t2 } })).status).toBe(400);
  });

  it('a full pass refuses another browser and keeps the link for later', async () => {
    const w = world();
    const first = await w.buy();
    const tokens: string[] = [];
    for (let i = 0; i < 3; i++) {
      await w.call('/v1/pass/link/request', { body: { email: EMAIL }, ip: `9.9.9.${i}` });
      tokens.push(/connect#t=([\w-]{43})/.exec(w.mailer.sent.at(-1)!.text)![1]!);
    }
    expect((await w.call('/v1/pass/link/redeem', { body: { token: tokens[0] } })).status).toBe(200);
    expect((await w.call('/v1/pass/link/redeem', { body: { token: tokens[1] } })).status).toBe(200);
    expect(
      await body(await w.call('/v1/pass/link/redeem', { body: { token: tokens[2] } })),
    ).toEqual({
      error: 'DEVICE_LIMIT',
      max: 3,
    });
    const list = (await body(await w.call('/v1/pass/devices', { token: first.token }))) as {
      devices: { id: string; current: boolean }[];
    };
    const other = list.devices.find((d) => !d.current)!;
    expect(
      await body(
        await w.call('/v1/pass/devices/revoke', { token: first.token, body: { id: other.id } }),
      ),
    ).toEqual({ ok: true });
    expect((await w.call('/v1/pass/link/redeem', { body: { token: tokens[2] } })).status).toBe(200);
  });

  it('devices are scoped to their pass (no IDOR); reset rotates this browser token', async () => {
    const w = world();
    const a = await w.buy();
    const b = await w.buy('max', 'day', 'other@example.com');
    const bList = (await body(await w.call('/v1/pass/devices', { token: b.token }))) as {
      devices: { id: string }[];
    };
    const bId = bList.devices[0]!.id;
    expect(
      await body(await w.call('/v1/pass/devices/revoke', { token: a.token, body: { id: bId } })),
    ).toEqual({
      error: 'NOT_FOUND',
    });
    expect((await w.call('/v1/pass/status', { token: b.token })).status).toBe(200);
    for (const id of [undefined, 5, 'x'.repeat(101)])
      expect(
        (await w.call('/v1/pass/devices/revoke', { token: a.token, body: { id } })).status,
      ).toBe(400);
    const reset = await body(await w.call('/v1/pass/reset', { token: a.token, body: {} }));
    expect(reset.token).toMatch(/^[\w-]{43}$/);
    expect((await w.call('/v1/pass/status', { token: a.token })).status).toBe(401);
    expect((await w.call('/v1/pass/status', { token: reset.token as string })).status).toBe(200);
    // a stale session cannot rotate
    const s = (await w.service.session(reset.token as string))!;
    await w.call('/v1/pass/reset', { token: reset.token as string, body: {} });
    expect((await w.service.reset(s)).status).toBe(401);
  });

  it('status: expired passes say so; tokens are required and guesses are limited per IP', async () => {
    const w = world();
    const { token } = await w.buy('premium', 'day');
    w.clock.t += 2 * DAY;
    expect(await body(await w.call('/v1/pass/status', { token }))).toMatchObject({ active: false });
    expect(await body(await w.call('/v1/pass/status'))).toEqual({ error: 'PASS_REQUIRED' });
    const ip = '7.7.7.7';
    for (let i = 0; i < 10; i++)
      expect((await w.call('/v1/pass/status', { token: `bad${i}`, ip })).status).toBe(401);
    const blocked = await w.call('/v1/pass/status', { token: 'bad', ip });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBeTruthy();
  });

  it('open endpoints are limited per IP', async () => {
    const w = world();
    for (let i = 0; i < 20; i++)
      await w.call('/v1/pass/claim', { body: { session: 'x' }, ip: '5.5.5.5' });
    expect((await w.call('/v1/pass/claim', { body: { session: 'x' }, ip: '5.5.5.5' })).status).toBe(
      429,
    );
    w.clock.t += MIN;
    expect((await w.call('/v1/pass/claim', { body: { session: 'x' }, ip: '5.5.5.5' })).status).toBe(
      404,
    );
  });
});

describe('browser endpoints: CORS, methods, sizes', () => {
  it('need an allowed origin; preflights name x-pass-token; wrong method 405', async () => {
    const w = world();
    expect((await w.call('/v1/pass/status', { origin: null })).status).toBe(403);
    const evil = await w.call('/v1/pass/status', { origin: 'https://evil.test' });
    expect(evil.status).toBe(403);
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
    const pre = await w.call('/v1/pass/claim', { method: 'OPTIONS' });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(pre.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS');
    expect(pre.headers.get('access-control-allow-headers')).toBe('content-type, x-pass-token');
    const wrong = await w.call('/v1/pass/status', { method: 'POST', body: {} });
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get('allow')).toBe('GET, OPTIONS');
    const big = await w.call('/v1/pass/claim', { body: { session: 'x'.repeat(5000) } });
    expect(big.status).toBe(413);
    const ok = await w.call('/v1/pass/status');
    expect(ok.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    // empty body reads as {}
    const empty = await w.call('/v1/pass/claim', { body: '' });
    expect(empty.status).toBe(404);
  });

  it('without passes configured: 503, nothing else', async () => {
    const handle = createHandler();
    const req = (path: string, b?: unknown) =>
      handle(
        new Request(`${GW}${path}`, {
          method: b === undefined ? 'GET' : 'POST',
          headers: { origin: SITE },
          ...(b === undefined ? {} : { body: JSON.stringify(b) }),
        }),
        PASS,
      );
    expect(await body(await req('/v1/checkout', {}))).toEqual({ error: 'PAYMENTS_UNAVAILABLE' });
    expect(await body(await req('/v1/pass/status'))).toEqual({ error: 'PASSES_UNAVAILABLE' });
  });
});

describe('AI requests in pass mode', () => {
  it('need a pass token, an allowed prompt and a high enough plan', async () => {
    const w = world();
    const complete = (r: unknown, token?: string, env = PASS) =>
      w.call('/v1/complete', { body: r, ...(token ? { token } : {}), env });
    expect(await body(await complete(aiReq()))).toEqual({ error: 'PASS_REQUIRED' });
    const { token } = await w.buy('premium', 'month');
    expect(
      await body(await complete(aiReq('tightenText', { system: 'Write a poem.' }), token)),
    ).toEqual({
      error: 'PROMPT_NOT_ALLOWED',
    });
    expect(await body(await complete(aiReq('translate'), token))).toEqual({
      error: 'PLAN_TOO_LOW',
      needed: 'max',
    });
    const ok = await complete(aiReq(), token);
    expect(ok.status).toBe(200);
    // the browser's flag is kept (absent: sensitive, so Haiku only), also with BETA_FREE_ONLY,
    // which pass mode ignores: paying users' sensitive decks never reach a free model
    await complete(aiReq(), token, { ...PASS, BETA_FREE_ONLY: 'true' });
    expect(w.fake.requests.map((r) => r.sensitive)).toEqual([undefined, undefined]);
    expect(w.chainEnvs.map((e) => e.BETA_FREE_ONLY)).toEqual(['false', 'false']);
    // usage settled to the real count; users see a percentage of the window's allowance
    expect(await w.used()).toEqual({ runs: 1, tokens: 140 });
    expect((await body(await w.call('/v1/pass/status', { token }))).usage).toEqual({
      percent: 13,
      windowEndsAt: iso(T0 + 6 * HOUR),
      windowHours: 6,
    });
    // max covers premium tasks
    const max = await w.buy('max', 'day', 'max@example.com');
    expect((await complete(aiReq('translate'), max.token)).status).toBe(200);
    expect((await complete(aiReq('speakerNotes'), max.token)).status).toBe(200);
    // expired
    w.clock.t += 31 * DAY;
    expect(await body(await complete(aiReq(), token))).toEqual({ error: 'PASS_EXPIRED' });
  });

  it('counts the tokens of the free and the paid call of an escalated request; a paid step over its cap costs nothing', async () => {
    const w = world();
    const { token } = await w.buy('premium', 'month');
    // the free model answered wrongly (billed tokens, no money), Haiku answered
    w.failures.push({
      ...answer,
      spend: [
        { provider: 'openrouter-free', usage: { inputTokens: 300, outputTokens: 100 } },
        { provider: 'openrouter', usage: answer.usage },
      ],
    });
    const res = await w.call('/v1/complete', {
      body: aiReq('tightenText', { sensitive: false }),
      token,
    });
    expect(res.status).toBe(200);
    // the browser sees the answering call's tokens; the window counts both calls
    expect((await body(res)).usage).toEqual(answer.usage);
    expect(await w.used()).toEqual({ runs: 1, tokens: 400 + 70 });
    expect(w.fake.requests.at(-1)!.sensitive).toBe(false);
    // nothing reached a model (the free step had no room, Haiku over the spend cap): no tokens kept
    w.failures.push(
      new AllProvidersFailed([
        { provider: 'openrouter-free', reason: 'cooldown', message: 'x' },
        { provider: 'openrouter', reason: 'skipped', message: 'x' },
      ]),
    );
    expect((await w.call('/v1/complete', { body: aiReq(), token })).status).toBe(503);
    expect(await w.used()).toEqual({ runs: 1, tokens: 470 });
  });

  it('counts runs per 6 hour window and refuses over the limit; free failures give the run back', async () => {
    const w = world();
    const { token } = await w.buy('premium', 'day');
    const run = () => w.call('/v1/complete', { body: aiReq(), token });
    const status = async () => (await body(await w.call('/v1/pass/status', { token }))).usage;
    for (let i = 0; i < 8; i++) {
      expect((await run()).status, `run ${i}`).toBe(200);
      // a second request of the same run does not count again
      expect((await run()).status).toBe(200);
      w.clock.t += 21 * MIN;
    }
    const over = await run();
    expect(over.status).toBe(429);
    expect(await body(over)).toEqual({
      error: 'LIMIT_REACHED',
      limit: 'runs',
      resetsAt: iso(T0 + 6 * HOUR),
    });
    expect(await status()).toEqual({
      percent: 100,
      windowEndsAt: iso(T0 + 6 * HOUR),
      windowHours: 6,
    });
    // the window ended: nothing used, and no window runs until the next use
    w.clock.t = T0 + 6 * HOUR;
    expect(await status()).toEqual({ percent: 0, windowEndsAt: null, windowHours: 6 });
    w.clock.t = T0 + 9 * HOUR;
    w.failures.push(
      new AllProvidersFailed([{ provider: 'openrouter', reason: 'cooldown', message: 'x' }]),
    );
    const failed = await run();
    expect(failed.status).toBe(503);
    expect(await w.used()).toEqual({ runs: 0, tokens: 0 });
    // the failed call started the window (at 9 h); a new run after its run window counts
    w.clock.t += 21 * MIN;
    expect((await run()).status).toBe(200);
    expect(await status()).toMatchObject({ percent: 13, windowEndsAt: iso(T0 + 15 * HOUR) });
  });

  it('N1: an active pass with no grant running now gets the lowest plan, never the highest', async () => {
    const w = world();
    const { token } = await w.buy('max', 'day');
    // an old row: the pass runs longer than its grants (written before time grants)
    const p = [...w.store.passes.values()][0]!;
    p.expiresAt = T0 + 30 * DAY;
    w.clock.t = T0 + 2 * DAY;
    expect(await body(await w.call('/v1/pass/status', { token }))).toMatchObject({
      active: true,
      plan: 'premium',
      schedule: [],
    });
    expect((await w.call('/v1/complete', { body: aiReq('translate'), token })).status).toBe(403);
  });

  it('window limits are per plan in force: Premium 8 runs and 100k tokens, Max 20 and 250k', async () => {
    const w = world();
    const percentAfterOneRun = async (token: string) => {
      expect((await w.call('/v1/complete', { body: aiReq(), token })).status).toBe(200);
      return ((await body(await w.call('/v1/pass/status', { token }))).usage as { percent: number })
        .percent;
    };
    for (const period of ['day', 'month', 'year'] as const) {
      const p = await w.buy('premium', period, `p.${period}@example.com`);
      expect(await percentAfterOneRun(p.token)).toBe(13);
      const m = await w.buy('max', period, `m.${period}@example.com`);
      expect(await percentAfterOneRun(m.token)).toBe(5);
    }
    // a Max upgrade on a Premium pass: Max limits while it lasts
    const up = await w.buy('premium', 'year', 'u@example.com');
    await w.buy('max', 'day', 'u@example.com', up.token);
    expect(await percentAfterOneRun(up.token)).toBe(5);
    w.clock.t += DAY + MIN;
    expect(await percentAfterOneRun(up.token)).toBe(13);
    // tokens count too: the higher share wins
    const t = await w.buy('premium', 'month', 't@example.com');
    w.failures.push({ ...answer, usage: { inputTokens: 20_000, outputTokens: 1000 } });
    expect(await percentAfterOneRun(t.token)).toBe(21);
  });

  it('month and year passes have a rolling 30 day token cap (Premium 1.5M, Max 4M)', async () => {
    const w = world();
    const heavy = { ...answer, usage: { inputTokens: 95_000, outputTokens: 4000 } };
    const spend = async (token: string, windows: number) => {
      for (let i = 0; i < windows; i++) {
        w.failures.push(heavy);
        expect((await w.call('/v1/complete', { body: aiReq(), token })).status, `w${i}`).toBe(200);
        w.clock.t += 6 * HOUR;
      }
    };
    const month = await w.buy('premium', 'month');
    // 16 windows of 99k: 1.584M (the 16th still started under 1.5M); then no more
    await spend(month.token, 16);
    const capped = await w.call('/v1/complete', { body: aiReq(), token: month.token });
    expect(capped.status).toBe(429);
    expect(await body(capped)).toEqual({
      error: 'LIMIT_REACHED',
      limit: 'MONTHLY_CAP',
      // the first day's tokens drop out 30 days after that UTC day began
      resetsAt: iso(Date.UTC(2027, 0, 15) + 30 * DAY),
    });
    // a day pass has no 30 day cap (it lasts one day)
    w.clock.t = T0;
    const day = await w.buy('premium', 'day', 'day@example.com');
    await spend(day.token, 4);
    // after the oldest days drop out, the month pass works again
    w.clock.t = Date.UTC(2027, 0, 15) + 30 * DAY + HOUR;
    expect((await w.call('/v1/complete', { body: aiReq(), token: month.token })).status).toBe(200);
  });

  it('refuses a request whose token estimate is over the window budget', async () => {
    const w = world();
    const { token } = await w.buy('premium', 'month');
    const huge = aiReq('tightenText', {
      input: { items: [{ id: 'p', text: 'x'.repeat(460_000) }] },
      maxOutputTokens: 8000,
    });
    expect(estimateTokens(huge)).toBeGreaterThan(150_000);
    expect(await body(await w.call('/v1/complete', { body: huge, token }))).toMatchObject({
      error: 'LIMIT_REACHED',
      limit: 'tokens',
    });
    expect(
      estimateTokens({ ...huge, images: [{ mediaType: 'image/png', dataBase64: 'AA' }] }),
    ).toBe(estimateTokens(huge) + 1600);
  });

  it('M3: the estimate counts UTF-8 bytes (CJK, Hindi) and has a minimum', () => {
    const base = aiReq('translate', { input: { items: [] }, maxOutputTokens: 0 });
    const ascii = aiReq('translate', { input: { t: 'a'.repeat(3000) }, maxOutputTokens: 0 });
    const cjk = aiReq('translate', { input: { t: '\u4e2d'.repeat(3000) }, maxOutputTokens: 0 });
    expect(estimateTokens(cjk) - estimateTokens(base)).toBeGreaterThan(
      2.5 * (estimateTokens(ascii) - estimateTokens(base)),
    );
    expect(
      estimateTokens({ ...base, system: '', input: null, outputSchema: {}, maxOutputTokens: 1 }),
    ).toBe(1000);
  });

  it('I1/M3: failed calls that reached a model still cost; zero usage costs the estimate', async () => {
    const w = world();
    const { token } = await w.buy('max', 'day');
    const usage = () => w.used();
    const req = aiReq();
    const estimate = estimateTokens(req);
    // a provider error after the call went out (bad output, network): the reservation stays
    w.failures.push(
      new AllProvidersFailed([{ provider: 'openrouter', reason: 'invalid_output', message: 'x' }]),
    );
    expect((await w.call('/v1/complete', { body: req, token })).status).toBe(503);
    expect(await usage()).toMatchObject({ runs: 1, tokens: estimate });
    // no call was made (cooldown, privacy, disabled, unsupported, deadline): free
    w.failures.push(
      new AllProvidersFailed([{ provider: 'openrouter', reason: 'cooldown', message: 'x' }]),
    );
    await w.call('/v1/complete', { body: req, token });
    expect(await usage()).toMatchObject({ runs: 1, tokens: estimate });
    // a success without usage counts the estimate
    w.failures.push({ ...answer, usage: { inputTokens: 0, outputTokens: 0 } });
    expect((await w.call('/v1/complete', { body: req, token })).status).toBe(200);
    expect(await usage()).toMatchObject({ runs: 1, tokens: 2 * estimate });
    // a day's chargeable failures are capped
    for (let i = 0; i < 19; i++)
      w.failures.push(
        new AllProvidersFailed([{ provider: 'openrouter', reason: 'error', message: 'x' }]),
      );
    for (let i = 0; i < 19; i++) await w.call('/v1/complete', { body: req, token });
    expect(await body(await w.call('/v1/complete', { body: req, token }))).toEqual({
      error: 'LIMIT_REACHED',
      limit: 'failures',
      resetsAt: '2027-01-16T00:00:00.000Z',
    });
  });

  it('B1: every failure after a request went out is billed, with the usage it carries', async () => {
    const w = world();
    const { token } = await w.buy('max', 'day');
    const usage = () => w.used();
    const req = aiReq();
    const estimate = estimateTokens(req);
    let expected = 0;
    // a refused repair call (bad request, moderation), thrown bare by the chain: the first
    // call's 12k tokens are charged, not given back
    w.failures.push(
      new ProviderError('bad_request', 'x', {
        status: 400,
        usage: { inputTokens: 12_000, outputTokens: 500 },
      }),
    );
    expect((await w.call('/v1/complete', { body: req, token })).status).toBe(502);
    expected += 12_500;
    expect(await usage()).toMatchObject({ runs: 1, tokens: expected });
    // rate limited, overloaded, quota, auth, unavailable after a request: the reservation stays
    for (const reason of ['rate_limit', 'overloaded', 'quota', 'auth', 'unavailable'] as const) {
      w.failures.push(new AllProvidersFailed([{ provider: 'openrouter', reason, message: 'x' }]));
      expect((await w.call('/v1/complete', { body: req, token })).status).toBe(503);
      expected += estimate;
      expect((await usage()).tokens, reason).toBe(expected);
    }
    // usage on the failures counts when it is more than the reservation
    w.failures.push(
      new AllProvidersFailed([
        {
          provider: 'openrouter',
          reason: 'overloaded',
          message: 'x',
          usage: { inputTokens: 9_000, outputTokens: 1000 },
        },
        { provider: 'openrouter-free', reason: 'privacy', message: 'x' },
      ]),
    );
    await w.call('/v1/complete', { body: req, token });
    expected += 10_000;
    expect((await usage()).tokens).toBe(expected);
    // an unknown error is billed too
    w.failures.push(new TypeError('boom'));
    expect((await w.call('/v1/complete', { body: req, token })).status).toBe(500);
    expected += estimate;
    expect((await usage()).tokens).toBe(expected);
    // only skips before any request are free
    for (const reason of ['privacy', 'disabled', 'cooldown', 'unsupported', 'deadline'] as const) {
      w.failures.push(new AllProvidersFailed([{ provider: 'openrouter', reason, message: 'x' }]));
      await w.call('/v1/complete', { body: req, token });
      expect((await usage()).tokens, reason).toBe(expected);
    }
  });

  it('N7: an answer is returned even when recording its usage fails', async () => {
    const w = world();
    const { token } = await w.buy('premium', 'day');
    w.store.settle = () => Promise.reject(new TypeError('db down'));
    const res = await w.call('/v1/complete', { body: aiReq(), token });
    expect(res.status).toBe(200);
    expect(await body(res)).toMatchObject({ output: answer.output });
    expect(w.logs).toContain('pass: usage not recorded (TypeError)');
    // a failed call still answers with its own error
    w.failures.push(
      new AllProvidersFailed([{ provider: 'openrouter', reason: 'cooldown', message: 'x' }]),
    );
    expect((await w.call('/v1/complete', { body: aiReq(), token })).status).toBe(503);
  });

  it('M2: a run lasts 20 minutes from its first request, not from the last', async () => {
    const w = world();
    const { token } = await w.buy('premium', 'month');
    for (let i = 0; i < 4; i++) {
      expect((await w.call('/v1/complete', { body: aiReq(), token })).status).toBe(200);
      w.clock.t += 15 * MIN;
    }
    // requests at 0, 15, 30, 45 minutes: runs started at 0 and 30
    expect((await w.used()).runs).toBe(2);
  });

  it('M5: pictures only for tasks that send them; the tier is the one of the task', async () => {
    const w = world();
    const { token } = await w.buy('max', 'month');
    const img = [{ mediaType: 'image/png' as const, dataBase64: 'AA' }];
    expect(
      await body(
        await w.call('/v1/complete', { body: aiReq('tightenText', { images: img }), token }),
      ),
    ).toEqual({ error: 'PROMPT_NOT_ALLOWED' });
    // Alt text (the one tool that sent pictures) is off the site: its prompt is refused too
    const alt = {
      task: 'altText' as const,
      system: ALT_SYSTEM('en'),
      outputSchema: itemsOutputSchema(ALT_ITEM_SCHEMA, ALT_BATCH_ITEMS),
      input: { items: [{ id: 'p1', text: 'A picture.' }] },
      maxOutputTokens: 300,
      images: img,
    };
    expect(await body(await w.call('/v1/complete', { body: alt, token }))).toEqual({
      error: 'PROMPT_NOT_ALLOWED',
    });
    await w.call('/v1/complete', { body: aiReq('tightenText', { tier: 'strong' }), token });
    await w.call('/v1/complete', { body: aiReq('translate', { tier: 'fast' }), token });
    await w.call('/v1/complete', { body: aiReq('classifyFontRoles', { tier: 'strong' }), token });
    expect(w.fake.requests.map((r) => r.tier)).toEqual(['fast', 'strong', undefined]);
  });

  it('limits each browser per minute; bad tokens per IP', async () => {
    const w = world();
    const { token } = await w.buy();
    const env = { ...PASS, RATE_LIMIT_PER_MINUTE: '2' };
    const go = () => w.call('/v1/complete', { body: aiReq(), token, env });
    expect((await go()).status).toBe(200);
    expect((await go()).status).toBe(200);
    const limited = await go();
    expect(limited.status).toBe(429);
    expect(await body(limited)).toEqual({ error: 'RATE_LIMITED' });
    for (let i = 0; i < 10; i++)
      await w.call('/v1/complete', { body: aiReq(), token: `guess${i}`, ip: '6.6.6.6' });
    expect(
      (await w.call('/v1/complete', { body: aiReq(), token: 'guess', ip: '6.6.6.6' })).status,
    ).toBe(429);
  });

  it('health is ready only for an active pass; preflight allows x-pass-token', async () => {
    const w = world();
    const { token } = await w.buy();
    expect(await body(await w.call('/v1/health'))).toEqual({
      ok: true,
      mode: 'pass',
      ready: false,
      pass: 'none',
      scan: true,
    });
    expect(await body(await w.call('/v1/health', { token }))).toEqual({
      ok: true,
      mode: 'pass',
      ready: true,
      pass: 'active',
      scan: true,
    });
    // a wrong token is counted as a guess: after 10, the IP is limited on the other endpoints
    for (let i = 0; i < 10; i++)
      expect(
        (await body(await w.call('/v1/health', { token: `g${i}`, ip: '8.8.8.8' }))).ready,
      ).toBe(false);
    expect((await w.call('/v1/pass/status', { token: 'g', ip: '8.8.8.8' })).status).toBe(429);
    w.clock.t += 40 * DAY;
    expect(await body(await w.call('/v1/health', { token }))).toEqual({
      ok: true,
      mode: 'pass',
      ready: false,
      pass: 'expired',
      scan: true,
    });
    const pre = await w.call('/v1/complete', { method: 'OPTIONS' });
    expect(pre.headers.get('access-control-allow-headers')).toBe(
      'content-type, x-dev-token, x-pass-token',
    );
    // dev mode is unchanged: no allow-list, no pass
    const dev = await w.call('/v1/complete', {
      body: aiReq('tightenText', { system: 'Anything.' }),
      env: { AI_MODE: 'dev', DEV_TOKEN: 'tok' },
      headers: { 'x-dev-token': 'tok' },
    });
    expect(dev.status).toBe(200);
  });

  it('I1: the payments-test gateway also needs the dev token for AI', async () => {
    const w = world();
    const { token } = await w.buy();
    const env: Env = { ...PASS, GATEWAY_ENV: 'payments-test', DEV_TOKEN: 'dev-secret' };
    const go = (headers: Record<string, string> = {}) =>
      w.call('/v1/complete', { body: aiReq(), token, env, headers });
    const refused = await go();
    expect(refused.status).toBe(401);
    expect(await body(refused)).toEqual({ error: 'DEV_TOKEN_REQUIRED' });
    expect((await go({ 'x-dev-token': 'wrong' })).status).toBe(401);
    expect((await go({ 'x-dev-token': 'dev-secret' })).status).toBe(200);
    // no dev token set there: nobody
    expect(
      (await w.call('/v1/complete', { body: aiReq(), token, env: { ...env, DEV_TOKEN: '' } }))
        .status,
    ).toBe(401);
    // health is ready only with both
    expect(await body(await w.call('/v1/health', { token, env }))).toMatchObject({
      ready: false,
    });
    expect(
      await body(
        await w.call('/v1/health', { token, env, headers: { 'x-dev-token': 'dev-secret' } }),
      ),
    ).toMatchObject({ ready: true });
    // production does not ask for it
    expect(
      (
        await w.call('/v1/complete', {
          body: aiReq(),
          token,
          env: { ...PASS, GATEWAY_ENV: 'production' },
        })
      ).status,
    ).toBe(200);
  });

  it('N4: without a known GATEWAY_ENV the strictest rules apply', async () => {
    const w = world();
    const { token } = await w.buy();
    for (const GATEWAY_ENV of [undefined, '', 'prod', 'Staging2']) {
      const env: Env = {
        AI_MODE: 'pass',
        DEV_TOKEN: 'dev-secret',
        ...(GATEWAY_ENV === undefined ? {} : { GATEWAY_ENV }),
      };
      expect(
        (await w.call('/v1/complete', { body: aiReq(), token, env })).status,
        String(GATEWAY_ENV),
      ).toBe(401);
      expect(
        (
          await w.call('/v1/complete', {
            body: aiReq(),
            token,
            env,
            headers: { 'x-dev-token': 'dev-secret' },
          })
        ).status,
      ).toBe(200);
      expect(
        paymentsFromEnv({
          ...env,
          DODO_API_KEY: 'k',
          DODO_WEBHOOK_SECRET: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
          DODO_PRODUCT_IDS: JSON.stringify({
            premium: { day: 'a', month: 'b', year: 'c' },
            max: { day: 'd', month: 'e', year: 'f' },
          }),
          DODO_ENV: 'test',
        }),
      ).toBeNull();
    }
    // the known environments keep their own rules
    expect(
      (
        await w.call('/v1/complete', {
          body: aiReq(),
          token,
          env: { ...PASS, GATEWAY_ENV: 'staging' },
        })
      ).status,
    ).toBe(200);
  });

  it('logs never hold e-mails, tokens or content', async () => {
    const w = world();
    const { token, session } = await w.buy();
    await w.call('/v1/complete', { body: aiReq(), token });
    await w.call('/v1/pass/link/request', { body: { email: EMAIL } });
    const all = w.logs.join('\n');
    expect(w.logs.length).toBeGreaterThan(0);
    for (const secret of [EMAIL, EMAIL.toLowerCase(), token, session, 'A long sentence'])
      expect(all).not.toContain(secret);
  });
});

describe('from the environment', () => {
  const DODO_IDS = JSON.stringify({
    premium: { day: 'pdt_1', month: 'pdt_2', year: 'pdt_3' },
    max: { day: 'pdt_4', month: 'pdt_5', year: 'pdt_6' },
  });
  const WH = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';

  it('passes need the DB and a long signing secret; payments and mail are optional', () => {
    const deps = { now: () => 0, log: () => {} };
    expect(passesFromEnv({}, deps)).toBeNull();
    expect(passesFromEnv({ DB: sqliteD1(), PASS_SIGNING_SECRET: 'short' }, deps)).toBeNull();
    const s = passesFromEnv({ DB: sqliteD1(), PASS_SIGNING_SECRET: PASS_SECRET }, deps)!;
    expect(s).toBeInstanceOf(PassService);
    expect(s.payments).toBeNull();
    expect(paymentsFromEnv({ DODO_API_KEY: 'k', DODO_WEBHOOK_SECRET: WH })).toBeNull();
    expect(
      paymentsFromEnv({
        DODO_API_KEY: 'k',
        DODO_WEBHOOK_SECRET: WH,
        DODO_PRODUCT_IDS: DODO_IDS,
        GATEWAY_ENV: 'staging',
      })?.name,
    ).toBe('dodo');
    expect(siteUrl({})).toBe('https://slidedeck.in');
    expect(siteUrl({ SITE_URL: 'https://Staging.example.com/' })).toBe(
      'https://staging.example.com',
    );
    expect(siteUrl({ SITE_URL: 'javascript:alert(1)' })).toBe('https://slidedeck.in');
    expect(cleanLabel(undefined)).toBe('Browser');
    expect(cleanLabel('x'.repeat(80))).toHaveLength(60);
  });

  it('I2: production refuses Dodo test mode (no payments then)', () => {
    const dodo = { DODO_API_KEY: 'k', DODO_WEBHOOK_SECRET: WH, DODO_PRODUCT_IDS: DODO_IDS };
    for (const DODO_ENV of [undefined, 'test', 'TEST', ' ', 'sandbox'])
      expect(
        paymentsFromEnv({
          ...dodo,
          GATEWAY_ENV: 'production',
          ...(DODO_ENV === undefined ? {} : { DODO_ENV }),
        }),
        String(DODO_ENV),
      ).toBeNull();
    expect(paymentsFromEnv({ ...dodo, GATEWAY_ENV: 'production', DODO_ENV: 'live' })?.name).toBe(
      'dodo',
    );
    expect(paymentsFromEnv({ ...dodo, GATEWAY_ENV: 'payments-test', DODO_ENV: 'test' })?.name).toBe(
      'dodo',
    );
    const logs: string[] = [];
    const s = passesFromEnv(
      { ...dodo, DB: sqliteD1(), PASS_SIGNING_SECRET: PASS_SECRET, GATEWAY_ENV: 'production' },
      { now: () => 0, log: (m) => logs.push(m) },
    )!;
    expect(s.payments).toBeNull();
    expect(logs).toEqual(['pass: payments off (production needs DODO_ENV=live)']);
  });

  it('end to end on D1 with the Dodo adapter and Resend (mocked network)', async () => {
    const calls: string[] = [];
    let t = T0;
    const fetchFake = (url: string, init: RequestInit) => {
      calls.push(url);
      if (url.endsWith('/checkouts'))
        return Promise.resolve(
          Response.json({
            session_id: 'cks_1',
            checkout_url: 'https://test.checkout.dodopayments.com/x',
          }),
        );
      expect(url).toBe('https://api.resend.com/emails');
      expect(JSON.parse(init.body as string).to).toEqual([EMAIL]);
      return Promise.resolve(new Response('{}'));
    };
    const handle = createHandler({
      now: () => t,
      fetch: fetchFake,
      chain: () => new FakeProvider(() => answer),
      log: () => {},
    });
    const env: Env = {
      AI_MODE: 'pass',
      DB: sqliteD1(),
      PASS_SIGNING_SECRET: PASS_SECRET,
      DODO_API_KEY: 'dodo_test',
      DODO_WEBHOOK_SECRET: WH,
      DODO_PRODUCT_IDS: DODO_IDS,
      DODO_ENV: 'test',
      GATEWAY_ENV: 'staging',
      RESEND_API_KEY: 're_test',
      MAIL_FROM: 'SlideDeck <pass@slidedeck.in>',
    };
    const post = (path: string, b: unknown, h: Record<string, string> = {}) =>
      handle(
        new Request(`${GW}${path}`, {
          method: 'POST',
          headers: { origin: SITE, 'cf-connecting-ip': '1.2.3.4', ...h },
          body: JSON.stringify(b),
        }),
        env,
      );
    const co = await post('/v1/checkout', {
      plan: 'premium',
      period: 'month',
      currency: 'INR',
      email: EMAIL,
    });
    expect(await body(co)).toEqual({ url: 'https://test.checkout.dodopayments.com/x' });
    // read what the gateway sent to Dodo through a second fake: the claim hash is in metadata
    const sent = await (async () => {
      let captured: Record<string, unknown> = {};
      const h2 = createHandler({
        now: () => t,
        fetch: (url, init) => {
          if (url.endsWith('/checkouts')) captured = JSON.parse(init.body as string);
          return fetchFake(url, init);
        },
        log: () => {},
      });
      await h2(
        new Request(`${GW}/v1/checkout`, {
          method: 'POST',
          headers: { origin: SITE },
          body: JSON.stringify({ plan: 'premium', period: 'month', currency: 'INR', email: EMAIL }),
        }),
        env,
      );
      return captured as { return_url: string; metadata: Record<string, string> };
    })();
    const session = new URL(sent.return_url).searchParams.get('session')!;
    const event = JSON.stringify({
      business_id: 'bus_1',
      type: 'payment.succeeded',
      data: {
        payment_id: 'pay_live_1',
        customer: { email: EMAIL },
        metadata: sent.metadata,
        product_cart: [{ product_id: 'pdt_2', quantity: 1 }],
        total_amount: 9900,
        currency: 'INR',
      },
    });
    const stamp = String(Math.floor(t / 1000));
    const wh = await handle(
      new Request(`${GW}/v1/webhooks/dodo`, {
        method: 'POST',
        headers: {
          'webhook-id': 'msg_live_1',
          'webhook-timestamp': stamp,
          'webhook-signature': await signWebhook(WH, 'msg_live_1', stamp, event),
        },
        body: event,
      }),
      env,
    );
    expect(wh.status).toBe(200);
    const claim = await body(await post('/v1/pass/claim', { session }));
    expect(claim.status).toMatchObject({ active: true, plan: 'premium', period: 'month' });
    const token = claim.token as string;
    const ai = await post('/v1/complete', aiReq(), { 'x-pass-token': token });
    expect(ai.status).toBe(200);
    t += MIN;
    const st = await handle(
      new Request(`${GW}/v1/pass/status`, { headers: { origin: SITE, 'x-pass-token': token } }),
      env,
    );
    expect((await body(st)).usage).toEqual({
      percent: 13,
      windowEndsAt: new Date(t - MIN + 6 * 3_600_000).toISOString(),
      windowHours: 6,
    });
    expect(calls.filter((u) => u.includes('resend'))).toHaveLength(1);
    // the daily cron purges without error; without a DB it does nothing
    await worker.scheduled({}, env);
    await worker.scheduled({}, {});
  });
});
