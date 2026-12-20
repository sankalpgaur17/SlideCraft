import type { Route } from '@playwright/test';
import { AI_GATEWAY_ORIGIN } from '../../scripts/ai-gateway-config.mjs';
import { expect, test } from './fixtures';
import { mockGateway } from './ai';
import { DECKS, download } from './files';
import { details, MOCK_GATEWAY_PATH, upload, watchRequests } from './helpers';
import { NAME_REASON } from '../unit/ai-mock';

const AI_PRIVACY =
  'Your file stays on your device. Short snippets of slide text, such as flagged words, are sent to our AI to check the findings. We do not store them, but the free AI models we use may keep what they receive.';
const FALLBACK = 'AI check was not available, rules only.';

const decoder = new TextDecoder();

test.describe('Quality scan: free AI check', () => {
  test('with a gateway: the AI line and the dismissed findings, no pass needed', async ({
    page,
  }) => {
    const seen = await mockGateway(page);
    const offending = watchRequests(page, { ai: true });
    await page.goto('/tools/quality-scan');
    await expect(page.getByText(AI_PRIVACY)).toBeVisible();
    await upload(page, DECKS.spelling());
    await expect(page.getByTestId('score-card')).toBeVisible({ timeout: 30_000 });
    const ai = page.getByTestId('scan-ai');
    await expect(ai).toHaveAttribute('data-status', 'used');
    await expect(page.getByTestId('scan-ai-line')).toHaveText(
      /^AI checked \d+ findings?, dismissed [1-9]\d*\.$/,
    );
    expect(seen.length).toBeGreaterThan(0);
    for (const req of seen) expect(req).toMatchObject({ task: 'scanJudge', sensitive: false });
    const dismissed = page.getByTestId('scan-dismissed');
    await expect(dismissed).toContainText('Checked by AI: not a problem');
    await dismissed.evaluate((el) => ((el as HTMLDetailsElement).open = true));
    await expect(dismissed).toContainText('"Teh" is not in the dictionary');
    await expect(dismissed).toContainText(` - ${NAME_REASON}`);
    // the misspelling stays listed, with its fix tool
    const consistency = page.getByTestId('category-consistency');
    await consistency.evaluate((el) => ((el as HTMLDetailsElement).open = true));
    await expect(consistency).toContainText('"recieve" is not in the dictionary');
    await expect(consistency).not.toContainText('"Teh"');
    const out = await download(page);
    expect(decoder.decode(out.bytes)).toContain('## Checked by AI');
    expect(offending()).toEqual([]);
  });

  test('without a reachable gateway: the rules report, nothing sent', async ({ page }) => {
    const completions: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/v1/complete')) completions.push(r.url());
    });
    if (AI_GATEWAY_ORIGIN)
      await page
        .context()
        .route(`${AI_GATEWAY_ORIGIN}/**`, (route) => route.abort('internetdisconnected'));
    const offending = watchRequests(page);
    await page.goto('/tools/quality-scan');
    await upload(page, DECKS.spelling());
    await expect(page.getByTestId('score-card')).toBeVisible({ timeout: 30_000 });
    await details(page);
    await expect(page.getByTestId('category-consistency')).toBeVisible();
    await expect(page.getByTestId('scan-dismissed')).toHaveCount(0);
    await expect(page.getByTestId('scan-ai-line')).toHaveCount(0);
    // a configured gateway that cannot be reached: the calm rules-only note
    if (AI_GATEWAY_ORIGIN)
      await expect(page.getByTestId('scan-ai')).toHaveAttribute('data-status', 'fallback');
    else await expect(page.getByTestId('scan-ai')).toHaveCount(0);
    expect(completions).toEqual([]);
    expect(offending()).toEqual([]);
  });

  test('a busy gateway (429 AI_BUSY): the calm note and the rules report', async ({ page }) => {
    await page.addInitScript((path) => {
      localStorage.setItem('slidedeck.aiGatewayTest', path);
    }, MOCK_GATEWAY_PATH);
    let calls = 0;
    await page
      .context()
      .route(`**${MOCK_GATEWAY_PATH}/v1/health`, (route: Route) =>
        route.fulfill({ status: 200, json: { ok: true, mode: 'pass', ready: false, scan: true } }),
      );
    await page.context().route(`**${MOCK_GATEWAY_PATH}/v1/complete`, (route: Route) => {
      calls++;
      return route.fulfill({
        status: 429,
        headers: { 'retry-after': '1' },
        json: { error: 'AI_BUSY' },
      });
    });
    await page.goto('/tools/quality-scan');
    await upload(page, DECKS.spelling());
    await expect(page.getByTestId('score-card')).toBeVisible({ timeout: 30_000 });
    const note = page.getByTestId('scan-ai');
    await expect(note).toHaveAttribute('data-status', 'fallback');
    await expect(note).toContainText(FALLBACK);
    await expect(note).toContainText('busy');
    await expect(page.getByTestId('scan-dismissed')).toHaveCount(0);
    await expect(page.getByTestId('error')).toHaveCount(0);
    const consistency = page.getByTestId('category-consistency');
    await consistency.evaluate((el) => ((el as HTMLDetailsElement).open = true));
    await expect(consistency).toContainText('"Teh"');
    // asked once more after the retry-after, then no more
    expect(calls).toBe(2);
  });
});
