'use client';

import Link from 'next/link';
import { Faq } from '@/components/Faq';
import { Marker } from '@/components/Marker';
import { useEffect, useState } from 'react';
import { endsLabel, maxDiscount, offerActive, PLANS } from '@/lib/pricing';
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
  const ends = active ? endsLabel(pricing.earlyBirdEndsAt) : '';

  // /pricing?plan=max&period=year (the home page's Buy buttons): open that plan
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const per = q.get('period');
    if (per === 'day' || per === 'month' || per === 'year') setPeriod(per);
    const pl = q.get('plan');
    if (pl === 'premium' || pl === 'max') {
      setPlan(pl);
      requestAnimationFrame(() =>
        document.getElementById(`plan-${pl}-name`)?.scrollIntoView({ block: 'center' }),
      );
    }
  }, []);

  return (
    <>
      <section aria-labelledby="pricing-title">
        {active && (
          <div
            data-pay
            data-testid="offer-band"
            className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[14px] border border-accent bg-brand-soft px-5 py-4"
          >
            <span className="offer-sticker text-sm font-extrabold tracking-[0.06em] uppercase">
              Early bird
            </span>
            <p className="min-w-0 flex-1 text-ink">
              <strong className="font-semibold">Up to {upTo}% off Premium and Max.</strong>{' '}
              <span className="text-muted" data-testid="price-locked">
                Launch prices are locked in for early members.
              </span>
            </p>
            {ends && (
              <p className="text-sm font-semibold text-brand-text" data-testid="offer-ends">
                {ends}
              </p>
            )}
          </div>
        )}
        <h1
          id="pricing-title"
          className="font-display text-[40px] leading-[1.04] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[54px]"
        >
          Pro decks, <Marker>launch prices</Marker>
        </h1>
        <p className="lead mt-4">One pass for the AI editor. No sign-up, no auto-renewal.</p>
        {active && pricing.earlyBirdEndsAt && (
          <div className="mt-6" data-pay>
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
