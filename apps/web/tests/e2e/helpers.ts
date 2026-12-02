import type { Page } from '@playwright/test';
import { mixedDeck, pptxgenDeck } from '../unit/decks';

export const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export async function deckFile(kind: 'mixed' | 'pptxgen' = 'mixed') {
  const bytes = kind === 'mixed' ? mixedDeck() : await pptxgenDeck();
  return { name: 'Quarterly review.pptx', mimeType: PPTX_MIME, buffer: Buffer.from(bytes) };
}

/** Uploads a file through the (hidden) file input of the page's drop zone. */
export async function upload(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByTestId('file-input').setInputFiles(file);
}

export async function setTheme(page: Page, pref: 'light' | 'dark' | 'system') {
  await page
    .getByRole('radio', { name: { light: 'Light', dark: 'Dark', system: 'System' }[pref] })
    .click();
}

export const theme = (page: Page) =>
  page.evaluate(() => document.documentElement.getAttribute('data-theme'));
