import { beforeEach, describe, expect, it, vi } from 'vitest';
import raw from '../../pricing.json';
import { validEmail } from '@/components/pricing/BuyPanel';
import { PASS_STEPS, PLAN_COPY, PRICING_FAQ, toolsOf } from '@/components/pricing/content';
import { gatewayConfig } from '@/features/ai-tools/config';
import {
  codeForStatus,
  GatewayError,
  GatewayProvider,
  passDetails,
} from '@/features/ai-tools/gateway';
import { fallbackDetail } from '@/features/ai-check/messages';
import { aiCheckOffLine } from '@/features/ai-check/state';
import { problemFor } from '@/features/file-tools/messages';
import { decideAccess } from '@/features/pass/access';
import {
  deviceLabel,
  parseStatus,
  PassClient,
  PassError,
  passErrorFor,
  passMessage,
  safeCheckoutUrl,
  CHECKOUT_HOSTS,
  isTransient,
} from '@/features/pass/client';
import type { PassErrorCode } from '@/features/pass/client';
import {
  daysLeft,
  paymentFailed,
  CLAIM_POLL_MS,
  CLAIM_POLL_TRIES,
  claimDelay,
  scheduleLine,
  SEPARATE_PASS_NOTE,
  sessionFromQuery,
  tokenFromHash,
} from '@/features/pass/pages';
import { renewsAt, renewsIn } from '@/features/pass/usage';
import {
  PASS_KEY,
  readPassToken,
  readStatusCache,
  STATUS_TTL_MS,
  validToken,
  writePassToken,
  writeStatusCache,
  LAST_STATUS_KEY,
  readLastStatus,
  writeLastStatus,
} from '@/features/pass/store';
import { OFFER_BAR_KEY, OFFER_BAR_SCRIPT } from '@/lib/offer';
import {
  currentPrice,
  detectCurrency,
  discountPercent,
  effectivePricing,
  formatPrice,
  maxDiscount,
  offerActive,
  parsePricing,
  perMonth,
  PRICING,
  PRICING_TEST_KEY,
  timeLeft,
} from '@/lib/pricing';
import type { Pricing } from '@/lib/pricing';
import { LIVE_TOOLS, tierCovers, TOOLS, toolForPath } from '@/lib/tools';
import { createPassMock, MOCK_SESSION, passFetch } from './pass-mock';

const URL_ = 'https://ai.example';
const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
};

beforeEach(() => writePassToken(null));

describe('pricing.json', () => {
  it('ships the launch settings (paywall and payments on, early bird to 31 January 2027)', () => {
    expect(PRICING.paywall).toBe('on');
    expect(PRICING.paymentsEnabled).toBe(true);
    expect(PRICING.earlyBirdEndsAt).toBe('2027-01-31T18:29:59Z');
    expect(PRICING.devices).toBe(3);
  });

  it('has the approved INR early-bird and list prices', () => {
    const inr = PRICING.prices.INR;
    expect([inr.premium.day, inr.premium.month, inr.premium.year]).toEqual([
      { price: 49, list: 119 },
      { price: 99, list: 249 },
      { price: 399, list: 999 },
    ]);
    expect([inr.max.day.price, inr.max.month.price, inr.max.year.price]).toEqual([89, 149, 649]);
    expect([inr.max.day.list, inr.max.month.list, inr.max.year.list]).toEqual([199, 349, 1499]);
  });

  it('has the approved USD launch and list prices', () => {
    const usd = PRICING.prices.USD;
    expect([usd.premium.day, usd.premium.month, usd.premium.year]).toEqual([
      { price: 1.99, list: 3.99 },
      { price: 4.99, list: 9.99 },
      { price: 29, list: 59 },
    ]);
    expect([usd.max.day, usd.max.month, usd.max.year]).toEqual([
      { price: 2.99, list: 5.99 },
      { price: 7.99, list: 14.99 },
      { price: 49, list: 99 },
    ]);
    // the discounts come from the numbers
    expect(discountPercent(usd.premium.day)).toBe(50);
    expect(discountPercent(usd.max.month)).toBe(46);
  });

  it('refuses broken configs with a plain message', () => {
    const ok = structuredClone(raw) as Record<string, unknown>;
    expect(() => parsePricing(ok)).not.toThrow();
    expect(() => parsePricing(null)).toThrow('not an object');
    expect(() => parsePricing({ ...ok, paywall: 'maybe' })).toThrow('"paywall"');
    expect(() => parsePricing({ ...ok, paymentsEnabled: 'yes' })).toThrow('"paymentsEnabled"');
    expect(() => parsePricing({ ...ok, earlyBirdEndsAt: 'soon' })).toThrow('"earlyBirdEndsAt"');
    expect(() => parsePricing({ ...ok, defaultCurrency: 'EUR' })).toThrow('"defaultCurrency"');
    expect(() => parsePricing({ ...ok, devices: 0 })).toThrow('"devices"');
    expect(() => parsePricing({ ...ok, aiWindowHours: 0 })).toThrow('"aiWindowHours"');
    expect(() => parsePricing({ ...ok, aiWindowHours: undefined })).toThrow('"aiWindowHours"');
    expect(parsePricing(ok).aiWindowHours).toBe(6);
    expect(() => parsePricing({ ...ok, prices: undefined })).toThrow('"prices"');
    const bad = structuredClone(raw) as { prices: { USD: { max: { year: unknown } } } };
    bad.prices.USD.max.year = { price: 5 };
    expect(() => parsePricing(bad)).toThrow('prices.USD.max.year');
    bad.prices.USD.max.year = { price: 5, list: 4 };
    expect(() => parsePricing(bad)).toThrow('list is below the price');
  });

  it('honours the e2e overrides only on localhost', () => {
    const storage = mem();
    storage.setItem(
      PRICING_TEST_KEY,
      JSON.stringify({
        paywall: 'on',
        paymentsEnabled: true,
        earlyBirdEndsAt: '2030-01-01T00:00:00Z',
      }),
    );
    expect(effectivePricing({ hostname: 'slidedeck.in', storage })).toBe(PRICING);
    const local = effectivePricing({ hostname: 'localhost', storage });
    expect(local).toMatchObject({ paywall: 'on', paymentsEnabled: true });
    expect(local.earlyBirdEndsAt).toBe('2030-01-01T00:00:00Z');
    expect(effectivePricing(null)).toBe(PRICING);
    storage.setItem(PRICING_TEST_KEY, '{oops');
    expect(effectivePricing({ hostname: '127.0.0.1', storage })).toBe(PRICING);
    storage.setItem(PRICING_TEST_KEY, '"x"');
    expect(effectivePricing({ hostname: '127.0.0.1', storage })).toBe(PRICING);
    storage.setItem(PRICING_TEST_KEY, JSON.stringify({ paywall: 'sideways', earlyBirdEndsAt: 3 }));
    expect(effectivePricing({ hostname: 'localhost', storage })).toEqual(PRICING);
  });
});

describe('price helpers', () => {
  it('rounds discounts down and finds the largest', () => {
    expect(discountPercent({ price: 49, list: 119 })).toBe(58);
    expect(discountPercent({ price: 99, list: 249 })).toBe(60);
    expect(discountPercent({ price: 1, list: 1 })).toBe(0);
    expect(discountPercent({ price: 1, list: 0 })).toBe(0);
    // per currency; without one, the smaller of the two (never overstated for anyone)
    expect(maxDiscount(PRICING, 'INR')).toBe(60);
    expect(maxDiscount(PRICING, 'USD')).toBe(50);
    expect(maxDiscount()).toBe(50);
  });

  it('formats rupees and dollars, and the per-month price of a year', () => {
    expect(formatPrice(1499, 'INR')).toBe('₹1,499');
    expect(formatPrice(0.99, 'USD')).toBe('$0.99');
    expect(formatPrice(2, 'USD')).toBe('$2');
    expect(perMonth(399, 'INR')).toBe(33);
    expect(perMonth(6.99, 'USD')).toBe(0.58);
  });

  it('detects INR for India by time zone or language, USD otherwise', () => {
    expect(detectCurrency({ timeZone: 'Asia/Kolkata' })).toBe('INR');
    expect(detectCurrency({ timeZone: 'Asia/Calcutta' })).toBe('INR');
    expect(detectCurrency({ timeZone: 'Europe/Berlin', languages: ['en-IN'] })).toBe('INR');
    expect(detectCurrency({ timeZone: 'America/New_York', languages: ['en-US'] })).toBe('USD');
    expect(detectCurrency({})).toBe('USD');
  });

  it('runs the offer until its end and then shows the list price', () => {
    const p: Pricing = { ...PRICING, earlyBirdEndsAt: '2026-12-10T00:00:00Z' };
    const before = Date.parse('2026-12-09T22:58:30Z');
    expect(timeLeft(p.earlyBirdEndsAt!, before)).toEqual({ d: 0, h: 1, m: 1, s: 30 });
    expect(timeLeft(p.earlyBirdEndsAt!, before + 1e9)).toEqual({ d: 0, h: 0, m: 0, s: 0 });
    expect(offerActive(PRICING, Date.now())).toBe(true);
    expect(offerActive(p, before)).toBe(true);
    const after = Date.parse('2026-12-11T00:00:00Z');
    expect(offerActive(p, after)).toBe(false);
    expect(currentPrice({ price: 49, list: 119 }, p, after)).toEqual({ price: 119, list: 119 });
    expect(currentPrice({ price: 49, list: 119 }, p, before)).toEqual({ price: 49, list: 119 });
  });
});

describe('tool tiers', () => {
  it('puts every tool in the approved tier', () => {
    const by = (plan: string) => LIVE_TOOLS.filter((t) => t.plan === plan).map((t) => t.slug);
    expect(by('free')).toEqual([
      'fix-fonts',
      'font-sizes',
      'alignment-and-spacing',
      'slide-numbers-and-footer',
      '4-3-to-16-9',
      'add-logo-watermark',
      'quality-scan',
      'compress',
      'merge',
      'split',
      'clean-file',
      'pdf-to-ppt',
      'extract',
      'ppt-to-markdown',
      'tables-to-excel',
    ]);
    expect(by('max')).toEqual([
      'brand-compliance',
      'translate',
      'infographics',
      'data-to-chart',
      'speaker-notes',
    ]);
    expect(by('premium')).toHaveLength(7);
    expect(TOOLS.every((t) => ['free', 'premium', 'max'].includes(t.plan))).toBe(true);
  });

  it('lets a higher plan cover a lower one', () => {
    expect(tierCovers(null, 'free')).toBe(true);
    expect(tierCovers(null, 'premium')).toBe(false);
    expect(tierCovers('premium', 'premium')).toBe(true);
    expect(tierCovers('premium', 'max')).toBe(false);
    expect(tierCovers('max', 'premium')).toBe(true);
  });

  it('finds the tool of a page path', () => {
    expect(toolForPath('/tools/translate/')?.plan).toBe('max');
    expect(toolForPath('/tools/compress')?.plan).toBe('free');
    expect(toolForPath('/pricing')).toBeUndefined();
  });

  it('builds the plan copy from the catalogue: five bullets a card, four questions', () => {
    expect(toolsOf('free')).toContain('Compress');
    expect(PLAN_COPY.premium.features).toHaveLength(5);
    expect(PLAN_COPY.max.features).toHaveLength(5);
    expect(PLAN_COPY.premium.features).toContain('Generous AI usage that renews every 6 hours');
    expect(PLAN_COPY.premium.features).toContain('AI writing: Tighten text, Tone');
    expect(PLAN_COPY.max.tagline).toBe(
      'Includes everything in Premium, with even more AI usage that renews every 6 hours',
    );
    // no run counts or per-day numbers in the plan copy
    const copy = JSON.stringify([PLAN_COPY, PRICING_FAQ]);
    expect(copy).not.toMatch(/runs? a day|per day|\d+ AI runs/i);
    expect(PLAN_COPY.max.features).toEqual([
      'Translate into 10 languages',
      'Speaker notes',
      'Make charts',
      'Brand compliance',
      'Infographics',
    ]);
    expect(PASS_STEPS.map((s) => s.title)).toEqual([
      'Buy with just an email',
      'Your browser is linked',
      'Up to 3 devices',
    ]);
    expect(PRICING_FAQ.map((f) => f.q)).toEqual([
      'Does it renew on its own?',
      'What if there is a payment problem?',
      'Can I use my pass on other devices?',
      'How do I upgrade from Premium to Max?',
    ]);
    const faq = PRICING_FAQ.map((f) => f.a).join(' ');
    // upgrades: a Max day or month is a temporary upgrade, a Max year replaces Premium
    expect(faq).toMatch(/Max day or month pass is a temporary upgrade/);
    expect(faq).toMatch(/Max year pass makes the pass Max from now on/);
    // I1: Premium bought on a Max pass is not lost
    expect(faq).toMatch(/Premium on a Max pass starts when the Max time ends/);
    expect(faq).toMatch(/up to 3 browsers/);
    expect(faq + PLAN_COPY.premium.tagline + PLAN_COPY.max.tagline).not.toMatch(/[\u2013\u2014]/);
  });
});

describe('access', () => {
  const base = { paywall: 'on' as const, gateway: true, mode: 'pass', status: null };
  it('keeps everything open with the paywall off, no gateway or in dev mode', () => {
    expect(decideAccess('max', { ...base, paywall: 'off' })).toBe('open');
    expect(decideAccess('max', { ...base, gateway: false })).toBe('open');
    expect(decideAccess('max', { ...base, mode: 'dev' })).toBe('open');
    expect(decideAccess('free', base)).toBe('open');
  });
  it('locks only on a definite answer: an unreachable gateway keeps a held pass open', () => {
    expect(decideAccess('max', { ...base, unreachable: true })).toBe('open');
    expect(decideAccess('max', { ...base, unreachable: false })).toBe('locked');
    expect(
      decideAccess('max', {
        ...base,
        unreachable: true,
        status: { active: true, plan: 'premium' },
      }),
    ).toBe('locked');
  });

  it('needs an active pass of the plan or higher', () => {
    expect(decideAccess('premium', base)).toBe('locked');
    const premium = { active: true, plan: 'premium' as const };
    expect(decideAccess('premium', { ...base, status: premium })).toBe('open');
    expect(decideAccess('max', { ...base, status: premium })).toBe('locked');
    expect(decideAccess('max', { ...base, status: { active: true, plan: 'max' } })).toBe('open');
    expect(decideAccess('premium', { ...base, status: { active: false, plan: 'max' } })).toBe(
      'locked',
    );
  });
});

describe('pass store', () => {
  it('keeps the token in storage, or in memory when storage throws', () => {
    const s = mem();
    const token = 'a'.repeat(43);
    writePassToken(token, s);
    expect(s.m.get(PASS_KEY)).toBe(token);
    expect(readPassToken(s)).toBe(token);
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    writePassToken('b'.repeat(43), broken);
    expect(readPassToken(broken)).toBe('b'.repeat(43));
    writePassToken(null, broken);
    expect(readPassToken(broken)).toBeNull();
    s.setItem(PASS_KEY, 'not a token!');
    expect(readPassToken(s)).toBeNull();
    expect(validToken('x'.repeat(19))).toBe(false);
  });

  it('caches the status for a while', () => {
    const s = mem();
    writeStatusCache({ plan: 'max' }, 1000, s);
    expect(readStatusCache(1000 + STATUS_TTL_MS - 1, s)).toEqual({ plan: 'max' });
    expect(readStatusCache(1000 + STATUS_TTL_MS, s)).toBeNull();
    s.setItem('slidedeck.passStatus', '{bad');
    expect(readStatusCache(1000, s)).toBeNull();
  });
});

describe('PassClient', () => {
  const client = (o: Parameters<typeof createPassMock>[0] = {}) => {
    const mock = createPassMock(o);
    return { mock, c: new PassClient(URL_, passFetch(mock, URL_)) };
  };

  it('starts a checkout and returns the payment page', async () => {
    const { mock, c } = client({ checkoutUrl: 'https://checkout.dodopayments.com/session/cks_1' });
    const url = await c.checkout({ plan: 'max', period: 'year', currency: 'INR', email: 'a@b.in' });
    expect(url).toBe('https://checkout.dodopayments.com/session/cks_1');
    expect(mock.calls[0]).toMatchObject({
      method: 'POST',
      path: '/v1/checkout',
      body: { plan: 'max', period: 'year', currency: 'INR', email: 'a@b.in' },
      token: null,
    });
  });

  it('refuses a checkout address that is not https', async () => {
    const { c } = client({ checkoutUrl: 'javascript:alert(1)' });
    await expect(
      c.checkout({ plan: 'max', period: 'day', currency: 'USD', email: 'a@b.in' }),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    expect(safeCheckoutUrl('http://evil.example/x', 'https://slidedeck.in')).toBeNull();
    // only Dodo's checkout hosts (live and test), on https, no other port
    expect(safeCheckoutUrl('https://evil.example/x', 'https://slidedeck.in')).toBeNull();
    expect(safeCheckoutUrl('https://checkout.dodopayments.com.evil.example/x', '')).toBeNull();
    expect(safeCheckoutUrl('http://checkout.dodopayments.com/x', '')).toBeNull();
    expect(safeCheckoutUrl('https://checkout.dodopayments.com:8443/x', '')).toBeNull();
    expect(safeCheckoutUrl('https://test.checkout.dodopayments.com/session/1', '')).toBe(
      'https://test.checkout.dodopayments.com/session/1',
    );
    expect(CHECKOUT_HOSTS).toEqual(['checkout.dodopayments.com', 'test.checkout.dodopayments.com']);
    expect(safeCheckoutUrl('https://u:p@pay.example', 'https://slidedeck.in')).toBeNull();
    expect(safeCheckoutUrl(5, 'https://slidedeck.in')).toBeNull();
    expect(safeCheckoutUrl('/pass/welcome?x=1', 'http://localhost:3100')).toBe(
      'http://localhost:3100/pass/welcome?x=1',
    );
  });

  it('maps checkout errors', async () => {
    const down = client({ paymentsUnavailable: true }).c;
    await expect(
      down.checkout({ plan: 'max', period: 'day', currency: 'USD', email: 'a@b.in' }),
    ).rejects.toMatchObject({ code: 'PAYMENTS_UNAVAILABLE', status: 503 });
    await expect(
      client().c.checkout({ plan: 'max', period: 'day', currency: 'USD', email: 'nope' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    const offline = new PassClient(URL_, async () => {
      throw new TypeError('offline');
    });
    await expect(offline.requestLink('a@b.in')).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('claims: pending first, then the token is kept and the status cached', async () => {
    const { mock, c } = client({ pendingClaims: 1, plan: 'max' });
    expect(await c.claim(MOCK_SESSION)).toEqual({ pending: true });
    expect(c.token()).toBeNull();
    const r = await c.claim(MOCK_SESSION);
    expect(r.pending).toBe(false);
    expect(c.token()).toMatch(/^tok_/);
    expect(await c.status()).toMatchObject({ active: true, plan: 'max' });
    // cached: no status request was made
    expect(mock.calls.filter((x) => x.path === '/v1/pass/status')).toHaveLength(0);
    await expect(c.claim(MOCK_SESSION)).rejects.toMatchObject({ code: 'ALREADY_CLAIMED' });
    await expect(c.claim('other')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // the label goes with the claim; an extended pass may be full
    const full = client({ claimDeviceLimit: true });
    await expect(full.c.claim(MOCK_SESSION, 'Chrome on Mac')).rejects.toMatchObject({
      code: 'DEVICE_LIMIT',
    });
    expect(full.mock.calls[0]?.body).toEqual({ session: MOCK_SESSION, label: 'Chrome on Mac' });
  });

  it('reads a stored status from an older version (no schedule) as a full status', async () => {
    writePassToken('o'.repeat(43));
    const old = {
      active: true,
      plan: 'premium',
      period: 'month',
      expiresAt: '2099-01-01T00:00:00.000Z',
    };
    writeLastStatus(old);
    const down = new PassClient(URL_, async () => {
      throw new TypeError('offline');
    });
    const s = await down.status(true);
    expect(s).toMatchObject({ plan: 'premium', stale: true, schedule: [] });
    expect(scheduleLine(s!)).toBeNull();
    writeStatusCache(old);
    expect((await down.status())?.schedule).toEqual([]);
    writeStatusCache({ nonsense: true });
    await expect(down.status()).resolves.toMatchObject({ stale: true, plan: 'premium' });
  });

  it('uses the last known status when the gateway cannot be reached, never after a no', async () => {
    const { c } = client({ plan: 'max' });
    await c.redeem('t'.repeat(20), 'x');
    expect((await c.status(true))?.stale).toBeUndefined();
    const token = c.token()!;
    for (const fail of [
      async () => {
        throw new TypeError('offline');
      },
      async () => Response.json({ error: 'AI_UNAVAILABLE' }, { status: 503 }),
      async () => Response.json({ error: 'RATE_LIMITED' }, { status: 429 }),
      async () => new Response('<html>', { status: 502 }),
    ]) {
      const down = new PassClient(URL_, fail);
      expect(await down.status(true)).toMatchObject({ plan: 'max', active: true, stale: true });
      expect(down.token()).toBe(token);
    }
    // a definite no (401): forgotten, and the last status with it
    const gone = new PassClient(URL_, async () =>
      Response.json({ error: 'PASS_REQUIRED' }, { status: 401 }),
    );
    expect(await gone.status(true)).toBeNull();
    expect(gone.token()).toBeNull();
    writePassToken('w'.repeat(43));
    await expect(
      new PassClient(URL_, async () => {
        throw new TypeError('offline');
      }).status(true),
    ).rejects.toMatchObject({ code: 'NETWORK' });
    expect(isTransient(new PassError('NETWORK', null))).toBe(true);
    expect(isTransient(new PassError('UNAVAILABLE', 503))).toBe(true);
    expect(isTransient(new PassError('PASS_EXPIRED', 402))).toBe(false);
    expect(isTransient(new PassError('BAD_REQUEST', 400))).toBe(false);
  });

  it('keeps the last status only until the pass expires', () => {
    const s = mem();
    writeLastStatus({ expiresAt: '2026-12-10T00:00:00Z' }, s);
    expect(readLastStatus(Date.parse('2026-12-09T23:00:00Z'), s)).toEqual({
      expiresAt: '2026-12-10T00:00:00Z',
    });
    expect(readLastStatus(Date.parse('2026-12-10T00:00:01Z'), s)).toBeNull();
    s.setItem(LAST_STATUS_KEY, '{bad');
    expect(readLastStatus(0, s)).toBeNull();
  });

  it('forgets a token the gateway no longer knows', async () => {
    const { c } = client();
    expect(await c.status()).toBeNull();
    writePassToken('z'.repeat(43));
    expect(await c.status(true)).toBeNull();
    expect(c.token()).toBeNull();
  });

  it('redeems links, with the device limit and bad links mapped', async () => {
    const ok = client();
    expect(await ok.c.redeem('link-token-123456', 'Chrome on Mac')).toMatchObject({
      status: { plan: 'premium' },
      signedOut: false,
    });
    writePassToken(null);
    expect((await client({ signedOut: 2 }).c.redeem('t'.repeat(20), 'x')).signedOut).toBe(2);
    expect(ok.mock.calls[0]?.body).toEqual({ token: 'link-token-123456', label: 'Chrome on Mac' });
    expect(ok.c.token()).not.toBeNull();
    writePassToken(null);
    await expect(client({ deviceLimit: true }).c.redeem('t'.repeat(20), 'x')).rejects.toMatchObject(
      { code: 'DEVICE_LIMIT', status: 409 },
    );
    await expect(client({ badLink: true }).c.redeem('t'.repeat(20), 'x')).rejects.toMatchObject({
      code: 'BAD_LINK',
    });
  });

  it('lists and removes devices, resets the token, reads the mode', async () => {
    const { mock, c } = client();
    await expect(c.devices()).rejects.toMatchObject({ code: 'PASS_REQUIRED' });
    await c.redeem('t'.repeat(20), 'x');
    const first = c.token();
    const list = await c.devices();
    expect(list.map((d) => [d.id, d.current])).toEqual([
      ['dev_1', true],
      ['dev_2', false],
    ]);
    await c.revoke('dev_2');
    expect(await c.devices()).toHaveLength(1);
    await c.reset();
    expect(c.token()).not.toBe(first);
    expect(mock.tokens.has(first!)).toBe(false);
    expect(await c.mode()).toBe('pass');
    expect(await new PassClient(URL_, async () => new Response('x')).mode('d')).toBeNull();
    c.forget();
    expect(c.token()).toBeNull();
    await c.requestLink('a@b.in');
    expect(mock.calls.at(-1)).toMatchObject({
      path: '/v1/pass/link/request',
      body: { email: 'a@b.in' },
    });
  });

  it('parses statuses and devices defensively', async () => {
    expect(parseStatus(null)).toBeNull();
    expect(parseStatus({ active: true, plan: 'gold', expiresAt: 'x' })).toBeNull();
    expect(parseStatus({ active: true, plan: 'max', expiresAt: 'x' })).toEqual({
      active: true,
      plan: 'max',
      period: 'month',
      expiresAt: 'x',
      devices: { used: 0, max: 3 },
      usage: { percent: 0, windowEndsAt: null, windowHours: 6 },
      schedule: [],
    });
    // usage: a percentage 0 to 100, the end of the running window (if any)
    expect(
      parseStatus({
        active: true,
        plan: 'max',
        expiresAt: 'x',
        usage: { percent: 140, windowEndsAt: '2026-12-10T15:40:00.000Z', windowHours: 6 },
      })?.usage,
    ).toEqual({ percent: 100, windowEndsAt: '2026-12-10T15:40:00.000Z', windowHours: 6 });
    expect(
      parseStatus({
        active: true,
        plan: 'max',
        expiresAt: 'x',
        usage: { percent: -3, windowEndsAt: 5 },
      })?.usage,
    ).toEqual({ percent: 0, windowEndsAt: null, windowHours: 6 });
    // the plans from now on: only well-formed entries
    expect(
      parseStatus({
        active: true,
        plan: 'max',
        expiresAt: 'x',
        schedule: [
          { plan: 'max', until: '2027-01-16T08:00:00.000Z' },
          { plan: 'gold', until: 'y' },
          null,
          { plan: 'premium', until: '2028-01-15T08:00:00.000Z' },
        ],
      })?.schedule,
    ).toEqual([
      { plan: 'max', until: '2027-01-16T08:00:00.000Z' },
      { plan: 'premium', until: '2028-01-15T08:00:00.000Z' },
    ]);
    writePassToken('y'.repeat(43));
    const odd = new PassClient(URL_, async () =>
      Response.json({ devices: [{ id: 'a' }, null, { id: 3 }] }),
    );
    expect(await odd.devices()).toEqual([
      { id: 'a', label: 'Browser', createdAt: '', lastSeenAt: null, current: false },
    ]);
    const none = new PassClient(URL_, async () => Response.json({}));
    expect(await none.devices()).toEqual([]);
    await expect(none.reset()).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});

describe('pass errors in plain words', () => {
  it('maps statuses and error names', () => {
    expect(passErrorFor(401, null).code).toBe('PASS_REQUIRED');
    expect(passErrorFor(402, {}).code).toBe('PASS_EXPIRED');
    expect(passErrorFor(403, { needed: 'max' })).toMatchObject({
      code: 'PLAN_TOO_LOW',
      needed: 'max',
    });
    expect(passErrorFor(429, { error: 'LIMIT_REACHED', resetsAt: 'R' })).toMatchObject({
      code: 'LIMIT_REACHED',
      resetsAt: 'R',
    });
    expect(passErrorFor(429, {}).code).toBe('BUSY');
    expect(passErrorFor(404, {}).code).toBe('NOT_FOUND');
    expect(passErrorFor(400, {}).code).toBe('BAD_REQUEST');
    expect(passErrorFor(500, { error: 'WHATEVER' }).code).toBe('UNAVAILABLE');
    expect(passErrorFor(503, { error: 'PASSES_UNAVAILABLE' }).code).toBe('PAYMENTS_UNAVAILABLE');
  });

  it('has a message for every code, with no long dashes', () => {
    const codes: PassErrorCode[] = [
      'PASS_REQUIRED',
      'PLAN_TOO_LOW',
      'PASS_EXPIRED',
      'LIMIT_REACHED',
      'DEVICE_LIMIT',
      'BAD_LINK',
      'ALREADY_CLAIMED',
      'NOT_FOUND',
      'BAD_REQUEST',
      'PAYMENTS_UNAVAILABLE',
      'BUSY',
      'NETWORK',
      'UNAVAILABLE',
    ];
    const seen = new Set<string>();
    for (const c of codes) {
      const m = passMessage(
        new PassError(c, null, { needed: 'premium', resetsAt: '2026-12-10T00:00:00Z' }),
      );
      expect(m.title.length).toBeGreaterThan(0);
      expect(`${m.title}${m.detail}`).not.toMatch(/[\u2013\u2014]/);
      seen.add(m.title);
    }
    expect(seen.size).toBe(codes.length);
    expect(passMessage(new PassError('PLAN_TOO_LOW', 403, { needed: 'premium' })).title).toBe(
      'This needs Premium',
    );
    expect(passMessage(new PassError('LIMIT_REACHED', 429)).detail).toMatch(/within 6 hours/);
    expect(passMessage(new Error('x')).title).toBe('Something went wrong');
  });

  it('names browsers', () => {
    const chromeWin =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
    expect(deviceLabel(chromeWin)).toBe('Chrome on Windows');
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1')).toBe(
      'Safari on iOS',
    );
    expect(deviceLabel('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko Firefox/133.0')).toBe(
      'Firefox on Linux',
    );
    expect(deviceLabel(`${chromeWin} Edg/131`)).toBe('Edge on Windows');
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14) Chrome/131 OPR/80')).toBe(
      'Opera on Android',
    );
    expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605')).toBe(
      'Safari on Mac',
    );
    expect(deviceLabel('curl/8')).toBe('Browser');
  });
});

describe('AI calls in pass mode', () => {
  const REQ = {
    task: 'tightenText',
    system: 's',
    input: { items: [] },
    outputSchema: {},
  } as unknown as Parameters<GatewayProvider['complete']>[0];

  it('sends the pass token, and reads a not-ready pass health as PASS_REQUIRED', async () => {
    const calls: [string, RequestInit][] = [];
    const fetch = vi.fn(async (u: string, init: RequestInit) => {
      calls.push([u, init]);
      return u.endsWith('/v1/health')
        ? Response.json({ ok: true, mode: 'pass', ready: false })
        : Response.json({});
    });
    const p = new GatewayProvider({ url: URL_, passToken: 'tok' }, fetch);
    await expect(p.complete(REQ)).rejects.toMatchObject({ code: 'PASS_REQUIRED' });
    expect(calls[0]![1].headers).toEqual({ 'x-pass-token': 'tok' });
    expect(calls).toHaveLength(1);
    const expired = new GatewayProvider({ url: URL_ }, async () =>
      Response.json({ ok: true, mode: 'pass', ready: false, error: 'PASS_EXPIRED' }),
    );
    await expect(expired.complete(REQ)).rejects.toMatchObject({ code: 'PASS_EXPIRED' });
  });

  it('carries the reset time of LIMIT_REACHED to the page', async () => {
    const p = new GatewayProvider({ url: URL_, passToken: 'tok' }, async (u: string) =>
      u.endsWith('/v1/health')
        ? Response.json({ ok: true, mode: 'pass', ready: true })
        : Response.json(
            { error: 'LIMIT_REACHED', limit: 15, resetsAt: '2026-12-10T00:00:00.000Z' },
            { status: 429 },
          ),
    );
    const err = (await p.complete(REQ).catch((e: unknown) => e)) as GatewayError;
    expect(err.code).toBe('LIMIT_REACHED');
    // never retried by the tools (they ask a 429 again)
    expect(err.status).toBeNull();
    expect(err.retryAfterMs).toBeUndefined();
    expect(passDetails(err.message)).toEqual({ resetsAt: '2026-12-10T00:00:00.000Z' });
    expect(problemFor('LIMIT_REACHED', err.message).title).toBe('Your AI usage is used up for now');
    expect(problemFor('LIMIT_REACHED', err.message).detail).toMatch(
      /renews at \d{1,2}:\d\d (am|pm)/,
    );
    expect(problemFor('LIMIT_REACHED', '').detail).toMatch(/within 6 hours/);
    const low = new GatewayError('PLAN_TOO_LOW', 403, 'x needed=max');
    expect(passDetails(low.message)).toEqual({ needed: 'max' });
    expect(codeForStatus(403, 'PLAN_TOO_LOW')).toBe('PLAN_TOO_LOW');
    for (const code of ['PASS_REQUIRED', 'PLAN_TOO_LOW', 'PASS_EXPIRED'])
      expect(problemFor(code).title.length).toBeGreaterThan(0);
  });

  it('says why the AI check fell back, in plain words', () => {
    expect(fallbackDetail('PASS_REQUIRED')).toMatch(/Premium/);
    expect(fallbackDetail('PLAN_TOO_LOW')).toMatch(/Premium/);
    expect(fallbackDetail('PASS_EXPIRED')).toMatch(/ended/);
    expect(fallbackDetail('LIMIT_REACHED')).toMatch(/used up for now/);
    expect(aiCheckOffLine('PASS_REQUIRED')).toMatch(/Premium/);
    expect(aiCheckOffLine('PASS_EXPIRED')).toMatch(/ended/);
    expect(aiCheckOffLine('LIMIT_REACHED')).toMatch(/used up/);
  });

  it('puts this browser’s pass token into the gateway config', () => {
    const env = { buildUrl: URL_, origin: 'https://slidedeck.in', storage: null };
    expect(gatewayConfig({ ...env, passToken: 'p'.repeat(43) })).toEqual({
      url: URL_,
      passToken: 'p'.repeat(43),
    });
    expect(gatewayConfig({ ...env, passToken: null })).toEqual({ url: URL_ });
  });
});

describe('one pass per purchase', () => {
  const client = (o: Parameters<typeof createPassMock>[0] = {}) => {
    const mock = createPassMock(o);
    return { mock, c: new PassClient(URL_, passFetch(mock, URL_)) };
  };
  const BUY = { plan: 'max', period: 'month', currency: 'INR', email: 'a@b.in' } as const;
  const checkoutUrl = 'https://checkout.dodopayments.com/session/cks_1';

  it('sends the pass key with a checkout only when this browser holds a pass', async () => {
    const { mock, c } = client({ checkoutUrl });
    await c.checkout(BUY);
    expect(mock.calls[0]?.token).toBeNull();
    const t = 'k'.repeat(43);
    writePassToken(t);
    mock.tokens.add(t);
    await c.checkout(BUY);
    expect(mock.calls[1]?.token).toBe(t);
  });

  it('keeps the held key when a claim says the pass was extended', async () => {
    const { mock, c } = client({ plan: 'max', checkoutUrl });
    const t = 'k'.repeat(43);
    writePassToken(t);
    mock.tokens.add(t);
    await c.checkout(BUY);
    const r = await c.claim(MOCK_SESSION, 'Chrome on Mac');
    expect(r).toMatchObject({ pending: false, extended: true, status: { plan: 'max' } });
    expect(c.token()).toBe(t);
    // the new status is cached: no status request
    expect(await c.status()).toMatchObject({ active: true, plan: 'max' });
    expect(mock.calls.filter((x) => x.path === '/v1/pass/status')).toHaveLength(0);
    // a browser without a pass gets a separate one with its own key
    writePassToken(null);
    const fresh = client({ checkoutUrl });
    await fresh.c.checkout(BUY);
    expect(await fresh.c.claim(MOCK_SESSION)).toMatchObject({ extended: false });
    expect(fresh.c.token()).toMatch(/^tok_/);
  });

  it('reads the pass state from health', async () => {
    const t = 'k'.repeat(43);
    for (const [o, held, want] of [
      [{}, false, 'none'],
      [{}, true, 'active'],
      [{ expired: true }, true, 'expired'],
      [{ mode: 'dev' as const }, true, null],
    ] as const) {
      writePassToken(held ? t : null);
      const { mock, c } = client(o);
      mock.tokens.add(t);
      expect((await c.health()).pass).toBe(want);
    }
    const down = new PassClient(URL_, async () => {
      throw new TypeError('offline');
    });
    expect(await down.health()).toEqual({ mode: null, pass: null });
  });

  it('reads an expired pass from health as PASS_EXPIRED for the AI', async () => {
    const p = new GatewayProvider({ url: URL_, passToken: 'tok' }, async () =>
      Response.json({ ok: true, mode: 'pass', ready: false, pass: 'expired' }),
    );
    const REQ = {
      task: 'tightenText',
      system: 's',
      input: {},
      outputSchema: {},
    } as unknown as Parameters<GatewayProvider['complete']>[0];
    await expect(p.complete(REQ)).rejects.toMatchObject({ code: 'PASS_EXPIRED' });
  });

  it('says "too many failed runs today" for the failures limit', async () => {
    const e = passErrorFor(429, { error: 'LIMIT_REACHED', limit: 'failures' });
    expect(e).toMatchObject({ code: 'LIMIT_REACHED', limit: 'failures' });
    expect(passMessage(e).title).toMatch(/Too many failed AI runs today/);
    expect(passMessage(e).detail).toMatch(/try again tomorrow/);
    const p = new GatewayProvider({ url: URL_, passToken: 'tok' }, async (u: string) =>
      u.endsWith('/v1/health')
        ? Response.json({ ok: true, mode: 'pass', ready: true })
        : Response.json(
            { error: 'LIMIT_REACHED', limit: 'failures', resetsAt: '2026-12-10T00:00:00.000Z' },
            { status: 429 },
          ),
    );
    const err = (await p
      .complete({ task: 'tightenText', system: 's', input: {}, outputSchema: {} } as never)
      .catch((x: unknown) => x)) as GatewayError;
    expect(passDetails(err.message)).toMatchObject({ limit: 'failures' });
    expect(problemFor('LIMIT_REACHED', err.message).title).toMatch(/Too many failed AI runs/);
    expect(problemFor('LIMIT_REACHED', err.message).detail).toMatch(/try again tomorrow/);
    expect(fallbackDetail('LIMIT_REACHED', 'failures')).toMatch(
      /Too many failed AI runs today, try again tomorrow/,
    );
    // PROMPT_NOT_ALLOWED stays a generic problem
    expect(problemFor('PROMPT_NOT_ALLOWED').title).toBe(problemFor(null).title);
  });

  it('tells where to buy so a purchase extends a pass', () => {
    const faq = PRICING_FAQ.map((f) => f.a).join(' ');
    expect(faq).toMatch(/does not hold your pass creates a separate pass/);
    expect(SEPARATE_PASS_NOTE).toMatch(/buy from a browser that holds it/);
    expect(faq + SEPARATE_PASS_NOTE).not.toMatch(/[\u2013\u2014]/);
    // N5: a shared browser extends the pass it holds
    expect(SEPARATE_PASS_NOTE).toMatch(/holds someone else's pass/);
  });

  it('I3: tells when a Max upgrade ends and Premium goes on', () => {
    const st = parseStatus({
      active: true,
      plan: 'max',
      expiresAt: '2028-01-15T08:00:00.000Z',
      schedule: [
        { plan: 'max', until: '2027-01-16T08:00:00.000Z' },
        { plan: 'premium', until: '2028-01-15T08:00:00.000Z' },
      ],
    })!;
    expect(scheduleLine(st)).toMatch(
      /^Max until 16 January 2027.*, then Premium until 15 January 2028/,
    );
    expect(scheduleLine({ ...st, schedule: st.schedule.slice(0, 1) })).toBeNull();
    expect(scheduleLine({ ...st, schedule: [] })).toBeNull();
    expect(scheduleLine(st)).not.toMatch(/[\u2013\u2014]/);
  });

  it('N1: the welcome page polls with a backoff, well within the per-IP limit (20 a minute)', () => {
    const at: number[] = [];
    let t = 0;
    for (let n = 0; n < CLAIM_POLL_TRIES; n++) {
      at.push(t);
      t += claimDelay(n);
    }
    // never more than 10 asks in any minute, and still asking after 3 minutes
    for (const start of at)
      expect(at.filter((x) => x >= start && x < start + 60_000).length).toBeLessThanOrEqual(10);
    expect(at.at(-1)!).toBeGreaterThan(180_000);
    expect(claimDelay(0)).toBe(Math.round(CLAIM_POLL_MS * 1.5));
    expect(claimDelay(100)).toBe(CLAIM_POLL_MS * 5);
    // tests pass a small base: the same shape, scaled
    expect(claimDelay(3, 10)).toBe(30);
  });
});

describe('pass pages', () => {
  it('reads the checkout reference from the return address', () => {
    expect(sessionFromQuery(`?session=${MOCK_SESSION}`)).toBe(MOCK_SESSION);
    expect(sessionFromQuery('?payment_id=pay_123&status=succeeded')).toBe('pay_123');
    expect(sessionFromQuery('?session=cks_1234')).toBe('cks_1234');
    expect(sessionFromQuery('?session=<script>')).toBeNull();
    expect(sessionFromQuery('')).toBeNull();
  });

  it('reads a failed or cancelled payment from the return address', () => {
    for (const v of ['failed', 'cancelled', 'canceled', 'Expired'])
      expect(paymentFailed(`?session=x&status=${v}`)).toBe(true);
    for (const v of ['succeeded', 'processing', ''])
      expect(paymentFailed(`?session=x&status=${v}`)).toBe(false);
    expect(paymentFailed('')).toBe(false);
  });

  it('counts the days left of a pass', () => {
    const now = Date.parse('2026-12-09T00:00:00Z');
    expect(daysLeft('2027-12-09T00:00:00Z', now)).toBe('365 days left');
    expect(daysLeft('2026-12-10T12:00:00Z', now)).toBe('1 day left');
    expect(daysLeft('2026-12-09T05:00:00Z', now)).toBe('less than a day left');
    expect(daysLeft('soon', now)).toBe('less than a day left');
  });

  it('reads the link token from the fragment only', () => {
    expect(tokenFromHash('#t=abcdefghijklmnop1234')).toBe('abcdefghijklmnop1234');
    expect(tokenFromHash('#t=short')).toBeNull();
    expect(tokenFromHash('')).toBeNull();
  });

  it('checks emails', () => {
    expect(validEmail('me@example.in')).toBe(true);
    expect(validEmail('me@example')).toBe(false);
    expect(validEmail('me example@x.in')).toBe(false);
  });

  it('hides the offer bar before paint once closed this session', () => {
    expect(OFFER_BAR_SCRIPT).toContain(`'${OFFER_BAR_KEY}'`);
    const attrs: Record<string, string> = {};
    const win = { sessionStorage: { getItem: () => 'hidden' } };
    const doc = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } };
    new Function('window', 'document', OFFER_BAR_SCRIPT)(win, doc);
    expect(attrs['data-offer']).toBe('hidden');
  });
});

describe('AI usage in a 6 hour window', () => {
  const NOW = Date.parse('2026-12-10T13:30:00.000Z');
  it('says when the usage renews', () => {
    expect(renewsIn('2026-12-10T15:40:00.000Z', NOW)).toBe('renews in 2 h 10 min');
    expect(renewsIn('2026-12-10T13:45:00.000Z', NOW)).toBe('renews in 15 min');
    expect(renewsIn('2026-12-10T19:30:00.000Z', NOW)).toBe('renews in 6 h');
    expect(renewsIn('2026-12-10T13:30:20.000Z', NOW)).toBe('renews in less than a minute');
    expect(renewsIn('2026-12-10T13:00:00.000Z', NOW)).toBe('renews now');
    expect(renewsIn(null, NOW)).toBeNull();
    expect(renewsIn('soon', NOW)).toBeNull();
    expect(renewsAt('2026-12-10T15:40:00.000Z', NOW)).toMatch(/^\d{1,2}:40 (am|pm)$/);
    // another day: the date too
    expect(renewsAt('2026-12-12T15:40:00.000Z', NOW)).toMatch(/:40 (am|pm) on 12 Dec$/);
    expect(renewsAt(undefined, NOW)).toBeNull();
  });

  it('the 30 day cap and the window have their own messages; no run counts', () => {
    const monthly = passErrorFor(429, {
      error: 'LIMIT_REACHED',
      limit: 'MONTHLY_CAP',
      resetsAt: '2027-01-14T00:00:00.000Z',
    });
    expect(monthly).toMatchObject({ code: 'LIMIT_REACHED', limit: 'MONTHLY_CAP' });
    expect(passMessage(monthly).title).toBe('You have reached the 30 day AI limit');
    expect(passMessage(monthly).detail).toMatch(/14 Jan/);
    const win = passMessage(
      passErrorFor(429, {
        error: 'LIMIT_REACHED',
        limit: 'runs',
        resetsAt: '2026-12-10T15:40:00Z',
      }),
    );
    expect(win.title).toBe('Your AI usage is used up for now');
    expect(`${win.title} ${win.detail}`).not.toMatch(/runs a day|AI runs/);
    // through the worker: the limit survives in the message
    expect(passDetails('x resets=2027-01-14T00:00:00.000Z limit=monthly')).toEqual({
      resetsAt: '2027-01-14T00:00:00.000Z',
      limit: 'monthly',
    });
    expect(problemFor('LIMIT_REACHED', 'x limit=monthly').title).toBe(
      'You have reached the 30 day AI limit',
    );
    expect(fallbackDetail('LIMIT_REACHED')).toMatch(/renews every 6 hours/);
    expect(fallbackDetail('LIMIT_REACHED', 'monthly')).toMatch(/30 day AI limit/);
    expect(aiCheckOffLine('LIMIT_REACHED')).toMatch(/renews every 6 hours/);
  });
});
