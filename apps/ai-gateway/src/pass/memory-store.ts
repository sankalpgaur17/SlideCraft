import { grantsOf, lastEnd } from './grants.js';
import { PLAN_RANK, utcDay } from './plans.js';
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

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Purge ages, shared with the D1 store (daily failure counters need two days). */
export const PURGE = {
  rateWindowMs: 2 * DAY,
  runWindowMs: DAY,
  webhookMs: 7 * DAY,
  linkMs: 7 * DAY,
  /** Day token counts older than the 30 day cap looks back. */
  dayTokensMs: 31 * DAY,
} as const;

/** In-memory `PassStore` for tests (single-threaded, so every method is atomic). */
export class MemoryPassStore implements PassStore {
  readonly passes = new Map<string, Pass>();
  readonly payments = new Map<string, Payment>();
  readonly devices = new Map<string, Device>();
  readonly links = new Map<string, LinkToken>();
  readonly webhooks = new Map<string, number>();
  /** Tokens per `pass|UTC day` (the 30 day cap). */
  readonly dayTokens = new Map<string, number>();
  readonly usageRows = new Map<string, { windowStart: number; runs: number; tokens: number }>();
  readonly runWindows = new Map<string, number>();
  readonly rates = new Map<string, number>();
  readonly slideyCache = new Map<string, { value: string; expiresAt: number }>();
  readonly issues = new Map<string, PaymentIssue>();
  readonly reversals = new Map<string, Exclude<PaymentStatus, 'paid'>>();

  activePassesByEmail(emailKey: string, now: number, limit: number): Promise<Pass[]> {
    return Promise.resolve(
      [...this.passes.values()]
        .filter((p) => p.emailKey === emailKey && p.status === 'active' && p.expiresAt > now)
        .sort((a, b) => b.expiresAt - a.expiresAt)
        .slice(0, limit)
        .map((p) => ({ ...p })),
    );
  }
  passById(id: string): Promise<Pass | null> {
    const p = this.passes.get(id);
    return Promise.resolve(p ? { ...p } : null);
  }
  setPassStatus(id: string, status: PassStatus): Promise<void> {
    const p = this.passes.get(id);
    if (p) p.status = status;
    return Promise.resolve();
  }

  private attach(hash: string | null, passId: string, extend: boolean): void {
    const t = hash ? this.links.get(hash) : undefined;
    if (t && t.kind === 'claim' && t.passId === null) {
      t.passId = passId;
      t.extend = extend;
    }
  }
  /** Same rules as the SQL in the D1 store. */
  private recompute(passId: string): void {
    const p = this.passes.get(passId);
    if (!p) return;
    const paid = [...this.payments.values()].filter(
      (x) => x.passId === passId && x.status === 'paid',
    );
    p.expiresAt = lastEnd(grantsOf(paid), p.startsAt);
    if (paid.length) {
      p.plan = paid.reduce(
        (a, x) => (PLAN_RANK[x.plan] > PLAN_RANK[a] ? x.plan : a),
        paid[0]!.plan,
      );
      p.period = [...paid].sort((a, b) => b.durationMs - a.durationMs)[0]!.period;
    } else if (p.status === 'active') p.status = 'refunded';
  }

  createPass(pass: Pass, payment: Payment, claimHash: string | null): Promise<boolean> {
    if (
      this.payments.has(payment.providerRef) ||
      this.passes.has(pass.id) ||
      this.reversals.has(payment.providerRef)
    )
      return Promise.resolve(false);
    this.passes.set(pass.id, { ...pass });
    this.payments.set(payment.providerRef, { ...payment, passId: pass.id });
    this.attach(claimHash, pass.id, false);
    return Promise.resolve(true);
  }
  extendPass(
    passId: string,
    payment: Payment,
    claimHash: string | null,
    now: number,
  ): Promise<ExtendResult> {
    if (this.payments.has(payment.providerRef)) return Promise.resolve('duplicate');
    const p = this.passes.get(passId);
    if (
      !p ||
      p.status !== 'active' ||
      p.expiresAt <= now ||
      this.reversals.has(payment.providerRef)
    )
      return Promise.resolve('inactive');
    this.payments.set(payment.providerRef, { ...payment, passId });
    this.recompute(passId);
    this.attach(claimHash, passId, true);
    return Promise.resolve('extended');
  }
  reversePayment(
    ref: string,
    status: Exclude<PaymentStatus, 'paid'>,
    now: number,
  ): Promise<string | null> {
    if (!this.reversals.has(ref)) this.reversals.set(ref, status);
    void now; // the D1 store keeps the time
    const pay = this.payments.get(ref);
    if (!pay || pay.status !== 'paid') return Promise.resolve(null);
    pay.status = status;
    this.recompute(pay.passId);
    return Promise.resolve(pay.passId);
  }
  reversalOf(ref: string): Promise<Exclude<PaymentStatus, 'paid'> | null> {
    return Promise.resolve(this.reversals.get(ref) ?? null);
  }
  standingPayments(passId: string): Promise<Payment[]> {
    return Promise.resolve(
      [...this.payments.values()]
        .filter((x) => x.passId === passId && x.status === 'paid')
        .sort((a, b) => a.createdAt - b.createdAt || (a.providerRef < b.providerRef ? -1 : 1))
        .map((x) => ({ ...x })),
    );
  }
  paymentByRef(ref: string): Promise<Payment | null> {
    const p = this.payments.get(ref);
    return Promise.resolve(p ? { ...p } : null);
  }
  markReceipt(ref: string, now: number): Promise<boolean> {
    const p = this.payments.get(ref);
    if (!p || p.receiptSentAt !== null) return Promise.resolve(false);
    p.receiptSentAt = now;
    return Promise.resolve(true);
  }
  unmarkReceipt(ref: string): Promise<void> {
    const p = this.payments.get(ref);
    if (p) p.receiptSentAt = null;
    return Promise.resolve();
  }

  private active(passId: string): Device[] {
    return [...this.devices.values()]
      .filter((d) => d.passId === passId && d.revokedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }
  addDevice(device: Omit<Device, 'revokedAt'>, max: number): Promise<boolean> {
    if (this.active(device.passId).length >= max) return Promise.resolve(false);
    if ([...this.devices.values()].some((d) => d.tokenHash === device.tokenHash))
      return Promise.reject(new Error('UNIQUE constraint failed: devices.token_hash'));
    this.devices.set(device.id, { ...device, revokedAt: null });
    return Promise.resolve(true);
  }
  deviceByTokenHash(hash: string): Promise<Device | null> {
    const d = [...this.devices.values()].find((x) => x.tokenHash === hash && x.revokedAt === null);
    return Promise.resolve(d ? { ...d } : null);
  }
  devicesOf(passId: string): Promise<Device[]> {
    return Promise.resolve(this.active(passId).map((d) => ({ ...d })));
  }
  revokeDevice(passId: string, deviceId: string, now: number): Promise<boolean> {
    const d = this.devices.get(deviceId);
    if (!d || d.passId !== passId || d.revokedAt !== null) return Promise.resolve(false);
    d.revokedAt = now;
    return Promise.resolve(true);
  }
  revokeDevices(passId: string, now: number, exceptId?: string): Promise<number> {
    let n = 0;
    for (const d of this.active(passId))
      if (d.id !== exceptId) {
        this.devices.get(d.id)!.revokedAt = now;
        n++;
      }
    return Promise.resolve(n);
  }
  rotateDeviceToken(deviceId: string, oldHash: string, newHash: string): Promise<boolean> {
    const d = this.devices.get(deviceId);
    if (!d || d.revokedAt !== null || d.tokenHash !== oldHash) return Promise.resolve(false);
    d.tokenHash = newHash;
    return Promise.resolve(true);
  }
  touchDevice(deviceId: string, now: number): Promise<void> {
    const d = this.devices.get(deviceId);
    if (d) d.lastSeenAt = now;
    return Promise.resolve();
  }

  putLinkToken(token: LinkToken): Promise<void> {
    this.links.set(token.tokenHash, { ...token });
    return Promise.resolve();
  }
  linkToken(hash: string): Promise<LinkToken | null> {
    const t = this.links.get(hash);
    return Promise.resolve(t ? { ...t } : null);
  }
  useLinkToken(hash: string, kinds: readonly LinkKind[], now: number): Promise<LinkToken | null> {
    const t = this.links.get(hash);
    if (!t || !kinds.includes(t.kind) || t.usedAt !== null || t.expiresAt <= now || !t.passId)
      return Promise.resolve(null);
    t.usedAt = now;
    return Promise.resolve({ ...t });
  }
  releaseLinkToken(hash: string): Promise<void> {
    const t = this.links.get(hash);
    if (t) t.usedAt = null;
    return Promise.resolve();
  }

  recordIssue(issue: PaymentIssue): Promise<boolean> {
    if (this.issues.has(issue.paymentRef)) return Promise.resolve(false);
    this.issues.set(issue.paymentRef, { ...issue });
    return Promise.resolve(true);
  }
  paymentIssues(limit: number): Promise<PaymentIssue[]> {
    return Promise.resolve(
      [...this.issues.values()]
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, limit)
        .map((x) => ({ ...x })),
    );
  }

  markWebhook(id: string, now: number): Promise<boolean> {
    if (this.webhooks.has(id)) return Promise.resolve(false);
    this.webhooks.set(id, now);
    return Promise.resolve(true);
  }
  unmarkWebhook(id: string): Promise<void> {
    this.webhooks.delete(id);
    return Promise.resolve();
  }

  usage(passId: string, now: number, windowMs: number): Promise<WindowUsage> {
    const u = this.usageRows.get(passId);
    return Promise.resolve(
      u && now < u.windowStart + windowMs ? { ...u } : { runs: 0, tokens: 0, windowStart: null },
    );
  }
  reserve(a: ReserveArgs): Promise<Reservation> {
    const wkey = `${a.passId}|${a.deviceId}|${a.task}`;
    const started = this.runWindows.get(wkey);
    const newRun = started === undefined || a.now - started > a.runWindowMs;
    const row = this.usageRows.get(a.passId);
    const live = row && a.now < row.windowStart + a.windowMs ? row : null;
    const u = live ?? { runs: 0, tokens: 0, windowStart: a.now };
    const runs = u.runs + (newRun ? 1 : 0);
    const tokens = u.tokens + a.tokens;
    const used = { runs: u.runs, tokens: u.tokens, windowStart: live ? live.windowStart : null };
    if (runs > a.maxRuns) return Promise.resolve({ ok: false, limit: 'runs', ...used });
    if (tokens > a.maxTokens) return Promise.resolve({ ok: false, limit: 'tokens', ...used });
    this.usageRows.set(a.passId, { windowStart: u.windowStart, runs, tokens });
    // the run window counts from the run's first request, it does not slide
    if (newRun) this.runWindows.set(wkey, a.now);
    return Promise.resolve({ ok: true, newRun, windowStart: u.windowStart });
  }
  settle(passId: string, windowStart: number, tokens: number, runs: number): Promise<void> {
    const u = this.usageRows.get(passId);
    if (u && u.windowStart === windowStart) {
      u.tokens = Math.max(0, u.tokens + tokens);
      u.runs = Math.max(0, u.runs + runs);
    }
    return Promise.resolve();
  }

  addDayTokens(passId: string, day: string, tokens: number): Promise<void> {
    const k = `${passId}|${day}`;
    this.dayTokens.set(k, Math.max(0, (this.dayTokens.get(k) ?? 0) + tokens));
    return Promise.resolve();
  }
  tokensSince(
    passId: string,
    fromDay: string,
  ): Promise<{ tokens: number; firstDay: string | null }> {
    let tokens = 0;
    let firstDay: string | null = null;
    for (const [k, n] of this.dayTokens) {
      const [id, day] = k.split('|') as [string, string];
      if (id !== passId || day < fromDay || n <= 0) continue;
      tokens += n;
      if (firstDay === null || day < firstDay) firstDay = day;
    }
    return Promise.resolve({ tokens, firstDay });
  }

  hit(key: string, window: number): Promise<number> {
    const k = `${key}|${window}`;
    const n = (this.rates.get(k) ?? 0) + 1;
    this.rates.set(k, n);
    return Promise.resolve(n);
  }
  hits(key: string, window: number): Promise<number> {
    return Promise.resolve(this.rates.get(`${key}|${window}`) ?? 0);
  }
  cacheGet(key: string, now: number): Promise<string | null> {
    const e = this.slideyCache.get(key);
    return Promise.resolve(e && e.expiresAt > now ? e.value : null);
  }
  cachePut(key: string, value: string, expiresAt: number): Promise<void> {
    this.slideyCache.set(key, { value, expiresAt });
    return Promise.resolve();
  }
  purge(now: number): Promise<void> {
    for (const [k, e] of this.slideyCache) if (e.expiresAt <= now) this.slideyCache.delete(k);
    for (const k of this.rates.keys()) {
      const w = Number(k.slice(k.lastIndexOf('|') + 1));
      if (w < now - PURGE.rateWindowMs) this.rates.delete(k);
    }
    for (const [k, at] of this.runWindows)
      if (at < now - PURGE.runWindowMs) this.runWindows.delete(k);
    for (const [k, at] of this.webhooks) if (at < now - PURGE.webhookMs) this.webhooks.delete(k);
    for (const [k, t] of this.links) if (t.expiresAt < now - PURGE.linkMs) this.links.delete(k);
    const oldDay = utcDay(now - PURGE.dayTokensMs);
    for (const k of this.dayTokens.keys())
      if (k.slice(k.indexOf('|') + 1) < oldDay) this.dayTokens.delete(k);
    return Promise.resolve();
  }
}
