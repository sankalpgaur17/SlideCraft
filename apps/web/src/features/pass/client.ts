import type { Currency, Period, Plan } from '@/lib/pricing';
import {
  clearStatusCache,
  readLastStatus,
  readPassToken,
  readStatusCache,
  validToken,
  writeLastStatus,
  writePassToken,
  writeStatusCache,
} from './store';

/** An error that says nothing about the pass: no answer, busy (429) or a server failure (5xx). */
export const isTransient = (e: unknown): boolean =>
  !(e instanceof PassError) ||
  e.code === 'NETWORK' ||
  e.code === 'BUSY' ||
  (e.status !== null && e.status >= 500) ||
  (e.status === null && e.code === 'UNAVAILABLE');

/**
 * Talks to the gateway's pass endpoints (API contract in the passes design). Sends only what each
 * endpoint needs (an email, a plan, this browser's token); never any deck content. Every failure
 * is a `PassError` with a code the pages turn into plain words (`passMessage`).
 */
export type PassErrorCode =
  | 'PASS_REQUIRED'
  | 'PLAN_TOO_LOW'
  | 'PASS_EXPIRED'
  | 'LIMIT_REACHED'
  | 'DEVICE_LIMIT'
  | 'BAD_LINK'
  | 'ALREADY_CLAIMED'
  | 'NOT_FOUND'
  | 'BAD_REQUEST'
  | 'PAYMENTS_UNAVAILABLE'
  | 'BUSY'
  | 'NETWORK'
  | 'UNAVAILABLE';

export class PassError extends Error {
  readonly code: PassErrorCode;
  readonly status: number | null;
  /** PLAN_TOO_LOW: the plan the request needs. */
  readonly needed: Plan | undefined;
  /** LIMIT_REACHED: when the day's allowance starts again (ISO). */
  readonly resetsAt: string | undefined;
  /** LIMIT_REACHED: which limit (`failures`: too many failed AI runs today). */
  readonly limit: string | undefined;
  constructor(
    code: PassErrorCode,
    status: number | null,
    extra: { needed?: Plan; resetsAt?: string; limit?: string } = {},
  ) {
    super(code);
    this.name = 'PassError';
    this.code = code;
    this.status = status;
    this.needed = extra.needed;
    this.resetsAt = extra.resetsAt;
    this.limit = extra.limit;
  }
}

export interface PassStatus {
  active: boolean;
  /** Not from the gateway just now: the last status this browser saw (the gateway was unreachable). */
  stale?: boolean;
  plan: Plan;
  period: Period;
  expiresAt: string;
  devices: { used: number; max: number };
  usage: {
    runs: number;
    runsLimit: number;
    tokens: number;
    tokensLimit: number;
    resetsAt: string;
  };
  /** The plans from now on, for example Max until the upgrade ends, then Premium. */
  schedule: { plan: Plan; until: string }[];
}

/** This browser's pass as `/v1/health` reports it in pass mode. */
export type PassState = 'active' | 'expired' | 'none';

export interface PassDevice {
  id: string;
  label: string;
  createdAt: string;
  lastSeenAt: string | null;
  current: boolean;
}

const KNOWN: ReadonlySet<string> = new Set<PassErrorCode>([
  'PASS_REQUIRED',
  'PLAN_TOO_LOW',
  'PASS_EXPIRED',
  'LIMIT_REACHED',
  'DEVICE_LIMIT',
  'BAD_LINK',
  'ALREADY_CLAIMED',
  'BAD_REQUEST',
  'PAYMENTS_UNAVAILABLE',
]);

/** Other names the gateway uses for a code above. */
const ALIAS: Record<string, PassErrorCode> = { PASSES_UNAVAILABLE: 'PAYMENTS_UNAVAILABLE' };

const isPlan = (v: unknown): v is Plan => v === 'premium' || v === 'max';

/** A gateway answer as an error code: its `error` field when known, else by status. */
export function passErrorFor(status: number, body: unknown): PassError {
  const o = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const named =
    typeof o.error === 'string' ? (KNOWN.has(o.error) ? o.error : (ALIAS[o.error] ?? null)) : null;
  const extra = {
    ...(isPlan(o.needed) ? { needed: o.needed } : {}),
    ...(typeof o.resetsAt === 'string' ? { resetsAt: o.resetsAt } : {}),
    ...(typeof o.limit === 'string' ? { limit: o.limit } : {}),
  };
  const code: PassErrorCode =
    (named as PassErrorCode | null) ??
    (status === 401
      ? 'PASS_REQUIRED'
      : status === 402
        ? 'PASS_EXPIRED'
        : status === 403
          ? 'PLAN_TOO_LOW'
          : status === 404
            ? 'NOT_FOUND'
            : status === 400
              ? 'BAD_REQUEST'
              : status === 429
                ? 'BUSY'
                : 'UNAVAILABLE');
  return new PassError(code, status, extra);
}

export function parseStatus(v: unknown): PassStatus | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.active !== 'boolean' || !isPlan(o.plan) || typeof o.expiresAt !== 'string')
    return null;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
  const d = (o.devices ?? {}) as Record<string, unknown>;
  const u = (o.usage ?? {}) as Record<string, unknown>;
  const period = o.period === 'day' || o.period === 'year' ? o.period : 'month';
  return {
    active: o.active,
    plan: o.plan,
    period,
    expiresAt: o.expiresAt,
    devices: { used: n(d.used), max: n(d.max) || 3 },
    usage: {
      runs: n(u.runs),
      runsLimit: n(u.runsLimit),
      tokens: n(u.tokens),
      tokensLimit: n(u.tokensLimit),
      resetsAt: typeof u.resetsAt === 'string' ? u.resetsAt : '',
    },
    schedule: (Array.isArray(o.schedule) ? (o.schedule as unknown[]) : []).flatMap((x) => {
      const e = (x ?? {}) as Record<string, unknown>;
      return isPlan(e.plan) && typeof e.until === 'string'
        ? [{ plan: e.plan, until: e.until }]
        : [];
    }),
  };
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/**
 * The only hosts a checkout may send the browser to: Dodo Payments' hosted checkout, live and
 * test mode. Hosts as given in the payments design; verify against Dodo's docs with the first
 * test-mode checkout (docs/payments.md) and change them only here.
 */
export const CHECKOUT_HOSTS: readonly string[] = [
  'checkout.dodopayments.com',
  'test.checkout.dodopayments.com',
];

/** A checkout address the browser may be sent to: https on a Dodo checkout host, or this site. */
export function safeCheckoutUrl(
  url: unknown,
  origin: string,
  hosts: readonly string[] = CHECKOUT_HOSTS,
): string | null {
  if (typeof url !== 'string') return null;
  try {
    const u = origin ? new URL(url, origin) : new URL(url);
    if (u.username || u.password) return null;
    if (u.protocol === 'https:' && !u.port && hosts.includes(u.hostname)) return u.href;
    if (origin && u.origin === origin) return u.href;
  } catch {
    // not a URL
  }
  return null;
}

/** A short name for this browser ("Chrome on Windows"), shown in the device list. */
export function deviceLabel(ua: string): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X/.test(ua)
          ? 'Mac'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return os ? `${browser} on ${os}` : browser;
}

export class PassClient {
  private readonly fetchFn: Fetch;
  constructor(
    private readonly url: string,
    fetchFn?: Fetch,
  ) {
    this.fetchFn = fetchFn ?? ((input, init) => fetch(input, init));
  }

  /** This browser's token (null: no pass here). */
  token(): string | null {
    return readPassToken();
  }

  private async call(
    path: string,
    o: { method?: 'GET' | 'POST'; body?: unknown; auth?: boolean | 'ifHeld' } = {},
  ): Promise<{ status: number; body: unknown }> {
    const headers: Record<string, string> = {};
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    if (o.auth) {
      const t = this.token();
      if (t) headers['x-pass-token'] = t;
      else if (o.auth === true) throw new PassError('PASS_REQUIRED', null);
    }
    let res: Response;
    try {
      res = await this.fetchFn(`${this.url}${path}`, {
        method: o.method ?? 'POST',
        headers,
        ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new PassError('NETWORK', null);
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (res.status >= 400) throw passErrorFor(res.status, body);
    return { status: res.status, body };
  }

  /**
   * Starts a checkout; returns the payment page to send the browser to. With a pass in this
   * browser its token goes along, so the purchase extends that pass; without one every purchase
   * is a separate pass.
   */
  async checkout(o: {
    plan: Plan;
    period: Period;
    currency: Currency;
    email: string;
  }): Promise<string> {
    const { body } = await this.call('/v1/checkout', { body: o, auth: 'ifHeld' });
    const origin = typeof location === 'undefined' ? '' : location.origin;
    const url = safeCheckoutUrl((body as { url?: unknown } | null)?.url, origin);
    if (!url) throw new PassError('UNAVAILABLE', 200);
    return url;
  }

  /** Binds this browser to a paid checkout: `pending` until the payment is confirmed. */
  async claim(
    session: string,
    label?: string,
  ): Promise<{ pending: true } | { pending: false; status: PassStatus | null; extended: boolean }> {
    const { status, body } = await this.call('/v1/pass/claim', {
      body: label ? { session, label } : { session },
    });
    if (status === 202) return { pending: true };
    // an extension of the pass this browser already holds: no new token, keep ours
    if ((body as { extended?: unknown } | null)?.extended === true) {
      const s = parseStatus((body as { status?: unknown }).status);
      if (s) {
        writeStatusCache(s);
        writeLastStatus(s);
      }
      return { pending: false, status: s, extended: true };
    }
    return { pending: false, status: this.keep(body), extended: false };
  }

  /**
   * Connects this browser with an emailed link's token. A manage link also signs out every other
   * browser of the pass (`signedOut`: how many, or true when the gateway gives no count).
   */
  async redeem(
    token: string,
    label: string,
  ): Promise<{ status: PassStatus | null; signedOut: number | boolean }> {
    const { body } = await this.call('/v1/pass/link/redeem', { body: { token, label } });
    const s = (body as { signedOut?: unknown } | null)?.signedOut;
    const signedOut = typeof s === 'number' && s >= 0 ? s : s === true;
    return { status: this.keep(body), signedOut };
  }

  /** Emails a connect link to `email` (the gateway answers the same whether a pass exists). */
  async requestLink(email: string): Promise<void> {
    await this.call('/v1/pass/link/request', { body: { email } });
  }

  /**
   * This browser's pass (cached for the session unless `fresh`), or null without one. A token the
   * gateway no longer knows (revoked, reset elsewhere) is forgotten.
   */
  async status(fresh = false): Promise<PassStatus | null> {
    if (!this.token()) return null;
    if (!fresh) {
      // stored by this or an older version of the site: read it like a gateway answer
      const cached = parseStatus(readStatusCache<unknown>());
      if (cached) return cached;
    }
    try {
      const { body } = await this.call('/v1/pass/status', { method: 'GET', auth: true });
      const s = parseStatus(body);
      if (s) {
        writeStatusCache(s);
        writeLastStatus(s);
      }
      return s;
    } catch (e) {
      // a definite "no such pass": forget it here
      if (e instanceof PassError && e.code === 'PASS_REQUIRED') {
        writePassToken(null);
        return null;
      }
      // unreachable, busy or failing (no answer about the pass): what this browser last saw
      const last = parseStatus(readLastStatus<{ expiresAt: string }>());
      if (last && isTransient(e)) return { ...last, stale: true };
      throw e;
    }
  }

  async devices(): Promise<PassDevice[]> {
    const { body } = await this.call('/v1/pass/devices', { method: 'GET', auth: true });
    const list = (body as { devices?: unknown } | null)?.devices;
    if (!Array.isArray(list)) return [];
    return list.flatMap((d: Record<string, unknown>) =>
      d && typeof d.id === 'string'
        ? [
            {
              id: d.id,
              label: typeof d.label === 'string' && d.label ? d.label : 'Browser',
              createdAt: typeof d.createdAt === 'string' ? d.createdAt : '',
              lastSeenAt: typeof d.lastSeenAt === 'string' ? d.lastSeenAt : null,
              current: d.current === true,
            },
          ]
        : [],
    );
  }

  async revoke(id: string): Promise<void> {
    await this.call('/v1/pass/devices/revoke', { body: { id }, auth: true });
    clearStatusCache();
  }

  /** Gives this browser a new token (the old one stops working everywhere). */
  async reset(): Promise<void> {
    const { body } = await this.call('/v1/pass/reset', { body: {}, auth: true });
    const t = (body as { token?: unknown } | null)?.token;
    if (!validToken(t)) throw new PassError('UNAVAILABLE', 200);
    writePassToken(t);
  }

  /**
   * The gateway's mode (`dev`, `pass`, `closed`...) and, in pass mode, this browser's pass
   * (`active`, `expired` or `none`) from `/v1/health`; nulls when unknown.
   */
  async health(devToken?: string): Promise<{ mode: string | null; pass: PassState | null }> {
    const t = this.token();
    try {
      const res = await this.fetchFn(`${this.url}/v1/health`, {
        method: 'GET',
        headers: {
          ...(devToken ? { 'x-dev-token': devToken } : {}),
          ...(t ? { 'x-pass-token': t } : {}),
        },
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
      const body = (await res.json()) as { mode?: unknown; pass?: unknown } | null;
      const pass = body?.pass;
      return {
        mode: typeof body?.mode === 'string' ? body.mode : null,
        pass: pass === 'active' || pass === 'expired' || pass === 'none' ? pass : null,
      };
    } catch {
      return { mode: null, pass: null };
    }
  }

  /** The gateway's mode only (see `health`). */
  async mode(devToken?: string): Promise<string | null> {
    return (await this.health(devToken)).mode;
  }

  /** Forgets the pass in this browser only (nothing is sent). */
  forget(): void {
    writePassToken(null);
  }

  /** Saves a returned token and status. */
  private keep(body: unknown): PassStatus | null {
    const o = (body ?? {}) as { token?: unknown; status?: unknown };
    if (!validToken(o.token)) throw new PassError('UNAVAILABLE', 200);
    writePassToken(o.token);
    const s = parseStatus(o.status);
    if (s) {
      writeStatusCache(s);
      writeLastStatus(s);
    }
    return s;
  }
}

const fmtTime = (iso: string | undefined): string => {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return 'tomorrow';
  return new Date(t).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
};

/** A pass error in plain words. */
export function passMessage(e: unknown): { title: string; detail: string } {
  const code = e instanceof PassError ? e.code : 'UNAVAILABLE';
  switch (code) {
    case 'PASS_REQUIRED':
      return {
        title: 'This needs a pass',
        detail: 'Get Premium or Max, or connect this browser with the link we emailed you.',
      };
    case 'PLAN_TOO_LOW':
      return {
        title: `This needs ${(e as PassError).needed === 'premium' ? 'Premium' : 'Max'}`,
        detail: 'Your pass does not include this tool. Max includes every tool.',
      };
    case 'PASS_EXPIRED':
      return {
        title: 'Your pass has ended',
        detail: 'Get a new pass to keep using the paid tools. Nothing renews on its own.',
      };
    case 'LIMIT_REACHED':
      if ((e as PassError).limit === 'failures')
        return {
          title: 'Too many failed AI runs today',
          detail:
            'To keep things fair, AI runs stop after too many failures in a day. Please try again tomorrow.',
        };
      return {
        title: 'You have used today’s AI runs',
        detail: `Your pass allows a fixed number of AI runs a day. They start again at ${fmtTime((e as PassError).resetsAt)}.`,
      };
    case 'DEVICE_LIMIT':
      return {
        title: 'This pass is already in 3 browsers',
        detail:
          'Open SlideDeck in one of them, go to Your pass and remove a browser you no longer use, then open this link again.',
      };
    case 'BAD_LINK':
      return {
        title: 'This link does not work any more',
        detail: 'Links work once and for a short time. Ask for a new one below.',
      };
    case 'ALREADY_CLAIMED':
      return {
        title: 'This payment is already connected',
        detail:
          'Another browser was connected with it. To use your pass here, ask for a link by email.',
      };
    case 'NOT_FOUND':
      return {
        title: 'We could not find this payment',
        detail: 'If you paid, check your email for the link we sent, or write to us.',
      };
    case 'BAD_REQUEST':
      return { title: 'Check your details', detail: 'Enter a valid email address and try again.' };
    case 'PAYMENTS_UNAVAILABLE':
      return {
        title: 'Payments are not open yet',
        detail: 'Nothing was charged. Please try again soon.',
      };
    case 'BUSY':
      return { title: 'Too many tries', detail: 'Please wait a minute and try again.' };
    case 'NETWORK':
      return {
        title: 'We could not reach our server',
        detail: 'Check your internet connection and try again.',
      };
    default:
      return {
        title: 'Something went wrong',
        detail: 'Please try again in a few minutes. Nothing was charged.',
      };
  }
}
