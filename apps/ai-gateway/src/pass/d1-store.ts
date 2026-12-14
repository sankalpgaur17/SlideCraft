import { PURGE } from './memory-store.js';
import { type Period, type Plan, utcDay } from './plans.js';
import type {
  Device,
  ExtendResult,
  LinkKind,
  LinkToken,
  Pass,
  PassStatus,
  PassStore,
  Payment,
  PaymentIssue,
  PaymentStatus,
  Reservation,
  ReserveArgs,
  WindowUsage,
} from './store.js';

/** The part of Cloudflare's D1 binding we use (no workers-types dependency). */
export interface D1Result<T = Record<string, unknown>> {
  results?: T[];
  meta?: { changes?: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}

type Row = Record<string, unknown>;
const str = (v: unknown): string => String(v);
const num = (v: unknown): number => Number(v);
const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

const toPass = (r: Row): Pass => ({
  id: str(r.id),
  email: str(r.email),
  emailKey: str(r.email_key),
  plan: str(r.plan) as Plan,
  period: str(r.period) as Period,
  status: str(r.status) as PassStatus,
  startsAt: num(r.starts_at),
  expiresAt: num(r.expires_at),
  provider: str(r.provider),
  providerRef: str(r.provider_ref),
  createdAt: num(r.created_at),
});
const toPayment = (r: Row): Payment => ({
  providerRef: str(r.provider_ref),
  passId: str(r.pass_id),
  plan: str(r.plan) as Plan,
  period: str(r.period) as Period,
  durationMs: num(r.duration_ms),
  status: str(r.status) as PaymentStatus,
  createdAt: num(r.created_at),
  receiptSentAt: numOrNull(r.receipt_sent_at),
});
const toDevice = (r: Row): Device => ({
  id: str(r.id),
  passId: str(r.pass_id),
  tokenHash: str(r.token_hash),
  label: str(r.label),
  createdAt: num(r.created_at),
  lastSeenAt: num(r.last_seen_at),
  revokedAt: numOrNull(r.revoked_at),
});
const toLink = (r: Row): LinkToken => ({
  tokenHash: str(r.token_hash),
  passId: r.pass_id === null || r.pass_id === undefined ? null : str(r.pass_id),
  kind: str(r.kind) as LinkKind,
  expiresAt: num(r.expires_at),
  usedAt: numOrNull(r.used_at),
  extend: num(r.extend ?? 0) === 1,
});

const changed = (r: D1Result): number => r.meta?.changes ?? 0;

/**
 * The last end of a pass's time grants (`grants.ts`), for use inside `UPDATE passes`: the
 * standing payments replayed in order; null without any. Also in migrations/0003.
 */
export const LAST_END_SQL = `(WITH RECURSIVE o AS (
    SELECT plan, duration_ms AS d, created_at AS c,
      ROW_NUMBER() OVER (ORDER BY created_at, provider_ref) AS n
    FROM payments WHERE pass_id = passes.id AND status = 'paid'),
  r(n, m, x) AS (SELECT 0, 0, 0 UNION ALL
    SELECT o.n,
      MAX(r.m, MAX(o.c, CASE WHEN o.plan = 'max' THEN r.x ELSE r.m END) + o.d),
      CASE WHEN o.plan = 'max' THEN MAX(o.c, r.x) + o.d ELSE r.x END
    FROM r JOIN o ON o.n = r.n + 1)
  SELECT m FROM r WHERE n > 0 ORDER BY n DESC LIMIT 1)`;

/**
 * `PassStore` on Cloudflare D1 (SQLite). Every query is parameterised (never string-built
 * from input). Limits and one-time uses are single conditional statements, so two concurrent
 * requests cannot both pass a check (D1 runs each statement atomically).
 */
export class D1PassStore implements PassStore {
  constructor(private readonly db: D1Database) {}

  private q(sql: string, ...values: unknown[]): D1PreparedStatement {
    return this.db.prepare(sql).bind(...values);
  }

  async activePassesByEmail(emailKey: string, now: number, limit: number): Promise<Pass[]> {
    const r = await this.q(
      `SELECT * FROM passes WHERE email_key = ? AND status = 'active' AND expires_at > ?
       ORDER BY expires_at DESC LIMIT ?`,
      emailKey,
      now,
      limit,
    ).all();
    return (r.results ?? []).map(toPass);
  }
  async passById(id: string): Promise<Pass | null> {
    const r = await this.q('SELECT * FROM passes WHERE id = ?', id).first();
    return r ? toPass(r) : null;
  }
  async setPassStatus(id: string, status: PassStatus): Promise<void> {
    await this.q('UPDATE passes SET status = ? WHERE id = ?', status, id).run();
  }

  /**
   * Recomputes a pass from its standing payments, in SQL (no read-modify-write). The expiry is
   * the last end of the time grants (`grants.ts`), replayed in payment order (created_at,
   * provider_ref) by a recursive query: `m` is the last end of every grant so far, `x` of the
   * Max grants so far; a Premium grant starts after `m`, a Max grant after `x`.
   */
  private recompute(passId: string): D1PreparedStatement {
    const paid = "FROM payments WHERE pass_id = passes.id AND status = 'paid'";
    return this.q(
      `UPDATE passes SET
         expires_at = COALESCE(${LAST_END_SQL}, starts_at),
         plan = COALESCE((SELECT plan ${paid}
           ORDER BY CASE plan WHEN 'max' THEN 2 ELSE 1 END DESC LIMIT 1), plan),
         period = COALESCE((SELECT period ${paid} ORDER BY duration_ms DESC LIMIT 1), period),
         status = CASE WHEN status = 'active' AND NOT EXISTS (SELECT 1 ${paid})
           THEN 'refunded' ELSE status END
       WHERE id = ?`,
      passId,
    );
  }
  /** Gives the checkout's claim its pass, only once this payment is recorded on that pass. */
  private attach(hash: string, passId: string, ref: string, extend: boolean): D1PreparedStatement {
    return this.q(
      `UPDATE link_tokens SET pass_id = ?, extend = ? WHERE token_hash = ? AND kind = 'claim'
       AND pass_id IS NULL
       AND EXISTS (SELECT 1 FROM payments WHERE provider_ref = ? AND pass_id = ?)`,
      passId,
      extend ? 1 : 0,
      hash,
      ref,
      passId,
    );
  }
  private insertPayment(p: Payment, passId: string, guard: string, ...guardValues: unknown[]) {
    return this.q(
      `INSERT INTO payments (provider_ref, pass_id, plan, period, duration_ms, status, created_at,
       receipt_sent_at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${guard}
       ON CONFLICT (provider_ref) DO NOTHING`,
      p.providerRef,
      passId,
      p.plan,
      p.period,
      p.durationMs,
      p.status,
      p.createdAt,
      p.receiptSentAt,
      ...guardValues,
    );
  }

  async createPass(pass: Pass, payment: Payment, claimHash: string | null): Promise<boolean> {
    // one transaction; the UNIQUE provider_ref of passes refuses a second pass for this payment
    const stmts = [
      this.q(
        `INSERT INTO passes (id, email, email_key, plan, period, status, starts_at, expires_at,
         provider, provider_ref, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM payments WHERE provider_ref = ?)
         AND NOT EXISTS (SELECT 1 FROM payment_reversals WHERE provider_ref = ?)
         ON CONFLICT DO NOTHING`,
        pass.id,
        pass.email,
        pass.emailKey,
        pass.plan,
        pass.period,
        pass.status,
        pass.startsAt,
        pass.expiresAt,
        pass.provider,
        pass.providerRef,
        pass.createdAt,
        payment.providerRef,
        payment.providerRef,
      ),
      this.insertPayment(
        payment,
        pass.id,
        'EXISTS (SELECT 1 FROM passes WHERE id = ? AND provider_ref = ?)',
        pass.id,
        payment.providerRef,
      ),
    ];
    if (claimHash) stmts.push(this.attach(claimHash, pass.id, payment.providerRef, false));
    const [made] = await this.db.batch(stmts);
    return changed(made ?? {}) === 1;
  }
  async extendPass(
    passId: string,
    payment: Payment,
    claimHash: string | null,
    now: number,
  ): Promise<ExtendResult> {
    const stmts = [
      this.insertPayment(
        payment,
        passId,
        `NOT EXISTS (SELECT 1 FROM payments WHERE provider_ref = ?)
         AND NOT EXISTS (SELECT 1 FROM payment_reversals WHERE provider_ref = ?)
         AND EXISTS (SELECT 1 FROM passes WHERE id = ? AND status = 'active' AND expires_at > ?)`,
        payment.providerRef,
        payment.providerRef,
        passId,
        now,
      ),
      this.recompute(passId),
    ];
    if (claimHash) stmts.push(this.attach(claimHash, passId, payment.providerRef, true));
    const [pay] = await this.db.batch(stmts);
    if (changed(pay ?? {}) === 1) return 'extended';
    return (await this.paymentByRef(payment.providerRef)) ? 'duplicate' : 'inactive';
  }
  async reversePayment(
    ref: string,
    status: Exclude<PaymentStatus, 'paid'>,
    now: number,
  ): Promise<string | null> {
    // the reversal first, then the payment: a payment written in between is found by the
    // UPDATE below, one written after is refused by the guards of createPass and extendPass
    await this.q(
      `INSERT INTO payment_reversals (provider_ref, kind, created_at) VALUES (?, ?, ?)
       ON CONFLICT (provider_ref) DO NOTHING`,
      ref,
      status,
      now,
    ).run();
    const r = await this.q(
      `UPDATE payments SET status = ? WHERE provider_ref = ? AND status = 'paid'
       RETURNING pass_id`,
      status,
      ref,
    ).first();
    if (!r) return null;
    const passId = str(r.pass_id);
    await this.recompute(passId).run();
    return passId;
  }
  async reversalOf(ref: string): Promise<Exclude<PaymentStatus, 'paid'> | null> {
    const r = await this.q(
      'SELECT kind FROM payment_reversals WHERE provider_ref = ?',
      ref,
    ).first();
    return r ? (str(r.kind) as Exclude<PaymentStatus, 'paid'>) : null;
  }
  async standingPayments(passId: string): Promise<Payment[]> {
    const r = await this.q(
      `SELECT * FROM payments WHERE pass_id = ? AND status = 'paid'
       ORDER BY created_at, provider_ref`,
      passId,
    ).all();
    return (r.results ?? []).map(toPayment);
  }
  async paymentByRef(ref: string): Promise<Payment | null> {
    const r = await this.q('SELECT * FROM payments WHERE provider_ref = ?', ref).first();
    return r ? toPayment(r) : null;
  }
  async markReceipt(ref: string, now: number): Promise<boolean> {
    const r = await this.q(
      'UPDATE payments SET receipt_sent_at = ? WHERE provider_ref = ? AND receipt_sent_at IS NULL',
      now,
      ref,
    ).run();
    return changed(r) === 1;
  }
  async unmarkReceipt(ref: string): Promise<void> {
    await this.q('UPDATE payments SET receipt_sent_at = NULL WHERE provider_ref = ?', ref).run();
  }

  async addDevice(d: Omit<Device, 'revokedAt'>, max: number): Promise<boolean> {
    const r = await this.q(
      `INSERT INTO devices (id, pass_id, token_hash, label, created_at, last_seen_at)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM devices WHERE pass_id = ? AND revoked_at IS NULL) < ?`,
      d.id,
      d.passId,
      d.tokenHash,
      d.label,
      d.createdAt,
      d.lastSeenAt,
      d.passId,
      max,
    ).run();
    return changed(r) === 1;
  }
  async deviceByTokenHash(hash: string): Promise<Device | null> {
    const r = await this.q(
      'SELECT * FROM devices WHERE token_hash = ? AND revoked_at IS NULL',
      hash,
    ).first();
    return r ? toDevice(r) : null;
  }
  async devicesOf(passId: string): Promise<Device[]> {
    const r = await this.q(
      'SELECT * FROM devices WHERE pass_id = ? AND revoked_at IS NULL ORDER BY created_at, id',
      passId,
    ).all();
    return (r.results ?? []).map(toDevice);
  }
  async revokeDevice(passId: string, deviceId: string, now: number): Promise<boolean> {
    const r = await this.q(
      'UPDATE devices SET revoked_at = ? WHERE id = ? AND pass_id = ? AND revoked_at IS NULL',
      now,
      deviceId,
      passId,
    ).run();
    return changed(r) === 1;
  }
  async revokeDevices(passId: string, now: number, exceptId?: string): Promise<number> {
    const r = await this.q(
      'UPDATE devices SET revoked_at = ? WHERE pass_id = ? AND revoked_at IS NULL AND id != ?',
      now,
      passId,
      exceptId ?? '',
    ).run();
    return changed(r);
  }
  async rotateDeviceToken(deviceId: string, oldHash: string, newHash: string): Promise<boolean> {
    const r = await this.q(
      'UPDATE devices SET token_hash = ? WHERE id = ? AND token_hash = ? AND revoked_at IS NULL',
      newHash,
      deviceId,
      oldHash,
    ).run();
    return changed(r) === 1;
  }
  async touchDevice(deviceId: string, now: number): Promise<void> {
    await this.q('UPDATE devices SET last_seen_at = ? WHERE id = ?', now, deviceId).run();
  }

  async putLinkToken(t: LinkToken): Promise<void> {
    await this.q(
      `INSERT INTO link_tokens (token_hash, pass_id, kind, expires_at, used_at, extend)
       VALUES (?, ?, ?, ?, ?, ?)`,
      t.tokenHash,
      t.passId,
      t.kind,
      t.expiresAt,
      t.usedAt,
      t.extend ? 1 : 0,
    ).run();
  }
  async linkToken(hash: string): Promise<LinkToken | null> {
    const r = await this.q('SELECT * FROM link_tokens WHERE token_hash = ?', hash).first();
    return r ? toLink(r) : null;
  }
  async useLinkToken(
    hash: string,
    kinds: readonly LinkKind[],
    now: number,
  ): Promise<LinkToken | null> {
    const marks = kinds.map(() => '?').join(', ');
    const r = await this.q(
      `UPDATE link_tokens SET used_at = ? WHERE token_hash = ? AND kind IN (${marks})
       AND used_at IS NULL AND expires_at > ? AND pass_id IS NOT NULL RETURNING *`,
      now,
      hash,
      ...kinds,
      now,
    ).first();
    return r ? toLink(r) : null;
  }
  async releaseLinkToken(hash: string): Promise<void> {
    await this.q('UPDATE link_tokens SET used_at = NULL WHERE token_hash = ?', hash).run();
  }

  async recordIssue(i: PaymentIssue): Promise<boolean> {
    const r = await this.q(
      `INSERT INTO payment_issues (payment_ref, reason, product_id, currency, amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (payment_ref) DO NOTHING`,
      i.paymentRef,
      i.reason,
      i.productId ?? null,
      i.currency ?? null,
      i.amount ?? null,
      i.createdAt,
    ).run();
    return changed(r) === 1;
  }
  async paymentIssues(limit: number): Promise<PaymentIssue[]> {
    const r = await this.q(
      'SELECT * FROM payment_issues ORDER BY created_at DESC LIMIT ?',
      limit,
    ).all();
    return (r.results ?? []).map((x) => ({
      paymentRef: str(x.payment_ref),
      reason: str(x.reason),
      ...(x.product_id == null ? {} : { productId: str(x.product_id) }),
      ...(x.currency == null ? {} : { currency: str(x.currency) }),
      ...(x.amount == null ? {} : { amount: num(x.amount) }),
      createdAt: num(x.created_at),
    }));
  }

  async markWebhook(id: string, now: number): Promise<boolean> {
    const r = await this.q(
      'INSERT INTO webhook_events (id, received_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING',
      id,
      now,
    ).run();
    return changed(r) === 1;
  }
  async unmarkWebhook(id: string): Promise<void> {
    await this.q('DELETE FROM webhook_events WHERE id = ?', id).run();
  }

  async usage(passId: string, now: number, windowMs: number): Promise<WindowUsage> {
    const r = await this.q(
      'SELECT window_start, runs, tokens FROM usage_windows WHERE pass_id = ? AND window_start > ?',
      passId,
      now - windowMs,
    ).first();
    return r
      ? { runs: num(r.runs), tokens: num(r.tokens), windowStart: num(r.window_start) }
      : { runs: 0, tokens: 0, windowStart: null };
  }
  async reserve(a: ReserveArgs): Promise<Reservation> {
    const w = await this.q(
      'SELECT started_at FROM run_windows WHERE pass_id = ? AND device_id = ? AND task = ?',
      a.passId,
      a.deviceId,
      a.task,
    ).first();
    const newRun = !w || a.now - num(w.started_at) > a.runWindowMs;
    const runs = newRun ? 1 : 0;
    // one conditional upsert: a new window (no row, or the row's window ended) starts at `now`
    // from zero and must fit; a running one only grows within limits
    const ended = 'usage_windows.window_start + ? <= excluded.window_start';
    const r =
      runs <= a.maxRuns && a.tokens <= a.maxTokens
        ? await this.q(
            `INSERT INTO usage_windows (pass_id, window_start, runs, tokens) VALUES (?, ?, ?, ?)
             ON CONFLICT (pass_id) DO UPDATE SET
             runs = CASE WHEN ${ended} THEN excluded.runs ELSE usage_windows.runs + excluded.runs END,
             tokens = CASE WHEN ${ended} THEN excluded.tokens
               ELSE usage_windows.tokens + excluded.tokens END,
             window_start = CASE WHEN ${ended} THEN excluded.window_start
               ELSE usage_windows.window_start END
             WHERE ${ended} OR (usage_windows.runs + excluded.runs <= ?
               AND usage_windows.tokens + excluded.tokens <= ?)
             RETURNING window_start`,
            a.passId,
            a.now,
            runs,
            a.tokens,
            a.windowMs,
            a.windowMs,
            a.windowMs,
            a.windowMs,
            a.maxRuns,
            a.maxTokens,
          ).first()
        : null;
    if (!r) {
      const u = await this.usage(a.passId, a.now, a.windowMs);
      const limit = u.runs + runs > a.maxRuns ? 'runs' : 'tokens';
      return { ok: false, limit, ...u };
    }
    // the run window counts from the run's first request (it does not slide); two concurrent
    // first requests can both count a run, which only overcounts
    if (newRun)
      await this.q(
        `INSERT INTO run_windows (pass_id, device_id, task, started_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (pass_id, device_id, task) DO UPDATE SET started_at = excluded.started_at`,
        a.passId,
        a.deviceId,
        a.task,
        a.now,
      ).run();
    return { ok: true, newRun, windowStart: num(r.window_start) };
  }
  async settle(passId: string, windowStart: number, tokens: number, runs: number): Promise<void> {
    await this.q(
      `UPDATE usage_windows SET tokens = MAX(0, tokens + ?), runs = MAX(0, runs + ?)
       WHERE pass_id = ? AND window_start = ?`,
      tokens,
      runs,
      passId,
      windowStart,
    ).run();
  }

  async addDayTokens(passId: string, day: string, tokens: number): Promise<void> {
    await this.q(
      `INSERT INTO usage (pass_id, day, runs, tokens) VALUES (?, ?, 0, ?)
       ON CONFLICT (pass_id, day) DO UPDATE SET tokens = MAX(0, usage.tokens + excluded.tokens)`,
      passId,
      day,
      tokens,
    ).run();
  }
  async tokensSince(
    passId: string,
    fromDay: string,
  ): Promise<{ tokens: number; firstDay: string | null }> {
    const r = await this.q(
      `SELECT COALESCE(SUM(tokens), 0) AS tokens, MIN(day) AS first_day FROM usage
       WHERE pass_id = ? AND day >= ? AND tokens > 0`,
      passId,
      fromDay,
    ).first();
    return {
      tokens: num(r?.tokens),
      firstDay: typeof r?.first_day === 'string' ? r.first_day : null,
    };
  }

  async hit(key: string, window: number): Promise<number> {
    const r = await this.q(
      `INSERT INTO rate_limits (key, win, count) VALUES (?, ?, 1)
       ON CONFLICT (key, win) DO UPDATE SET count = rate_limits.count + 1 RETURNING count`,
      key,
      window,
    ).first();
    return r ? num(r.count) : 1;
  }
  async hits(key: string, window: number): Promise<number> {
    const r = await this.q(
      'SELECT count FROM rate_limits WHERE key = ? AND win = ?',
      key,
      window,
    ).first();
    return r ? num(r.count) : 0;
  }
  async cacheGet(key: string, now: number): Promise<string | null> {
    const r = await this.q(
      'SELECT value FROM slidey_cache WHERE key = ? AND expires_at > ?',
      key,
      now,
    ).first();
    return r ? String(r.value) : null;
  }
  async cachePut(key: string, value: string, expiresAt: number): Promise<void> {
    await this.q(
      `INSERT INTO slidey_cache (key, value, expires_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at`,
      key,
      value,
      expiresAt,
    ).run();
  }
  async purge(now: number): Promise<void> {
    await this.db.batch([
      this.q('DELETE FROM slidey_cache WHERE expires_at <= ?', now),
      this.q('DELETE FROM rate_limits WHERE win < ?', now - PURGE.rateWindowMs),
      this.q('DELETE FROM run_windows WHERE started_at < ?', now - PURGE.runWindowMs),
      this.q('DELETE FROM webhook_events WHERE received_at < ?', now - PURGE.webhookMs),
      this.q('DELETE FROM usage WHERE day < ?', utcDay(now - PURGE.dayTokensMs)),
      this.q('DELETE FROM link_tokens WHERE expires_at < ?', now - PURGE.linkMs),
    ]);
  }
}
