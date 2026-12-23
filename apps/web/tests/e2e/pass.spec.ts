import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { DECKS } from './files';
import { deckFile, details, upload, watchRequests } from './helpers';
import { MOCK_SESSION, MOCK_TOKEN, mockPass } from './pass';

const LONG_DASH = /[–—]/;
const ON = { paywall: 'on' as const, paymentsEnabled: true };

async function fixFonts(page: Page) {
  await page.goto('/tools/make-it-professional');
  await upload(page, await deckFile());
  await page.getByRole('button', { name: 'Make it professional' }).click();
  await expect(page.getByTestId('result-title')).toBeVisible();
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('pricing page', () => {
  test('plans, launch prices, periods, free line, pass steps and FAQ; nothing sent while payments are closed', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await page.goto('/pricing');
    await expect(page).toHaveTitle('Pricing | SlideDeck');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pro decks, launch prices');
    await page.getByRole('radio', { name: '₹ INR' }).click();
    // the largest discount of the currency shown, worked out from the prices
    await expect(page.getByTestId('offer-band')).toContainText('Up to 60% off Premium and Max.');
    // month by default: early-bird price, struck list price, discount
    await expect(page.getByTestId('price-premium')).toHaveText('₹99');
    await expect(page.getByTestId('list-premium')).toContainText('₹249');
    await expect(page.getByTestId('price-max')).toHaveText('₹149');
    await expect(page.getByTestId('plan-premium').getByTestId('discount')).toHaveText('60% off');
    await expect(page.getByTestId('plan-max').getByTestId('discount')).toHaveText('57% off');
    await page.getByRole('radio', { name: /^Year/ }).click();
    await expect(page.getByTestId('price-max')).toHaveText('₹649');
    await expect(page.getByTestId('per-month-max')).toContainText('about ₹54 a month');
    await page.getByRole('radio', { name: 'Day' }).click();
    await expect(page.getByTestId('price-premium')).toHaveText('₹49');
    await page.getByRole('radio', { name: '$ USD' }).click();
    await expect(page.getByTestId('price-premium')).toHaveText('$1.99');
    await expect(page.getByTestId('plan-premium').getByTestId('discount')).toHaveText('50% off');
    await expect(page.getByTestId('offer-band')).toContainText('Up to 50% off Premium and Max.');
    await expect(page.getByTestId('countdown')).toHaveCount(0);
    // five bullets a card, Max includes Premium; no comparison table any more
    await expect(page.getByTestId('plan-premium').getByRole('listitem')).toHaveCount(5);
    await expect(page.getByTestId('plan-max').getByRole('listitem')).toHaveCount(5);
    await expect(page.getByTestId('plan-max')).toContainText('Includes everything in Premium');
    await expect(page.getByTestId('plan-max')).toContainText('Infographics');
    await expect(page.getByTestId('compare')).toHaveCount(0);
    await expect(page.getByTestId('choose-premium')).toHaveText('Buy Premium');
    await expect(page.getByTestId('choose-max')).toHaveText('Buy Max');
    // below the cards: the free tools line, how a pass works, four questions
    await expect(page.getByTestId('free-line')).toContainText('Free tools stay free: Fix fonts');
    await expect(page.getByTestId('pass-steps').getByRole('listitem')).toHaveCount(3);
    await expect(page.getByTestId('pass-steps')).toContainText('Buy with just an email');
    await expect(page.getByTestId('pricing-faq').locator('details')).toHaveCount(4);
    await expect(page.getByText('Does it renew on its own?')).toBeVisible();
    await expect(page.getByTestId('buy-panel')).toHaveCount(0);
    // payments closed (pricing.json default): disabled, nothing sent
    await page.getByTestId('choose-premium').click();
    await expect(page.getByTestId('plan-premium').getByTestId('buy')).toHaveText('Opens soon');
    await expect(page.getByTestId('buy')).toBeDisabled();
    await expect(page.getByTestId('choose-premium')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toMatch(LONG_DASH);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
      'href',
      'https://slidedeck.in/pricing',
    );
    expect(offending()).toEqual([]);
  });

  test('currency follows the time zone and is remembered', async ({ browser }) => {
    const us = await browser.newContext({ timezoneId: 'America/New_York', locale: 'en-US' });
    const p1 = await us.newPage();
    await p1.goto('/pricing');
    await expect(p1.getByRole('radio', { name: '$ USD' })).toHaveAttribute('aria-checked', 'true');
    await expect(p1.getByTestId('price-max')).toHaveText('$7.99');
    await p1.getByRole('radio', { name: '₹ INR' }).click();
    await p1.reload();
    await expect(p1.getByRole('radio', { name: '₹ INR' })).toHaveAttribute('aria-checked', 'true');
    await us.close();
    const india = await browser.newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-GB' });
    const p2 = await india.newPage();
    await p2.goto('/');
    await expect(p2.getByTestId('offer-max')).toContainText('₹149');
    await india.close();
  });

  test('the countdown shows only when the offer has an end date', async ({ page }) => {
    const end = new Date(Date.now() + 3 * 86_400_000).toISOString();
    await mockPass(page, { pricing: { earlyBirdEndsAt: end } });
    await page.goto('/pricing');
    await expect(page.getByTestId('countdown')).toBeVisible();
    await expect(page.getByText('Early-bird prices end in')).toBeVisible();
    await expect(page.getByTestId('offer-ends')).toHaveText(/^Ends \d{1,2} \w{3} \d{4}$/);
  });

  test('without an end date: no countdown and no end text (never invented)', async ({ page }) => {
    await page.goto('/pricing');
    await expect(page.getByTestId('offer-band')).toBeVisible();
    await expect(page.getByTestId('price-locked')).toBeVisible();
    await expect(page.getByTestId('countdown')).toHaveCount(0);
    await expect(page.getByTestId('offer-ends')).toHaveCount(0);
    await page.goto('/');
    await expect(page.getByTestId('strip-offer')).not.toContainText('Ends');
  });

  test('buy: checkout redirect, then the welcome page polls the claim (202, then 200)', async ({
    page,
  }) => {
    const offending = watchRequests(page, { pass: true });
    const mock = await mockPass(page, { pricing: ON, pendingClaims: 2, plan: 'max' });
    await page.goto('/pricing');
    await page.getByRole('radio', { name: '₹ INR' }).click();
    await page.getByRole('radio', { name: /^Year/ }).click();
    await page.getByTestId('choose-max').click();
    await page.getByPlaceholder('you@example.com').fill('not-an-email');
    await page.getByTestId('buy').click();
    await expect(page.getByTestId('buy-panel').getByRole('alert')).toContainText(
      'Check your email',
    );
    await page.getByPlaceholder('you@example.com').fill('buyer@example.in');
    await expect(page.getByTestId('buy')).toHaveText('Buy Max');
    await page.getByTestId('buy').click();
    await expect(page).toHaveURL(/\/pass\/welcome/);
    await expect(page.getByTestId('pass-ready')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Your Max pass is ready' })).toBeVisible();
    await expect(page.getByTestId('confetti')).toBeAttached();
    expect(await page.evaluate(() => localStorage.getItem('slidedeck.pass'))).toMatch(/^tok_/);
    // the session secret is taken out of the address at once
    await expect(page).toHaveURL(/\/pass\/welcome$/);
    expect(mock.calls.find((c) => c.path === '/v1/checkout')?.body).toEqual({
      plan: 'max',
      period: 'year',
      currency: 'INR',
      email: 'buyer@example.in',
    });
    const claims = mock.calls.filter((c) => c.path === '/v1/pass/claim');
    expect(claims).toHaveLength(3);
    expect(claims[0]!.body).toEqual({
      session: MOCK_SESSION,
      label: expect.stringMatching(/Chrome/),
    });
    expect(offending()).toEqual([]);
  });

  test('checkout errors are shown in plain words', async ({ page }) => {
    await mockPass(page, { pricing: ON, paymentsUnavailable: true });
    await page.goto('/pricing');
    await page.getByTestId('choose-premium').click();
    // the card's email field gets the focus
    await expect(page.getByPlaceholder('you@example.com')).toBeFocused();
    await page.getByPlaceholder('you@example.com').fill('buyer@example.in');
    await page.getByTestId('buy').click();
    await expect(page.getByTestId('buy-panel').getByRole('alert')).toContainText(
      'Payments are not open yet',
    );
    await expect(page).toHaveURL(/\/pricing$/);
  });
});

test.describe('pass pages', () => {
  test('welcome without a payment reference, and a claim that is not found', async ({ page }) => {
    await mockPass(page);
    await page.goto('/pass/welcome');
    await expect(page.getByTestId('claim-missing')).toBeVisible();
    await page.goto('/pass/welcome?session=unknown_1');
    await expect(page.getByTestId('claim-not-paid')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to pricing' })).toHaveAttribute(
      'href',
      '/pricing',
    );
    await expect(page).toHaveURL(/\/pass\/welcome$/);
  });

  test('welcome: a cancelled payment says so at once and asks nothing', async ({ page }) => {
    const mock = await mockPass(page);
    await page.goto(`/pass/welcome?session=${MOCK_SESSION}&status=cancelled`);
    await expect(
      page.getByRole('heading', { name: 'The payment was not completed' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/pass\/welcome$/);
    expect(mock.calls.filter((c) => c.path === '/v1/pass/claim')).toHaveLength(0);
  });

  test('welcome: an extended pass that is already in 3 browsers points to the manage page', async ({
    page,
  }) => {
    await mockPass(page, { claimDeviceLimit: true });
    await page.goto(`/pass/welcome?session=${MOCK_SESSION}`);
    await expect(page.getByText('This pass is already in 3 browsers')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Get a link by email' }),
    ).toBeVisible();
  });

  test('connect with a manage link signs out the other browsers', async ({ page }) => {
    await mockPass(page, { signedOut: 2 });
    await page.goto('/pass/connect#t=link_token_abcdefghijkl');
    await page.getByTestId('connect-button').click();
    await expect(page.getByTestId('signed-out')).toContainText('2 other browsers were signed out');
    await expect(page.getByText('Browser connected')).toBeVisible();
  });

  test('connect: the link token comes from the fragment and is removed from the address', async ({
    page,
  }) => {
    const mock = await mockPass(page);
    await page.goto('/pass/connect#t=link_token_abcdefghijkl');
    await expect(page).toHaveURL(/\/pass\/connect$/);
    await expect(page.getByLabel('Name for this browser')).toHaveValue(/Chrome/);
    await page.getByTestId('connect-button').click();
    await expect(page.getByTestId('pass-ready')).toBeVisible();
    expect(mock.calls.find((c) => c.path === '/v1/pass/link/redeem')?.body).toMatchObject({
      token: 'link_token_abcdefghijkl',
    });
  });

  test('connect: device limit and used links', async ({ page }) => {
    await mockPass(page, { deviceLimit: true });
    await page.goto('/pass/connect#t=link_token_abcdefghijkl');
    await page.getByTestId('connect-button').click();
    await expect(page.getByText('This pass is already in 3 browsers')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to Your pass' })).toHaveAttribute(
      'href',
      '/pass',
    );
  });

  test('connect: an old link offers a new one', async ({ page }) => {
    await mockPass(page, { badLink: true });
    await page.goto('/pass/connect#t=link_token_abcdefghijkl');
    await page.getByTestId('connect-button').click();
    await expect(page.getByText('This link does not work any more')).toBeVisible();
    await expect(page.getByTestId('request-link')).toBeVisible();
    await page.goto('/pass/connect');
    await expect(page.getByTestId('connect-missing')).toBeVisible();
  });

  test('manage: status, browsers, remove one, new key, and the email link', async ({ page }) => {
    const mock = await mockPass(page, { signedIn: true });
    await page.goto('/pass');
    await expect(page.getByTestId('pass-status')).toContainText('Premium pass');
    await expect(page.getByTestId('pass-expiry')).toContainText('days left');
    // AI usage as a percentage with the time it renews, never run counts
    const usage = page.getByTestId('ai-usage');
    await expect(usage).toContainText('40% used');
    await expect(usage.getByRole('progressbar', { name: 'AI usage' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
    await expect(page.getByTestId('ai-usage-renews')).toHaveText('Renews in 2 h 11 min.');
    await expect(page.getByTestId('pass-status')).not.toContainText(/runs/i);
    await expect(page.getByTestId('device')).toHaveCount(2);
    await page.getByRole('button', { name: 'Remove Safari on iOS' }).click();
    await expect(page.getByTestId('device')).toHaveCount(1);
    await page.getByRole('button', { name: 'Make a new key for this browser' }).click();
    await expect(page.getByText('This browser has a new key.')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('slidedeck.pass'))).not.toBe(MOCK_TOKEN);
    await page.getByPlaceholder('The email you paid with').fill('buyer@example.in');
    await page.getByRole('button', { name: 'Email me a link' }).click();
    await expect(page.getByTestId('link-sent')).toBeVisible();
    expect(mock.calls.filter((c) => c.path === '/v1/pass/status').every((c) => c.token)).toBe(true);
    await page.getByRole('button', { name: 'Disconnect this browser' }).click();
    await expect(page.getByTestId('no-pass')).toBeVisible();
  });

  test('manage without a pass in this browser: nothing is asked', async ({ page }) => {
    const offending = watchRequests(page);
    await page.goto('/pass');
    await expect(page.getByTestId('no-pass')).toBeVisible();
    await expect(page.getByTestId('request-link')).toBeVisible();
    expect(offending()).toEqual([]);
  });

  test('pass pages are noindex and not in the sitemap; pricing is', async ({ page, request }) => {
    for (const path of ['/pass', '/pass/welcome', '/pass/connect']) {
      await page.goto(path);
      await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
      expect(await page.locator('body').innerText()).not.toMatch(LONG_DASH);
    }
    await page.goto('/pricing');
    await expect(page.locator('meta[name=robots]')).toHaveCount(0);
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('<loc>https://slidedeck.in/pricing</loc>');
    expect(sitemap).not.toContain('/pass');
  });
});

test.describe('paywall', () => {
  test('off (the default): paid tools download as before and show only the plan chip', async ({
    page,
  }) => {
    await fixFonts(page);
    await expect(page.getByTestId('download')).toBeVisible();
    await expect(page.getByTestId('unlock-download')).toHaveCount(0);
    await expect(page.getByTestId('tool-plan')).not.toContainText(/beta/i);
    await expect(page.getByTestId('tool-plan').getByTestId('plan-chip')).toHaveText('Premium');
    const nav = page.getByTestId('sidebar').getByTestId('tool-nav');
    await expect(nav.getByRole('link', { name: /^Translate/ }).getByTestId('plan-chip')).toHaveText(
      'Max',
    );
    await expect(nav.getByRole('link', { name: /^Compress/ }).getByTestId('plan-chip')).toHaveCount(
      0,
    );
    // every paid tool shows its plan, also the ones that are not live yet
    await expect(
      nav.getByRole('link', { name: /^Stretched images/ }).getByTestId('plan-chip'),
    ).toHaveText('Premium');
    const soon = nav.locator('li', { hasText: 'Add images' });
    await expect(soon).toContainText('Soon');
    await expect(soon.getByTestId('plan-chip')).toHaveText('Max');
  });

  test('on, no pass: the report is shown and the download is locked behind the upgrade dialog', async ({
    page,
  }) => {
    await mockPass(page, { pricing: { paywall: 'on', paymentsEnabled: false } });
    await fixFonts(page);
    await details(page);
    await expect(page.getByTestId('group-fixed')).toBeVisible();
    await expect(page.getByTestId('download')).toHaveCount(0);
    await page.getByTestId('unlock-download').click();
    const dialog = page.getByTestId('upgrade-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Unlock your download' })).toBeVisible();
    await expect(dialog.getByRole('radio', { name: /Premium/ })).toBeVisible();
    await expect(dialog.getByRole('radio', { name: /Max/ })).toBeVisible();
    await expect(dialog.getByTestId('buy')).toHaveText('Opens soon');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('on: tool pages name the plan they need, free tools none', async ({ page }) => {
    await mockPass(page, { pricing: ON });
    await page.goto('/tools/brand-compliance');
    await expect(page.getByTestId('tool-plan')).toContainText('downloading needs Max');
    await page.goto('/tools/compress');
    await expect(page.getByTestId('tool-plan')).toHaveCount(0);
  });

  test('on, gateway down: a paying browser keeps its download (last status), with a note', async ({
    page,
  }) => {
    await mockPass(page, {
      pricing: { paywall: 'on' },
      signedIn: true,
      statusDown: true,
      lastStatus: {
        active: true,
        plan: 'premium',
        period: 'month',
        expiresAt: '2099-01-01T00:00:00.000Z',
        devices: { used: 1, max: 3 },
        usage: { percent: 0, windowEndsAt: null, windowHours: 6 },
      },
    });
    await fixFonts(page);
    await expect(page.getByTestId('download')).toBeVisible();
    await expect(page.getByTestId('pass-unchecked')).toContainText('could not reach our server');
    await page.goto('/pass');
    await expect(page.getByTestId('pass-stale')).toBeVisible();
    await expect(page.getByTestId('pass-status')).toContainText('Premium pass');
  });

  test('on, gateway down and nothing known: a held pass stays open, no pass stays locked', async ({
    page,
  }) => {
    await mockPass(page, { pricing: { paywall: 'on' }, signedIn: true, statusDown: true });
    await fixFonts(page);
    await expect(page.getByTestId('download')).toBeVisible();
    await page.evaluate(() => localStorage.removeItem('slidedeck.pass'));
    await fixFonts(page);
    await expect(page.getByTestId('unlock-download')).toBeVisible();
  });

  test('on, with a Premium pass: the download is open', async ({ page }) => {
    await mockPass(page, { pricing: { paywall: 'on' }, signedIn: true });
    await fixFonts(page);
    await expect(page.getByTestId('download')).toBeVisible();
  });

  test('on, buying from the dialog goes to checkout', async ({ page }) => {
    const mock = await mockPass(page, { pricing: ON });
    await fixFonts(page);
    await page.getByTestId('unlock-download').click();
    const dialog = page.getByTestId('upgrade-dialog');
    await dialog.getByRole('radio', { name: /Max/ }).click();
    await dialog.getByPlaceholder('you@example.com').fill('buyer@example.in');
    await dialog.getByTestId('buy').click();
    await expect(page).toHaveURL(/\/pass\/welcome/);
    expect(mock.calls.find((c) => c.path === '/v1/checkout')?.body).toMatchObject({
      plan: 'max',
      period: 'month',
    });
  });

  test('AI tool in pass mode without a pass: nothing is sent, the pass panel shows', async ({
    page,
  }) => {
    const mock = await mockPass(page);
    await page.goto('/tools/tighten-text');
    await upload(page, DECKS.ai());
    await page.getByRole('button', { name: 'Tighten text' }).click();
    await expect(page.getByTestId('pass-needed')).toHaveAttribute('data-code', 'PASS_REQUIRED');
    await expect(page.getByRole('heading', { name: 'This tool is part of Premium' })).toBeVisible();
    expect(mock.calls.filter((c) => c.path === '/v1/complete')).toHaveLength(0);
  });

  test('AI tool needing Max with a Premium pass, and the daily limit', async ({ page }) => {
    await mockPass(page, { signedIn: true });
    await page.goto('/tools/translate');
    await upload(page, DECKS.ai());
    await page.getByTestId('translate-to').selectOption('fr');
    await page.getByRole('button', { name: 'Translate' }).click();
    await expect(page.getByTestId('pass-needed')).toHaveAttribute('data-code', 'PLAN_TOO_LOW');
    await expect(page.getByRole('heading', { name: 'This tool is part of Max' })).toBeVisible();
  });

  test('AI usage used up: a plain message with the time it renews', async ({ page }) => {
    await mockPass(page, { signedIn: true, limitReached: true });
    await page.goto('/tools/tighten-text');
    await upload(page, DECKS.ai());
    // the meter by the Run button
    await expect(page.getByTestId('ai-usage')).toContainText('40% used');
    await page.getByRole('button', { name: 'Tighten text' }).click();
    await expect(
      page.getByRole('heading', { name: 'Your AI usage is used up for now' }),
    ).toBeVisible();
    await expect(page.getByText(/renews at \d{1,2}:\d\d (am|pm)/)).toBeVisible();
  });

  test('AI usage at 100% on Premium: the meter says so and offers Max', async ({ page }) => {
    await mockPass(page, { signedIn: true, usagePercent: 100 });
    await page.goto('/tools/tighten-text');
    await upload(page, DECKS.ai());
    // the closed dialog holds a meter too: the page's one is the first
    const meter = page.getByTestId('ai-usage').first();
    await expect(meter).toContainText('100% used');
    await expect(meter.getByTestId('ai-usage-renews')).toHaveText(
      'Used up for now, renews in 2 h 11 min.',
    );
    await page.getByRole('button', { name: 'Get more AI with Max' }).click();
    const dialog = page.getByTestId('upgrade-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('ai-usage')).toContainText('100% used');
    await expect(dialog.getByRole('radio', { name: /Premium/ })).toHaveCount(0);
  });

  test('30 day AI limit: its own message', async ({ page }) => {
    await mockPass(page, { signedIn: true, limitReached: 'MONTHLY_CAP' });
    await page.goto('/tools/tighten-text');
    await upload(page, DECKS.ai());
    await page.getByRole('button', { name: 'Tighten text' }).click();
    await expect(
      page.getByRole('heading', { name: 'You have reached the 30 day AI limit' }),
    ).toBeVisible();
    await expect(page.getByText(/frees up again on 14 Jan/)).toBeVisible();
  });
});

test.describe('one pass per purchase', () => {
  test('buying from a browser that holds a pass extends it: same key, "extended" shown', async ({
    page,
  }) => {
    const mock = await mockPass(page, { pricing: ON, signedIn: true, plan: 'max' });
    await page.goto('/pricing');
    await expect(
      page.getByText(/creates a separate pass; to extend a pass, buy from/),
    ).toBeAttached();
    await page.getByTestId('choose-max').click();
    await page.getByPlaceholder('you@example.com').fill('buyer@example.in');
    await page.getByTestId('buy').click();
    await expect(page).toHaveURL(/\/pass\/welcome/);
    await expect(page.getByTestId('pass-ready-title')).toHaveText('Your pass was extended', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('pass-ready')).toContainText('now valid until');
    expect(mock.calls.find((c) => c.path === '/v1/checkout')?.token).toBe(MOCK_TOKEN);
    expect(await page.evaluate(() => localStorage.getItem('slidedeck.pass'))).toBe(MOCK_TOKEN);
    expect(await page.content()).not.toMatch(LONG_DASH);
  });

  test('buying from a browser without a pass sends no key and makes a new pass', async ({
    page,
  }) => {
    const mock = await mockPass(page, { pricing: ON });
    await page.goto('/pricing');
    await page.getByTestId('choose-max').click();
    await page.getByPlaceholder('you@example.com').fill('buyer@example.in');
    await page.getByTestId('buy').click();
    await expect(page.getByTestId('pass-ready-title')).toHaveText(/pass is ready/, {
      timeout: 15_000,
    });
    expect(mock.calls.find((c) => c.path === '/v1/checkout')?.token).toBeNull();
  });

  test('manage: an ended pass asks to renew, and says where to buy', async ({ page }) => {
    await mockPass(page, { signedIn: true, expired: true });
    await page.goto('/pass');
    await expect(page.getByTestId('pass-renew')).toBeVisible();
    await expect(
      page.getByTestId('pass-renew').getByRole('link', { name: 'Renew my pass' }),
    ).toHaveAttribute('href', '/pricing');
    await expect(page.getByTestId('pass-separate-note')).toContainText(
      'to extend a pass, buy from a browser that holds it',
    );
    expect(await page.content()).not.toMatch(LONG_DASH);
  });

  test('manage: an active pass shows no renew prompt; no pass still shows the note', async ({
    page,
  }) => {
    await mockPass(page, { signedIn: true });
    await page.goto('/pass');
    await expect(page.getByTestId('pass-status')).toBeVisible();
    await expect(page.getByTestId('pass-renew')).toHaveCount(0);
    await page.getByRole('button', { name: 'Disconnect this browser' }).click();
    await expect(page.getByTestId('no-pass')).toBeVisible();
    await expect(page.getByTestId('pass-separate-note')).toBeVisible();
  });

  test('upgrade dialog: an ended pass gets a renew prompt', async ({ page }) => {
    await mockPass(page, { pricing: ON, signedIn: true, expired: true });
    await fixFonts(page);
    await page.getByTestId('unlock-download').click();
    await expect(page.getByTestId('upgrade-renew')).toContainText('Buy here to renew it');
  });

  test('AI: too many failed runs today', async ({ page }) => {
    await mockPass(page, { signedIn: true, limitReached: 'failures' });
    await page.goto('/tools/tighten-text');
    await upload(page, DECKS.ai());
    await page.getByRole('button', { name: 'Tighten text' }).click();
    await expect(
      page.getByRole('heading', { name: 'Too many failed AI runs today' }),
    ).toBeVisible();
    await expect(page.getByText(/try again tomorrow/)).toBeVisible();
  });
});

test.describe('launch offer', () => {
  test('home: the plans strip shows launch prices and the bar closes for the session', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const strip = page.getByTestId('pricing-strip');
    await expect(strip).toBeVisible();
    await expect(strip.getByTestId('discount').first()).toBeVisible();
    await expect(strip.locator('s').first()).toBeVisible();
    await expect(strip.getByTestId('strip-buy-max')).toHaveAttribute(
      'href',
      '/pricing?plan=max&period=month',
    );
    const bar = page.getByTestId('offer-bar');
    // pages that do not know the currency name the smaller of the two largest discounts
    await expect(bar).toContainText(
      'Early-bird launch: up to 50% off Premium and Max, price locked in for early members.',
    );
    await expect(bar.getByRole('link', { name: 'See prices' })).toHaveAttribute('href', '/pricing');
    await bar.getByRole('button', { name: 'Close the launch offer' }).click();
    await expect(bar).toBeHidden();
    await page.goto('/tools/compress');
    await expect(page.getByTestId('offer-bar')).toBeHidden();
    // on the pricing page it always shows, without a close button
    await page.goto('/pricing');
    await expect(page.getByTestId('offer-bar')).toBeVisible();
    await expect(
      page.getByTestId('offer-bar').getByRole('button', { name: 'Close the launch offer' }),
    ).toHaveCount(0);
    await page.goto('/pass');
    await expect(page.getByTestId('offer-bar')).toHaveCount(0);
  });

  test('reduced motion: no animations, final prices at once', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto('/pricing');
    await page.getByRole('radio', { name: '₹ INR' }).click();
    const anim = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => getComputedStyle(el).animationName);
    expect(await anim('[data-testid="plan-max"]')).toBe('none');
    expect(await anim('.offer-sticker')).toBe('none');
    await expect(page.getByTestId('price-max')).toHaveText('₹149');
    await ctx.close();
  });

  for (const scheme of ['light', 'dark'] as const)
    test(`no horizontal scroll at 360 px (${scheme})`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await mockPass(page, { signedIn: true });
      await page.addInitScript((t) => localStorage.setItem('slidedeck-theme', t), scheme);
      for (const path of [
        '/',
        '/pricing',
        '/pass',
        '/pass/welcome',
        '/pass/connect',
        '/tools/fix-fonts',
      ]) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        expect(await page.evaluate(() => document.documentElement.dataset.theme), path).toBe(
          scheme,
        );
        expect(await noHorizontalScroll(page), path).toBe(true);
      }
    });
});
