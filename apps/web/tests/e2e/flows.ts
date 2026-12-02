import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { DECKS } from './files';
import { upload } from './helpers';

/** Brings each tool page to its result state (used by the tool tests and the screenshots). */
export const FLOWS: Record<string, (page: Page) => Promise<void>> = {
  'clean-file': async (page) => {
    await page.goto('/tools/clean-file');
    await upload(page, DECKS.rich());
    await page.getByRole('button', { name: 'Clean file' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Your deck is clean');
  },
  split: async (page) => {
    await page.goto('/tools/split');
    await upload(page, DECKS.numbered());
    await expect(page.getByTestId('split-preview')).toHaveText('You’ll get 2 files in one ZIP.');
    await page.getByRole('button', { name: 'Split deck' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Split into 2 files');
  },
  extract: async (page) => {
    await page.goto('/tools/extract');
    await upload(page, DECKS.rich());
    await page.getByRole('button', { name: 'Extract', exact: true }).click();
    await expect(page.getByTestId('result-title')).toContainText('Extracted');
  },
  compress: async (page) => {
    await page.goto('/tools/compress');
    await upload(page, DECKS.images());
    await page.getByRole('button', { name: 'Compress', exact: true }).click();
    await expect(page.getByTestId('result-title')).toContainText('% smaller');
  },
  merge: async (page) => {
    await page.goto('/tools/merge');
    await page
      .getByTestId('file-input')
      .setInputFiles([DECKS.mixed(), await DECKS.pptxgen(), DECKS.small()]);
    await expect(page.getByTestId('merge-item')).toHaveCount(3);
    await page.getByRole('button', { name: 'Merge 3 files' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Merged 3 files into 7 slides');
  },
  'quality-scan': async (page) => {
    await page.goto('/tools/quality-scan');
    await upload(page, DECKS.rich());
    await expect(page.getByTestId('score-card')).toBeVisible();
  },
  'pdf-to-ppt': async (page) => {
    await page.goto('/tools/pdf-to-ppt');
    await upload(page, DECKS.pdf());
    await page.getByRole('button', { name: 'Convert to PowerPoint' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Converted 3 pages to slides', {
      timeout: 30_000,
    });
  },
};
