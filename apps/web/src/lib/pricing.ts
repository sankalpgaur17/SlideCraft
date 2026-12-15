import raw from '../../pricing.json';

/**
 * Prices and launch switches from `apps/web/pricing.json` (read at build time, like
 * ai-gateway.json). `paywall: 'off'` (the default) keeps every tool unlocked; `paymentsEnabled:
 * false` shows the plans with "Opens soon" and calls nothing; `earlyBirdEndsAt: null` means no
 * countdown (the offer has no announced end).
 */
export const PLANS = ['premium', 'max'] as const;
export type Plan = (typeof PLANS)[number];
export type Tier = 'free' | Plan;
export const PERIODS = ['day', 'month', 'year'] as const;
export type Period = (typeof PERIODS)[number];
export const CURRENCIES = ['INR', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface Price {
  /** Early-bird price, taxes included. */
  price: number;
  /** The regular (list) price, shown struck through. */
  list: number;
}

export interface Pricing {
  paywall: 'off' | 'on';
  paymentsEnabled: boolean;
  /**
   * ISO time the early-bird prices end, or null (no end shown, no countdown). Set either here or
   * as the optional `earlyBird.endsAt` in pricing.json; never invented by the site.
   */
  earlyBirdEndsAt: string | null;
  defaultCurrency: Currency;
  /** Browsers one pass can be used in. */
  devices: number;
  /** Hours of an AI usage window (the gateway's `USAGE_WINDOW_MS`, kept equal by a test). */
  aiWindowHours: number;
  prices: Record<Currency, Record<Plan, Record<Period, Price>>>;
}

export const PLAN_LABEL: Record<Tier, string> = { free: 'Free', premium: 'Premium', max: 'Max' };
export const PERIOD_LABEL: Record<Period, string> = { day: 'Day', month: 'Month', year: 'Year' };
/** "for 24 hours" etc., after a price. */
export const PERIOD_SPAN: Record<Period, string> = {
  day: '24 hours',
  month: '30 days',
  year: '365 days',
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Checks the config; throws a plain message naming the first problem (a broken build). */
export function parsePricing(v: unknown): Pricing {
  if (!isObj(v)) throw new Error('pricing.json: not an object');
  if (v.paywall !== 'off' && v.paywall !== 'on')
    throw new Error('pricing.json: "paywall" must be "off" or "on"');
  if (typeof v.paymentsEnabled !== 'boolean')
    throw new Error('pricing.json: "paymentsEnabled" must be true or false');
  const isDate = (x: unknown) => typeof x === 'string' && Number.isFinite(Date.parse(x));
  const ends = v.earlyBirdEndsAt ?? null;
  if (ends !== null && !isDate(ends))
    throw new Error('pricing.json: "earlyBirdEndsAt" must be null or an ISO date');
  // optional `earlyBird: { endsAt?: ISO date }`; absent means no end date and no countdown
  const bird = v.earlyBird;
  if (bird !== undefined && bird !== null) {
    if (!isObj(bird)) throw new Error('pricing.json: "earlyBird" must be an object');
    if (bird.endsAt !== undefined && bird.endsAt !== null && !isDate(bird.endsAt))
      throw new Error('pricing.json: "earlyBird.endsAt" must be an ISO date');
    if (isDate(bird.endsAt) && ends !== null && ends !== bird.endsAt)
      throw new Error('pricing.json: "earlyBird.endsAt" and "earlyBirdEndsAt" disagree');
  }
  const endsAt = (
    isDate(bird && isObj(bird) ? bird.endsAt : undefined)
      ? (bird as { endsAt: string }).endsAt
      : ends
  ) as string | null;
  if (!CURRENCIES.includes(v.defaultCurrency as Currency))
    throw new Error('pricing.json: "defaultCurrency" must be INR or USD');
  if (!positive(v.devices)) throw new Error('pricing.json: "devices" must be a number');
  if (!positive(v.aiWindowHours))
    throw new Error('pricing.json: "aiWindowHours" must be a number of hours');
  if (!isObj(v.prices)) throw new Error('pricing.json: "prices" missing');
  for (const c of CURRENCIES)
    for (const p of PLANS)
      for (const d of PERIODS) {
        const x = (v.prices as Record<string, Record<string, Record<string, unknown>>>)[c]?.[p]?.[
          d
        ];
        if (!isObj(x) || !positive(x.price) || !positive(x.list))
          throw new Error(`pricing.json: prices.${c}.${p}.${d} needs price and list`);
        if (x.list < x.price)
          throw new Error(`pricing.json: prices.${c}.${p}.${d}: list is below the price`);
      }
  return { ...(v as unknown as Pricing), earlyBirdEndsAt: endsAt };
}

/** The build's config. */
export const PRICING: Pricing = parsePricing(raw);

/** Test hook (e2e only, on localhost): overrides of the launch switches, as JSON. */
export const PRICING_TEST_KEY = 'slidedeck.pricingTest';

/**
 * The config with the e2e overrides of `localStorage['slidedeck.pricingTest']`, honoured only on
 * localhost (the deployed site always uses the build's config).
 */
export function effectivePricing(
  env: { hostname: string; storage: Pick<Storage, 'getItem'> | null } | null = typeof location ===
  'undefined'
    ? null
    : {
        hostname: location.hostname,
        storage: (() => {
          try {
            return localStorage;
          } catch {
            return null;
          }
        })(),
      },
  base: Pricing = PRICING,
): Pricing {
  if (!env || (env.hostname !== 'localhost' && env.hostname !== '127.0.0.1')) return base;
  let o: unknown;
  try {
    o = JSON.parse(env.storage?.getItem(PRICING_TEST_KEY) ?? 'null');
  } catch {
    return base;
  }
  if (!isObj(o)) return base;
  const next = { ...base };
  if (o.paywall === 'on' || o.paywall === 'off') next.paywall = o.paywall;
  if (typeof o.paymentsEnabled === 'boolean') next.paymentsEnabled = o.paymentsEnabled;
  if (o.earlyBirdEndsAt === null || typeof o.earlyBirdEndsAt === 'string')
    next.earlyBirdEndsAt = o.earlyBirdEndsAt;
  return next;
}

/** Whole percent off the list price, rounded down (never overstated). */
export const discountPercent = ({ price, list }: Price): number =>
  list > 0 ? Math.floor((1 - price / list) * 100 + 1e-9) : 0;

/** The largest discount of any plan and period in `currency`, for "up to 60% off". */
export function maxDiscount(p: Pricing = PRICING, currency?: Currency): number {
  const best = (c: Currency) => {
    let n = 0;
    for (const plan of PLANS)
      for (const d of PERIODS) n = Math.max(n, discountPercent(p.prices[c][plan][d]));
    return n;
  };
  // without a currency (pages that do not know it): the smaller one, never overstated for anyone
  return currency ? best(currency) : Math.min(...CURRENCIES.map(best));
}

/** `₹49`, `$1.99` (whole rupees; cents for dollars unless whole). */
export function formatPrice(amount: number, currency: Currency): string {
  if (currency === 'INR') return `₹${Math.round(amount).toLocaleString('en-IN')}`;
  return `$${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

/** How much the early-bird price saves on the list price (never negative, currency step). */
export function savings({ price, list }: Price, currency: Currency): number {
  const d = Math.max(0, list - price);
  return currency === 'INR' ? Math.round(d) : Math.round(d * 100) / 100;
}

/** "Save ₹150" / "Save $5", or '' when nothing is saved. */
export function savingsLabel(x: Price, currency: Currency): string {
  const d = savings(x, currency);
  return d > 0 ? `Save ${formatPrice(d, currency)}` : '';
}

/** "Ends 31 Jan 2027" for an end time (UTC date), or '' without one. */
export function endsLabel(endsAt: string | null): string {
  if (!endsAt) return '';
  const d = new Date(endsAt);
  if (!Number.isFinite(d.getTime())) return '';
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `Ends ${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** A year's price per month (rounded down to the currency's step). */
export function perMonth(yearPrice: number, currency: Currency): number {
  const m = yearPrice / 12;
  return currency === 'INR' ? Math.floor(m) : Math.floor(m * 100) / 100;
}

/** INR for visitors in India (time zone, else language), USD for everyone else. */
export function detectCurrency(env: {
  timeZone?: string;
  languages?: readonly string[];
}): Currency {
  if (env.timeZone === 'Asia/Kolkata' || env.timeZone === 'Asia/Calcutta') return 'INR';
  if ((env.languages ?? []).some((l) => /-IN$/i.test(l))) return 'INR';
  return 'USD';
}

export const CURRENCY_KEY = 'slidedeck.currency';

/** The visitor's currency: remembered choice, else detected. */
export function visitorCurrency(): Currency {
  try {
    const saved = localStorage.getItem(CURRENCY_KEY);
    if (saved === 'INR' || saved === 'USD') return saved;
  } catch {
    // storage blocked: detect
  }
  let timeZone: string | undefined;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timeZone = undefined;
  }
  return detectCurrency({
    ...(timeZone ? { timeZone } : {}),
    languages: typeof navigator === 'undefined' ? [] : navigator.languages,
  });
}

export function rememberCurrency(c: Currency): void {
  try {
    localStorage.setItem(CURRENCY_KEY, c);
  } catch {
    // not remembered
  }
}

/** Time left until `endsAt` as days/hours/minutes/seconds (all 0 once passed). */
export function timeLeft(
  endsAt: string,
  now: number,
): { d: number; h: number; m: number; s: number } {
  const ms = Math.max(0, Date.parse(endsAt) - now);
  const s = Math.floor(ms / 1000);
  return {
    d: Math.floor(s / 86400),
    h: Math.floor(s / 3600) % 24,
    m: Math.floor(s / 60) % 60,
    s: s % 60,
  };
}

/** The early-bird offer is on: always, unless an end time is set and has passed. */
export const offerActive = (p: Pricing, now: number): boolean =>
  p.earlyBirdEndsAt === null || Date.parse(p.earlyBirdEndsAt) > now;

/** The price that applies now: early-bird while the offer runs, else the list price. */
export const currentPrice = (x: Price, p: Pricing, now: number): Price =>
  offerActive(p, now) ? x : { price: x.list, list: x.list };
