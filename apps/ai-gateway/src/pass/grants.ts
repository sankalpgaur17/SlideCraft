// Time grants: every paid payment gives its plan for its duration. In payment order, a grant of
// plan P starts when it was bought, or when the latest earlier grant of plan P or higher ends,
// if that is later: the same plan stacks after its own end, Premium bought while Max runs (or
// is scheduled) starts after Max ends, so none of it is lost, and Max bought on a Premium pass
// starts at once with the Premium time running underneath. The plan in force at a moment is
// the highest one granted then; the pass lasts until the last grant ends. A refund or dispute
// takes one payment out, and the grants are worked out again from the payments still standing.
import { type Period, type Plan, PLAN_RANK } from './plans.js';
import type { Payment } from './store.js';

export interface Grant {
  ref: string;
  plan: Plan;
  period: Period;
  startsAt: number;
  endsAt: number;
}

/** Payment order: time made, then payment id (a total order, the same as in SQL). */
const byTime = (a: Payment, b: Payment): number =>
  a.createdAt - b.createdAt ||
  (a.providerRef < b.providerRef ? -1 : a.providerRef > b.providerRef ? 1 : 0);

/** The grants of the paid payments, in payment order. */
export function grantsOf(payments: readonly Payment[]): Grant[] {
  const out: Grant[] = [];
  for (const p of payments.filter((x) => x.status === 'paid').sort(byTime)) {
    const after = out
      .filter((g) => PLAN_RANK[g.plan] >= PLAN_RANK[p.plan])
      .reduce((n, g) => Math.max(n, g.endsAt), 0);
    const startsAt = Math.max(p.createdAt, after);
    out.push({
      ref: p.providerRef,
      plan: p.plan,
      period: p.period,
      startsAt,
      endsAt: startsAt + p.durationMs,
    });
  }
  return out;
}

/** The highest plan granted at `t` (with that grant's period), or null. */
export function planAt(grants: readonly Grant[], t: number): { plan: Plan; period: Period } | null {
  let best: Grant | null = null;
  for (const g of grants)
    if (g.startsAt <= t && t < g.endsAt && (!best || PLAN_RANK[g.plan] > PLAN_RANK[best.plan]))
      best = g;
  return best ? { plan: best.plan, period: best.period } : null;
}

/** When the pass ends: the last grant's end (`fallback` without grants). */
export const lastEnd = (grants: readonly Grant[], fallback: number): number =>
  grants.reduce((n, g) => Math.max(n, g.endsAt), fallback);

/**
 * The plans from `now` on, as "plan until": for example Max until the day pass ends, then
 * Premium until the year ends. Consecutive stretches of one plan are joined.
 */
export function scheduleFrom(
  grants: readonly Grant[],
  now: number,
): { plan: Plan; until: number }[] {
  const points = [...new Set(grants.flatMap((g) => [g.startsAt, g.endsAt]))]
    .filter((t) => t > now)
    .sort((a, b) => a - b);
  const out: { plan: Plan; until: number }[] = [];
  let from = now;
  for (const t of points) {
    const p = planAt(grants, from);
    if (p) {
      const last = out.at(-1);
      if (last && last.plan === p.plan && last.until === from) last.until = t;
      else out.push({ plan: p.plan, until: t });
    }
    from = t;
  }
  return out;
}
