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
    <section aria-labelledby="strip-title" data-testid="pricing-strip">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="strip-title" className="text-xl font-semibold tracking-tight text-ink">
          Plans
          {active && (
            <span className="ml-2 align-middle text-sm font-medium text-muted">
              launch offer, up to {maxDiscount(pricing, currency)}% off
            </span>
          )}
        </h2>
        <CurrencySwitch value={currency} onChange={setCurrency} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Link
          href="/tools#files"
          data-testid="offer-free"
          className="flex flex-col rounded-xl border border-line bg-surface px-4 py-3 hover:border-brand"
        >
          <span className="font-bold text-ink">Free</span>
          <span className="mt-1 text-2xl font-extrabold text-ink">{formatPrice(0, currency)}</span>
          <span className="text-xs text-muted">File tools, always</span>
        </Link>
        {PLANS.map((p) => {
          const price = currentPrice(pricing.prices[currency][p].month, pricing, now);
          return (
            <Link
              key={p}
              href="/pricing"
              data-testid={`offer-${p}`}
              className={`flex flex-col rounded-xl px-4 py-3 hover:border-brand ${
                p === 'max' ? 'glow-card' : 'border border-line bg-surface'
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-bold text-ink">{PLAN_LABEL[p]}</span>
                <DiscountBadge percent={discountPercent(price)} />
              </span>
              <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <span className="text-2xl font-extrabold text-ink tabular-nums">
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
        <Link
          href="/pricing"
          className="font-medium text-brand-text underline-offset-2 hover:underline"
        >
          See all plans and day passes
        </Link>
      </p>
    </section>
  );
}
