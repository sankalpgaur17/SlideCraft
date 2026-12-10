import { isEmail } from './crypto.js';
import { isCurrency, isPeriod, isPlan, RATE } from './plans.js';
import type { PassService, Reply } from './service.js';

/** Browser endpoints of the passes, with their method. All need an allowed `Origin`. */
export const PASS_ROUTES: Record<string, 'GET' | 'POST'> = {
  '/v1/checkout': 'POST',
  '/v1/pass/claim': 'POST',
  '/v1/pass/status': 'GET',
  '/v1/pass/link/request': 'POST',
  '/v1/pass/link/redeem': 'POST',
  '/v1/pass/devices': 'GET',
  '/v1/pass/devices/revoke': 'POST',
  '/v1/pass/reset': 'POST',
};
export const WEBHOOK_ROUTE = '/v1/webhooks/dodo';

/** Endpoints anyone may call (no pass token): limited per IP. */
const OPEN = new Set([
  '/v1/checkout',
  '/v1/pass/claim',
  '/v1/pass/link/request',
  '/v1/pass/link/redeem',
]);

const r = (
  status: number,
  body: Record<string, unknown>,
  headers?: Record<string, string>,
): Reply => (headers ? { status, body, headers } : { status, body });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export interface PassCall {
  path: string;
  ip: string;
  token: string | null;
  /** Parsed JSON body (POST), or undefined when it was not JSON. */
  body: unknown;
  /** Runs work after the answer (the Worker's `waitUntil`), or awaits it. */
  later: (work: Promise<void>) => Promise<void>;
}

/** Answers one browser pass endpoint (origin, method and size are checked by the caller). */
export async function passRoute(service: PassService, c: PassCall): Promise<Reply> {
  if (OPEN.has(c.path)) {
    const ip = await service.allow(`ip:${c.ip}`, RATE.ipPerMinute);
    if (!ip.ok) return r(429, { error: 'RATE_LIMITED' }, { 'retry-after': String(ip.retryAfterS) });
    const b = c.body;
    if (!isRecord(b)) return r(400, { error: 'BAD_REQUEST' });
    switch (c.path) {
      case '/v1/checkout':
        if (!isPlan(b.plan) || !isPeriod(b.period) || !isCurrency(b.currency) || !isEmail(b.email))
          return r(400, { error: 'BAD_REQUEST' });
        // a browser that holds a pass sends its token: the purchase then extends that pass
        return service.checkout(
          { plan: b.plan, period: b.period, currency: b.currency, email: b.email },
          c.ip,
          c.token,
        );
      case '/v1/pass/claim':
        return service.claim(b.session, b.label);
      case '/v1/pass/link/request':
        if (!isEmail(b.email)) return r(400, { error: 'BAD_REQUEST' });
        // the answer never says whether the address has a pass, and does not wait for the mail
        await c.later(service.requestLink(b.email));
        return r(200, { ok: true });
      default:
        return service.redeem(b.token, b.label);
    }
  }
  const s = await service.session(c.token);
  if (!s) {
    if (c.token !== null) {
      const guess = await service.allow(`badtoken:${c.ip}`, RATE.badTokenPerMinute);
      if (!guess.ok)
        return r(429, { error: 'RATE_LIMITED' }, { 'retry-after': String(guess.retryAfterS) });
    }
    return r(401, { error: 'PASS_REQUIRED' });
  }
  switch (c.path) {
    case '/v1/pass/status':
      return r(200, await service.statusOf(s.pass));
    case '/v1/pass/devices':
      return service.devices(s);
    case '/v1/pass/devices/revoke':
      return service.revoke(s, isRecord(c.body) ? c.body.id : undefined);
    default:
      return service.reset(s);
  }
}

/** `POST /v1/webhooks/dodo`: verified, idempotent by delivery id, retried by the provider on 5xx. */
export async function webhookRoute(
  service: PassService,
  headers: Headers,
  body: string,
  now: number,
  log: (m: string) => void,
): Promise<Reply> {
  const payments = service.payments;
  if (!payments) return r(503, { error: 'PAYMENTS_UNAVAILABLE' });
  const event = await payments.parseWebhook(headers, body, now);
  if (!event) return r(401, { error: 'BAD_SIGNATURE' });
  if (!(await service.markWebhookSeen(event.id))) return r(200, { ok: true, duplicate: true });
  try {
    await service.handleEvent(event);
    return r(200, { ok: true });
  } catch (e) {
    await service.forgetWebhook(event.id);
    log(`pass: webhook handling failed (${e instanceof Error ? e.name : 'error'})`);
    return r(500, { error: 'INTERNAL' });
  }
}
