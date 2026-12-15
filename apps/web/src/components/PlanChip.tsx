import { PLAN_LABEL } from '@/lib/pricing';
import type { Tier } from '@/lib/pricing';

/** Small "Premium" / "Max" marker on paid tools (nothing for free tools): text, no fill. */
export function PlanChip({ plan, className = '' }: { plan: Tier; className?: string }) {
  if (plan === 'free') return null;
  return (
    <span
      data-testid="plan-chip"
      data-plan={plan}
      title={`Part of ${PLAN_LABEL[plan]}`}
      className={`inline-flex shrink-0 items-center rounded-full border px-1.5 text-[10.5px] leading-4 font-semibold tracking-[0.06em] uppercase ${
        plan === 'max' ? 'border-accent/70 text-brand-text' : 'border-line-strong text-muted'
      } ${className}`}
    >
      {PLAN_LABEL[plan]}
    </span>
  );
}
