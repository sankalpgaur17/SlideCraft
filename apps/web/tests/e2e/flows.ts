import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { DECKS } from './files';
import type { UploadFile } from './files';
import { mockGateway } from './ai';
import { customise, upload } from './helpers';

/** Opens an AI tool against the mock gateway, drops a deck and presses its one button. */
export async function runAi(
  page: Page,
  slug: string,
  deck: () => UploadFile,
  run: string,
  options?: (page: Page) => Promise<void>,
) {
  await mockGateway(page);
  await page.goto(`/tools/${slug}`);
  await upload(page, deck());
  await expect(page.getByTestId('ai-options')).toBeVisible();
  await expect(page.getByTestId('ai-consent')).toContainText('We do not store it');
  await options?.(page);
  await page.getByRole('button', { name: run, exact: true }).click();
}

/** AI flows: one button, every checked suggestion applied, result. */
const aiFlow =
  (
    slug: string,
    deck: () => UploadFile,
    run: string,
    done: string | RegExp,
    options?: (page: Page) => Promise<void>,
  ) =>
  async (page: Page) => {
    await runAi(page, slug, deck, run, options);
    await expect(page.getByTestId('result-title')).toHaveText(done);
  };

/** Infographics: the best slide is preselected; one button builds the best fitting style. */
export async function infographicFlow(page: Page) {
  await mockGateway(page);
  await page.goto('/tools/infographics');
  await upload(page, DECKS.info());
  await expect(page.getByRole('button', { name: 'Make infographic' })).toBeEnabled();
  await page.getByRole('button', { name: 'Make infographic' }).click();
  await expect(page.getByTestId('result-title')).toHaveText('Infographic added as slide 2');
}

export const AI_FLOWS: Record<string, (page: Page) => Promise<void>> = {
  'tighten-text': aiFlow('tighten-text', DECKS.ai, 'Tighten text', '2 paragraphs tightened'),
  tone: aiFlow('tone', DECKS.ai, 'Change tone', '1 paragraph rewritten'),
  translate: aiFlow('translate', DECKS.ai, 'Translate', /^\d+ items translated$/, async (page) => {
    await page.getByTestId('translate-to').selectOption('fr');
    await customise(page);
    await page.getByRole('radio', { name: 'Slides', exact: true }).check();
    await page.getByLabel('To slide').fill('2');
  }),
  'speaker-notes': aiFlow(
    'speaker-notes',
    DECKS.ai,
    'Write speaker notes',
    'Notes added to 1 slide',
    async (page) => {
      await customise(page);
      await page.getByRole('radio', { name: /^Short/ }).check();
    },
  ),
  'data-to-chart': aiFlow('data-to-chart', DECKS.tables, 'Make charts', '2 charts added'),
  infographics: infographicFlow,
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
  'ppt-to-markdown': async (page) => {
    await page.goto('/tools/ppt-to-markdown');
    await upload(page, DECKS.convert());
    await page.getByRole('button', { name: 'Convert to Markdown' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Your Markdown is ready');
  },
  'tables-to-excel': async (page) => {
    await page.goto('/tools/tables-to-excel');
    await upload(page, DECKS.convert());
    await page.getByRole('button', { name: 'Convert tables to Excel' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Your Excel file is ready');
  },
  'add-logo-watermark': async (page) => {
    await page.goto('/tools/add-logo-watermark');
    await upload(page, DECKS.convert());
    await page.getByTestId('logo-input').setInputFiles(DECKS.logo());
    await expect(page.getByTestId('logo-preview')).toBeVisible();
    await page.getByRole('button', { name: 'Add logo' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Logo added');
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
    await expect(page.getByTestId('result-title')).toHaveText(/^Fixed \d+ things$/);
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
