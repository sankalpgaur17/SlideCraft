import { PLAN_LABEL } from '@/lib/pricing';
import type { Tier } from '@/lib/pricing';

/** Small "Premium" / "Max" chip on paid tools (nothing for free tools). */
export function PlanChip({ plan, className = '' }: { plan: Tier; className?: string }) {
  if (plan === 'free') return null;
  return (
    <span
      data-testid="plan-chip"
      data-plan={plan}
      title={`Part of ${PLAN_LABEL[plan]}`}
      className={`inline-flex shrink-0 items-center rounded px-1.5 py-px text-[11px] leading-4 font-semibold ${
        plan === 'max'
          ? 'bg-linear-to-r from-brand to-fuchsia-600 text-on-brand dark:to-fuchsia-400'
          : 'bg-brand-soft text-brand-text'
      } ${className}`}
    >
      {PLAN_LABEL[plan]}
    </span>
  );
}
