import { expect, test } from './fixtures';
import { deckFile, upload } from './helpers';
import { SHOWCASE } from '../../src/lib/showcase';

/** The hero shows a card for each of the first 8 showcase pairs. */
const CARDS = Math.min(SHOWCASE.length, 8);
import { LIVE_TOOLS, toolHref } from '../../src/lib/tools';

/** En and em dashes, never used on the site. */
const LONG_DASH = new RegExp('[\\u2013\\u2014]');

const PAGES = [
  '/',
  '/tools',
  '/tools/fix-fonts',
  '/pricing',
  '/pass',
  '/about',
  '/help',
  '/feedback',
];

test.describe('hero slide cards', () => {
  test('desktop: every card floats around the hero, lazy below the first two', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const cards = page.getByTestId('hero-card');
    await expect(cards).toHaveCount(CARDS);
    for (let i = 0; i < CARDS; i++) await expect(cards.nth(i)).toBeVisible();
    // the cards never cover the headline, the chat bar or the drop zone
    const center = [
      await page.getByRole('heading', { level: 1 }).boundingBox(),
      await page.getByTestId('slidey-bar').boundingBox(),
      await page.getByTestId('dropzone').boundingBox(),
    ];
    for (let i = 0; i < CARDS; i++) {
      const c = (await cards.nth(i).boundingBox())!;
      for (const b of center)
        expect(c.x + c.width <= b!.x || c.x >= b!.x + b!.width, `card ${i}`).toBe(true);
    }
    const imgs = page.getByTestId('hero-cards').locator('.card-front img');
    await expect(imgs.nth(0)).toHaveAttribute('loading', 'eager');
    await expect(imgs.nth(1)).toHaveAttribute('loading', 'eager');
    await expect(imgs.nth(2)).toHaveAttribute('loading', 'lazy');
    for (const attr of ['width', 'height']) await expect(imgs.nth(0)).toHaveAttribute(attr, /\d+/);
  });

  test('hover flips a card to after, with a chip that opens the tool', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const card = page.getByTestId('hero-card').first();
    await expect(card).toHaveAttribute('data-flipped', 'false');
    // the cards drift, so hover by position (Playwright waits for still elements otherwise)
    const at = (await card.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await expect(card).toHaveAttribute('data-flipped', 'true');
    const chip = card.getByTestId('hero-card-chip');
    await expect(chip).toHaveText(SHOWCASE[0]!.label);
    await expect(chip).toHaveAttribute('href', `/tools/${SHOWCASE[0]!.toolSlug}`);
    await page.mouse.move(640, 790);
    await expect(card).toHaveAttribute('data-flipped', 'false');
  });

  test('keyboard: focus flips a card, Tab reaches its chip, Enter opens the tool', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const card = page.getByTestId('hero-card').nth(1);
    await expect(card).toHaveAccessibleName(new RegExp(SHOWCASE[1]!.label));
    await card.focus();
    await expect(card).toHaveAttribute('data-flipped', 'true');
    await page.keyboard.press('Tab');
    await expect(card.getByTestId('hero-card-chip')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/tools/${SHOWCASE[1]!.toolSlug}$`));
  });

  test('pointer parallax on large screens', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const list = page.getByTestId('hero-cards');
    // keep moving until the page has hydrated and the cards follow
    await expect
      .poll(async () => {
        await page.mouse.move(400, 120);
        await page.mouse.move(1200, 600, { steps: 4 });
        return list.evaluate((el) => el.style.getPropertyValue('--px'));
      })
      .not.toBe('');
  });

  test('reduced motion: still cards, the after side shows without turning', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto('/');
    const item = page.getByTestId('hero-card-item').first();
    const drift = item.locator('.hero-card-drift');
    expect(await drift.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    const card = page.getByTestId('hero-card').first();
    await card.hover();
    await expect(card).toHaveAttribute('data-flipped', 'true');
    const inner = card.locator('.card-flip-inner');
    expect(await inner.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    const back = card.locator('.card-back');
    await expect(back).toHaveCSS('opacity', '1');
    await page.mouse.move(400, 120);
    await page.mouse.move(1200, 600, { steps: 4 });
    expect(
      await page.getByTestId('hero-cards').evaluate((el) => el.style.getPropertyValue('--px')),
    ).toBe('');
    await context.close();
  });

  test('phones: three smaller cards under the drop zone, tap to turn', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 780 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto('/');
    const items = page.getByTestId('hero-card-item');
    let visible = 0;
    for (let i = 0; i < (await items.count()); i++) if (await items.nth(i).isVisible()) visible++;
    expect(visible).toBe(3);
    const drop = (await page.getByTestId('dropzone').boundingBox())!;
    const first = page.getByTestId('hero-card').first();
    const c = (await first.boundingBox())!;
    expect(c.y).toBeGreaterThan(drop.y + drop.height);
    expect(c.width).toBeLessThan(130);
    await first.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const t = (await first.boundingBox())!;
    await page.touchscreen.tap(t.x + t.width / 2, t.y + t.height / 2);
    await expect(first).toHaveAttribute('data-flipped', 'true');
    await context.close();
  });
});

test.describe('shared tool layout', () => {
  test('every live tool page has the header and the three steps', async ({ page }) => {
    for (const tool of LIVE_TOOLS) {
      const path = toolHref(tool);
      await page.goto(path);
      await expect(page.getByTestId('tool-layout'), path).toBeVisible();
      await expect(
        page.getByTestId('page-header').getByRole('heading', { level: 1 }),
      ).toBeVisible();
      const stages = page.getByTestId('tool-stages');
      await expect(stages.getByRole('listitem'), path).toHaveCount(3);
      await expect(stages, path).toHaveAttribute('data-stage', 'upload');
      await expect(stages.locator('[aria-current="step"]'), path).toHaveAttribute(
        'data-stage-id',
        'upload',
      );
      await expect(page.getByTestId('tool-workspace').locator('[data-step]'), path).toHaveCount(1);
    }
  });

  test('the steps follow the tool: add, options, result', async ({ page }) => {
    await page.goto('/tools/fix-fonts');
    const stages = page.getByTestId('tool-stages');
    await expect(stages).toHaveAttribute('data-stage', 'upload');
    await upload(page, await deckFile());
    await expect(stages).toHaveAttribute('data-stage', 'options');
    await page.getByRole('button', { name: 'Fix fonts' }).click();
    await expect(page.getByTestId('download')).toBeVisible();
    await expect(stages).toHaveAttribute('data-stage', 'result');
  });

  test('fixer options sit in a closed Customise; the defaults run in one click', async ({
    page,
  }) => {
    await page.goto('/tools/colours-and-theme');
    await upload(page, await deckFile());
    const box = page.getByTestId('customise');
    await expect(box).toBeVisible();
    await expect(box).not.toHaveAttribute('open', '');
    await expect(page.getByLabel('Keep my theme colours')).toBeHidden();
    await page.getByRole('button', { name: 'Fix colours' }).click();
    await expect(page.getByTestId('result-title')).toBeVisible();
  });
});

test.describe('refresh basics', () => {
  test('no horizontal scroll at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const path of [...PAGES, '/tools/translate', '/tools/merge', '/nope']) {
      await page.goto(path);
      const wide = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(wide, path).toBe(false);
    }
  });

  test('no long dashes in any page text', async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      const text = await page.locator('body').innerText();
      expect(text, path).not.toMatch(LONG_DASH);
    }
  });
});
