import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';
import { MOCK_GATEWAY_PATH, watchRequests } from './helpers';

const GREETING =
  'Hi, I am Slidey, the AI helper of SlideDeck. Tell me what you want to change in your slides and I will point you to the right tool.';
const RESTING = 'Slidey is resting, here are my best matches.';

interface Seen {
  body: Record<string, unknown>;
  headers: Record<string, string>;
}

/**
 * Points Slidey at a mock gateway on the site's origin. `ok`: health ready and an AI answer;
 * `busy`: 429; `offline`: no connection. A pass and a dev token are in the browser, to prove
 * Slidey never sends them.
 */
async function mockSlidey(page: Page, mode: 'ok' | 'busy' | 'offline') {
  const seen: Seen[] = [];
  await page.addInitScript((path) => {
    localStorage.setItem('slidedeck.aiGatewayTest', path);
    localStorage.setItem('slidedeck.devToken', 'dev-secret');
    localStorage.setItem('slidedeck.pass', 'tok_secret');
  }, MOCK_GATEWAY_PATH);
  await page
    .context()
    .route(`**${MOCK_GATEWAY_PATH}/v1/health`, (route: Route) =>
      mode === 'offline'
        ? route.abort('internetdisconnected')
        : route.fulfill({ status: 200, json: { ok: true, mode: 'dev', ready: true } }),
    );
  await page.context().route(`**${MOCK_GATEWAY_PATH}/v1/complete`, (route: Route) => {
    seen.push({
      body: JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>,
      headers: route.request().headers(),
    });
    if (mode === 'offline') return route.abort('internetdisconnected');
    if (mode === 'busy')
      return route.fulfill({ status: 429, headers: { 'retry-after': '5' }, json: {} });
    return route.fulfill({
      status: 200,
      json: {
        output: {
          reply: 'Translate keeps your layout and works in 10 languages.',
          tools: ['translate', 'spelling-and-consistency'],
        },
        usage: { inputTokens: 10, outputTokens: 10 },
        model: 'mock',
      },
    });
  });
  return seen;
}

test.describe('Slidey', () => {
  test('the launcher is on every page, bottom-right, never over the sidebar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const path of ['/', '/tools', '/pricing', '/tools/fix-fonts', '/about', '/help']) {
      await page.goto(path);
      const launcher = page.getByRole('button', { name: 'Ask Slidey, AI assistant' });
      await expect(launcher, path).toBeVisible();
      const box = (await launcher.boundingBox())!;
      expect(box.x + box.width, path).toBeGreaterThan(1280 - 40);
      expect(box.x + box.width, path).toBeLessThanOrEqual(1280);
      expect(box.y + box.height, path).toBeGreaterThan(760);
      // clear of the sidebar and of its theme switch
      const sidebar = (await page.getByTestId('sidebar').boundingBox())!;
      expect(box.x, path).toBeGreaterThan(sidebar.x + sidebar.width);
      // the opened panel sits in the same corner
      await launcher.click();
      const panel = (await page.getByTestId('slidey-panel').boundingBox())!;
      expect(panel.x + panel.width, path).toBeGreaterThan(1280 - 40);
      expect(panel.x, path).toBeGreaterThan(sidebar.x + sidebar.width);
      await page.keyboard.press('Escape');
    }
  });

  test('mobile: the launcher is bottom-right and leaves the end of the page readable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const path of ['/', '/tools/compress', '/pricing']) {
      await page.goto(path);
      const launcher = page.getByRole('button', { name: 'Ask Slidey, AI assistant' });
      await expect(launcher).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const l = (await launcher.boundingBox())!;
      expect(l.x + l.width).toBeGreaterThan(360 - 24);
      expect(l.y + l.height).toBeGreaterThan(780 - 24);
      const last = (await page.locator('footer p').last().boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual(l.y);
    }
  });

  test('opens and closes: dialog, greeting, privacy, focus trap, Escape', async ({ page }) => {
    await page.goto('/tools');
    const launcher = page.getByRole('button', { name: 'Ask Slidey, AI assistant' });
    await launcher.click();
    const panel = page.getByRole('dialog', { name: /Slidey/ });
    await expect(panel).toBeVisible();
    await expect(launcher).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByText(GREETING)).toBeVisible();
    await expect(
      panel.getByText('Slidey sees only what you type here, never your slides.'),
    ).toBeVisible();
    await expect(panel.getByRole('img', { name: 'Slidey, AI assistant' })).toBeVisible();
    await expect(panel.getByLabel('Message to Slidey')).toBeFocused();
    // focus stays in the panel
    for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
    expect(await panel.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(launcher).toBeFocused();
    // the keyboard opens it too, and the close button closes it
    await page.keyboard.press('Enter');
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Close Slidey' }).click();
    await expect(panel).toBeHidden();
  });

  test('asks the AI with no pass and no dev token, and shows its tools', async ({ page }) => {
    const seen = await mockSlidey(page, 'ok');
    const offending = watchRequests(page, { ai: true });
    await page.goto('/');
    await page.getByRole('button', { name: 'Ask Slidey, AI assistant' }).click();
    const panel = page.getByTestId('slidey-panel');
    await panel
      .getByLabel('Message to Slidey')
      .fill(
        'my boss says the deck feels off and I have an hour before the meeting, where do I start',
      );
    await panel.getByRole('button', { name: 'Send' }).click();
    await expect(panel.getByTestId('slidey-user')).toHaveText(
      'my boss says the deck feels off and I have an hour before the meeting, where do I start',
    );
    const answer = panel.getByTestId('slidey-answer');
    await expect(answer).toHaveAttribute('data-source', 'ai');
    await expect(answer).toContainText('Translate keeps your layout');
    const tools = answer.getByTestId('slidey-tool');
    await expect(tools).toHaveCount(2);
    await expect(tools.first()).toContainText('Translate');
    await expect(tools.first().getByTestId('plan-chip')).toHaveText('Max');
    await expect(tools.first().getByTestId('ai-badge')).toBeVisible();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.body).toMatchObject({
      task: 'slidey',
      sensitive: false,
      input: {
        conversation: [
          {
            role: 'user',
            text: 'my boss says the deck feels off and I have an hour before the meeting, where do I start',
          },
        ],
      },
    });
    expect(seen[0]!.headers['x-pass-token']).toBeUndefined();
    expect(seen[0]!.headers['x-dev-token']).toBeUndefined();
    // a tool card goes to the tool and closes the panel
    await tools.first().click();
    await expect(page).toHaveURL(/\/tools\/translate$/);
    await expect(panel).toBeHidden();
    // the same first question again, after a reload: answered from this browser's cache
    await page.reload();
    await page.getByRole('button', { name: 'Ask Slidey, AI assistant' }).click();
    await panel
      .getByLabel('Message to Slidey')
      .fill(
        'My boss says the deck feels off and i have an hour before the meeting, where do i start!',
      );
    await page.keyboard.press('Enter');
    await expect(panel.getByTestId('slidey-answer')).toContainText('Translate keeps your layout');
    expect(seen).toHaveLength(1);
    expect(offending()).toEqual([]);
  });

  test('home chat bar: a typed message and an example chip open the panel and ask', async ({
    page,
  }) => {
    const seen = await mockSlidey(page, 'ok');
    await page.goto('/');
    const bar = page.getByTestId('slidey-bar');
    await bar
      .getByPlaceholder('Tell Slidey what to change in your slide')
      .fill('my slides feel messy and I am not sure what is wrong with them');
    await bar.getByRole('button', { name: 'Ask' }).click();
    const panel = page.getByTestId('slidey-panel');
    await expect(panel.getByTestId('slidey-user')).toHaveText(
      'my slides feel messy and I am not sure what is wrong with them',
    );
    await expect(panel.getByTestId('slidey-answer')).toHaveCount(1);
    await panel
      .getByLabel('Message to Slidey')
      .fill('and what about the numbers on the slides, are they fine');
    await page.keyboard.press('Enter');
    await expect(panel.getByTestId('slidey-user')).toHaveCount(2);
    await expect(panel.getByTestId('slidey-answer')).toHaveCount(2);
    // the second question carries the conversation so far
    expect((seen[1]!.body.input as { conversation: unknown[] }).conversation).toHaveLength(3);
  });

  for (const mode of ['busy', 'offline'] as const)
    test(`falls back to the rules when the gateway is ${mode}`, async ({ page }) => {
      await mockSlidey(page, mode);
      await page.goto('/pricing');
      await page.getByRole('button', { name: 'Ask Slidey, AI assistant' }).click();
      const panel = page.getByTestId('slidey-panel');
      await panel.getByRole('button', { name: 'My file is too big to email' }).click();
      const answer = panel.getByTestId('slidey-answer');
      await expect(answer).toHaveAttribute('data-source', 'rules');
      await expect(answer).toContainText(RESTING);
      await expect(answer.getByTestId('slidey-tool').first()).toContainText('Compress');
    });

  test('works with no network at all (rules only)', async ({ page, context }) => {
    await page.goto('/tools/merge');
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Ask Slidey, AI assistant' }).click();
    const panel = page.getByTestId('slidey-panel');
    await panel.getByLabel('Message to Slidey').fill('combine two decks into one');
    await page.keyboard.press('Enter');
    const answer = panel.getByTestId('slidey-answer');
    await expect(answer).toContainText(RESTING);
    await expect(answer.getByTestId('slidey-tool').first()).toContainText('Merge');
    await context.setOffline(false);
  });

  test('reduced motion: no blinking, no hero animation', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto('/');
    const anim = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => getComputedStyle(el).animationName);
    expect(await anim('.slidey-eyes')).toBe('none');
    expect(await anim('.ba-scene')).toBe('none');
    expect(await anim('.offer-sticker')).toBe('none');
    await ctx.close();
  });
});
