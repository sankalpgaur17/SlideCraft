import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { DECKS } from './files';
import type { UploadFile } from './files';
import { mockGateway } from './ai';
import { upload } from './helpers';

/** Runs an AI tool against the mock gateway up to its review list. */
export async function toReview(
  page: Page,
  slug: string,
  deck: () => UploadFile,
  run: string,
  review: string | RegExp,
  options?: (page: Page) => Promise<void>,
) {
  await mockGateway(page);
  await page.goto(`/tools/${slug}`);
  await upload(page, deck());
  await expect(page.getByTestId('ai-options')).toBeVisible();
  await expect(page.getByTestId('ai-consent')).toContainText('It is not stored.');
  await options?.(page);
  await page.getByRole('button', { name: run }).click();
  await expect(page.getByTestId('review-title')).toHaveText(review);
}

/** AI flows: review, apply what is ticked, result. */
const aiFlow =
  (
    slug: string,
    deck: () => UploadFile,
    run: string,
    review: string | RegExp,
    apply: string | RegExp,
    done: string | RegExp,
    options?: (page: Page) => Promise<void>,
  ) =>
  async (page: Page) => {
    await toReview(page, slug, deck, run, review, options);
    await page.getByRole('button', { name: apply }).click();
    await expect(page.getByTestId('result-title')).toHaveText(done);
  };

export const AI_FLOWS: Record<string, (page: Page) => Promise<void>> = {
  'tighten-text': aiFlow(
    'tighten-text',
    DECKS.ai,
    'Tighten text',
    '2 shorter versions to review',
    'Apply 2 changes',
    '2 paragraphs tightened',
  ),
  tone: aiFlow(
    'tone',
    DECKS.ai,
    'Change tone',
    '1 rewrite to review',
    'Apply 1 change',
    '1 paragraph rewritten',
  ),
  'better-titles': aiFlow(
    'better-titles',
    DECKS.ai,
    'Suggest better titles',
    '1 new title to review',
    'Apply 1 change',
    '1 title improved',
  ),
  translate: aiFlow(
    'translate',
    DECKS.ai,
    'Translate',
    /^\d+ translations to review$/,
    /^Apply \d+ changes$/,
    /^\d+ items translated$/,
    async (page) => {
      await page.getByTestId('translate-to').selectOption('fr');
      await page.getByRole('radio', { name: 'Slides', exact: true }).check();
      await page.getByLabel('To slide').fill('2');
    },
  ),
  'alt-text': aiFlow(
    'alt-text',
    DECKS.ai,
    'Write alt text',
    '1 description to review',
    'Apply 1 change',
    'Alt text added to 1 item',
  ),
  'speaker-notes': aiFlow(
    'speaker-notes',
    DECKS.ai,
    'Write speaker notes',
    'Notes for 1 slide to review',
    'Apply 1 change',
    'Notes added to 1 slide',
    async (page) => {
      await page.getByRole('radio', { name: /^Short/ }).check();
    },
  ),
  'data-to-chart': aiFlow(
    'data-to-chart',
    DECKS.tables,
    'Suggest charts',
    '2 charts to review',
    'Add 2 charts',
    '2 charts added',
  ),
};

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
  'make-it-professional': async (page) => {
    await page.goto('/tools/make-it-professional');
    await upload(page, DECKS.messy());
    await page.getByRole('button', { name: 'Make it professional' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Your deck looks more professional');
  },
  'font-sizes': async (page) => {
    await page.goto('/tools/font-sizes');
    await upload(page, DECKS.messy());
    await page.getByRole('button', { name: 'Fix font sizes' }).click();
    await expect(page.getByTestId('result-title')).toContainText('Sizes fixed in');
  },
  'colours-and-theme': async (page) => {
    await page.goto('/tools/colours-and-theme');
    await upload(page, DECKS.messy());
    await page.getByRole('button', { name: 'Fix colours' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('1 colour fixed');
  },
  'alignment-and-spacing': async (page) => {
    await page.goto('/tools/alignment-and-spacing');
    await upload(page, DECKS.messy());
    await page.getByRole('button', { name: 'Fix alignment' }).click();
    await expect(page.getByTestId('result-title')).toContainText('lined up');
  },
  'stretched-images': async (page) => {
    await page.goto('/tools/stretched-images');
    await upload(page, DECKS.messy());
    await page.getByRole('button', { name: 'Fix stretched images' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('1 picture restored');
  },
  'slide-numbers-and-footer': async (page) => {
    await page.goto('/tools/slide-numbers-and-footer');
    await upload(page, DECKS.messy());
    await expect(page.getByText('Now on 1 of 3 slides.').first()).toBeVisible();
    await page.getByRole('button', { name: 'Update slides' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('2 changes made');
  },
  '4-3-to-16-9': async (page) => {
    await page.goto('/tools/4-3-to-16-9');
    await upload(page, DECKS.old43());
    await expect(page.getByText('Your slides are 4:3 (10 × 7.5 in).')).toBeVisible();
    await expect(page.getByLabel('Widescreen 16:9')).toBeChecked();
    await page.getByRole('button', { name: 'Change to 16:9' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Slide size changed');
  },
  'fix-canva-google-exports': async (page) => {
    await page.goto('/tools/fix-canva-google-exports');
    await upload(page, DECKS.canva());
    await page.getByRole('button', { name: 'Fix export problems' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('3 export problems fixed');
  },
  accessibility: async (page) => {
    await page.goto('/tools/accessibility');
    await upload(page, DECKS.a11y());
    await page.getByRole('button', { name: 'Check accessibility' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('9 issues to look at');
  },
  'brand-compliance': async (page) => {
    await page.goto('/tools/brand-compliance');
    await upload(page, DECKS.offBrand());
    await upload(page, DECKS.brandReference());
    await expect(page.getByTestId('reference-chosen')).toContainText('Brand.pptx');
    await page.getByRole('button', { name: 'Check brand' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('7 deviations found');
  },
  'spelling-and-consistency': async (page) => {
    await page.goto('/tools/spelling-and-consistency');
    await upload(page, DECKS.spelling());
    await page.getByRole('button', { name: 'Check spelling' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('10 things to check');
    await page.getByRole('button', { name: /^Change to “The” \(for “Teh”, slide \d+\)$/ }).click();
    await expect(page.getByTestId('result-title')).toHaveText('9 things to check');
  },
  'find-and-replace': async (page) => {
    await page.goto('/tools/find-and-replace');
    await upload(page, DECKS.mixed());
    await page.getByLabel('Find', { exact: true }).fill('alpha');
    await page.getByLabel('Replace with').fill('omega');
    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByTestId('preview-title')).toHaveText('20 matches');
    await page.getByRole('button', { name: 'Replace 20 matches' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Replaced 20 matches');
  },
  'pdf-to-ppt': async (page) => {
    await page.goto('/tools/pdf-to-ppt');
    await upload(page, DECKS.pdf());
    await page.getByRole('button', { name: 'Convert to PowerPoint' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Converted 3 pages to slides', {
      timeout: 30_000,
    });
  },
  ...AI_FLOWS,
};
