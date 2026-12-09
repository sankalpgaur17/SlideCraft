import type { AiRequest, Usage } from '@slidecraft/tools/ai';
import { linksMail, type Mailer, receiptMail } from '../mail/mailer.js';
import type { PaymentEvent, PaymentProvider } from '../payments/provider.js';
import { emailKey, hmacHex, randomId, randomToken, sha256Hex, TOKEN_RE } from './crypto.js';
import {
  CLAIM_TTL_MS,
  type Currency,
  LIMITS,
  LINK_TTL_MS,
  MAX_DEVICES,
  nextUtcMidnight,
  type Period,
  PERIOD_MS,
  type Plan,
  PLAN_RANK,
  RATE,
  RECEIPT_LINK_TTL_MS,
  RUN_WINDOW_MS,
  TASK_PLAN,
  utcDay,
} from './plans.js';
import type { Device, Pass, PassStore } from './store.js';

export interface PassServiceDeps {
  store: PassStore;
  /** `PASS_SIGNING_SECRET`: keys the link hashes and the rate-limit keys. */
  secret: string;
  /** The website, for links in e-mails and the checkout return address. */
  siteUrl: string;
  now: () => number;
  payments?: PaymentProvider | null;
  mailer?: Mailer | null;
  log: (message: string) => void;
}

/** An answer for the HTTP layer: status, JSON body, extra headers. */
export interface Reply {
  status: number;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
}

export interface Session {
  device: Device;
  pass: Pass;
}

export type Authorization =
  { ok: false; reply: Reply } | { ok: true; settle(usage: Usage | null): Promise<void> };

const reply = (status: number, body: Record<string, unknown>, headers?: Record<string, string>) =>
  headers ? { status, body, headers } : { status, body };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A device label: printable, at most 60 characters. */
export const cleanLabel = (v: unknown): string => {
  const s =
    typeof v === 'string'
      ? v
          .replace(/[\p{Cc}\p{Cf}<>]/gu, '')
          .trim()
          .slice(0, 60)
      : '';
  return s || 'Browser';
};

/** Rough token count of a request before it is sent: about 3 characters a token. */
export function estimateTokens(r: AiRequest): number {
  const chars = r.system.length + JSON.stringify(r.input ?? null).length;
  return Math.ceil(chars / 3) + (r.images?.length ?? 0) * 1600 + r.maxOutputTokens;
}

/**
 * Passes: checkout, payments (webhooks), claims, links, devices, status, and the entitlement
 * check of every AI request in `pass` mode. Never logs e-mails, tokens or content.
 */
export class PassService {
  constructor(private readonly d: PassServiceDeps) {}

  get payments(): PaymentProvider | null {
    return this.d.payments ?? null;
  }

  private linkHash(token: string): Promise<string> {
    return hmacHex(this.d.secret, `link:${token}`);
  }
  private deviceHash(token: string): Promise<string> {
    return sha256Hex(token);
  }

  /** Counts a hit on `key` in a fixed window; false when over `limit`. Keys are HMACed. */
  async allow(
    key: string,
    limit: number,
    windowMs = MINUTE,
  ): Promise<{ ok: boolean; retryAfterS: number }> {
    const now = this.d.now();
    const win = Math.floor(now / windowMs) * windowMs;
    const n = await this.d.store.hit(await hmacHex(this.d.secret, `rate:${key}`), win);
    return { ok: n <= limit, retryAfterS: Math.max(1, Math.ceil((win + windowMs - now) / 1000)) };
  }

  private connectUrl(token: string): string {
    return `${this.d.siteUrl}/pass/connect#t=${token}`;
  }

  private async newLink(passId: string, kind: 'connect' | 'manage', ttl: number): Promise<string> {
    const token = randomToken();
    await this.d.store.putLinkToken({
      tokenHash: await this.linkHash(token),
      passId,
      kind,
      expiresAt: this.d.now() + ttl,
      usedAt: null,
    });
    return token;
  }

  // ── checkout and payments ────────────────────────────────────────────────

  async checkout(a: {
    plan: Plan;
    period: Period;
    currency: Currency;
    email: string;
  }): Promise<Reply> {
    const payments = this.d.payments;
    if (!payments) return reply(503, { error: 'PAYMENTS_UNAVAILABLE' });
    const per = await this.allow(`checkout:${emailKey(a.email)}`, RATE.checkoutPerEmailHour, HOUR);
    if (!per.ok)
      return reply(429, { error: 'RATE_LIMITED' }, { 'retry-after': String(per.retryAfterS) });
    // the claim secret goes only to the buyer's browser (return address); we keep its HMAC
    const claim = randomToken();
    const claimHash = await this.linkHash(claim);
    await this.d.store.putLinkToken({
      tokenHash: claimHash,
      passId: null,
      kind: 'claim',
      expiresAt: this.d.now() + CLAIM_TTL_MS,
      usedAt: null,
    });
    try {
      const { url } = await payments.createCheckout({
        ...a,
        email: a.email.trim(),
        returnUrl: `${this.d.siteUrl}/pass/welcome?session=${claim}`,
        metadata: { plan: a.plan, period: a.period, currency: a.currency, claim: claimHash },
      });
      return reply(200, { url });
    } catch (e) {
      this.d.log(`pass: checkout failed (${e instanceof Error ? e.name : 'error'})`);
      return reply(503, { error: 'PAYMENTS_UNAVAILABLE' });
    }
  }

  markWebhookSeen(id: string): Promise<boolean> {
    return this.d.store.markWebhook(id, this.d.now());
  }
  forgetWebhook(id: string): Promise<void> {
    return this.d.store.unmarkWebhook(id);
  }

  /** Drops old rows (the Worker's daily cron). */
  purge(): Promise<void> {
    return this.d.store.purge(this.d.now());
  }

  /** Handles one verified payment event (idempotent by delivery id and by payment). */
  async handleEvent(e: PaymentEvent): Promise<void> {
    if (e.type === 'paid') return this.paid(e);
    if (e.type === 'ignored') return this.d.log(`pass: webhook ${e.name} ignored`);
    return this.reversed(e.paymentRef, e.type);
  }

  private async paid(e: Extract<PaymentEvent, { type: 'paid' }>): Promise<void> {
    const now = this.d.now();
    const key = emailKey(e.email);
    const duration = PERIOD_MS[e.period];
    const known = await this.d.store.paymentByRef(e.paymentRef);
    if (known) return;
    const current = await this.d.store.activePassByEmail(key, now);
    let pass: Pass;
    let recorded: boolean;
    const payment = {
      providerRef: e.paymentRef,
      plan: e.plan,
      period: e.period,
      durationMs: duration,
      status: 'paid' as const,
      createdAt: now,
    };
    if (current) {
      // a new purchase extends the active pass; the higher plan wins, remaining time is kept
      const plan = PLAN_RANK[e.plan] > PLAN_RANK[current.plan] ? e.plan : current.plan;
      pass = {
        ...current,
        plan,
        period: e.period,
        expiresAt: Math.max(current.expiresAt, now) + duration,
      };
      recorded = await this.d.store.recordPayment(
        { ...payment, passId: current.id },
        { update: { id: pass.id, plan, period: e.period, expiresAt: pass.expiresAt } },
      );
    } else {
      pass = {
        id: randomId('pass'),
        email: e.email.trim(),
        emailKey: key,
        plan: e.plan,
        period: e.period,
        status: 'active',
        startsAt: now,
        expiresAt: now + duration,
        provider: this.d.payments?.name ?? 'unknown',
        providerRef: e.paymentRef,
        createdAt: now,
      };
      recorded = await this.d.store.recordPayment(
        { ...payment, passId: pass.id },
        { insert: pass },
      );
    }
    if (!recorded) return;
    const claim = e.metadata.claim;
    if (claim && /^[0-9a-f]{64}$/.test(claim)) await this.d.store.attachClaim(claim, pass.id);
    this.d.log(`pass: payment recorded (${pass.plan}, ${e.period})`);
    if (!this.d.mailer) return;
    try {
      const token = await this.newLink(pass.id, 'connect', RECEIPT_LINK_TTL_MS);
      await this.d.mailer.send(
        receiptMail({
          to: pass.email,
          plan: pass.plan,
          expiresAt: pass.expiresAt,
          connectUrl: this.connectUrl(token),
        }),
      );
    } catch {
      this.d.log('pass: receipt mail failed');
    }
  }

  private async reversed(ref: string, kind: 'refunded' | 'disputed'): Promise<void> {
    const payment = await this.d.store.paymentByRef(ref);
    if (!payment || payment.status !== 'paid') return;
    await this.d.store.setPaymentStatus(ref, kind);
    const pass = await this.d.store.passById(payment.passId);
    if (!pass) return;
    const left = (await this.d.store.paymentsOf(pass.id)).filter((p) => p.status === 'paid');
    if (left.length === 0) {
      await this.d.store.updatePass(pass.id, {
        status: kind === 'refunded' ? 'refunded' : 'revoked',
      });
      await this.d.store.revokeDevices(pass.id, this.d.now());
    } else {
      // other payments still stand: only this one's time is taken back
      await this.d.store.updatePass(pass.id, { expiresAt: pass.expiresAt - payment.durationMs });
    }
    this.d.log(`pass: payment ${kind}`);
  }

  // ── binding browsers ─────────────────────────────────────────────────────

  private async bind(pass: Pass, label: string): Promise<string | null> {
    const token = randomToken();
    const now = this.d.now();
    const ok = await this.d.store.addDevice(
      {
        id: randomId('dev'),
        passId: pass.id,
        tokenHash: await this.deviceHash(token),
        label,
        createdAt: now,
        lastSeenAt: now,
      },
      MAX_DEVICES,
    );
    return ok ? token : null;
  }

  private isActive(pass: Pass): boolean {
    return pass.status === 'active' && pass.expiresAt > this.d.now();
  }

  /** The thank-you page binds the paying browser with the claim secret from its address. */
  async claim(session: unknown, label: unknown): Promise<Reply> {
    if (typeof session !== 'string' || !TOKEN_RE.test(session))
      return reply(404, { error: 'NOT_FOUND' });
    const hash = await this.linkHash(session);
    const link = await this.d.store.linkToken(hash);
    if (!link || link.kind !== 'claim' || link.expiresAt <= this.d.now())
      return reply(404, { error: 'NOT_FOUND' });
    if (link.usedAt !== null) return reply(409, { error: 'ALREADY_CLAIMED' });
    if (link.passId === null) return reply(202, { pending: true });
    const used = await this.d.store.useLinkToken(hash, ['claim'], this.d.now());
    if (!used) return reply(409, { error: 'ALREADY_CLAIMED' });
    const pass = await this.d.store.passById(used.passId!);
    if (!pass || !this.isActive(pass)) return reply(404, { error: 'NOT_FOUND' });
    const token = await this.bind(pass, cleanLabel(label));
    if (!token) {
      await this.d.store.releaseLinkToken(hash);
      return reply(409, { error: 'DEVICE_LIMIT', max: MAX_DEVICES });
    }
    return reply(200, { token, status: await this.statusOf(pass) });
  }

  /** Always answers the same; mails links only when the address has an active pass. */
  async requestLink(email: string): Promise<void> {
    // runs after the answer (waitUntil), so it never throws: a failure is only logged
    try {
      const key = emailKey(email);
      const per = await this.allow(`mail:${key}`, RATE.emailPerHour, HOUR);
      if (!per.ok || !this.d.mailer) return;
      const pass = await this.d.store.activePassByEmail(key, this.d.now());
      if (!pass) return;
      const connect = await this.newLink(pass.id, 'connect', LINK_TTL_MS);
      const manage = await this.newLink(pass.id, 'manage', LINK_TTL_MS);
      // to the address stored with the pass, never to the one typed
      await this.d.mailer.send(
        linksMail({
          to: pass.email,
          connectUrl: this.connectUrl(connect),
          manageUrl: this.connectUrl(manage),
        }),
      );
    } catch {
      this.d.log('pass: link mail failed');
    }
  }

  /** A connect link binds this browser; a manage link first signs out the others. */
  async redeem(token: unknown, label: unknown): Promise<Reply> {
    if (typeof token !== 'string' || !TOKEN_RE.test(token))
      return reply(400, { error: 'BAD_LINK' });
    const hash = await this.linkHash(token);
    const used = await this.d.store.useLinkToken(hash, ['connect', 'manage'], this.d.now());
    if (!used) return reply(400, { error: 'BAD_LINK' });
    const pass = await this.d.store.passById(used.passId!);
    if (!pass || !this.isActive(pass)) return reply(400, { error: 'BAD_LINK' });
    const revoked =
      used.kind === 'manage' ? await this.d.store.revokeDevices(pass.id, this.d.now()) : 0;
    const device = await this.bind(pass, cleanLabel(label));
    if (!device) {
      await this.d.store.releaseLinkToken(hash);
      return reply(409, { error: 'DEVICE_LIMIT', max: MAX_DEVICES });
    }
    return reply(200, {
      token: device,
      status: await this.statusOf(pass),
      ...(used.kind === 'manage' ? { signedOut: revoked } : {}),
    });
  }

  // ── a bound browser ──────────────────────────────────────────────────────

  /** The device and pass of an `X-Pass-Token`, or null (unknown, revoked or malformed). */
  async session(token: string | null): Promise<Session | null> {
    if (!token || !TOKEN_RE.test(token)) return null;
    const device = await this.d.store.deviceByTokenHash(await this.deviceHash(token));
    if (!device) return null;
    const pass = await this.d.store.passById(device.passId);
    return pass ? { device, pass } : null;
  }

  async statusOf(pass: Pass): Promise<Record<string, unknown>> {
    const now = this.d.now();
    const usage = await this.d.store.usage(pass.id, utcDay(now));
    const limits = LIMITS[pass.plan];
    return {
      active: this.isActive(pass),
      plan: pass.plan,
      period: pass.period,
      expiresAt: new Date(pass.expiresAt).toISOString(),
      devices: { used: (await this.d.store.devicesOf(pass.id)).length, max: MAX_DEVICES },
      usage: {
        runs: usage.runs,
        runsLimit: limits.runs,
        tokens: usage.tokens,
        tokensLimit: limits.tokens,
        resetsAt: nextUtcMidnight(now),
      },
    };
  }

  async devices(s: Session): Promise<Reply> {
    const list = await this.d.store.devicesOf(s.pass.id);
    return reply(200, {
      devices: list.map((d) => ({
        id: d.id,
        label: d.label,
        createdAt: new Date(d.createdAt).toISOString(),
        lastSeenAt: new Date(d.lastSeenAt).toISOString(),
        current: d.id === s.device.id,
      })),
    });
  }

  async revoke(s: Session, id: unknown): Promise<Reply> {
    if (typeof id !== 'string' || id.length > 100) return reply(400, { error: 'BAD_REQUEST' });
    // scoped to the caller's own pass: another pass's device id matches nothing
    const ok = await this.d.store.revokeDevice(s.pass.id, id, this.d.now());
    return ok ? reply(200, { ok: true }) : reply(404, { error: 'NOT_FOUND' });
  }

  async reset(s: Session): Promise<Reply> {
    const token = randomToken();
    const ok = await this.d.store.rotateDeviceToken(
      s.device.id,
      s.device.tokenHash,
      await this.deviceHash(token),
    );
    return ok ? reply(200, { token }) : reply(401, { error: 'PASS_REQUIRED' });
  }

  // ── AI requests ──────────────────────────────────────────────────────────

  /**
   * The entitlement check of `POST /v1/complete` in pass mode: token, device, pass active,
   * plan high enough for the task, per-browser rate limit, then the day's runs and tokens
   * (reserved now, settled with the real count after the call).
   */
  async authorize(
    token: string | null,
    ip: string,
    r: AiRequest,
    perMinute: number,
  ): Promise<Authorization> {
    const s = await this.session(token);
    if (!s) {
      if (token !== null) {
        const guess = await this.allow(`badtoken:${ip}`, RATE.badTokenPerMinute);
        if (!guess.ok)
          return {
            ok: false,
            reply: reply(
              429,
              { error: 'RATE_LIMITED' },
              { 'retry-after': String(guess.retryAfterS) },
            ),
          };
      }
      return { ok: false, reply: reply(401, { error: 'PASS_REQUIRED' }) };
    }
    const { pass, device } = s;
    if (!this.isActive(pass)) return { ok: false, reply: reply(402, { error: 'PASS_EXPIRED' }) };
    const needed = TASK_PLAN[r.task];
    if (PLAN_RANK[pass.plan] < PLAN_RANK[needed])
      return { ok: false, reply: reply(403, { error: 'PLAN_TOO_LOW', needed }) };
    const rate = await this.allow(`device:${device.id}`, perMinute);
    if (!rate.ok)
      return {
        ok: false,
        reply: reply(429, { error: 'RATE_LIMITED' }, { 'retry-after': String(rate.retryAfterS) }),
      };
    const now = this.d.now();
    const day = utcDay(now);
    const limits = LIMITS[pass.plan];
    const reserved = estimateTokens(r);
    const res = await this.d.store.reserve({
      passId: pass.id,
      deviceId: device.id,
      task: r.task,
      day,
      now,
      tokens: reserved,
      maxRuns: limits.runs,
      maxTokens: limits.tokens,
      runWindowMs: RUN_WINDOW_MS,
    });
    if (!res.ok)
      return {
        ok: false,
        reply: reply(429, {
          error: 'LIMIT_REACHED',
          limit: res.limit,
          resetsAt: nextUtcMidnight(now),
        }),
      };
    await this.d.store.touchDevice(device.id, now);
    return {
      ok: true,
      settle: async (usage) => {
        const used = usage ? Math.max(0, usage.inputTokens) + Math.max(0, usage.outputTokens) : 0;
        // a failed call gives back its tokens, and its run when it started one
        await this.d.store.settle(pass.id, day, used - reserved, !usage && res.newRun ? -1 : 0);
      },
    };
  }
}
