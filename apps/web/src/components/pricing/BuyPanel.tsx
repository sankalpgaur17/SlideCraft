'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { currentPrice, formatPrice, PERIOD_SPAN, PLAN_LABEL } from '@/lib/pricing';
import type { Currency, Period, Plan, Pricing } from '@/lib/pricing';
import { gatewayConfig } from '@/features/ai-tools/config';
import { PassClient, passMessage } from '@/features/pass/client';

/** A plausible email address (the gateway checks it again). */
export const validEmail = (v: string): boolean =>
  v.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(v);

/** Sends the browser to the payment page (a top-level redirect, no embedded script). */
export type Redirect = (url: string) => void;
const go: Redirect = (url) => window.location.assign(url);

/**
 * Email field and Buy button for one plan and period. With payments not open (pricing.json
 * `paymentsEnabled: false`, or no gateway) the button says "Opens soon" and nothing is sent.
 * Buying asks the gateway for a checkout and goes to the payment page it returns.
 */
export function BuyPanel({
  plan,
  period,
  currency,
  pricing,
  now,
  redirect = go,
  focusEmail = false,
}: {
  plan: Plan;
  period: Period;
  currency: Currency;
  pricing: Pricing;
  now: number;
  redirect?: Redirect;
  /** Puts the focus in the email field once it can be typed in (opened from a Buy button). */
  focusEmail?: boolean;
}) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ title: string; detail: string } | null>(null);
  const price = currentPrice(pricing.prices[currency][plan][period], pricing, now);
  // read after mount: the static page is rendered without the browser's settings
  const [gateway, setGateway] = useState(false);
  useEffect(() => setGateway(gatewayConfig() !== null), []);
  const open = pricing.paymentsEnabled && gateway;
  const emailRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!focusEmail) return;
    // payments closed: the summary takes the focus, so it is not lost with the Buy button
    (open ? emailRef.current : summaryRef.current)?.focus();
  }, [focusEmail, open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!open || busy) return;
    const value = email.trim();
    if (!validEmail(value)) {
      setProblem({
        title: 'Check your email',
        detail: 'Enter the email address for your receipt and links.',
      });
      return;
    }
    const config = gatewayConfig();
    if (!config) return;
    setBusy(true);
    setProblem(null);
    try {
      const url = await new PassClient(config.url).checkout({
        plan,
        period,
        currency,
        email: value,
      });
      redirect(url);
    } catch (err) {
      setProblem(passMessage(err));
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      data-testid="buy-panel"
      className="flex flex-col gap-3"
    >
      <p
        ref={summaryRef}
        tabIndex={-1}
        className="text-sm text-ink outline-none"
        data-testid="buy-summary"
      >
        <strong className="font-semibold">{PLAN_LABEL[plan]}</strong> for {PERIOD_SPAN[period]}:{' '}
        <strong className="font-semibold">{formatPrice(price.price, currency)}</strong>
        {price.list > price.price && (
          <>
            {' '}
            <s className="text-muted">{formatPrice(price.list, currency)}</s>
          </>
        )}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-email`} className="sr-only">
          Your email
        </label>
        <input
          ref={emailRef}
          id={`${id}-email`}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={!open}
          aria-describedby={`${id}-note`}
          className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-surface px-3 text-ink placeholder:text-muted disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!open || busy}
          data-testid="buy"
          data-cta
          className="inline-flex min-h-11 items-center justify-center rounded-[10px] bg-brand px-5 font-semibold text-on-brand hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {!open ? 'Opens soon' : busy ? 'Opening checkout…' : `Buy ${PLAN_LABEL[plan]}`}
        </button>
      </div>
      {problem && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <strong className="font-semibold">{problem.title}.</strong> {problem.detail}
        </p>
      )}
      <p id={`${id}-note`} className="text-xs text-muted">
        {open
          ? 'Secure payment by Dodo Payments, our merchant of record. Price includes taxes. One-time payment, no auto-renewal. We use your email only for the receipt and your pass links.'
          : 'Payments open soon. Nothing is charged and nothing is sent until then.'}
      </p>
    </form>
  );
}
