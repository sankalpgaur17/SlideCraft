import { AllProvidersFailed, usageOfError } from '@slidecraft/ai-providers';
import type { AiRequest, Usage } from '@slidecraft/tools/ai';
import { alertMail, linksMail, type Mailer, receiptMail } from '../mail/mailer.js';
import type { PaymentEvent, PaymentProvider } from '../payments/provider.js';
import { emailKey, hmacHex, randomId, randomToken, sha256Hex, TOKEN_RE } from './crypto.js';
import {
  CLAIM_TTL_MS,
  type Currency,
  IMAGE_TOKENS,
  LIMITS,
  LINK_TTL_MS,
  MAX_DEVICES,
  MAX_PASSES_PER_LINK_MAIL,
  MIN_RESERVE_TOKENS,
  MONTHLY_CAP_DAYS,
  MONTHLY_TOKEN_CAP,
  nextUtcMidnight,
  type Period,
  PERIOD_MS,
  type Plan,
  PLAN_RANK,
  RATE,
  RECEIPT_LINK_TTL_MS,
  RUN_WINDOW_MS,
  TASK_PLAN,
  USAGE_WINDOW_MS,
  utcDay,
} from './plans.js';
import { grantsOf, planAt, scheduleFrom } from './grants.js';
import type { Device, Pass, PassStore, Payment, PaymentIssue } from './store.js';

export interface PassServiceDeps {
  store: PassStore;
  /** `PASS_SIGNING_SECRET`: keys the link hashes and the rate-limit keys. */
  secret: string;
  /** The website, for links in e-mails and the checkout return address. */
  siteUrl: string;
  now: () => number;
  payments?: PaymentProvider | null;
  mailer?: Mailer | null;
  /** `OWNER_ALERT_EMAIL`: told when a payment was taken but made no pass. */
  ownerEmail?: string | null;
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

/** How an authorized AI call ended: the model's answer, or the error it threw. */
export type CallOutcome = { usage: Usage } | { error: unknown };

export type Authorization =
  { ok: false; reply: Reply } | { ok: true; settle(outcome: CallOutcome): Promise<void> };

const reply = (status: number, body: Record<string, unknown>, headers?: Record<string, string>) =>
  headers ? { status, body, headers } : { status, body };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The share of a window's allowance used, 0 to 100 (the higher of runs and tokens, rounded up). */
export function usedPercent(
  u: { runs: number; tokens: number },
  limits: { runs: number; tokens: number },
): number {
  const share = Math.max(u.runs / limits.runs, u.tokens / limits.tokens);
  return Math.min(100, Math.max(0, Math.ceil(share * 100)));
}

/** When the usage window that started at `start` ends (ISO), or null when none runs. */
const windowEnd = (start: number | null): string | null =>
  start === null ? null : new Date(start + USAGE_WINDOW_MS).toISOString();

const PASS_ID_RE = /^pass_[\w-]{1,64}$/;

/**
 * Chain failures where no request went out (nothing billed): providers skipped before a call.
 * Every other failure (an error answer, a refused or failed repair call, bad output, a network
 * cut, an unknown error) is billed: the vendor may have charged for it.
 */
const FREE_FAILURES = new Set(['privacy', 'disabled', 'cooldown', 'unsupported', 'deadline']);
export const isFreeFailure = (e: unknown): boolean =>
  e instanceof AllProvidersFailed && e.failures.every((f) => FREE_FAILURES.has(f.reason));

const utf8 = new TextEncoder();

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

/**
 * Rough token count of a request before it is sent: about 3 UTF-8 bytes a token (so Chinese,
 * Japanese and Hindi count more than English), pictures and the output budget on top, and at
 * least `MIN_RESERVE_TOKENS`.
 */
export function estimateTokens(r: AiRequest): number {
  const bytes = utf8.encode(r.system).length + utf8.encode(JSON.stringify(r.input ?? null)).length;
  return Math.max(
    MIN_RESERVE_TOKENS,
    Math.ceil(bytes / 3) + (r.images?.length ?? 0) * IMAGE_TOKENS + r.maxOutputTokens,
  );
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
    const n = await this.d.store.hit(await this.rateKey(key), win);
    return { ok: n <= limit, retryAfterS: Math.max(1, Math.ceil((win + windowMs - now) / 1000)) };
  }
  /** Slidey's cached answer (keys are hashes already; values are Slidey's own short answers). */
  async cachedAnswer(key: string): Promise<string | null> {
    return this.d.store.cacheGet(key, this.d.now());
  }
  async cacheAnswer(key: string, value: string, ttlMs: number): Promise<void> {
    await this.d.store.cachePut(key, value, this.d.now() + ttlMs);
  }
  private rateKey(key: string): Promise<string> {
    return hmacHex(this.d.secret, `rate:${key}`);
  }
  private tooMany(status: number, retryAfterS: number): Reply {
    return reply(status, { error: 'RATE_LIMITED' }, { 'retry-after': String(retryAfterS) });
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
      extend: false,
    });
    return token;
  }

  // ── checkout and payments ────────────────────────────────────────────────

  /**
   * Starts a checkout. A purchase extends a pass only when this browser sends that pass's token
   * (`X-Pass-Token`) and the pass is active; otherwise it makes a new, separate pass, whatever
   * the address, so a stranger who types someone's e-mail never reaches their pass. The answer
   * is the same for every address.
   */
  async checkout(
    a: { plan: Plan; period: Period; currency: Currency; email: string },
    ip: string,
    passToken: string | null,
  ): Promise<Reply> {
    const payments = this.d.payments;
    if (!payments) return reply(503, { error: 'PAYMENTS_UNAVAILABLE' });
    const perIp = await this.allow(`checkout-ip:${ip}`, RATE.checkoutPerIpHour, HOUR);
    if (!perIp.ok) return this.tooMany(429, perIp.retryAfterS);
    // per IP only: a limit per address would let anyone block someone's purchase by typing it
    const held = await this.session(passToken);
    const extend = held && this.isActive(held.pass) ? held.pass.id : null;
    // the claim secret goes only to the buyer's browser (return address); we keep its HMAC
    const claim = randomToken();
    const claimHash = await this.linkHash(claim);
    await this.d.store.putLinkToken({
      tokenHash: claimHash,
      passId: null,
      kind: 'claim',
      expiresAt: this.d.now() + CLAIM_TTL_MS,
      usedAt: null,
      extend: false,
    });
    try {
      const { url } = await payments.createCheckout({
        ...a,
        email: a.email.trim(),
        returnUrl: `${this.d.siteUrl}/pass/welcome?session=${claim}`,
        metadata: {
          plan: a.plan,
          period: a.period,
          currency: a.currency,
          claim: claimHash,
          ...(extend ? { pass: extend } : {}),
        },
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
    if (e.type === 'ignored') {
      this.d.log(`pass: webhook ${e.name} ignored`);
      if (e.issue) await this.issue(e.issue);
      return;
    }
    return this.reversed(e.paymentRef, e.type);
  }

  private async paid(e: Extract<PaymentEvent, { type: 'paid' }>): Promise<void> {
    const now = this.d.now();
    const known = await this.d.store.paymentByRef(e.paymentRef);
    // a retry after a failure: the pass is there, the receipt may not be
    if (known) return this.receipt(known.providerRef);
    // refunded or disputed before this payment's delivery got through: no pass
    const reversal = await this.d.store.reversalOf(e.paymentRef);
    if (reversal) return this.d.log(`pass: payment reversed before it arrived (${reversal})`);
    const claimHash = /^[0-9a-f]{64}$/.test(e.metadata.claim ?? '') ? e.metadata.claim! : null;
    const payment: Omit<Payment, 'passId'> = {
      providerRef: e.paymentRef,
      plan: e.plan,
      period: e.period,
      durationMs: PERIOD_MS[e.period],
      status: 'paid',
      createdAt: now,
      receiptSentAt: null,
    };
    // set by our checkout only for a browser that held this pass (never from the address)
    const target = e.metadata.pass;
    if (target && PASS_ID_RE.test(target)) {
      const r = await this.d.store.extendPass(
        target,
        { ...payment, passId: target },
        claimHash,
        now,
      );
      if (r !== 'inactive') {
        if (r === 'extended') this.d.log(`pass: payment recorded (extension, ${e.period})`);
        return this.receipt(e.paymentRef);
      }
      // the pass ended before the payment arrived: the purchase gets its own pass
    }
    const pass: Pass = {
      id: randomId('pass'),
      email: e.email.trim(),
      emailKey: emailKey(e.email),
      plan: e.plan,
      period: e.period,
      status: 'active',
      startsAt: now,
      expiresAt: now + payment.durationMs,
      provider: this.d.payments?.name ?? 'unknown',
      providerRef: e.paymentRef,
      createdAt: now,
    };
    if (await this.d.store.createPass(pass, { ...payment, passId: pass.id }, claimHash))
      this.d.log(`pass: payment recorded (${pass.plan}, ${e.period})`);
    return this.receipt(e.paymentRef);
  }

  /**
   * A payment that was taken but makes no pass: recorded for good (once per payment) and the
   * owner is mailed, best effort, so it gets refunded.
   */
  private async issue(i: Omit<PaymentIssue, 'createdAt'>): Promise<void> {
    if (!(await this.d.store.recordIssue({ ...i, createdAt: this.d.now() }))) return;
    this.d.log(`pass: payment issue recorded (${i.reason})`);
    const to = this.d.ownerEmail;
    if (!to || !this.d.mailer) return;
    try {
      await this.d.mailer.send(alertMail({ to, ...i }));
    } catch {
      this.d.log('pass: alert mail failed');
    }
  }

  /**
   * Sends the receipt of a payment once. A failed mail is unmarked and fails the delivery (the
   * webhook answers 5xx), so the provider's retry sends it; the pass is kept either way.
   */
  private async receipt(ref: string): Promise<void> {
    if (!this.d.mailer) return;
    if (!(await this.d.store.markReceipt(ref, this.d.now()))) return;
    const payment = await this.d.store.paymentByRef(ref);
    const pass = payment ? await this.d.store.passById(payment.passId) : null;
    if (!pass || !this.isActive(pass)) return;
    try {
      // the plan bought and when its time ends (an upgrade can end before the pass)
      const grant = grantsOf(await this.d.store.standingPayments(pass.id)).find(
        (g) => g.ref === ref,
      );
      const token = await this.newLink(pass.id, 'connect', RECEIPT_LINK_TTL_MS);
      // to the pass's own address (for an extension, the owner's, not the one typed)
      await this.d.mailer.send(
        receiptMail({
          to: pass.email,
          plan: grant?.plan ?? pass.plan,
          expiresAt: grant?.endsAt ?? pass.expiresAt,
          // Premium bought while Max runs starts later
          ...(grant && grant.startsAt > this.d.now() ? { startsAt: grant.startsAt } : {}),
          connectUrl: this.connectUrl(token),
        }),
      );
    } catch (e) {
      await this.d.store.unmarkReceipt(ref);
      this.d.log('pass: receipt mail failed');
      throw e;
    }
  }

  /**
   * A refund takes the payment out: the pass is recomputed in SQL from the payments still
   * standing (plan, period, expiry) and ends when none is left. A dispute of any payment
   * revokes the whole pass. A pass that is no longer active signs out every browser.
   */
  private async reversed(ref: string, kind: 'refunded' | 'disputed'): Promise<void> {
    // kept also for a payment not recorded yet, which is then refused when it arrives
    const passId = await this.d.store.reversePayment(ref, kind, this.d.now());
    if (!passId) return;
    if (kind === 'disputed') await this.d.store.setPassStatus(passId, 'revoked');
    const pass = await this.d.store.passById(passId);
    if (pass && pass.status !== 'active') await this.d.store.revokeDevices(passId, this.d.now());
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
    // an extension bought from a browser that holds the pass: that browser has it already
    if (used.extend) return reply(200, { extended: true, status: await this.statusOf(pass) });
    const token = await this.bind(pass, cleanLabel(label));
    if (!token) {
      await this.d.store.releaseLinkToken(hash);
      return reply(409, { error: 'DEVICE_LIMIT', max: MAX_DEVICES });
    }
    return reply(200, { token, status: await this.statusOf(pass) });
  }

  /** Always answers the same; mails links for each active pass of the address (at most 3). */
  async requestLink(email: string): Promise<void> {
    // runs after the answer (waitUntil), so it never throws: a failure is only logged
    try {
      const key = emailKey(email);
      const per = await this.allow(`mail:${key}`, RATE.emailPerHour, HOUR);
      if (!per.ok || !this.d.mailer) return;
      const passes = await this.d.store.activePassesByEmail(
        key,
        this.d.now(),
        MAX_PASSES_PER_LINK_MAIL,
      );
      for (const pass of passes) {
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
      }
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

  /**
   * The plan in force now (the highest plan of the time grants running now, `grants.ts`), with
   * that grant's period, and the plans from now on ("Max until ..., then Premium until ...").
   */
  async inForce(pass: Pass): Promise<{
    plan: Plan;
    period: Period;
    schedule: { plan: Plan; until: number }[];
  }> {
    const now = this.d.now();
    const grants = grantsOf(await this.d.store.standingPayments(pass.id));
    const p = this.isActive(pass) ? planAt(grants, now) : null;
    // no grant running now (rows written before time grants): the lowest plan, never more
    return {
      plan: p?.plan ?? 'premium',
      period: p?.period ?? pass.period,
      schedule: p ? scheduleFrom(grants, now) : [],
    };
  }

  async statusOf(pass: Pass): Promise<Record<string, unknown>> {
    const now = this.d.now();
    const usage = await this.d.store.usage(pass.id, now, USAGE_WINDOW_MS);
    const f = await this.inForce(pass);
    return {
      active: this.isActive(pass),
      plan: f.plan,
      period: f.period,
      expiresAt: new Date(pass.expiresAt).toISOString(),
      schedule: f.schedule.map((x) => ({ plan: x.plan, until: new Date(x.until).toISOString() })),
      devices: { used: (await this.d.store.devicesOf(pass.id)).length, max: MAX_DEVICES },
      usage: {
        percent: usedPercent(usage, LIMITS[f.plan]),
        windowEndsAt: windowEnd(usage.windowStart),
        windowHours: USAGE_WINDOW_MS / 3_600_000,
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
   * plan high enough for the task, per-browser rate limit, the day's failed calls, then the
   * runs and tokens of the usage window (reserved now, settled with the real count after).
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
        if (!guess.ok) return { ok: false, reply: this.tooMany(429, guess.retryAfterS) };
      }
      return { ok: false, reply: reply(401, { error: 'PASS_REQUIRED' }) };
    }
    const { pass, device } = s;
    if (!this.isActive(pass)) return { ok: false, reply: reply(402, { error: 'PASS_EXPIRED' }) };
    // the public task never runs on a pass (the handler serves it before any pass check)
    if (r.task === 'slidey')
      return { ok: false, reply: reply(400, { error: 'PROMPT_NOT_ALLOWED' }) };
    const needed = TASK_PLAN[r.task];
    const { plan, period } = await this.inForce(pass);
    if (PLAN_RANK[plan] < PLAN_RANK[needed])
      return { ok: false, reply: reply(403, { error: 'PLAN_TOO_LOW', needed }) };
    const rate = await this.allow(`device:${device.id}`, perMinute);
    if (!rate.ok) return { ok: false, reply: this.tooMany(429, rate.retryAfterS) };
    const now = this.d.now();
    // failed calls that may have cost us, per pass and UTC day
    const failKey = await this.rateKey(`failed:${pass.id}`);
    const dayStart = Math.floor(now / DAY) * DAY;
    if ((await this.d.store.hits(failKey, dayStart)) >= RATE.failedCallsPerDay)
      return {
        ok: false,
        reply: reply(429, {
          error: 'LIMIT_REACHED',
          limit: 'failures',
          resetsAt: nextUtcMidnight(now),
        }),
      };
    const limits = LIMITS[plan];
    const reserved = estimateTokens(r);
    const day = utcDay(now);
    // month and year passes: tokens over the last 30 UTC days (checked before, counted after;
    // concurrent requests can overshoot by one request each)
    if (period !== 'day') {
      const since = utcDay(now - (MONTHLY_CAP_DAYS - 1) * DAY);
      const m = await this.d.store.tokensSince(pass.id, since);
      if (m.tokens + reserved > MONTHLY_TOKEN_CAP[plan])
        return {
          ok: false,
          reply: reply(429, {
            error: 'LIMIT_REACHED',
            limit: 'MONTHLY_CAP',
            // the first day's tokens drop out 30 days after it began
            resetsAt: new Date(
              Date.parse(`${m.firstDay ?? day}T00:00:00Z`) + MONTHLY_CAP_DAYS * DAY,
            ).toISOString(),
          }),
        };
    }
    const res = await this.d.store.reserve({
      passId: pass.id,
      deviceId: device.id,
      task: r.task,
      now,
      windowMs: USAGE_WINDOW_MS,
      tokens: reserved,
      maxRuns: limits.runs,
      maxTokens: limits.tokens,
      runWindowMs: RUN_WINDOW_MS,
    });
    if (!res.ok)
      return {
        ok: false,
        // no window running: the request is bigger than a whole window allows
        reply: reply(429, {
          error: 'LIMIT_REACHED',
          limit: res.limit,
          ...(res.windowStart !== null ? { resetsAt: windowEnd(res.windowStart) } : {}),
        }),
      };
    await this.d.store.addDayTokens(pass.id, day, reserved);
    await this.d.store.touchDevice(device.id, now);
    const correct = async (tokens: number, runs: number) => {
      await this.d.store.settle(pass.id, res.windowStart, tokens, runs);
      if (tokens !== 0) await this.d.store.addDayTokens(pass.id, day, tokens);
    };
    return {
      ok: true,
      settle: async (outcome) => {
        if ('usage' in outcome) {
          const u = outcome.usage;
          const used = Math.max(0, u.inputTokens) + Math.max(0, u.outputTokens);
          // no usage reported: the estimate stands
          if (used > 0) await correct(used - reserved, 0);
        } else if (isFreeFailure(outcome.error)) {
          // no model was reached: the tokens back, and the run when this call started it
          await correct(-reserved, res.newRun ? -1 : 0);
        } else {
          // billed: the reservation stays (or the usage the vendors reported, when more), and
          // the day's failures grow
          const u = usageOfError(outcome.error);
          const used = Math.max(0, u.inputTokens) + Math.max(0, u.outputTokens);
          if (used > reserved) await correct(used - reserved, 0);
          await this.d.store.hit(failKey, dayStart);
        }
      },
    };
  }
  /**
   * The photo search and photo endpoints of Add images (`/v1/images/*`): the browser's pass must
   * be active and allow the `addImages` task (Max), within the device's per-minute rate and the
   * pass's hourly `perHour` count of this `kind`. A search also counts as one run of the
   * `addImages` task in the usage window (no tokens; the AI call of the same run within
   * `RUN_WINDOW_MS` is the same run). A photo download is counted only by the hourly limit.
   */
  async authorizeImages(
    token: string | null,
    ip: string,
    kind: 'search' | 'photo',
    perMinute: number,
    perHour: number,
  ): Promise<{ ok: true } | { ok: false; reply: Reply }> {
    const s = await this.session(token);
    if (!s) {
      if (token !== null) {
        const guess = await this.allow(`badtoken:${ip}`, RATE.badTokenPerMinute);
        if (!guess.ok) return { ok: false, reply: this.tooMany(429, guess.retryAfterS) };
      }
      return { ok: false, reply: reply(401, { error: 'PASS_REQUIRED' }) };
    }
    const { pass, device } = s;
    if (!this.isActive(pass)) return { ok: false, reply: reply(402, { error: 'PASS_EXPIRED' }) };
    const needed = TASK_PLAN.addImages;
    const { plan } = await this.inForce(pass);
    if (PLAN_RANK[plan] < PLAN_RANK[needed])
      return { ok: false, reply: reply(403, { error: 'PLAN_TOO_LOW', needed }) };
    const rate = await this.allow(`device:${device.id}`, perMinute);
    if (!rate.ok) return { ok: false, reply: this.tooMany(429, rate.retryAfterS) };
    const hour = await this.allow(`images-${kind}:${pass.id}`, perHour, HOUR);
    if (!hour.ok) return { ok: false, reply: this.tooMany(429, hour.retryAfterS) };
    if (kind === 'photo') return { ok: true };
    const now = this.d.now();
    const limits = LIMITS[plan];
    const res = await this.d.store.reserve({
      passId: pass.id,
      deviceId: device.id,
      task: 'addImages',
      now,
      windowMs: USAGE_WINDOW_MS,
      tokens: 0,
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
          ...(res.windowStart !== null ? { resetsAt: windowEnd(res.windowStart) } : {}),
        }),
      };
    await this.d.store.touchDevice(device.id, now);
    return { ok: true };
  }
}
