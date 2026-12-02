import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { deckFile, upload } from './helpers';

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
      const page = await context.newPage();
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `${DIR}/home-${scheme}-${device}.png`,
        fullPage: true,
        animations: 'disabled',
      });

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
