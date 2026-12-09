import type {
  Device,
  LinkKind,
  LinkToken,
  Pass,
  PassChange,
  PassStore,
  Payment,
  PaymentStatus,
  Reservation,
  ReserveArgs,
} from './store.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Purge ages, shared with the D1 store. */
export const PURGE = {
  rateWindowMs: 2 * HOUR,
  runWindowMs: DAY,
  webhookMs: 7 * DAY,
  linkMs: 7 * DAY,
} as const;

/** In-memory `PassStore` for tests (single-threaded, so every method is atomic). */
export class MemoryPassStore implements PassStore {
  readonly passes = new Map<string, Pass>();
  readonly payments = new Map<string, Payment>();
  readonly devices = new Map<string, Device>();
  readonly links = new Map<string, LinkToken>();
  readonly webhooks = new Map<string, number>();
  readonly usageRows = new Map<string, { runs: number; tokens: number }>();
  readonly runWindows = new Map<string, number>();
  readonly rates = new Map<string, number>();

  activePassByEmail(emailKey: string, now: number): Promise<Pass | null> {
    const list = [...this.passes.values()]
      .filter((p) => p.emailKey === emailKey && p.status === 'active' && p.expiresAt > now)
      .sort((a, b) => b.expiresAt - a.expiresAt);
    return Promise.resolve(list[0] ? { ...list[0] } : null);
  }
  passById(id: string): Promise<Pass | null> {
    const p = this.passes.get(id);
    return Promise.resolve(p ? { ...p } : null);
  }
  insertPass(pass: Pass): Promise<void> {
    if (
      this.passes.has(pass.id) ||
      [...this.passes.values()].some((p) => p.providerRef === pass.providerRef)
    )
      return Promise.reject(new Error('UNIQUE constraint failed: passes'));
    this.passes.set(pass.id, { ...pass });
    return Promise.resolve();
  }
  updatePass(
    id: string,
    patch: Partial<Pick<Pass, 'plan' | 'period' | 'expiresAt' | 'status'>>,
  ): Promise<void> {
    const p = this.passes.get(id);
    if (p) Object.assign(p, patch);
    return Promise.resolve();
  }

  async recordPayment(payment: Payment, change: PassChange): Promise<boolean> {
    if (this.payments.has(payment.providerRef)) return false;
    if ('insert' in change) await this.insertPass(change.insert);
    else await this.updatePass(change.update.id, change.update);
    this.payments.set(payment.providerRef, { ...payment });
    return true;
  }
  paymentByRef(ref: string): Promise<Payment | null> {
    const p = this.payments.get(ref);
    return Promise.resolve(p ? { ...p } : null);
  }
  setPaymentStatus(ref: string, status: PaymentStatus): Promise<void> {
    const p = this.payments.get(ref);
    if (p) p.status = status;
    return Promise.resolve();
  }
  paymentsOf(passId: string): Promise<Payment[]> {
    return Promise.resolve(
      [...this.payments.values()]
        .filter((p) => p.passId === passId)
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((p) => ({ ...p })),
    );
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
  attachClaim(hash: string, passId: string): Promise<boolean> {
    const t = this.links.get(hash);
    if (!t || t.kind !== 'claim' || t.passId !== null) return Promise.resolve(false);
    t.passId = passId;
    return Promise.resolve(true);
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

  markWebhook(id: string, now: number): Promise<boolean> {
    if (this.webhooks.has(id)) return Promise.resolve(false);
    this.webhooks.set(id, now);
    return Promise.resolve(true);
  }
  unmarkWebhook(id: string): Promise<void> {
    this.webhooks.delete(id);
    return Promise.resolve();
  }

  usage(passId: string, day: string): Promise<{ runs: number; tokens: number }> {
    const u = this.usageRows.get(`${passId}|${day}`);
    return Promise.resolve(u ? { ...u } : { runs: 0, tokens: 0 });
  }
  reserve(a: ReserveArgs): Promise<Reservation> {
    const wkey = `${a.passId}|${a.deviceId}|${a.task}`;
    const last = this.runWindows.get(wkey);
    const newRun = last === undefined || a.now - last > a.runWindowMs;
    const key = `${a.passId}|${a.day}`;
    const u = this.usageRows.get(key) ?? { runs: 0, tokens: 0 };
    const runs = u.runs + (newRun ? 1 : 0);
    const tokens = u.tokens + a.tokens;
    if (runs > a.maxRuns) return Promise.resolve({ ok: false, limit: 'runs', ...u });
    if (tokens > a.maxTokens) return Promise.resolve({ ok: false, limit: 'tokens', ...u });
    this.usageRows.set(key, { runs, tokens });
    this.runWindows.set(wkey, a.now);
    return Promise.resolve({ ok: true, newRun });
  }
  settle(passId: string, day: string, tokens: number, runs: number): Promise<void> {
    const u = this.usageRows.get(`${passId}|${day}`);
    if (u) {
      u.tokens = Math.max(0, u.tokens + tokens);
      u.runs = Math.max(0, u.runs + runs);
    }
    return Promise.resolve();
  }

  hit(key: string, window: number): Promise<number> {
    const k = `${key}|${window}`;
    const n = (this.rates.get(k) ?? 0) + 1;
    this.rates.set(k, n);
    return Promise.resolve(n);
  }
  purge(now: number): Promise<void> {
    for (const k of this.rates.keys()) {
      const w = Number(k.slice(k.lastIndexOf('|') + 1));
      if (w < now - PURGE.rateWindowMs) this.rates.delete(k);
    }
    for (const [k, at] of this.runWindows)
      if (at < now - PURGE.runWindowMs) this.runWindows.delete(k);
    for (const [k, at] of this.webhooks) if (at < now - PURGE.webhookMs) this.webhooks.delete(k);
    for (const [k, t] of this.links) if (t.expiresAt < now - PURGE.linkMs) this.links.delete(k);
    return Promise.resolve();
  }
}
