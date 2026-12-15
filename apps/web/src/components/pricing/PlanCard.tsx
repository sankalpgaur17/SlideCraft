'use client';

import {
  currentPrice,
  discountPercent,
  formatPrice,
  PERIOD_SPAN,
  perMonth,
  PLAN_LABEL,
  savingsLabel,
} from '@/lib/pricing';
import type { Currency, Period, Plan, Price, Pricing } from '@/lib/pricing';
import type { ReactNode } from 'react';
import { PLAN_COPY } from './content';
import { CountUp } from './parts';

/** "60% off" badge: terracotta tint, flat. */
export function DiscountBadge({
  percent,
  className = '',
}: {
  percent: number;
  className?: string;
}) {
  if (percent <= 0) return null;
  return (
    <span
      data-testid="discount"
      className={`inline-flex items-center rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-text ${className}`}
    >
      {percent}% off
    </span>
  );
}

/** "Save ₹150": what the early-bird price saves on the list price (from pricing.json). */
export function SavingsChip({
  price,
  currency,
  testId,
}: {
  price: Price;
  currency: Currency;
  testId?: string;
}) {
  const text = savingsLabel(price, currency);
  if (!text) return null;
  return (
    <span
      data-testid={testId}
      className="inline-flex items-center rounded-full border border-accent px-2.5 py-0.5 text-xs font-semibold text-brand-text"
    >
      {text}
    </span>
  );
}

const Check = () => (
  <svg
    viewBox="0 0 20 20"
    className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    aria-hidden="true"
  >
    <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * One plan: price for the chosen period (count-up), struck list price, badge, five bullets and
 * one Buy button; once chosen, the card shows `children` (the email and checkout) instead.
 */
export function PlanCard({
  plan,
  period,
  currency,
  pricing,
  now,
  highlight,
  selected,
  onChoose,
  children,
}: {
  plan: Plan;
  period: Period;
  currency: Currency;
  pricing: Pricing;
  now: number;
  highlight: boolean;
  selected: boolean;
  onChoose: () => void;
  children?: ReactNode;
}) {
  const price = currentPrice(pricing.prices[currency][plan][period], pricing, now);
  const off = discountPercent(price);
  const copy = PLAN_COPY[plan];
  return (
    <article
      data-testid={`plan-${plan}`}
      aria-labelledby={`plan-${plan}-name`}
      data-pay
      className={`relative flex flex-col rounded-[14px] bg-surface p-6 sm:p-7 ${
        highlight ? 'pay-glow border-2 border-accent' : 'border border-line-strong'
      } ${selected ? 'ring-4 ring-accent/20' : ''}`}
    >
      {highlight && (
        <span className="absolute -top-3 left-6 rounded-full bg-brand px-3 py-0.5 text-xs font-semibold text-on-brand">
          Best value
        </span>
      )}
      <div className="flex items-center justify-between gap-3">
        <h3 id={`plan-${plan}-name`} className="font-display text-2xl font-medium text-ink">
          {PLAN_LABEL[plan]}
        </h3>
        <DiscountBadge percent={off} />
      </div>
      <p className="mt-1 text-sm text-muted">{copy.tagline}</p>
      <div className="mt-5 flex flex-wrap items-baseline gap-x-2">
        <CountUp
          value={price.price}
          from={price.list}
          currency={currency}
          testId={`price-${plan}`}
          className="font-display text-[44px] leading-none font-medium tracking-tight text-ink"
        />
        {price.list > price.price && (
          <s className="text-lg text-muted tabular-nums" data-testid={`list-${plan}`}>
            <span className="sr-only">Regular price </span>
            {formatPrice(price.list, currency)}
          </s>
        )}
        <SavingsChip price={price} currency={currency} testId={`savings-${plan}`} />
      </div>
      <p className="mt-1 text-sm text-muted">
        for {PERIOD_SPAN[period]}
        {period === 'year' && (
          <span data-testid={`per-month-${plan}`}>
            {' '}
            · about {formatPrice(perMonth(price.price, currency), currency)} a month
          </span>
        )}
      </p>
      <ul className="mt-5 flex flex-1 flex-col gap-2 text-sm text-ink">
        {copy.features.map((f) => (
          <li key={f} className="flex gap-2">
            <Check />
            {f}
          </li>
        ))}
      </ul>
      {selected && children ? (
        <div className="mt-6 border-t border-line pt-4">{children}</div>
      ) : (
        <button
          type="button"
          onClick={onChoose}
          data-testid={`choose-${plan}`}
          data-cta
          className={`btn mt-7 ${
            highlight ? 'btn-primary' : 'border border-brand text-brand-text hover:bg-brand-soft'
          }`}
        >
          Buy {PLAN_LABEL[plan]}
        </button>
      )}
    </article>
  );
}
