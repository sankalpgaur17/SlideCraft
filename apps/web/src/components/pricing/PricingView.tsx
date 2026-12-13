'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { maxDiscount, offerActive, PLAN_LABEL, PLANS } from '@/lib/pricing';
import type { Period, Plan } from '@/lib/pricing';
import { BuyPanel } from './BuyPanel';
import { COMPARE, PRICING_FAQ } from './content';
import type { CompareRow } from './content';
import { PlanCard } from './PlanCard';
import { Countdown, CurrencySwitch, DriftArt, PeriodTabs } from './parts';
import { usePricing } from './use-pricing';

const Cell = ({ v }: { v: CompareRow['free'] }) =>
  v === true ? (
    <span className="font-bold text-fixed">
      <span aria-hidden="true">✓</span>
      <span className="sr-only">Included</span>
    </span>
  ) : v === false ? (
    <span className="text-muted">
      <span aria-hidden="true">·</span>
      <span className="sr-only">Not included</span>
    </span>
  ) : (
    <span className="text-ink">{v}</span>
  );

/** The pricing page below its H1 (client: period, currency, the chosen plan and checkout). */
export function PricingView() {
  const { pricing, currency, setCurrency, now } = usePricing();
  const [period, setPeriod] = useState<Period>('month');
  const [plan, setPlan] = useState<Plan>('max');
  const buyRef = useRef<HTMLDivElement>(null);
  const active = offerActive(pricing, now);
  const upTo = maxDiscount(pricing, currency);

  const choose = (p: Plan) => {
    setPlan(p);
    const el = buyRef.current;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.querySelector<HTMLInputElement>('input[type=email]')?.focus({ preventScroll: true });
  };

  return (
    <>
      <section
        aria-labelledby="pricing-title"
        className="relative isolate overflow-hidden rounded-3xl border border-line bg-surface px-5 py-10 sm:px-10 sm:py-14"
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
            One pass, every tool. No sign-up, no auto-renewal, and your files never leave your
            device.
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

      <div className="mt-8 grid gap-6 md:grid-cols-2">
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
            onChoose={() => choose(p)}
          />
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">
        {active ? 'Early-bird prices are shown against our regular prices. ' : 'Regular prices. '}
        Prices include taxes. One-time payment for a fixed time; nothing renews on its own.
      </p>

      <section
        aria-labelledby="buy-title"
        className="mt-10 scroll-mt-24 rounded-2xl border border-line bg-surface p-6"
      >
        <div ref={buyRef}>
          <h2 id="buy-title" className="text-xl font-semibold tracking-tight text-ink">
            Get your pass
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            Enter your email: we send the receipt and a link to use your pass on your other devices.
            No account, no password.
          </p>
          <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Plan">
            {PLANS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={plan === p}
                onClick={() => setPlan(p)}
                className={`rounded-full border px-4 py-1.5 text-sm font-medium ${
                  plan === p
                    ? 'border-brand bg-brand-soft text-brand-text'
                    : 'border-line text-ink hover:bg-surface-2'
                }`}
              >
                {PLAN_LABEL[p]}
              </button>
            ))}
          </div>
          <BuyPanel plan={plan} period={period} currency={currency} pricing={pricing} now={now} />
          <p className="mt-4 text-sm text-muted">
            Already paid?{' '}
            <Link
              href="/pass"
              className="font-medium text-brand-text underline-offset-2 hover:underline"
            >
              Connect this browser to your pass
            </Link>
          </p>
        </div>
      </section>

      <section aria-labelledby="compare-title" className="mt-14">
        <h2 id="compare-title" className="text-xl font-semibold tracking-tight text-ink">
          Compare plans
        </h2>
        <table className="mt-4 w-full table-fixed border-collapse text-sm" data-testid="compare">
          <thead>
            <tr className="border-b border-line text-left">
              <th scope="col" className="w-[46%] py-2 pr-2 font-medium text-muted">
                <span className="sr-only">Feature</span>
              </th>
              <th scope="col" className="py-2 text-center font-semibold text-ink">
                Free
              </th>
              <th scope="col" className="py-2 text-center font-semibold text-ink">
                Premium
              </th>
              <th scope="col" className="py-2 text-center font-semibold text-ink">
                Max
              </th>
            </tr>
          </thead>
          <tbody>
            {COMPARE.map((r) => (
              <tr key={r.label} className="border-b border-line align-top">
                <th scope="row" className="py-3 pr-2 text-left font-normal text-ink">
                  {r.label}
                  {r.detail && (
                    <span className="mt-0.5 block text-xs break-words text-muted">{r.detail}</span>
                  )}
                </th>
                <td className="py-3 text-center">
                  <Cell v={r.free} />
                </td>
                <td className="py-3 text-center">
                  <Cell v={r.premium} />
                </td>
                <td className="py-3 text-center">
                  <Cell v={r.max} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-muted">
          Preview: run the tool and see the full report; downloading the fixed deck needs a pass.
          Fair use applies to every plan: about 100 decks a day, files up to 150 MB.
        </p>
      </section>

      <section aria-labelledby="pricing-faq" className="mt-14">
        <h2 id="pricing-faq" className="text-xl font-semibold tracking-tight text-ink">
          Questions
        </h2>
        <dl className="mt-3 divide-y divide-line border-y border-line">
          {PRICING_FAQ.map((f) => (
            <div key={f.q} className="py-4">
              <dt className="font-medium text-ink">{f.q}</dt>
              <dd className="mt-1 text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
