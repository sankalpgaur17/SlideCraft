'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { maxDiscount, offerActive, PRICING } from '@/lib/pricing';
import { hideOfferBar } from '@/lib/offer';

/**
 * The early-bird announcement bar at the top of every page (not on the pass pages): solid
 * terracotta with ink text (AA). Closing it hides it for the rest of the browser session (a head
 * script hides it before paint on the next pages, so nothing jumps); on /pricing it always shows
 * and cannot be closed. Every number comes from pricing.json.
 */
export function OfferBar() {
  const path = usePathname() ?? '';
  if (path.startsWith('/pass')) return null;
  if (!offerActive(PRICING, 0)) return null;
  const pricing = path.startsWith('/pricing');
  return (
    <div
      data-testid="offer-bar"
      data-pay
      data-always={pricing ? 'true' : undefined}
      className="offer-bar relative z-30"
      role="region"
      aria-label="Launch offer"
    >
      <div
        className={`flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 py-2 pl-4 text-[13.5px] sm:pl-8 lg:pl-12 ${
          pricing ? 'pr-4' : 'pr-12'
        }`}
      >
        <p className="min-w-0">
          <strong className="font-bold">Early-bird launch:</strong> up to {maxDiscount()}% off
          Premium and Max, price locked in for early members.
        </p>
        {!pricing && (
          <Link href="/pricing" className="offer-bar-button" data-testid="offer-bar-link">
            See prices
          </Link>
        )}
        {!pricing && (
          <button
            type="button"
            onClick={hideOfferBar}
            aria-label="Close the launch offer"
            className="absolute top-1/2 right-2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md hover:bg-black/10"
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
        )}
      </div>
    </div>
  );
}
