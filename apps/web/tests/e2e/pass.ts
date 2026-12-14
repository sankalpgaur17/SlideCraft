import type { Page, Route } from '@playwright/test';
import type { AiRequest } from '@slidecraft/tools';
import { mockAnswer } from '../unit/ai-mock';
import { createPassMock, MOCK_TOKEN } from '../unit/pass-mock';
import type { PassMockOptions } from '../unit/pass-mock';
import { MOCK_GATEWAY_PATH } from './helpers';

export { MOCK_SESSION, MOCK_TOKEN } from '../unit/pass-mock';

const MAX_TASKS = new Set(['translate', 'speakerNotes', 'dataToChart']);

export interface MockPassOptions extends PassMockOptions {
  /** e2e overrides of pricing.json (`slidedeck.pricingTest`, honoured on localhost only). */
  pricing?: { paywall?: 'on' | 'off'; paymentsEnabled?: boolean; earlyBirdEndsAt?: string | null };
  /** Start with this browser already holding a pass of `plan`. */
  signedIn?: boolean;
  /** A status this browser saw earlier (`slidedeck.passLast`). */
  lastStatus?: Record<string, unknown>;
  /**
   * `/v1/complete` answers 429 LIMIT_REACHED: the window (true, renews in 2 h 10 min), the
   * cap on failed runs a day (`failures`) or the 30 day cap (`MONTHLY_CAP`).
   */
  limitReached?: boolean | 'failures' | 'MONTHLY_CAP';
}

/**
 * Points the site at a mock gateway on its own origin that answers the pass endpoints (scripted
 * in `tests/unit/pass-mock.ts`) and, in pass mode, `/v1/complete` only for a valid pass of the
 * task's plan. Returns the mock (its `calls` list every request).
 */
export async function mockPass(page: Page, o: MockPassOptions = {}) {
  const mock = createPassMock(o);
  if (o.signedIn) mock.tokens.add(MOCK_TOKEN);
  await page.addInitScript(
    ({ path, pricing, token, last }) => {
      if (last && !sessionStorage.getItem('e2e.last')) {
        localStorage.setItem('slidedeck.passLast', JSON.stringify(last));
        sessionStorage.setItem('e2e.last', '1');
      }
      localStorage.setItem('slidedeck.aiGatewayTest', path);
      if (pricing) localStorage.setItem('slidedeck.pricingTest', JSON.stringify(pricing));
      // once per tab: a later reset or disconnect must stick across navigations
      if (token && !sessionStorage.getItem('e2e.seeded')) {
        localStorage.setItem('slidedeck.pass', token);
        sessionStorage.setItem('e2e.seeded', '1');
      }
    },
    {
      path: MOCK_GATEWAY_PATH,
      pricing: o.pricing ?? null,
      token: o.signedIn ? MOCK_TOKEN : null,
      last: o.lastStatus ?? null,
    },
  );
  await page.context().route(`**${MOCK_GATEWAY_PATH}/v1/**`, async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice(MOCK_GATEWAY_PATH.length);
    const headers = req.headers();
    const body = req.postData() ? (JSON.parse(req.postData()!) as unknown) : undefined;
    if (path === '/v1/complete') {
      const token = headers['x-pass-token'];
      mock.calls.push({ method: 'POST', path, body, token: token ?? null });
      if (o.mode === 'dev')
        return route.fulfill({ status: 200, json: mockAnswer(body as AiRequest) });
      if (!token || !mock.tokens.has(token))
        return route.fulfill({ status: 401, json: { error: 'PASS_REQUIRED' } });
      if (o.expired) return route.fulfill({ status: 402, json: { error: 'PASS_EXPIRED' } });
      if (MAX_TASKS.has((body as AiRequest).task) && (o.plan ?? 'premium') !== 'max')
        return route.fulfill({ status: 403, json: { error: 'PLAN_TOO_LOW', needed: 'max' } });
      if (o.limitReached)
        return route.fulfill({
          status: 429,
          json: {
            error: 'LIMIT_REACHED',
            limit: o.limitReached === true ? 'runs' : o.limitReached,
            resetsAt:
              o.limitReached === true
                ? new Date(Date.now() + 130 * 60_000).toISOString()
                : '2027-01-14T00:00:00.000Z',
          },
        });
      return route.fulfill({ status: 200, json: mockAnswer(body as AiRequest) });
    }
    const r = mock.handle(req.method(), path, headers, body);
    return route.fulfill({ status: r.status, json: r.json });
  });
  return mock;
}
