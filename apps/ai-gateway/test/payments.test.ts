import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FakeMailer, linksMail, receiptMail, ResendMailer } from '../src/mail/mailer.js';
import { DodoProvider, parseProductIds, type ProductIds } from '../src/payments/dodo.js';
import { FakePaymentProvider } from '../src/payments/fake.js';
import { PaymentsUnavailable } from '../src/payments/provider.js';
import { LIMITS, MIN_PRICE, MONTHLY_TOKEN_CAP, USAGE_WINDOW_MS } from '../src/pass/plans.js';
import { signWebhook, verifyWebhook, webhookHeaders } from '../src/payments/standard-webhooks.js';

const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const NOW = 1_800_000_000_000;
const TS = String(NOW / 1000);

const signed = async (body: string, o: { id?: string; ts?: string; secret?: string } = {}) => {
  const id = o.id ?? 'msg_1';
  const ts = o.ts ?? TS;
  return new Headers({
    'webhook-id': id,
    'webhook-timestamp': ts,
    'webhook-signature': await signWebhook(o.secret ?? SECRET, id, ts, body),
  });
};

describe('Standard Webhooks signatures', () => {
  it('accepts a genuine delivery, also among several signatures', async () => {
    const body = '{"a":1}';
    const h = webhookHeaders(await signed(body))!;
    expect(await verifyWebhook(SECRET, h, body, NOW)).toBe(true);
    const multi = { ...h, signature: `v1,bm9wZQ== ${h.signature}` };
    expect(await verifyWebhook(SECRET, multi, body, NOW)).toBe(true);
    // the secret without its prefix works too
    expect(await verifyWebhook(SECRET.slice(6), h, body, NOW)).toBe(true);
  });

  it('refuses forged, tampered, replayed or malformed deliveries', async () => {
    const body = '{"a":1}';
    const h = webhookHeaders(await signed(body))!;
    expect(await verifyWebhook(SECRET, h, '{"a":2}', NOW)).toBe(false);
    expect(await verifyWebhook('whsec_b3RoZXItc2VjcmV0LTEyMzQ1Njc4', h, body, NOW)).toBe(false);
    expect(await verifyWebhook(SECRET, { ...h, id: 'msg_2' }, body, NOW)).toBe(false);
    // older or newer than 5 minutes
    expect(await verifyWebhook(SECRET, h, body, NOW + 301_000)).toBe(false);
    expect(await verifyWebhook(SECRET, h, body, NOW - 301_000)).toBe(false);
    expect(await verifyWebhook(SECRET, { ...h, timestamp: 'soon' }, body, NOW)).toBe(false);
    expect(await verifyWebhook(SECRET, { ...h, id: 'x'.repeat(201) }, body, NOW)).toBe(false);
    expect(await verifyWebhook('whsec_c2hvcnQ=', h, body, NOW)).toBe(false);
    expect(await verifyWebhook('not base64 !!', h, body, NOW)).toBe(false);
    await expect(signWebhook('x', 'a', 'b', 'c')).rejects.toThrow('bad webhook secret');
    expect(webhookHeaders(new Headers({ 'webhook-id': 'a' }))).toBeNull();
  });
});

const IDS = {
  premium: { day: 'pdt_pd', month: { INR: 'pdt_pm_inr', USD: 'pdt_pm_usd' }, year: 'pdt_py' },
  max: { day: 'pdt_md', month: 'pdt_mm', year: 'pdt_my' },
};

describe('Dodo product ids', () => {
  it('reads one id per plan and period, or one per currency', () => {
    expect(parseProductIds(JSON.stringify(IDS))).toEqual(IDS);
  });
  it('refuses incomplete or odd maps', () => {
    for (const bad of [
      undefined,
      '',
      'nope',
      'null',
      '{}',
      JSON.stringify({ ...IDS, max: 'x' }),
      JSON.stringify({ ...IDS, max: { ...IDS.max, year: 5 } }),
      JSON.stringify({ ...IDS, max: { ...IDS.max, year: 'has space' } }),
      JSON.stringify({ ...IDS, premium: { ...IDS.premium, month: { INR: 'pdt_a' } } }),
    ])
      expect(parseProductIds(bad), String(bad)).toBeNull();
  });
});

describe('Dodo adapter (UNVERIFIED against the live API)', () => {
  const make = (
    answer: Response | Error = Response.json({
      session_id: 'cks_1',
      checkout_url: 'https://test.checkout.dodopayments.com/s/1',
    }),
  ) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const provider = new DodoProvider({
      apiKey: 'dodo_test_key',
      webhookSecret: SECRET,
      env: 'test',
      products: parseProductIds(JSON.stringify(IDS)) as ProductIds,
      fetch: (url, init) => {
        calls.push({ url, init });
        return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer.clone());
      },
    });
    return { provider, calls };
  };
  const args = {
    plan: 'premium' as const,
    period: 'month' as const,
    currency: 'USD' as const,
    email: 'a@b.co',
    returnUrl: 'https://slidedeck.in/pass/welcome?session=x',
    metadata: { plan: 'premium', claim: 'h' },
  };

  it('creates a checkout session for the right product', async () => {
    const { provider, calls } = make();
    expect(await provider.createCheckout(args)).toEqual({
      url: 'https://test.checkout.dodopayments.com/s/1',
      ref: 'cks_1',
    });
    expect(calls[0]!.url).toBe('https://test.dodopayments.com/checkouts');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(
      'Bearer dodo_test_key',
    );
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      product_cart: [{ product_id: 'pdt_pm_usd', quantity: 1 }],
      customer: { email: 'a@b.co' },
      return_url: args.returnUrl,
      metadata: args.metadata,
    });
    // one product for both currencies names the currency
    await provider.createCheckout({ ...args, plan: 'max', currency: 'INR' });
    expect(JSON.parse(calls[1]!.init.body as string)).toMatchObject({
      product_cart: [{ product_id: 'pdt_mm', quantity: 1 }],
      billing_currency: 'INR',
    });
  });

  it('fails as PaymentsUnavailable on errors and odd answers', async () => {
    await expect(
      make(new Response('no', { status: 401 })).provider.createCheckout(args),
    ).rejects.toBeInstanceOf(PaymentsUnavailable);
    await expect(
      make(Response.json({ checkout_url: 'http://insecure' })).provider.createCheckout(args),
    ).rejects.toBeInstanceOf(PaymentsUnavailable);
    expect(
      await make(Response.json({ checkout_url: 'https://x.test/c' })).provider.createCheckout(args),
    ).toEqual({ url: 'https://x.test/c', ref: '' });
    const odd = new DodoProvider({
      apiKey: 'k',
      webhookSecret: SECRET,
      env: 'live',
      products: { ...IDS, premium: { ...IDS.premium, month: {} } } as ProductIds,
    });
    await expect(odd.createCheckout(args)).rejects.toBeInstanceOf(PaymentsUnavailable);
  });

  it('reads payment, refund and dispute webhooks; ignores the rest', async () => {
    const { provider } = make();
    const parse = async (event: unknown) => {
      const body = typeof event === 'string' ? event : JSON.stringify(event);
      return provider.parseWebhook(await signed(body), body, NOW);
    };
    const paid = {
      business_id: 'bus_1',
      type: 'payment.succeeded',
      timestamp: '2027-01-15T08:00:00Z',
      data: {
        payload_type: 'Payment',
        payment_id: 'pay_1',
        customer: { customer_id: 'cus_1', email: 'Ana@Example.com', name: 'Ana' },
        metadata: { plan: 'max', period: 'year', claim: 'abc', n: 5 },
        product_cart: [{ product_id: 'pdt_pm_inr', quantity: 1 }],
        total_amount: 9900,
        currency: 'INR',
      },
    };
    // the product decides the plan, not the metadata
    expect(await parse(paid)).toEqual({
      id: 'msg_1',
      type: 'paid',
      paymentRef: 'pay_1',
      email: 'Ana@Example.com',
      plan: 'premium',
      period: 'month',
      metadata: { plan: 'max', period: 'year', claim: 'abc' },
    });
    // I7: never the plan from metadata; a known product, once, paid in full in its currency
    // I2: an ignored payment carries what the owner needs to find and refund it
    const ignored = {
      id: 'msg_1',
      type: 'ignored',
      name: 'payment.succeeded:unreadable',
      issue: { paymentRef: 'pay_1', reason: 'unreadable' },
    };
    const mismatch = {
      id: 'msg_1',
      type: 'ignored',
      name: 'payment.succeeded:mismatch',
      issue: { paymentRef: 'pay_1', reason: 'mismatch' },
    };
    const withData = (d: Record<string, unknown>) => ({ ...paid, data: { ...paid.data, ...d } });
    expect(await parse(withData({ product_cart: undefined }))).toMatchObject(ignored);
    expect(await parse(withData({ product_cart: [] }))).toMatchObject(ignored);
    for (const bad of [
      { total_amount: 9899 },
      { total_amount: 0 },
      { total_amount: '9900' },
      { total_amount: undefined },
      { currency: 'USD' },
      { currency: 'EUR' },
      { currency: undefined },
      { product_cart: [{ product_id: 'pdt_pm_inr', quantity: 2 }] },
      { product_cart: [{ product_id: 'pdt_pm_inr' }] },
      {
        product_cart: [
          { product_id: 'pdt_pm_inr', quantity: 1 },
          { product_id: 'pdt_pm_inr', quantity: 1 },
        ],
      },
    ])
      expect(await parse(withData(bad)), JSON.stringify(bad)).toMatchObject(mismatch);
    // taxes added on top are fine
    expect(await parse(withData({ total_amount: 11682 }))).toMatchObject({ type: 'paid' });
    // the USD product in USD, at its price
    expect(
      await parse(
        withData({
          product_cart: [{ product_id: 'pdt_pm_usd', quantity: 1 }],
          currency: 'USD',
          total_amount: 499,
        }),
      ),
    ).toMatchObject({ type: 'paid', plan: 'premium', period: 'month' });
    // one product for both currencies: either currency, each at its own price
    const mm = [{ product_id: 'pdt_mm', quantity: 1 }];
    expect(
      await parse(withData({ product_cart: mm, currency: 'USD', total_amount: 799 })),
    ).toMatchObject({ type: 'paid', plan: 'max', period: 'month' });
    expect(
      await parse(withData({ product_cart: mm, currency: 'INR', total_amount: 799 })),
    ).toMatchObject(mismatch);
    expect(await parse(withData({ product_cart: mm, currency: 'EUR', total_amount: 700 }))).toEqual(
      {
        ...mismatch,
        issue: {
          paymentRef: 'pay_1',
          reason: 'mismatch',
          productId: 'pdt_mm',
          currency: 'EUR',
          amount: 700,
        },
      },
    );
    expect(
      await parse(withData({ product_cart: mm, currency: 'INR', total_amount: 14900 })),
    ).toMatchObject({ type: 'paid', plan: 'max' });
    const unknownProduct = {
      ...paid,
      data: { ...paid.data, product_cart: [{ product_id: 'pdt_other' }] },
    };
    expect(await parse(unknownProduct)).toEqual({
      id: 'msg_1',
      type: 'ignored',
      name: 'payment.succeeded:unreadable',
      issue: {
        paymentRef: 'pay_1',
        reason: 'unreadable',
        productId: 'pdt_other',
        currency: 'INR',
        amount: 9900,
      },
    });
    expect(
      await parse({
        type: 'refund.succeeded',
        data: { payload_type: 'Refund', payment_id: 'pay_1' },
      }),
    ).toEqual({ id: 'msg_1', type: 'refunded', paymentRef: 'pay_1' });
    expect(await parse({ type: 'dispute.opened', data: { payment_id: 'pay_1' } })).toEqual({
      id: 'msg_1',
      type: 'disputed',
      paymentRef: 'pay_1',
    });
    expect(await parse({ type: 'refund.succeeded', data: {} })).toMatchObject({ type: 'ignored' });
    expect(await parse({ type: 'payment.failed', data: {} })).toEqual({
      id: 'msg_1',
      type: 'ignored',
      name: 'payment.failed',
    });
    expect(await parse('not json')).toEqual({ id: 'msg_1', type: 'ignored', name: 'not-json' });
    expect(await parse([1])).toEqual({ id: 'msg_1', type: 'ignored', name: 'unknown' });
    // a forged one is null
    const body = JSON.stringify(paid);
    const forged = await signed(body, { secret: 'whsec_b3RoZXItc2VjcmV0LTEyMzQ1Njc4' });
    expect(await provider.parseWebhook(forged, body, NOW)).toBeNull();
    expect(await provider.parseWebhook(new Headers(), body, NOW)).toBeNull();
  });
});

describe('fake payment provider', () => {
  it('records checkouts, can fail, and reads signed events', async () => {
    const p = new FakePaymentProvider();
    expect((await p.createCheckout({ plan: 'max' } as never)).url).toMatch(/^https:/);
    p.fail = true;
    await expect(p.createCheckout({} as never)).rejects.toThrow();
    const body = JSON.stringify({ type: 'refunded', paymentRef: 'p' });
    const h = await signed(body, { secret: p.secret });
    expect(await p.parseWebhook(h, body, NOW)).toEqual({
      id: 'msg_1',
      type: 'refunded',
      paymentRef: 'p',
    });
    expect(await p.parseWebhook(h, `${body} `, NOW)).toBeNull();
  });
});

describe('mail', () => {
  it('Resend sends one message with the key; failures throw', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const ok = new ResendMailer('re_key', 'SlideDeck <pass@slidedeck.in>', (url, init) => {
      calls.push({ url, init });
      return Promise.resolve(new Response('{}'));
    });
    await ok.send({ to: 'a@b.co', subject: 's', text: 't', html: '<p>h</p>' });
    expect(calls[0]!.url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      from: 'SlideDeck <pass@slidedeck.in>',
      to: ['a@b.co'],
      subject: 's',
      text: 't',
      html: '<p>h</p>',
    });
    const bad = new ResendMailer('k', 'f', () =>
      Promise.resolve(new Response('', { status: 422 })),
    );
    await expect(bad.send({ to: 'a', subject: '', text: '', html: '' })).rejects.toThrow('422');
    const fake = new FakeMailer();
    fake.fail = true;
    await expect(fake.send({ to: 'a', subject: '', text: '', html: '' })).rejects.toThrow();
  });

  it('mails carry the links, escaped, and no long dashes', () => {
    const r = receiptMail({
      to: 'a@b.co',
      plan: 'max',
      expiresAt: Date.UTC(2027, 0, 1),
      connectUrl: 'https://slidedeck.in/pass/connect#t=abc"<x>',
    });
    expect(r.subject).toBe('Your SlideDeck Max pass');
    expect(r.text).toContain('https://slidedeck.in/pass/connect#t=abc');
    expect(r.html).toContain('abc&#34;&#60;x&#62;');
    expect(r.html).not.toContain('<x>');
    const l = linksMail({
      to: 'a@b.co',
      connectUrl: 'https://s/c#t=1',
      manageUrl: 'https://s/c#t=2',
    });
    expect(l.text).toContain('https://s/c#t=1');
    expect(l.html).toContain('https://s/c#t=2');
    for (const m of [r, l])
      expect(`${m.text}${m.html}${m.subject}`).not.toMatch(new RegExp('[\\u2013\\u2014]'));
  });
});

describe('prices the gateway checks payments against', () => {
  it('are the launch prices of the website, in minor units', () => {
    const web = JSON.parse(
      readFileSync(new URL('../../web/pricing.json', import.meta.url), 'utf8'),
    ) as { prices: Record<string, Record<string, Record<string, { price: number }>>> };
    for (const cur of ['INR', 'USD'] as const)
      for (const plan of ['premium', 'max'] as const)
        for (const period of ['day', 'month', 'year'] as const)
          expect(MIN_PRICE[cur][plan][period], `${cur} ${plan} ${period}`).toBe(
            Math.round(web.prices[cur]![plan]![period]!.price * 100),
          );
  });
});

describe('AI limits', () => {
  it('are per plan and 6 hour window, and the website shows the same window', () => {
    expect(LIMITS).toEqual({
      premium: { runs: 8, tokens: 100_000 },
      max: { runs: 20, tokens: 250_000 },
    });
    expect(MONTHLY_TOKEN_CAP).toEqual({ premium: 1_500_000, max: 4_000_000 });
    expect(USAGE_WINDOW_MS).toBe(6 * 3_600_000);
    const web = JSON.parse(
      readFileSync(new URL('../../web/pricing.json', import.meta.url), 'utf8'),
    ) as { aiWindowHours: number; aiRunsPerDay?: unknown };
    expect(web.aiWindowHours).toBe(USAGE_WINDOW_MS / 3_600_000);
    expect(web.aiRunsPerDay).toBeUndefined();
  });
});
