'use client';

import Link from 'next/link';
import { Faq } from '@/components/Faq';
import { Marker } from '@/components/Marker';
import { useState } from 'react';
import { maxDiscount, offerActive, PLANS } from '@/lib/pricing';
import type { Period, Plan } from '@/lib/pricing';
import { BuyPanel } from './BuyPanel';
import { PASS_STEPS, PRICING_FAQ, toolsOf } from './content';
import { PlanCard } from './PlanCard';
import { Countdown, CurrencySwitch, PeriodTabs } from './parts';
import { usePricing } from './use-pricing';

/**
 * The pricing page (client: period, currency, the chosen plan and checkout): the two plan cards,
 * then only the free tools line, how a pass works and four questions.
 */
export function PricingView() {
  const { pricing, currency, setCurrency, now } = usePricing();
  const [period, setPeriod] = useState<Period>('month');
  const [plan, setPlan] = useState<Plan | null>(null);
  const active = offerActive(pricing, now);
  const upTo = maxDiscount(pricing, currency);

  return (
    <>
      <section aria-labelledby="pricing-title" data-pay>
        {active && <p className="eyebrow text-brand-text">Launch offer: up to {upTo}% off</p>}
        <h1
          id="pricing-title"
          className="font-display mt-4 text-[40px] leading-[1.04] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[54px]"
        >
          Pro decks, <Marker>launch prices</Marker>
        </h1>
        <p className="lead mt-4">One pass for the AI editor. No sign-up, no auto-renewal.</p>
        {active && pricing.earlyBirdEndsAt && (
          <div className="mt-6">
            <p className="mb-1.5 text-sm font-medium text-ink">Early-bird prices end in</p>
            <Countdown endsAt={pricing.earlyBirdEndsAt} />
          </div>
        )}
      </section>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <PeriodTabs value={period} onChange={setPeriod} />
        <CurrencySwitch value={currency} onChange={setCurrency} />
      </div>

      <div className="mt-8 grid items-start gap-6 md:grid-cols-2">
        {PLANS.map((p) => (
          <PlanCard
            key={p}
            plan={p}
            period={period}
            currency={currency}
            pricing={pricing}
            now={now}
            highlight={p === 'max'}
            selected={plan === p}
            onChoose={() => setPlan(p)}
          >
            <BuyPanel
              plan={p}
              period={period}
              currency={currency}
              pricing={pricing}
              now={now}
              focusEmail
            />
          </PlanCard>
        ))}
      </div>

      <p className="mt-10 border-y border-line py-4 text-sm text-muted" data-testid="free-line">
        <span className="font-semibold text-ink">Free tools stay free:</span>{' '}
        {toolsOf('free').join(', ')}.
      </p>

      <section aria-labelledby="pass-steps-title" className="reveal mt-[72px] sm:mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="pass-steps-title" className="section-title">
            How a pass works
          </h2>
          <Link href="/pass" className="text-link text-sm">
            Already paid? Connect this browser
          </Link>
        </div>
        <ol className="mt-8 grid gap-8 sm:grid-cols-3 sm:gap-10" data-testid="pass-steps">
          {PASS_STEPS.map((s, i) => (
            <li key={s.title}>
              <span
                className="font-display text-[40px] leading-none text-accent italic"
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <p className="mt-3 font-semibold text-ink">{s.title}</p>
              <p className="mt-0.5 text-muted">{s.line}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="pricing-faq" className="reveal mt-[72px] sm:mt-24">
        <h2 id="pricing-faq" className="section-title">
          Questions
        </h2>
        <Faq items={PRICING_FAQ} testId="pricing-faq" />
      </section>
    </>
  );
}
