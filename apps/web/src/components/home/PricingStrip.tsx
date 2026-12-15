'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DiscountBadge, SavingsChip } from '@/components/pricing/PlanCard';
import { PLAN_COPY, toolsOf } from '@/components/pricing/content';
import { CurrencySwitch, PeriodTabs } from '@/components/pricing/parts';
import { usePricing } from '@/components/pricing/use-pricing';
import {
  currentPrice,
  discountPercent,
  endsLabel,
  formatPrice,
  maxDiscount,
  offerActive,
  PERIOD_SPAN,
  PLAN_LABEL,
  PLANS,
} from '@/lib/pricing';
import type { Period } from '@/lib/pricing';

/**
 * The plans section on the home page: the early-bird offer, Day / Month / Year and INR / USD,
 * Premium and Max with the struck list price, the early-bird price and what it saves (all from
 * pricing.json), and a Buy button that opens that plan on /pricing. Free tools on one line.
 */
export function PricingStrip() {
  const { pricing, currency, setCurrency, now } = usePricing();
  const [period, setPeriod] = useState<Period>('month');
  const active = offerActive(pricing, now);
  const ends = active ? endsLabel(pricing.earlyBirdEndsAt) : '';
  return (
    <section aria-labelledby="strip-title" data-testid="pricing-strip" data-pay>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="strip-title" className="section-title">
            Plans
          </h2>
          {active && (
            <p className="mt-2 text-sm font-semibold text-brand-text" data-testid="strip-offer">
              Early-bird launch: up to {maxDiscount(pricing, currency)}% off, price locked in for
              early members.{ends && <span className="font-normal text-muted"> {ends}.</span>}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PeriodTabs value={period} onChange={setPeriod} />
          <CurrencySwitch value={currency} onChange={setCurrency} />
        </div>
      </div>
      <div className="mt-8 grid gap-5 md:grid-cols-2">
        {PLANS.map((p) => {
          const price = currentPrice(pricing.prices[currency][p][period], pricing, now);
          const max = p === 'max';
          return (
            <article
              key={p}
              data-testid={`offer-${p}`}
              aria-labelledby={`strip-${p}`}
              className={`relative flex flex-col rounded-[14px] bg-surface p-6 ${
                max ? 'pay-glow border-2 border-accent' : 'border border-line-strong'
              }`}
            >
              {max && (
                <span className="absolute -top-3 left-6 rounded-full bg-brand px-3 py-0.5 text-xs font-semibold text-on-brand">
                  Best value
                </span>
              )}
              <div className="flex items-center justify-between gap-2">
                <h3 id={`strip-${p}`} className="font-display text-2xl font-medium text-ink">
                  {PLAN_LABEL[p]}
                </h3>
                <DiscountBadge percent={discountPercent(price)} />
              </div>
              <p className="mt-1 text-sm text-muted">{PLAN_COPY[p].tagline}</p>
              <p className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-display text-[44px] leading-none font-medium text-ink tabular-nums">
                  {formatPrice(price.price, currency)}
                </span>
                {price.list > price.price && (
                  <s className="text-lg text-muted tabular-nums">
                    <span className="sr-only">Regular price </span>
                    {formatPrice(price.list, currency)}
                  </s>
                )}
                <SavingsChip price={price} currency={currency} testId={`strip-savings-${p}`} />
              </p>
              <p className="mt-1 text-sm text-muted">for {PERIOD_SPAN[period]}</p>
              <Link
                href={`/pricing?plan=${p}&period=${period}`}
                data-cta
                data-testid={`strip-buy-${p}`}
                className={`btn mt-6 ${max ? 'btn-primary' : 'border border-brand text-brand-text hover:bg-brand-soft'}`}
              >
                Buy {PLAN_LABEL[p]}
              </Link>
            </article>
          );
        })}
      </div>
      <p
        className="mt-6 flex flex-wrap items-baseline gap-x-2 border-y border-line py-3 text-sm text-muted"
        data-testid="offer-free"
      >
        <span className="font-semibold text-ink">Free, always:</span>
        {toolsOf('free').join(', ')}.
        <Link href="/tools#files" className="text-link">
          See the file tools
        </Link>
      </p>
      <p className="mt-3 text-sm">
        <Link href="/pricing" className="text-link">
          See all plans and day passes
        </Link>
      </p>
    </section>
  );
}
