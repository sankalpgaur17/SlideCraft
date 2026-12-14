'use client';

import Link from 'next/link';
import { Faq } from '@/components/Faq';
import { useEffect, useRef, useState } from 'react';
import { maxDiscount, offerActive, PLANS } from '@/lib/pricing';
import type { Period, Plan } from '@/lib/pricing';
import { BuyPanel } from './BuyPanel';
import { PASS_STEPS, PRICING_FAQ, toolsOf } from './content';
import { PlanCard } from './PlanCard';
import { Countdown, CurrencySwitch, DriftArt, PeriodTabs } from './parts';
import { usePricing } from './use-pricing';

/**
 * The pricing page (client: period, currency, the chosen plan and checkout): the two plan cards,
 * then only the free tools line, how a pass works and four questions.
 */
export function PricingView() {
  const { pricing, currency, setCurrency, now } = usePricing();
  const [period, setPeriod] = useState<Period>('month');
  const [plan, setPlan] = useState<Plan | null>(null);
  const cards = useRef<HTMLDivElement>(null);
  const active = offerActive(pricing, now);
  const upTo = maxDiscount(pricing, currency);

  // a card's Buy button opens its email field: focus it
  useEffect(() => {
    if (!plan) return;
    cards.current
      ?.querySelector<HTMLInputElement>(`[data-testid="plan-${plan}"] input[type=email]`)
      ?.focus();
  }, [plan]);

  return (
    <>
      <section
        aria-labelledby="pricing-title"
        className="relative isolate overflow-hidden rounded-3xl border border-line bg-surface px-5 py-10 sm:px-10 sm:py-12"
      >
        <div className="pricing-hero-bg absolute inset-0 -z-10" aria-hidden="true" />
        <DriftArt />
        <div className="relative max-w-xl">
          {active && (
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm font-medium text-ink">
              <span className="pulse-dot h-2 w-2 rounded-full bg-danger" aria-hidden="true" />
              Launch offer: up to {upTo}% off
            </p>
          )}
          <h1
            id="pricing-title"
            className="mt-4 text-[32px] leading-[1.1] font-extrabold tracking-tight text-ink sm:text-5xl"
          >
            Pro decks, <span className="offer-text">launch prices</span>
          </h1>
          <p className="mt-4 text-lg text-muted">
            One pass for the AI editor. No sign-up, no auto-renewal.
          </p>
          {active && pricing.earlyBirdEndsAt && (
            <div className="mt-5">
              <p className="mb-1.5 text-sm font-medium text-ink">Early-bird prices end in</p>
              <Countdown endsAt={pricing.earlyBirdEndsAt} />
            </div>
          )}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <PeriodTabs value={period} onChange={setPeriod} />
        <CurrencySwitch value={currency} onChange={setCurrency} />
      </div>

      <div ref={cards} className="mt-8 grid items-start gap-6 md:grid-cols-2">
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
            <BuyPanel plan={p} period={period} currency={currency} pricing={pricing} now={now} />
          </PlanCard>
        ))}
      </div>

      <p
        className="mt-8 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted"
        data-testid="free-line"
      >
        <span className="font-semibold text-ink">Free tools stay free:</span>{' '}
        {toolsOf('free').join(', ')}.
      </p>

      <section aria-labelledby="pass-steps-title" className="mt-12">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="pass-steps-title" className="text-xl font-semibold tracking-tight text-ink">
            How a pass works
          </h2>
          <Link
            href="/pass"
            className="text-sm font-medium text-brand-text underline-offset-2 hover:underline"
          >
            Already paid? Connect this browser
          </Link>
        </div>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="pass-steps">
          {PASS_STEPS.map((s, i) => (
            <li key={s.title} className="rounded-2xl border border-line bg-surface p-4">
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand text-sm font-bold text-on-brand"
                aria-hidden="true"
              >
                {i + 1}
              </span>
              <p className="mt-2 font-semibold text-ink">{s.title}</p>
              <p className="text-sm text-muted">{s.line}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="pricing-faq" className="mt-12">
        <h2 id="pricing-faq" className="text-xl font-semibold tracking-tight text-ink">
          Questions
        </h2>
        <Faq items={PRICING_FAQ} testId="pricing-faq" />
      </section>
    </>
  );
}
