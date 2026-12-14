// Plans, periods and limits of the passes in one place (design:
// docs/superpowers/specs/2026-12-09-passes-and-pricing-design-plan.md). Change limits here.
import type { AiTask } from '@slidecraft/tools/ai';

export const PLANS = ['premium', 'max'] as const;
export type Plan = (typeof PLANS)[number];
export const PERIODS = ['day', 'month', 'year'] as const;
export type Period = (typeof PERIODS)[number];
export const CURRENCIES = ['INR', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long one purchase lasts (one-time passes, no auto-renewal). */
export const PERIOD_MS: Record<Period, number> = {
  day: DAY_MS,
  month: 30 * DAY_MS,
  year: 365 * DAY_MS,
};

/**
 * The lowest amount a payment of each product may have, in minor units (paise, cents): the
 * launch prices of `apps/web/pricing.json` (a test keeps the two equal). A payment for less (a
 * discount code, an edited checkout) makes no pass. Taxes added on top are fine. When the list
 * prices take over, raise these with the website's prices.
 */
export const MIN_PRICE: Record<Currency, Record<Plan, Record<Period, number>>> = {
  INR: {
    premium: { day: 4900, month: 9900, year: 39900 },
    max: { day: 8900, month: 14900, year: 64900 },
  },
  USD: {
    premium: { day: 199, month: 499, year: 2900 },
    max: { day: 299, month: 799, year: 4900 },
  },
};

/** Higher wins; Max includes Premium. */
export const PLAN_RANK: Record<Plan, number> = { premium: 1, max: 2 };

/** The plan an AI task needs (`slidey`, the website's assistant, is public: no pass). */
export const TASK_PLAN: Record<Exclude<AiTask, 'slidey'>, Plan> = {
  tightenText: 'premium',
  changeTone: 'premium',
  betterTitles: 'premium',
  altText: 'premium',
  classifyFontRoles: 'premium',
  reviewFontFix: 'premium',
  reviewFix: 'premium',
  judgeItems: 'premium',
  translate: 'max',
  speakerNotes: 'max',
  dataToChart: 'max',
};

/**
 * Daily limits per pass, by the plan in force (UTC calendar day). Tokens count input plus output
 * and are the hard daily cap; runs are what the pricing page shows (`apps/web/pricing.json`,
 * kept equal by a test). Change them here. A heavy user of a cheap long pass can cost more than
 * the pass earns (docs/payments.md); the credit limit on the vendor key is the last defence.
 */
export const LIMITS: Record<Plan, { runs: number; tokens: number }> = {
  premium: { runs: 10, tokens: 100_000 },
  max: { runs: 30, tokens: 300_000 },
};

/** Requests of one task from one browser within this time of the run's first request are one AI run. */
export const RUN_WINDOW_MS = 20 * 60 * 1000;

/** Browsers per pass. */
export const MAX_DEVICES = 3;

/** Link lifetimes. Claim: from checkout until the thank-you page binds the browser (single use). */
export const CLAIM_TTL_MS = 2 * 60 * 60 * 1000;
/** A connect or manage link asked for by email. */
export const LINK_TTL_MS = 30 * 60 * 1000;
/** The connect link in the receipt email sent after a payment. */
export const RECEIPT_LINK_TTL_MS = DAY_MS;

/** Durable rate limits (fixed one-minute or one-hour windows, kept in D1). */
export const RATE = {
  /** Unauthenticated pass endpoints (checkout, claim, redeem, link request) per IP and minute. */
  ipPerMinute: 20,
  /** Bad or unknown pass tokens per IP and minute (token guessing). */
  badTokenPerMinute: 10,
  /** Link emails per address and hour (silently dropped beyond, still answers 200). */
  emailPerHour: 3,
  /** Checkouts per IP and hour. */
  checkoutPerIpHour: 10,
  /** Failed AI calls that still cost (the provider may have billed) per pass and UTC day. */
  failedCallsPerDay: 20,
} as const;

/** Tokens set aside for every AI call at least (charged when a call fails after it reached a model). */
export const MIN_RESERVE_TOKENS = 1000;
/** Tokens counted for one image in a request. */
export const IMAGE_TOKENS = 1600;
/** Active passes of one address that a link request mails links for. */
export const MAX_PASSES_PER_LINK_MAIL = 3;

export const isPlan = (v: unknown): v is Plan => (PLANS as readonly unknown[]).includes(v);
export const isPeriod = (v: unknown): v is Period => (PERIODS as readonly unknown[]).includes(v);
export const isCurrency = (v: unknown): v is Currency =>
  (CURRENCIES as readonly unknown[]).includes(v);

/** `YYYY-MM-DD` of the UTC day of `t`. */
export const utcDay = (t: number): string => new Date(t).toISOString().slice(0, 10);
/** Start of the next UTC day after `t`, as an ISO string. */
export const nextUtcMidnight = (t: number): string =>
  new Date(Math.floor(t / DAY_MS) * DAY_MS + DAY_MS).toISOString();
