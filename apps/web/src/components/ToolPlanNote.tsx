'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PlanChip } from '@/components/PlanChip';
import { effectivePricing, PLAN_LABEL, PRICING } from '@/lib/pricing';
import type { Tier } from '@/lib/pricing';

/**
 * The plan line under a paid tool's H1: its chip, and either "free during the beta" (paywall
 * off) or what the free preview covers. Nothing for free tools.
 */
export function ToolPlanNote({ plan, ai }: { plan: Tier; ai: boolean }) {
  // the build's switch in the HTML; the e2e override (localhost only) after mount
  const [paywall, setPaywall] = useState(PRICING.paywall);
  useEffect(() => setPaywall(effectivePricing().paywall), []);
  if (plan === 'free') return null;
  const needs = `${PLAN_LABEL[plan]}${plan === 'premium' ? ' or Max' : ''}`;
  return (
    <p
      className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted"
      data-testid="tool-plan"
    >
      <PlanChip plan={plan} />
      {paywall === 'off' ? (
        <span>Free to use during the beta.</span>
      ) : (
        <span>
          {ai
            ? `Needs ${needs}.`
            : `Run it and see the report for free; downloading needs ${needs}.`}{' '}
          <Link
            href="/pricing"
            className="font-medium text-brand-text underline-offset-2 hover:underline"
          >
            See prices
          </Link>
        </span>
      )}
    </p>
  );
}
