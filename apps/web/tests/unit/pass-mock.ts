// A scripted stand-in for the gateway's pass endpoints (API contract of the passes design),
// shared by the unit tests (as a `fetch`) and the e2e tests (as a `page.route` handler).

export interface PassMockOptions {
  /** Plan of the pass that checkout, claim and redeem create. */
  plan?: 'premium' | 'max';
  /** Claims answered 202 (payment not confirmed yet) before the 200. */
  pendingClaims?: number;
  /** The link redeem says all 3 browsers are in use. */
  deviceLimit?: boolean;
  /** The claim says the (extended) pass already has 3 browsers. */
  claimDeviceLimit?: boolean;
  /** Redeem signs out the other browsers (a manage link). */
  signedOut?: number;
  /** The link token is unknown or used. */
  badLink?: boolean;
  /** `/v1/pass/status` fails with 503 (the gateway or its database is down). */
  statusDown?: boolean;
  /** The pass has ended. */
  expired?: boolean;
  /** Where checkout sends the browser (default: the welcome page with a session id). */
  checkoutUrl?: string;
  /** Checkout answers 503 PAYMENTS_UNAVAILABLE. */
  paymentsUnavailable?: boolean;
  /** `/v1/health` mode (default `pass`). */
  mode?: 'pass' | 'dev' | 'closed';
  /** AI usage in the window, percent (default 40; 0: no window running). */
  usagePercent?: number;
}

export interface PassMock {
  handle(
    method: string,
    path: string,
    headers: Record<string, string>,
    body: unknown,
  ): { status: number; json: unknown };
  /** Every call, in order: method, path and body. */
  calls: { method: string; path: string; body: unknown; token: string | null }[];
  /** Device tokens the mock has issued (still valid). */
  tokens: Set<string>;
}

export const MOCK_TOKEN = 'tok_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
/** The 43-character secret the gateway puts in the return address. */
export const MOCK_SESSION = 'sess_BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
export const MOCK_EXPIRES = '2027-01-08T10:00:00.000Z';

export function createPassMock(o: PassMockOptions = {}): PassMock {
  const plan = o.plan ?? 'premium';
  const tokens = new Set<string>();
  const calls: PassMock['calls'] = [];
  let pending = o.pendingClaims ?? 0;
  let claimed = false;
  // a checkout that carried this browser's key extends that pass: the claim answers without a token
  let extending = false;
  let n = 0;
  let devices = [
    {
      id: 'dev_1',
      label: 'Chrome on Windows',
      createdAt: '2026-12-09T10:00:00.000Z',
      lastSeenAt: '2026-12-09T11:00:00.000Z',
    },
    {
      id: 'dev_2',
      label: 'Safari on iOS',
      createdAt: '2026-12-09T12:00:00.000Z',
      lastSeenAt: null,
    },
  ];
  const issue = () => {
    const t = `${MOCK_TOKEN.slice(0, -2)}${String(n++).padStart(2, '0')}`;
    tokens.add(t);
    return t;
  };
  const status = () => ({
    active: !o.expired,
    plan,
    period: 'month',
    expiresAt: MOCK_EXPIRES,
    devices: { used: devices.length, max: 3 },
    usage: {
      percent: o.usagePercent ?? 40,
      // the window ends 2 h 10 min (and a few seconds) after this answer
      windowEndsAt:
        (o.usagePercent ?? 40) > 0
          ? new Date(Date.now() + 130 * 60_000 + 20_000).toISOString()
          : null,
      windowHours: 6,
    },
  });
  return {
    calls,
    tokens,
    handle(method, path, headers, body) {
      const token = headers['x-pass-token'] ?? null;
      calls.push({ method, path, body, token });
      const b = (body ?? {}) as Record<string, unknown>;
      const authed = token !== null && tokens.has(token);
      switch (`${method} ${path}`) {
        case 'GET /v1/health':
          return {
            status: 200,
            json: {
              ok: true,
              mode: o.mode ?? 'pass',
              ready: o.mode === 'dev' || (o.mode !== 'closed' && authed && !o.expired),
              ...((o.mode ?? 'pass') === 'pass'
                ? { pass: authed ? (o.expired ? 'expired' : 'active') : 'none' }
                : {}),
            },
          };
        case 'POST /v1/checkout':
          if (o.paymentsUnavailable)
            return { status: 503, json: { error: 'PAYMENTS_UNAVAILABLE' } };
          if (typeof b.email !== 'string' || !b.email.includes('@'))
            return { status: 400, json: { error: 'BAD_REQUEST' } };
          extending = authed;
          return {
            status: 200,
            json: {
              url: o.checkoutUrl ?? `/pass/welcome?session=${MOCK_SESSION}`,
            },
          };
        case 'POST /v1/pass/claim':
          if (b.session !== MOCK_SESSION) return { status: 404, json: { error: 'NOT_FOUND' } };
          if (pending > 0) {
            pending--;
            return { status: 202, json: { pending: true } };
          }
          if (o.claimDeviceLimit) return { status: 409, json: { error: 'DEVICE_LIMIT' } };
          if (claimed) return { status: 409, json: { error: 'ALREADY_CLAIMED' } };
          claimed = true;
          if (extending) return { status: 200, json: { extended: true, status: status() } };
          return { status: 200, json: { token: issue(), status: status() } };
        case 'POST /v1/pass/link/request':
          return { status: 200, json: { ok: true } };
        case 'POST /v1/pass/link/redeem':
          if (o.badLink) return { status: 400, json: { error: 'BAD_LINK' } };
          if (o.deviceLimit) return { status: 409, json: { error: 'DEVICE_LIMIT' } };
          return {
            status: 200,
            json: {
              token: issue(),
              status: status(),
              ...(o.signedOut !== undefined ? { signedOut: o.signedOut } : {}),
            },
          };
        case 'GET /v1/pass/status':
          if (o.statusDown) return { status: 503, json: { error: 'PASSES_UNAVAILABLE' } };
          return authed
            ? { status: 200, json: status() }
            : { status: 401, json: { error: 'PASS_REQUIRED' } };
        case 'GET /v1/pass/devices':
          if (!authed) return { status: 401, json: { error: 'PASS_REQUIRED' } };
          return {
            status: 200,
            json: { devices: devices.map((d, i) => ({ ...d, current: i === 0 })) },
          };
        case 'POST /v1/pass/devices/revoke':
          if (!authed) return { status: 401, json: { error: 'PASS_REQUIRED' } };
          devices = devices.filter((d) => d.id !== b.id);
          return { status: 200, json: { ok: true } };
        case 'POST /v1/pass/reset': {
          if (!authed || !token) return { status: 401, json: { error: 'PASS_REQUIRED' } };
          tokens.delete(token);
          return { status: 200, json: { token: issue() } };
        }
        default:
          return { status: 404, json: { error: 'NOT_FOUND' } };
      }
    },
  };
}

/** The mock as a `fetch` for the unit tests (`base` is the gateway address). */
export function passFetch(mock: PassMock, base: string) {
  return async (input: string, init: RequestInit): Promise<Response> => {
    const path = input.slice(base.length);
    const headers = Object.fromEntries(
      Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [
        k.toLowerCase(),
        v,
      ]),
    );
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    const r = mock.handle(init.method ?? 'GET', path, headers, body);
    return new Response(JSON.stringify(r.json), {
      status: r.status,
      headers: { 'content-type': 'application/json' },
    });
  };
}
