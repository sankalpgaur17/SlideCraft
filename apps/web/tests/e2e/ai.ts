import type { Page, Route } from '@playwright/test';
import type { AiRequest } from '@slidecraft/tools';
import { mockAnswer } from '../unit/ai-mock';
import { MOCK_GATEWAY_PATH } from './helpers';

export type GatewayMode = 'ok' | 'closed' | 'busy' | 'offline';

/**
 * Points the AI pages at a mock gateway on the site's own origin (the same-origin test hook in
 * `features/ai-tools/config.ts`) and answers `POST /v1/complete` with the scripted answers of
 * `tests/unit/ai-mock.ts`, or with a closed (402), busy (429) or unreachable gateway. Returns the
 * requests the gateway received.
 */
export async function mockGateway(page: Page, mode: GatewayMode = 'ok') {
  const seen: AiRequest[] = [];
  await page.addInitScript((path) => {
    localStorage.setItem('slidedeck.aiGatewayTest', path);
  }, MOCK_GATEWAY_PATH);
  await page.context().route(`**${MOCK_GATEWAY_PATH}/v1/complete`, async (route: Route) => {
    const req = JSON.parse(route.request().postData() ?? '{}') as AiRequest;
    seen.push(req);
    if (mode === 'offline') return route.abort('internetdisconnected');
    if (mode === 'closed')
      return route.fulfill({ status: 402, json: { error: 'AI_NOT_SWITCHED_ON' } });
    if (mode === 'busy')
      return route.fulfill({
        status: 429,
        headers: { 'retry-after': '60' },
        json: { error: 'RATE_LIMITED' },
      });
    return route.fulfill({ status: 200, json: mockAnswer(req) });
  });
  return seen;
}
