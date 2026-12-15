'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { CURRENCIES, formatPrice, PERIOD_LABEL, PERIODS, timeLeft } from '@/lib/pricing';
import type { Currency, Period } from '@/lib/pricing';
import { useClock } from './use-pricing';

const reducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
};

/**
 * A price that counts down from the list price to the offer price the first time it scrolls
 * into view (about 0.8 s). The final price is in the HTML (no-JS and reduced motion show it as
 * is); digits are tabular, so the box never changes width while counting.
 */
export function CountUp({
  value,
  from,
  currency,
  className = '',
  testId,
}: {
  value: number;
  from: number;
  currency: Currency;
  className?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  const done = useRef(false);
  useEffect(() => {
    setShown(value);
    const el = ref.current;
    if (
      !el ||
      done.current ||
      from <= value ||
      reducedMotion() ||
      !('IntersectionObserver' in window)
    )
      return;
    let raf = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        done.current = true;
        const start = performance.now();
        const step = (t: number) => {
          const k = Math.min(1, (t - start) / 800);
          const eased = 1 - (1 - k) ** 3;
          setShown(k >= 1 ? value : from - (from - value) * eased);
          if (k < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, from]);
  const text = formatPrice(
    currency === 'INR' ? Math.round(shown) : Math.round(shown * 100) / 100,
    currency,
  );
  return (
    <span ref={ref} className={`tabular-nums ${className}`} data-testid={testId} data-value={value}>
      {text}
    </span>
  );
}

/** Days, hours, minutes and seconds left of the early-bird offer, digits flipping as they change. */
export function Countdown({ endsAt }: { endsAt: string }) {
  const now = useClock(true);
  if (!now) return <span className="inline-block h-9" aria-hidden="true" />;
  const t = timeLeft(endsAt, now);
  const units: [number, string][] = [
    [t.d, 'days'],
    [t.h, 'hours'],
    [t.m, 'min'],
    [t.s, 'sec'],
  ];
  return (
    <span data-testid="countdown" className="inline-flex items-end gap-2">
      <span className="sr-only">
        Offer ends in {t.d} days {t.h} hours {t.m} minutes
      </span>
      {units.map(([v, label]) => (
        <span key={label} aria-hidden="true" className="flex flex-col items-center">
          <span className="min-w-[2.4ch] rounded-md bg-ink px-1.5 py-0.5 text-center text-lg font-bold text-bg tabular-nums">
            {String(v)
              .padStart(2, '0')
              .split('')
              .map((d, i) => (
                <span key={`${i}-${d}`} className="flip">
                  {d}
                </span>
              ))}
          </span>
          <span className="mt-0.5 text-[11px] text-muted">{label}</span>
        </span>
      ))}
    </span>
  );
}

/** INR / USD switch (a radio group). */
export function CurrencySwitch({
  value,
  onChange,
}: {
  value: Currency;
  onChange: (c: Currency) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Currency"
      className="inline-flex rounded-full border border-line bg-surface p-0.5 text-sm"
    >
      {CURRENCIES.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          onClick={() => onChange(c)}
          className={`rounded-full px-3 py-1 font-medium ${
            value === c ? 'bg-ink text-bg' : 'text-muted hover:text-ink'
          }`}
        >
          {c === 'INR' ? '₹ INR' : '$ USD'}
        </button>
      ))}
    </div>
  );
}

/** Day / Month / Year tabs, Year marked "Best value". */
export function PeriodTabs({
  value,
  onChange,
  compact = false,
}: {
  value: Period;
  onChange: (p: Period) => void;
  compact?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Pass length"
      className="inline-flex rounded-full border border-line-strong bg-surface p-1 text-sm"
    >
      {PERIODS.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={value === p}
          onClick={() => onChange(p)}
          className={`inline-flex items-center gap-1.5 rounded-full font-medium ${compact ? 'px-3 py-1' : 'px-4 py-1.5'} ${
            value === p ? 'bg-brand text-on-brand' : 'text-ink hover:bg-surface-2'
          }`}
        >
          {PERIOD_LABEL[p]}
          {p === 'year' && !compact && (
            <span
              className={`rounded-full px-1.5 text-[10px] leading-4 font-semibold uppercase ${
                value === p ? 'bg-on-brand/20' : 'bg-brand-soft text-brand-text'
              }`}
            >
              Best value
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// the two brand colours and their tints only
const CONFETTI_COLOURS = ['#d96846', '#cdcbd6', '#b4502e', '#f6e2da', '#8f8aa3'];

/** A short confetti burst (hidden under reduced motion; purely decorative). */
export function Confetti() {
  const pieces = Array.from({ length: 36 }, (_, i) => {
    const x = (i * 37) % 100;
    return {
      left: `${x}%`,
      background: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
      '--dx': `${((i * 53) % 120) - 60}px`,
      '--r': `${(i * 97) % 540}deg`,
      animationDelay: `${(i % 9) * 40}ms`,
    } as CSSProperties;
  });
  return (
    <div className="confetti" aria-hidden="true" data-testid="confetti">
      {pieces.map((style, i) => (
        <i key={i} style={style} />
      ))}
    </div>
  );
}
