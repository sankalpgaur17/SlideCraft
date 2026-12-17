import type { AiSpend, Usage } from '@slidecraft/tools/ai';
import {
  DEFAULT_PAID_DAILY_CAP_USD,
  DEFAULT_PAID_MONTHLY_CAP_USD,
  type Env,
  HAIKU_PRICE_PER_MTOK,
  usdVar,
} from './config.js';
import type { D1Database } from './pass/d1-store.js';
import { utcDay } from './pass/plans.js';
import { isPaidProvider } from './providers.js';

// The paid spend fuse: what the paid model (Haiku) cost, summed for all requests per UTC day
// and UTC month. Over either cap the paid step is left out: requests that may use the free
// models are answered by them, the others get the usual "AI unavailable" answer. The credit
// limit on the OpenRouter key stays the last defence (requests in flight can overshoot a little).

/** Amounts are kept in millionths of a US dollar (whole numbers in D1). */
const MICRO = 1_000_000;

/** What one billed call cost in US dollars: the vendor's own figure, else Haiku's price. */
export function costUsd(provider: string, usage: Usage): number {
  if (!isPaidProvider(provider)) return 0;
  if (usage.costUsd !== undefined && Number.isFinite(usage.costUsd) && usage.costUsd >= 0)
    return usage.costUsd;
  const tokens = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  return (
    (tokens(usage.inputTokens) * HAIKU_PRICE_PER_MTOK.input +
      tokens(usage.outputTokens) * HAIKU_PRICE_PER_MTOK.output) /
    MICRO
  );
}

/** The paid cost of every billed call of one request. */
export const paidCostOf = (spend: readonly AiSpend[]): number =>
  spend.reduce((sum, s) => sum + costUsd(s.provider, s.usage), 0);

/** Paid spend so far (US dollars): this UTC day and this UTC month. */
export interface SpendTotals {
  day: number;
  month: number;
}

export interface SpendStore {
  totals(day: string, monthStart: string): Promise<SpendTotals>;
  add(day: string, usd: number): Promise<void>;
}

/** The fuse in D1 (migration 0006): one row per UTC day. */
export class D1SpendStore implements SpendStore {
  constructor(private readonly db: D1Database) {}

  async totals(day: string, monthStart: string): Promise<SpendTotals> {
    const r = await this.db
      .prepare(
        'SELECT COALESCE(SUM(CASE WHEN day = ? THEN micro_usd ELSE 0 END), 0) AS d, COALESCE(SUM(micro_usd), 0) AS m FROM paid_spend WHERE day >= ?',
      )
      .bind(day, monthStart)
      .first<{ d: number; m: number }>();
    return { day: Number(r?.d ?? 0) / MICRO, month: Number(r?.m ?? 0) / MICRO };
  }

  async add(day: string, usd: number): Promise<void> {
    const micro = Math.ceil(usd * MICRO);
    if (micro <= 0) return;
    await this.db
      .prepare(
        'INSERT INTO paid_spend (day, micro_usd) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET micro_usd = micro_usd + excluded.micro_usd',
      )
      .bind(day, micro)
      .run();
  }
}

/** The fuse without D1 (dev mode without a database, tests): per isolate only. */
export class MemorySpendStore implements SpendStore {
  private readonly days = new Map<string, number>();

  totals(day: string, monthStart: string): Promise<SpendTotals> {
    let month = 0;
    for (const [d, micro] of this.days) if (d >= monthStart) month += micro;
    return Promise.resolve({ day: (this.days.get(day) ?? 0) / MICRO, month: month / MICRO });
  }

  add(day: string, usd: number): Promise<void> {
    const micro = Math.ceil(usd * MICRO);
    if (micro > 0) this.days.set(day, (this.days.get(day) ?? 0) + micro);
    return Promise.resolve();
  }
}

/** The caps of this environment (US dollars). */
export const paidCaps = (env: Env): { daily: number; monthly: number } => ({
  daily: usdVar(env.PAID_DAILY_CAP_USD, DEFAULT_PAID_DAILY_CAP_USD),
  monthly: usdVar(env.PAID_MONTHLY_CAP_USD, DEFAULT_PAID_MONTHLY_CAP_USD),
});

/** The paid spend fuse of one environment. */
export class SpendFuse {
  constructor(
    private readonly store: SpendStore,
    private readonly env: Env,
    private readonly now: () => number,
  ) {}

  private keys(): { day: string; monthStart: string } {
    const day = utcDay(this.now());
    return { day, monthStart: `${day.slice(0, 7)}-01` };
  }

  /** Whether today's or this month's paid spend reached its cap. A failed read counts as reached. */
  async reached(): Promise<boolean> {
    const { day, monthStart } = this.keys();
    const caps = paidCaps(this.env);
    try {
      const t = await this.store.totals(day, monthStart);
      return t.day >= caps.daily || t.month >= caps.monthly;
    } catch {
      return true;
    }
  }

  /** Adds what one request's paid calls cost. */
  async record(spend: readonly AiSpend[]): Promise<void> {
    const usd = paidCostOf(spend);
    if (usd > 0) await this.store.add(this.keys().day, usd);
  }
}
