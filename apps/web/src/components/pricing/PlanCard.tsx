'use client';

import {
  currentPrice,
  discountPercent,
  formatPrice,
  PERIOD_SPAN,
  perMonth,
  PLAN_LABEL,
} from '@/lib/pricing';
import type { Currency, Period, Plan, Pricing } from '@/lib/pricing';
import type { ReactNode } from 'react';
import { PLAN_COPY } from './content';
import { CountUp } from './parts';

/** "60% off" with a shimmer sweep. */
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
      className={`shimmer inline-flex items-center rounded-full bg-fixed px-2.5 py-0.5 text-xs font-bold text-white dark:text-bg ${className}`}
    >
      {percent}% off
    </span>
  );
}

const Check = () => (
  <svg
    viewBox="0 0 20 20"
    className="mt-0.5 h-4 w-4 shrink-0 text-fixed"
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
      className={`tilt relative flex flex-col rounded-2xl p-6 ${
        highlight ? 'glow-card' : 'border border-line bg-surface'
      } ${selected ? 'ring-2 ring-brand ring-offset-2 ring-offset-bg' : ''}`}
    >
      {highlight && (
        <span className="absolute -top-3 left-6 rounded-full bg-ink px-3 py-0.5 text-xs font-semibold text-bg">
          Best value
        </span>
      )}
      <div className="flex items-center justify-between gap-3">
        <h3 id={`plan-${plan}-name`} className="text-xl font-bold text-ink">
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
          className="text-4xl font-extrabold tracking-tight text-ink"
        />
        {price.list > price.price && (
          <s className="text-lg text-muted tabular-nums" data-testid={`list-${plan}`}>
            <span className="sr-only">Regular price </span>
            {formatPrice(price.list, currency)}
          </s>
        )}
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
          className={`mt-6 inline-flex min-h-11 items-center justify-center rounded-md px-5 font-semibold ${
            highlight
              ? 'bg-brand text-on-brand hover:bg-brand-hover'
              : 'border border-brand bg-surface text-brand-text hover:bg-brand-soft'
          }`}
        >
          Buy {PLAN_LABEL[plan]}
        </button>
      )}
    </article>
  );
}
