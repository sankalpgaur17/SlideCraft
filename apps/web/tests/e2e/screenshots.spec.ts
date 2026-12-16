import { mkdir } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { deckFile, upload } from './helpers';
import { MOCK_SESSION, mockPass } from './pass';

const DIR = 'test-results/screens';
const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1280, height: 800 },
} as const;

for (const scheme of ['light', 'dark'] as const)
  for (const [device, viewport] of Object.entries(VIEWPORTS))
    test(`screenshots ${scheme} ${device}`, async ({ browser }) => {
      await mkdir(DIR, { recursive: true });
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 2,
        colorScheme: scheme,
        reducedMotion: 'reduce',
      });
      await context.addInitScript(() => {
        try {
          localStorage.setItem(
            'slidedeck.pricingTest',
            JSON.stringify({ paywall: 'off', paymentsEnabled: false, earlyBirdEndsAt: null }),
          );
        } catch {
          // no storage: the shipped settings apply
        }
      });
      const page = await context.newPage();
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `${DIR}/home-${scheme}-${device}.png`,
        fullPage: true,
        animations: 'disabled',
      });

      // Slidey answering from the rules (offline, so the picture never depends on the AI)
      await context.setOffline(true);
      await page.getByRole('button', { name: 'Ask Slidey, AI assistant' }).click();
      const panel = page.getByTestId('slidey-panel');
      await panel.getByRole('button', { name: 'My file is too big to email' }).click();
      await expect(panel.getByTestId('slidey-tool').first()).toBeVisible();
      await page.screenshot({
        path: `${DIR}/slidey-${scheme}-${device}.png`,
        animations: 'disabled',
      });
      await page.keyboard.press('Escape');
      await context.setOffline(false);

      for (const [name, path] of [
        ['tools', '/tools'],
        ['pass', '/pass'],
        ['about', '/about'],
        ['tool-page', '/tools/colours-and-theme'],
      ] as const) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: `${DIR}/${name}-${scheme}-${device}.png`,
          fullPage: true,
          animations: 'disabled',
        });
      }
      await page.goto('/');

      if (device === 'mobile') {
        await page.getByRole('button', { name: 'Open menu' }).click();
        await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
        await page.screenshot({
          path: `${DIR}/home-drawer-${scheme}-${device}.png`,
          animations: 'disabled',
        });
        await page.keyboard.press('Escape');
      }

      await page.goto('/tools/fix-fonts');
      await upload(page, await deckFile());
      await page.getByRole('button', { name: 'Fix fonts' }).click();
      await expect(page.getByTestId('download')).toBeVisible();
      await page.getByTestId('group-kept').locator('summary').click();
      await expect(page.getByTestId('group-kept')).toHaveAttribute('open', '');
      // let the chevron transition settle before capturing
      await page.waitForFunction(() => document.getAnimations().length === 0);
      await page.screenshot({
        path: `${DIR}/fix-fonts-result-${scheme}-${device}.png`,
        fullPage: true,
        animations: 'disabled',
      });
      await context.close();
    });

// Pricing, the upgrade dialog and the welcome page (pass endpoints mocked; paywall on).
for (const scheme of ['light', 'dark'] as const)
  for (const [device, viewport] of Object.entries(VIEWPORTS))
    test(`screenshots pricing ${scheme} ${device}`, async ({ browser }) => {
      await mkdir(DIR, { recursive: true });
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 2,
        colorScheme: scheme,
        reducedMotion: 'reduce',
        timezoneId: 'Asia/Kolkata',
      });
      const page = await context.newPage();
      await mockPass(page, { pricing: { paywall: 'on', paymentsEnabled: true }, plan: 'max' });
      await page.goto('/pricing');
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByTestId('price-max')).toHaveText('₹149');
      await page.screenshot({
        path: `${DIR}/pricing-${scheme}-${device}.png`,
        fullPage: true,
        animations: 'disabled',
      });

      await page.goto('/tools/fix-fonts');
      await upload(page, await deckFile());
      await page.getByRole('button', { name: 'Fix fonts' }).click();
      await page.getByTestId('unlock-download').click();
      await expect(page.getByTestId('upgrade-dialog')).toBeVisible();
      await page.screenshot({
        path: `${DIR}/upgrade-dialog-${scheme}-${device}.png`,
        animations: 'disabled',
      });

      await page.goto(`/pass/welcome?session=${MOCK_SESSION}`);
      await expect(page.getByTestId('pass-ready')).toBeVisible({ timeout: 15_000 });
      await page.screenshot({
        path: `${DIR}/pass-welcome-${scheme}-${device}.png`,
        fullPage: true,
        animations: 'disabled',
      });
      await context.close();
    });
