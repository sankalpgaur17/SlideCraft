import { expect, test } from './fixtures';
import { deckFile, upload } from './helpers';
import type { Page } from '@playwright/test';
import { SHOWCASE } from '../../src/lib/showcase';
import { captionOf, TIMING } from '../../src/lib/showcase-player';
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

const hero = (page: Page) => page.getByTestId('before-after');

test.describe('hero before/after', () => {
  test('plays by itself: before, sweep, after, then the next scenario', async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const fig = hero(page);
    await expect(fig).toHaveAttribute('data-ready', 'true');
    await expect(fig).toHaveAttribute('data-index', '0');
    await expect(fig).toHaveAttribute('data-phase', 'before');
    // the pointer stays off the slide (hover pauses)
    await page.mouse.move(5, 895);
    await page.clock.runFor(TIMING.before + 50);
    await expect(fig).toHaveAttribute('data-phase', 'sweep');
    await page.clock.runFor(TIMING.sweep + 50);
    await expect(fig).toHaveAttribute('data-phase', 'after');
    await expect(page.getByTestId('ba-slider')).toHaveAttribute('aria-valuenow', '100');
    await page.clock.runFor(TIMING.after + 50);
    await expect(fig).toHaveAttribute('data-index', '1');
    await expect(fig).toHaveAttribute('data-phase', 'before');
    await expect(page.getByTestId('ba-caption')).toHaveText(captionOf(SHOWCASE[1]!));
  });

  test('pauses while the pointer is over it', async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const fig = hero(page);
    await expect(fig).toHaveAttribute('data-ready', 'true');
    await page.getByTestId('ba-frame').hover();
    await expect(fig).toHaveAttribute('data-paused', 'true');
    await page.clock.runFor(TIMING.before * 3);
    await expect(fig).toHaveAttribute('data-phase', 'before');
    await page.mouse.move(5, 895);
    await expect(fig).toHaveAttribute('data-paused', 'false');
    await page.clock.runFor(TIMING.before + 50);
    await expect(fig).toHaveAttribute('data-phase', 'sweep');
  });

  test('reduced motion: the fixed slide, no animation, dots switch', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto('/');
    const fig = hero(page);
    await expect(fig).toHaveAttribute('data-ready', 'true');
    await expect(fig).toHaveAttribute('data-phase', 'after');
    await expect(fig).toHaveAttribute('data-paused', 'true');
    await expect(page.getByTestId('ba-state')).toHaveText('After');
    const scene = page.getByTestId('ba-scene');
    expect(await scene.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    expect(
      await page
        .getByTestId('hero-marker')
        .locator('path')
        .evaluate((el) => getComputedStyle(el).animationName),
    ).toBe('none');
    const dots = page.getByTestId('ba-dots').getByRole('button');
    await dots.nth(0).focus();
    await page.keyboard.press('ArrowRight');
    await expect(fig).toHaveAttribute('data-index', '1');
    await expect(dots.nth(1)).toBeFocused();
    await expect(dots.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(fig).toHaveAttribute('data-phase', 'after');
    await context.close();
  });

  test('the caption links to the tool', async ({ page }) => {
    await page.goto('/');
    const chip = page.getByTestId('ba-chip');
    await expect(chip).toHaveAttribute('href', `/tools/${SHOWCASE[0]!.toolSlug}`);
    await expect(chip).toContainText(captionOf(SHOWCASE[0]!));
    await chip.click();
    await expect(page).toHaveURL(new RegExp(`/tools/${SHOWCASE[0]!.toolSlug}$`));
  });

  test('the divider: keyboard (slider role) and pointer drag', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(hero(page)).toHaveAttribute('data-ready', 'true');
    const slider = page.getByTestId('ba-slider');
    await expect(slider).toHaveAttribute('role', 'slider');
    await expect(slider).toHaveAccessibleName(new RegExp(SHOWCASE[0]!.tool));
    await slider.focus();
    await expect(hero(page)).toHaveAttribute('data-paused', 'true');
    await page.keyboard.press('End');
    await expect(slider).toHaveAttribute('aria-valuenow', '100');
    await page.keyboard.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuenow', '95');
    await page.keyboard.press('PageDown');
    await expect(slider).toHaveAttribute('aria-valuenow', '75');
    await page.keyboard.press('Home');
    await expect(slider).toHaveAttribute('aria-valuenow', '0');
    const box = (await page.getByTestId('ba-frame').boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    const v = Number(await slider.getAttribute('aria-valuenow'));
    expect(v).toBeGreaterThan(65);
    expect(v).toBeLessThan(75);
  });

  test('only the first pair loads up front; the slide is large and readable', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const imgs = page.getByTestId('ba-scene').locator('img');
    await expect(imgs).toHaveCount(2);
    for (let i = 0; i < 2; i++) await expect(imgs.nth(i)).toHaveAttribute('loading', 'eager');
    const frame = (await page.getByTestId('ba-frame').boundingBox())!;
    expect(frame.width).toBeGreaterThanOrEqual(560);
    expect(frame.width / frame.height).toBeCloseTo(16 / 9, 1);
    // nothing floats over the headline, the chat bar or the drop zone
    await expect(page.locator('.hero-card')).toHaveCount(0);
  });

  test('phones: the slide sits above the drop zone, full width', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto('/');
    const drop = (await page.getByTestId('dropzone').boundingBox())!;
    const frame = (await page.getByTestId('ba-frame').boundingBox())!;
    expect(frame.y + frame.height).toBeLessThan(drop.y);
    expect(frame.width).toBeGreaterThan(340);
    await context.close();
  });
});

test.describe('shared tool layout', () => {
  test('every live tool page has the header, one drop zone and no step header', async ({
    page,
  }) => {
    for (const tool of LIVE_TOOLS) {
      const path = toolHref(tool);
      await page.goto(path);
      await expect(page.getByTestId('tool-layout'), path).toBeVisible();
      await expect(
        page.getByTestId('page-header').getByRole('heading', { level: 1 }),
      ).toBeVisible();
      await expect(page.getByTestId('tool-stages'), path).toHaveCount(0);
      await expect(page.getByTestId('tool-workspace').locator('[data-step]'), path).toHaveCount(1);
    }
  });

  test('one click: drop, one big button, a short result with Details closed', async ({ page }) => {
    await page.goto('/tools/fix-fonts');
    await upload(page, await deckFile());
    await expect(page.getByTestId('start')).toHaveCount(1);
    await page.getByRole('button', { name: 'Fix fonts' }).click();
    await expect(page.getByTestId('download')).toBeVisible();
    const box = page.getByTestId('details');
    await expect(box).not.toHaveAttribute('open', '');
    await expect(page.getByTestId('group-fixed')).toBeHidden();
    await box.locator('summary').first().click();
    await expect(page.getByTestId('group-fixed')).toBeVisible();
    // the before and after slot gets the original and the output deck
    const view = page.getByTestId('before-after');
    await expect(view).toHaveAttribute('data-before', /^[1-9]\d*$/);
    await expect(view).toHaveAttribute('data-after', /^[1-9]\d*$/);
  });

  test('fixer options sit in a closed More options; the defaults run in one click', async ({
    page,
  }) => {
    await page.goto('/tools/colours-and-theme');
    await upload(page, await deckFile());
    const box = page.getByTestId('more-options');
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
