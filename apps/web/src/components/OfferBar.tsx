'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { maxDiscount, offerActive, PRICING } from '@/lib/pricing';
import { hideOfferBar } from '@/lib/offer';

/**
 * Slim launch-offer bar at the top of every page (not on the pricing and pass pages). Closing it
 * hides it for the rest of the browser session; a head script hides it before paint on the next
 * pages, so nothing jumps.
 */
export function OfferBar() {
  const path = usePathname() ?? '';
  if (path.startsWith('/pricing') || path.startsWith('/pass')) return null;
  if (!offerActive(PRICING, 0)) return null;
  return (
    <div
      data-testid="offer-bar"
      data-pay
      className="offer-bar relative z-30 bg-ink text-bg dark:border-b dark:border-line dark:bg-surface-2 dark:text-ink"
      role="region"
      aria-label="Launch offer"
    >
      <div className="flex min-h-9 items-center gap-2 py-1.5 pr-11 pl-4 text-[13px] sm:pl-8 lg:pl-12">
        <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
        <p className="min-w-0">
          <strong className="font-semibold">Launch offer:</strong> up to {maxDiscount()}% off
          Premium and Max.{' '}
          <Link
            href="/pricing"
            className="font-semibold whitespace-nowrap underline underline-offset-2"
          >
            See prices
          </Link>
        </p>
        <button
          type="button"
          onClick={hideOfferBar}
          aria-label="Close the launch offer"
          className="absolute top-1/2 right-2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md opacity-80 hover:opacity-100"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}
