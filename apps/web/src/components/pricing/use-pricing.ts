'use client';

import { useCallback, useEffect, useState } from 'react';
import { effectivePricing, PRICING, rememberCurrency, visitorCurrency } from '@/lib/pricing';
import type { Currency, Pricing } from '@/lib/pricing';

/**
 * The pricing config, the visitor's currency and the time, read after mount (the static pages are
 * rendered with the build's config and the default currency; the browser then switches to the
 * remembered or detected one).
 */
export function usePricing(): {
  pricing: Pricing;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  /** Milliseconds since 1970, or 0 before mount (the offer counts as running). */
  now: number;
} {
  const [pricing, setPricing] = useState<Pricing>(PRICING);
  const [currency, setCur] = useState<Currency>(PRICING.defaultCurrency);
  const [now, setNow] = useState(0);
  useEffect(() => {
    setPricing(effectivePricing());
    setCur(visitorCurrency());
    setNow(Date.now());
  }, []);
  const setCurrency = useCallback((c: Currency) => {
    setCur(c);
    rememberCurrency(c);
  }, []);
  return { pricing, currency, setCurrency, now };
}

/** The current time, ticking every second while `on` (for the countdown). */
export function useClock(on: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return now;
}
