'use client';

import Link from 'next/link';
import { DiscountBadge } from '@/components/pricing/PlanCard';
import { CurrencySwitch } from '@/components/pricing/parts';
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

/** Compact plans strip on the home page: Free, then Premium and Max a month at launch prices. */
export function PricingStrip() {
  const { pricing, currency, setCurrency, now } = usePricing();
  const active = offerActive(pricing, now);
  return (
    <section aria-labelledby="strip-title" data-testid="pricing-strip" data-pay>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="strip-title" className="section-title">
          Plans
          {active && (
            <span className="ml-3 align-middle font-sans text-sm font-medium tracking-normal text-brand-text">
              Launch offer, up to {maxDiscount(pricing, currency)}% off
            </span>
          )}
        </h2>
        <CurrencySwitch value={currency} onChange={setCurrency} />
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Link
          href="/tools#files"
          data-testid="offer-free"
          className="card card-link flex flex-col px-5 py-5"
        >
          <span className="font-semibold text-ink">Free</span>
          <span className="font-display mt-2 text-3xl font-medium text-ink">
            {formatPrice(0, currency)}
          </span>
          <span className="text-xs text-muted">File tools, always</span>
        </Link>
        {PLANS.map((p) => {
          const price = currentPrice(pricing.prices[currency][p].month, pricing, now);
          return (
            <Link
              key={p}
              href="/pricing"
              data-testid={`offer-${p}`}
              className={`card card-link flex flex-col px-5 py-5 ${
                p === 'max' ? 'border-2 border-accent' : ''
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">{PLAN_LABEL[p]}</span>
                <DiscountBadge percent={discountPercent(price)} />
              </span>
              <span className="mt-2 flex flex-wrap items-baseline gap-x-2">
                <span className="font-display text-3xl font-medium text-ink tabular-nums">
                  {formatPrice(price.price, currency)}
                </span>
                {price.list > price.price && (
                  <s className="text-sm text-muted tabular-nums">
                    <span className="sr-only">Regular price </span>
                    {formatPrice(price.list, currency)}
                  </s>
                )}
              </span>
              <span className="text-xs text-muted">
                a month, {p === 'max' ? 'all AI tools' : 'fixes and AI writing'}
              </span>
            </Link>
          );
        })}
      </div>
      <p className="mt-3 text-sm">
        <Link href="/pricing" className="text-link">
          See all plans and day passes
        </Link>
      </p>
    </section>
  );
}
