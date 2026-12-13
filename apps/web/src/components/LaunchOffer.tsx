'use client';

import Link from 'next/link';
import { CurrencySwitch } from '@/components/pricing/parts';
import { DiscountBadge } from '@/components/pricing/PlanCard';
import { CountUp } from '@/components/pricing/parts';
import { usePricing } from '@/components/pricing/use-pricing';
import {
  currentPrice,
  discountPercent,
  formatPrice,
  maxDiscount,
  offerActive,
  PLAN_LABEL,
  PLANS,
} from '@/lib/pricing';

/**
 * The launch-offer block on the home page, near the top: both plans' monthly early-bird prices
 * against the regular price, the discount and a link to the pricing page.
 */
export function LaunchOffer() {
  const { pricing, currency, setCurrency, now } = usePricing();
  if (!offerActive(pricing, now)) return null;
  return (
    <section
      aria-labelledby="offer-title"
      data-testid="launch-offer"
      className="glow-card relative isolate overflow-hidden rounded-2xl p-5 sm:p-6"
    >
      <div className="pricing-hero-bg absolute inset-0 -z-10" aria-hidden="true" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
          <span className="pulse-dot h-2 w-2 rounded-full bg-danger" aria-hidden="true" />
          Launch offer
        </p>
        <CurrencySwitch value={currency} onChange={setCurrency} />
      </div>
      <h2
        id="offer-title"
        className="mt-2 text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]"
      >
        Up to <span className="offer-text">{maxDiscount(pricing)}% off</span> Premium and Max
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {PLANS.map((p) => {
          const price = currentPrice(pricing.prices[currency][p].month, pricing, now);
          return (
            <Link
              key={p}
              href="/pricing"
              data-testid={`offer-${p}`}
              className="tilt flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 hover:border-brand"
            >
              <span className="flex flex-col">
                <span className="font-bold text-ink">{PLAN_LABEL[p]}</span>
                <span className="text-xs text-muted">a month</span>
              </span>
              <span className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-1">
                <CountUp
                  value={price.price}
                  from={price.list}
                  currency={currency}
                  className="text-2xl font-extrabold text-ink"
                />
                {price.list > price.price && (
                  <s className="text-sm text-muted tabular-nums">
                    <span className="sr-only">Regular price </span>
                    {formatPrice(price.list, currency)}
                  </s>
                )}
                <DiscountBadge percent={discountPercent(price)} />
              </span>
            </Link>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link
          href="/pricing"
          className="inline-flex min-h-10 items-center justify-center rounded-md bg-brand px-4 text-sm font-semibold text-on-brand hover:bg-brand-hover"
        >
          See plans and prices
        </Link>
        <span className="text-sm text-muted">Day passes too. No sign-up, no auto-renewal.</span>
      </div>
    </section>
  );
}
