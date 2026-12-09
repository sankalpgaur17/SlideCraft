import { PURGE } from './memory-store.js';
import type { Period, Plan } from './plans.js';
import type {
  Device,
  LinkKind,
  LinkToken,
  Pass,
  PassChange,
  PassStatus,
  PassStore,
  Payment,
  PaymentStatus,
  Reservation,
  ReserveArgs,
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
});

const changed = (r: D1Result): number => r.meta?.changes ?? 0;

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

  async activePassByEmail(emailKey: string, now: number): Promise<Pass | null> {
    const r = await this.q(
      `SELECT * FROM passes WHERE email_key = ? AND status = 'active' AND expires_at > ?
       ORDER BY expires_at DESC LIMIT 1`,
      emailKey,
      now,
    ).first();
    return r ? toPass(r) : null;
  }
  async passById(id: string): Promise<Pass | null> {
    const r = await this.q('SELECT * FROM passes WHERE id = ?', id).first();
    return r ? toPass(r) : null;
  }
  async insertPass(p: Pass): Promise<void> {
    await this.q(
      `INSERT INTO passes (id, email, email_key, plan, period, status, starts_at, expires_at,
       provider, provider_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id,
      p.email,
      p.emailKey,
      p.plan,
      p.period,
      p.status,
      p.startsAt,
      p.expiresAt,
      p.provider,
      p.providerRef,
      p.createdAt,
    ).run();
  }
  async updatePass(
    id: string,
    patch: Partial<Pick<Pass, 'plan' | 'period' | 'expiresAt' | 'status'>>,
  ): Promise<void> {
    // fixed column names only; values are bound
    await this.q(
      `UPDATE passes SET plan = COALESCE(?, plan), period = COALESCE(?, period),
       expires_at = COALESCE(?, expires_at), status = COALESCE(?, status) WHERE id = ?`,
      patch.plan ?? null,
      patch.period ?? null,
      patch.expiresAt ?? null,
      patch.status ?? null,
      id,
    ).run();
  }

  async recordPayment(p: Payment, change: PassChange): Promise<boolean> {
    // one transaction: the pass is written only while the payment is new, then the payment
    const fresh = 'NOT EXISTS (SELECT 1 FROM payments WHERE provider_ref = ?)';
    const passStmt =
      'insert' in change
        ? this.q(
            `INSERT INTO passes (id, email, email_key, plan, period, status, starts_at, expires_at,
             provider, provider_ref, created_at)
             SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${fresh}`,
            change.insert.id,
            change.insert.email,
            change.insert.emailKey,
            change.insert.plan,
            change.insert.period,
            change.insert.status,
            change.insert.startsAt,
            change.insert.expiresAt,
            change.insert.provider,
            change.insert.providerRef,
            change.insert.createdAt,
            p.providerRef,
          )
        : this.q(
            `UPDATE passes SET plan = ?, period = ?, expires_at = ? WHERE id = ? AND ${fresh}`,
            change.update.plan,
            change.update.period,
            change.update.expiresAt,
            change.update.id,
            p.providerRef,
          );
    const [, pay] = await this.db.batch([
      passStmt,
      this.q(
        `INSERT INTO payments (provider_ref, pass_id, plan, period, duration_ms, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (provider_ref) DO NOTHING`,
        p.providerRef,
        p.passId,
        p.plan,
        p.period,
        p.durationMs,
        p.status,
        p.createdAt,
      ),
    ]);
    return changed(pay ?? {}) === 1;
  }
  async paymentByRef(ref: string): Promise<Payment | null> {
    const r = await this.q('SELECT * FROM payments WHERE provider_ref = ?', ref).first();
    return r ? toPayment(r) : null;
  }
  async setPaymentStatus(ref: string, status: PaymentStatus): Promise<void> {
    await this.q('UPDATE payments SET status = ? WHERE provider_ref = ?', status, ref).run();
  }
  async paymentsOf(passId: string): Promise<Payment[]> {
    const r = await this.q(
      'SELECT * FROM payments WHERE pass_id = ? ORDER BY created_at',
      passId,
    ).all();
    return (r.results ?? []).map(toPayment);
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
      `INSERT INTO link_tokens (token_hash, pass_id, kind, expires_at, used_at)
       VALUES (?, ?, ?, ?, ?)`,
      t.tokenHash,
      t.passId,
      t.kind,
      t.expiresAt,
      t.usedAt,
    ).run();
  }
  async attachClaim(hash: string, passId: string): Promise<boolean> {
    const r = await this.q(
      `UPDATE link_tokens SET pass_id = ? WHERE token_hash = ? AND kind = 'claim'
       AND pass_id IS NULL`,
      passId,
      hash,
    ).run();
    return changed(r) === 1;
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

  async usage(passId: string, day: string): Promise<{ runs: number; tokens: number }> {
    const r = await this.q(
      'SELECT runs, tokens FROM usage WHERE pass_id = ? AND day = ?',
      passId,
      day,
    ).first();
    return r ? { runs: num(r.runs), tokens: num(r.tokens) } : { runs: 0, tokens: 0 };
  }
  async reserve(a: ReserveArgs): Promise<Reservation> {
    const w = await this.q(
      'SELECT last_at FROM run_windows WHERE pass_id = ? AND device_id = ? AND task = ?',
      a.passId,
      a.deviceId,
      a.task,
    ).first();
    const newRun = !w || a.now - num(w.last_at) > a.runWindowMs;
    const runs = newRun ? 1 : 0;
    // one conditional upsert: a fresh row must fit, an existing one only grows within limits
    const r =
      runs <= a.maxRuns && a.tokens <= a.maxTokens
        ? await this.q(
            `INSERT INTO usage (pass_id, day, runs, tokens) VALUES (?, ?, ?, ?)
             ON CONFLICT (pass_id, day) DO UPDATE SET runs = usage.runs + excluded.runs,
             tokens = usage.tokens + excluded.tokens
             WHERE usage.runs + excluded.runs <= ? AND usage.tokens + excluded.tokens <= ?
             RETURNING runs`,
            a.passId,
            a.day,
            runs,
            a.tokens,
            a.maxRuns,
            a.maxTokens,
          ).first()
        : null;
    if (!r) {
      const u = await this.usage(a.passId, a.day);
      const limit = u.runs + runs > a.maxRuns ? 'runs' : 'tokens';
      return { ok: false, limit, ...u };
    }
    await this.q(
      `INSERT INTO run_windows (pass_id, device_id, task, last_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (pass_id, device_id, task) DO UPDATE SET last_at = excluded.last_at`,
      a.passId,
      a.deviceId,
      a.task,
      a.now,
    ).run();
    return { ok: true, newRun };
  }
  async settle(passId: string, day: string, tokens: number, runs: number): Promise<void> {
    await this.q(
      `UPDATE usage SET tokens = MAX(0, tokens + ?), runs = MAX(0, runs + ?)
       WHERE pass_id = ? AND day = ?`,
      tokens,
      runs,
      passId,
      day,
    ).run();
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
  async purge(now: number): Promise<void> {
    await this.db.batch([
      this.q('DELETE FROM rate_limits WHERE win < ?', now - PURGE.rateWindowMs),
      this.q('DELETE FROM run_windows WHERE last_at < ?', now - PURGE.runWindowMs),
      this.q('DELETE FROM webhook_events WHERE received_at < ?', now - PURGE.webhookMs),
      this.q('DELETE FROM link_tokens WHERE expires_at < ?', now - PURGE.linkMs),
    ]);
  }
}
