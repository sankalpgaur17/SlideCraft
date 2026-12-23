import { mkdir } from 'node:fs/promises';
import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { DECKS } from './files';
import { FLOWS } from './flows';

// CI uploads test-results/screens; locally SCREENS_DIR can point elsewhere.
const DIR = process.env.SCREENS_DIR ?? 'test-results/screens';
const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  mobile: { width: 390, height: 844 },
} as const;
const MOBILE = new Set([
  'quality-scan',
  'merge',
  'make-it-professional',
  '4-3-to-16-9',
  'fix-canva-google-exports',
  'brand-compliance',
  'spelling-and-consistency',
  'tighten-text',
  'data-to-chart',
  'infographics',
  'ppt-to-markdown',
  'tables-to-excel',
  'add-logo-watermark',
]);
// SCREEN_TOOLS=a,b limits the run to some tools (e.g. when only new pages need pictures)
const ONLY = process.env.SCREEN_TOOLS ? new Set(process.env.SCREEN_TOOLS.split(',')) : null;

async function shoot(page: Page, name: string) {
  // the focused step heading would show its keyboard focus ring
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.getAnimations().length === 0);
  await page.screenshot({ path: `${DIR}/${name}.png`, fullPage: true, animations: 'disabled' });
}

for (const scheme of ['light', 'dark'] as const)
  for (const [device, viewport] of Object.entries(VIEWPORTS))
    test(`tool screenshots ${scheme} ${device}`, async ({ browser }) => {
      test.setTimeout(240_000);
      await mkdir(DIR, { recursive: true });
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 2,
        colorScheme: scheme,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      for (const [slug, flow] of Object.entries(FLOWS)) {
        if (device === 'mobile' && !MOBILE.has(slug)) continue;
        if (ONLY && !ONLY.has(slug)) continue;
        if (slug === 'merge') {
          await page.goto('/tools/merge');
          await page
            .getByTestId('file-input')
            .setInputFiles([DECKS.mixed(), await DECKS.pptxgen(), DECKS.small()]);
          await expect(page.getByTestId('merge-item')).toHaveCount(3);
          await shoot(page, `merge-list-${scheme}-${device}`);
        }
        await flow(page);
        await expect(page.getByTestId('download')).toBeVisible();
        await shoot(page, `${slug}-result-${scheme}-${device}`);
      }
      await context.close();
    });
