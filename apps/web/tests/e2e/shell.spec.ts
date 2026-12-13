import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { setTheme, theme } from './helpers';

const CATEGORIES: [string, number][] = [
  ['Fix & polish', 11],
  ['Check', 4],
  ['File tools', 4],
  ['Convert & extract', 3],
  ['AI writing', 7],
];

// paid tools carry their plan chip (and AI tools a small "AI" tag) inside the link
const LIVE = [
  'Make it professionalPremium',
  'Fix fontsPremium',
  'Font sizesPremium',
  'Colours & themePremium',
  'Alignment & spacingPremium',
  'Stretched imagesPremium',
  'Slide numbers & footerPremium',
  'Find & replace',
  '4:3 → 16:9Premium',
  'Fix Canva/Google exportsPremium',
  'Quality scan',
  'AccessibilityPremium',
  'Spelling & consistencyPremium',
  'Brand complianceMax',
  'Compress',
  'Merge',
  'Split',
  'Clean file',
  'PDF → PPT',
  'Extract text, images & notes',
  'TranslateAIMax',
  'Tighten textAIPremium',
  'ToneAIPremium',
  'Better titlesAIPremium',
  'Speaker notesAIMax',
  'Alt textAIPremium',
  'Data to chartAIMax',
];

const categoryCounts = (page: Page, scope: string) =>
  page
    .locator(`${scope} [data-testid="tool-nav"] h2`)
    .evaluateAll((hs) =>
      hs.map((h) => [
        h.textContent,
        document.querySelectorAll(`[aria-labelledby="${CSS.escape(h.id)}"] > li`).length,
      ]),
    );

test.describe('app shell', () => {
  test('desktop: sidebar with all categories, the active tool and "Soon" items', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/tools/fix-fonts');
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar).toBeVisible();
    await expect(page.getByTestId('mobile-bar')).toBeHidden();
    expect(await categoryCounts(page, '[data-testid="sidebar"]')).toEqual(CATEGORIES);

    const nav = sidebar.getByRole('navigation', { name: 'Tools' });
    const active = nav.getByRole('link', { name: 'Fix fonts' });
    await expect(active).toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('[aria-current]')).toHaveCount(1);
    // the live tools are links; tools that are not built yet are plain text
    await expect(nav.getByRole('link')).toHaveText(LIVE);
    await expect(nav.getByText('Soon', { exact: true })).toHaveCount(2);
    await expect(nav.getByText('PPT → PDF/images')).toBeVisible();
    await nav.getByRole('link', { name: 'Merge' }).click();
    await expect(page).toHaveURL(/\/tools\/merge$/);
    await expect(nav.getByRole('link', { name: 'Merge' })).toHaveAttribute('aria-current', 'page');
    await page.goto('/tools/fix-fonts');

    // theme switch at the bottom of the sidebar; logo goes home
    await expect(sidebar.getByRole('radiogroup', { name: 'Colour theme' })).toBeVisible();
    await sidebar.getByRole('link', { name: 'SlideDeck home' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(nav.locator('[aria-current]')).toHaveCount(0);
  });

  test('desktop: the active item is keyboard reachable with a visible focus ring', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/tools/fix-fonts');
    const link = page.getByTestId('sidebar').getByRole('link', { name: 'Fix fonts' });
    await page.keyboard.press('Tab'); // skip link
    await page.keyboard.press('Tab'); // logo
    await page.keyboard.press('Tab'); // Make it professional
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    const outline = await link.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).toBe('solid');
  });

  test('mobile: the menu opens a drawer that traps focus and closes with Esc and backdrop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByTestId('sidebar')).toBeHidden();
    const menu = page.getByRole('button', { name: 'Open menu' });
    await expect(menu).toHaveAttribute('aria-expanded', 'false');

    await menu.click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await expect(drawer).toBeVisible();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(drawer.getByRole('button', { name: 'Close menu' })).toBeFocused();
    expect(await categoryCounts(page, '[role="dialog"]')).toEqual(CATEGORIES);

    // focus stays inside: Shift+Tab from the first item wraps to the last (the theme switch)
    await page.keyboard.press('Shift+Tab');
    await expect(drawer.getByRole('radio', { checked: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(drawer.getByRole('button', { name: 'Close menu' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();

    await menu.click();
    await page.getByTestId('drawer-backdrop').click({ position: { x: 370, y: 400 } });
    await expect(drawer).toBeHidden();

    await menu.click();
    await drawer.getByRole('button', { name: 'Close menu' }).click();
    await expect(drawer).toBeHidden();
  });

  test('mobile: the drawer closes on navigation and its theme switch works on every page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await page.getByRole('button', { name: 'Open menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await setTheme(page, 'dark');
    expect(await theme(page)).toBe('dark');
    await drawer.getByRole('link', { name: 'Fix fonts' }).click();
    await expect(page).toHaveURL(/\/tools\/fix-fonts$/);
    await expect(drawer).toBeHidden();
    expect(await theme(page)).toBe('dark');
    await page.reload();
    expect(await theme(page)).toBe('dark');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(drawer.getByRole('link', { name: 'Fix fonts' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(drawer.getByRole('radio', { name: 'Dark' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
