import Link from 'next/link';
import { maxDiscount, offerActive, PRICING } from '@/lib/pricing';

/** The hero's early-bird tag (a turned ticket that pops in once), linking to the prices. */
export function OfferSticker() {
  if (!offerActive(PRICING, 0)) return null;
  return (
    <Link
      href="/pricing"
      data-pay
      data-testid="offer-sticker"
      className="offer-sticker text-[13px] leading-tight"
    >
      <span>
        <strong className="font-extrabold tracking-[0.08em] uppercase">Early bird</strong>{' '}
        <span className="font-semibold">up to {maxDiscount()}% off</span>
      </span>
    </Link>
  );
}
