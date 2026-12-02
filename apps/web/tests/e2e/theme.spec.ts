import { expect, test } from '@playwright/test';
import { setTheme, theme } from './helpers';

const bg = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test.describe('universal theme', () => {
  test('follows the system preference by default', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    expect(await theme(page)).toBe('dark');
    expect(await bg(page)).toBe('rgb(15, 17, 23)');
    await expect(page.locator('img.logo-dark').first()).toBeVisible();
    await expect(page.locator('img.logo-light').first()).toBeHidden();
    await expect(page.getByRole('radio', { name: 'System' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => theme(page)).toBe('light');
    expect(await bg(page)).toBe('rgb(246, 247, 251)');
    await expect(page.locator('img.logo-light').first()).toBeVisible();
  });

  test('the toggle persists across reloads and pages', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await setTheme(page, 'dark');
    expect(await theme(page)).toBe('dark');
    await expect(page.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => localStorage.getItem('slidedeck-theme'))).toBe('dark');

    await page.reload();
    expect(await theme(page)).toBe('dark');
    await page.goto('/tools/fix-fonts');
    expect(await theme(page)).toBe('dark');
    await page.goto('/no-such-page');
    expect(await theme(page)).toBe('dark');

    await page.goto('/');
    await setTheme(page, 'system');
    expect(await theme(page)).toBe('light');
    expect(await page.evaluate(() => localStorage.getItem('slidedeck-theme'))).toBeNull();
    await setTheme(page, 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    expect(await theme(page)).toBe('light');
  });

  test('no flash: the stored theme is set before the body is parsed', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.addInitScript(() => {
      localStorage.setItem('slidedeck-theme', 'dark');
      const w = window as unknown as { __themeAtBody?: string | null };
      new MutationObserver((_, obs) => {
        if (document.body) {
          w.__themeAtBody = document.documentElement.getAttribute('data-theme');
          obs.disconnect();
        }
      }).observe(document, { childList: true, subtree: true });
    });
    for (const path of ['/', '/tools/fix-fonts']) {
      await page.goto(path);
      expect(
        await page.evaluate(() => (window as unknown as { __themeAtBody?: string }).__themeAtBody),
      ).toBe('dark');
    }
  });

  test('the browser theme colour follows the toggle', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const colours = () =>
      page
        .locator('meta[name="theme-color"]')
        .evaluateAll((ms) => ms.map((m) => m.getAttribute('content')));
    expect(new Set(await colours())).toEqual(new Set(['#F6F7FB']));
    await setTheme(page, 'dark');
    expect(new Set(await colours())).toEqual(new Set(['#0F1117']));
    await page.reload();
    expect(new Set(await colours())).toEqual(new Set(['#0F1117']));
  });

  test('the toggle is one tab stop and works with arrow keys', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const radios = page.getByRole('radio');
    await expect(radios.and(page.locator('[tabindex="0"]'))).toHaveCount(1);
    await page.getByRole('radio', { name: 'System' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeFocused();
    await expect(page.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    expect(await theme(page)).toBe('dark');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Light' })).toBeFocused();
    expect(await theme(page)).toBe('light');
    await page.keyboard.press('End');
    await expect(page.getByRole('radio', { name: 'System' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
