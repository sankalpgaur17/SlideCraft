import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { mockGateway } from './ai';
import { checkDeck, DECKS, download } from './files';
import type { UploadFile } from './files';
import { upload, watchRequests } from './helpers';
import { APPLY_REASON, KEEP_REASON, REVERT_REASON, REVIEW_SUMMARY } from '../unit/ai-mock';

const CONSENT =
  'Your slide text is sent to our AI to do this. It is not stored. Your file stays on your device.';
const FALLBACK = 'AI check was not available, rules only.';

interface PageCase {
  slug: string;
  deck: () => UploadFile;
  run: string;
  /** The e2e decks give the AI something to decide on this page. */
  asks: boolean;
  /** Extra steps before the run (Brand compliance: the reference deck). */
  prepare?: (page: Page) => Promise<void>;
}

const PAGES: PageCase[] = [
  { slug: 'make-it-professional', deck: DECKS.messy, run: 'Make it professional', asks: true },
  { slug: 'fix-fonts', deck: DECKS.messy, run: 'Fix fonts', asks: true },
  { slug: 'font-sizes', deck: DECKS.messy, run: 'Fix font sizes', asks: true },
  { slug: 'colours-and-theme', deck: DECKS.messy, run: 'Fix colours', asks: false },
  { slug: 'alignment-and-spacing', deck: DECKS.messy, run: 'Fix alignment', asks: false },
  { slug: 'stretched-images', deck: DECKS.messy, run: 'Fix stretched images', asks: false },
  { slug: 'slide-numbers-and-footer', deck: DECKS.messy, run: 'Update slides', asks: true },
  { slug: '4-3-to-16-9', deck: DECKS.old43, run: 'Change to 16:9', asks: false },
  { slug: 'fix-canva-google-exports', deck: DECKS.canva, run: 'Fix export problems', asks: true },
  { slug: 'accessibility', deck: DECKS.a11y, run: 'Check accessibility', asks: true },
  { slug: 'spelling-and-consistency', deck: DECKS.spelling, run: 'Check spelling', asks: true },
  {
    slug: 'brand-compliance',
    deck: DECKS.offBrand,
    run: 'Check brand',
    asks: true,
    prepare: async (page) => {
      await upload(page, DECKS.brandReference());
      await expect(page.getByTestId('reference-chosen')).toContainText('Brand.pptx');
    },
  },
];

const bySlug = (slug: string) => PAGES.find((p) => p.slug === slug)!;

/** Opens a page, drops its deck and waits for the options (or the Fix fonts report). */
async function toOptions(page: Page, c: PageCase) {
  await page.goto(`/tools/${c.slug}`);
  await upload(page, c.deck());
  await expect(page.getByRole('button', { name: c.run, exact: true })).toBeVisible();
  await c.prepare?.(page);
}

const aiSwitch = (page: Page) => page.getByRole('switch', { name: 'AI check' });

async function runPage(page: Page, c: PageCase) {
  await page.getByRole('button', { name: c.run, exact: true }).click();
  await expect(page.getByTestId('result-title')).toBeVisible({ timeout: 30_000 });
}

test.describe('AI check on the fix and check pages', () => {
  for (const c of PAGES) {
    test(`${c.slug}: on by default with the consent line; the AI decides`, async ({ page }) => {
      const seen = await mockGateway(page);
      const offending = watchRequests(page, { ai: true });
      await toOptions(page, c);
      await expect(aiSwitch(page)).toBeChecked();
      await expect(page.getByTestId('ai-consent')).toHaveText(CONSENT);
      await runPage(page, c);
      const result = page.getByTestId('ai-check-result');
      await expect(result).toHaveAttribute('data-status', 'used');
      await expect(page.getByTestId('ai-check-line')).toBeVisible();
      if (c.asks) {
        expect(seen.length).toBeGreaterThan(0);
        await expect(page.getByTestId('ai-check-line')).toHaveText(
          /^AI looked at \d+ items?, kept \d+\.$/,
        );
        await expect(page.getByTestId('group-ai')).toBeVisible();
      }
      expect(seen.every((r) => r.sensitive === true)).toBe(true);
      expect(offending()).toEqual([]);
    });
  }

  test('switched off: no consent, nothing sent, rules only; the choice is remembered', async ({
    page,
  }) => {
    const seen = await mockGateway(page);
    const c = bySlug('font-sizes');
    await toOptions(page, c);
    await aiSwitch(page).uncheck();
    await expect(page.getByTestId('ai-consent')).toHaveCount(0);
    await runPage(page, c);
    await expect(page.getByTestId('ai-check-result')).toHaveCount(0);
    expect(seen).toEqual([]);
    // another page remembers the choice
    const other = bySlug('fix-fonts');
    await toOptions(page, other);
    await expect(aiSwitch(page)).not.toBeChecked();
    await aiSwitch(page).check();
    await expect(page.getByTestId('ai-consent')).toHaveText(CONSENT);
  });

  test('no gateway configured: no switch, no AI result, nothing sent', async ({ page }) => {
    const offending = watchRequests(page);
    for (const slug of ['font-sizes', 'fix-fonts', 'spelling-and-consistency']) {
      const c = bySlug(slug);
      await toOptions(page, c);
      await expect(aiSwitch(page)).toHaveCount(0);
      await expect(page.getByTestId('ai-consent')).toHaveCount(0);
      await runPage(page, c);
      await expect(page.getByTestId('ai-check-result')).toHaveCount(0);
    }
    expect(offending()).toEqual([]);
  });

  test('closed gateway: a calm line instead of the switch, nothing sent, rules only', async ({
    page,
  }) => {
    const c = bySlug('font-sizes');
    await toOptions(page, c);
    await runPage(page, c);
    const rules = await page.getByTestId('result-title').textContent();

    const seen = await mockGateway(page, 'closed');
    const offending = watchRequests(page, { ai: true });
    await toOptions(page, c);
    await expect(page.getByTestId('ai-check-off')).toContainText('not switched on yet');
    await expect(aiSwitch(page)).toHaveCount(0);
    await expect(page.getByTestId('ai-consent')).toHaveCount(0);
    await runPage(page, c);
    await expect(page.getByTestId('result-title')).toHaveText(rules!);
    await expect(page.getByTestId('ai-check-result')).toHaveCount(0);
    await expect(page.getByTestId('error')).toHaveCount(0);
    expect(seen).toEqual([]);
    expect(offending()).toEqual([]);
    checkDeck((await download(page)).bytes);
  });

  test('429: Make it professional falls back to rules only', async ({ page }) => {
    const seen = await mockGateway(page, 'busy');
    const c = bySlug('make-it-professional');
    await toOptions(page, c);
    await runPage(page, c);
    await expect(page.getByTestId('result-title')).toHaveText('Your deck looks more professional');
    const note = page.getByTestId('ai-check-result');
    await expect(note).toHaveAttribute('data-status', 'fallback');
    await expect(note).toContainText(FALLBACK);
    await expect(note).toContainText('busy');
    await expect(page.getByTestId('ai-summary')).toHaveCount(0);
    // asked once more after the retry-after, then no more for this run
    expect(seen.length).toBe(2);
    checkDeck((await download(page)).bytes);
  });

  test('unreachable gateway: Fix fonts shows the calm line and runs rules only', async ({
    page,
  }) => {
    const seen = await mockGateway(page, 'offline');
    const c = bySlug('fix-fonts');
    await toOptions(page, c);
    await expect(page.getByTestId('ai-check-off')).toContainText('not available right now');
    await runPage(page, c);
    await expect(page.getByTestId('ai-check-result')).toHaveCount(0);
    expect(seen).toEqual([]);
  });

  test('reasons shown in the groups (Font sizes)', async ({ page }) => {
    await mockGateway(page);
    const c = bySlug('font-sizes');
    await toOptions(page, c);
    await runPage(page, c);
    await expect(page.getByTestId('ai-check-line')).toHaveText('AI looked at 6 items, kept 6.');
    await page.getByTestId('group-kept').locator('summary').click();
    await expect(page.getByTestId('group-kept')).toContainText(`Kept: ${KEEP_REASON}`);
    // boxes drawn like the AI's "apply" items keep one size, so the rules keep them alike
    await expect(page.getByTestId('group-kept')).toContainText('so they stay alike');
    await page.getByTestId('group-ai').locator('summary').click();
    await expect(page.getByTestId('group-ai')).toContainText(`Kept: ${KEEP_REASON}`);
    // the fit guard kept the items the AI wanted applied, so no item is listed as fixed
    await expect(page.getByTestId('group-ai')).not.toContainText('Fixed:');
  });

  test('Make it professional: the AI summary and the step it undid', async ({ page }) => {
    await mockGateway(page);
    const c = bySlug('make-it-professional');
    await toOptions(page, c);
    await runPage(page, c);
    await expect(page.getByTestId('ai-summary')).toHaveText(REVIEW_SUMMARY);
    await expect(page.getByTestId('ai-reverted')).toContainText(
      `Alignment & spacing: undone - ${REVERT_REASON}`,
    );
    await expect(page.getByTestId('pro-steps')).toContainText(
      'Alignment & spacing: undone after the AI review',
    );
    const out = await download(page);
    expect(out.name).toBe('Pitch-professional.pptx');
    checkDeck(out.bytes);
  });

  test('Fix fonts: the AI reason on the runs it kept', async ({ page }) => {
    await mockGateway(page);
    const c = bySlug('fix-fonts');
    await toOptions(page, c);
    await runPage(page, c);
    await page.getByTestId('group-kept').locator('summary').click();
    await expect(page.getByTestId('group-kept')).toContainText(`(AI: ${KEEP_REASON})`);
    checkDeck((await download(page)).bytes);
  });

  test('Spelling: the AI pick first, its view on each item, kept after a change', async ({
    page,
  }) => {
    const seen = await mockGateway(page);
    const c = bySlug('spelling-and-consistency');
    await toOptions(page, c);
    await runPage(page, c);
    const items = page.getByTestId('spell-item');
    const picked = items.filter({ hasText: `(AI: ${APPLY_REASON})` });
    await expect(picked).toHaveCount(1);
    await expect(items.filter({ hasText: `Kept: ${KEEP_REASON}` })).toHaveCount(1);
    await expect(picked.getByTestId('apply').first()).toHaveText('Change to “receive”');
    const asked = seen.length;
    await page.getByRole('button', { name: /^Change to “The” \(for “Teh”, slide \d+\)$/ }).click();
    await expect(page.getByTestId('group-fixed')).toBeVisible();
    await expect(items.filter({ hasText: `(AI: ${APPLY_REASON})` })).toHaveCount(1);
    // the re-check after a change is rules only
    expect(seen.length).toBe(asked);
  });

  test('Brand compliance: the AI view next to each deviation', async ({ page }) => {
    await mockGateway(page);
    const c = bySlug('brand-compliance');
    await toOptions(page, c);
    await runPage(page, c);
    const tool = page.getByTestId('brand-tool');
    await expect(tool).toContainText(`Kept: ${KEEP_REASON}`);
    await expect(tool).toContainText(`(AI: ${APPLY_REASON})`);
  });
});
