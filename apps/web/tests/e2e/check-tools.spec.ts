import { expect, test } from './fixtures';
import { loadDeck } from '@slidecraft/pptx-core';
import { checkDeck, DECKS, download } from './files';
import { FLOWS } from './flows';
import { customise, details, upload, watchRequests } from './helpers';
import { DICT_DIR } from '../../scripts/asset-paths.mjs';

test.describe('check tools', () => {
  test('Brand compliance: a reference deck, per-slide deviations, report and saved kit', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await FLOWS['brand-compliance']!(page);
    await details(page);
    await expect(page.getByTestId('brand-slide-0')).toContainText('Slides are 4:3');
    await expect(
      page.getByTestId('brand-slide-0').getByRole('link', { name: 'Fix with 4:3 → 16:9' }),
    ).toBeVisible();
    await expect(page.getByTestId('brand-slide-2')).toContainText('The logo is not on this slide');
    const out = await download(page);
    expect(out.name).toBe('Sales-brand-check.md');
    expect(new TextDecoder().decode(out.bytes)).toContain('Comic Sans MS');
    await page.getByTestId('brand-rules').locator('summary').click();
    await page.getByRole('button', { name: 'Save these rules as my brand kit' }).click();
    await expect(page.getByText('Saved in this browser only.')).toBeVisible();
    // the saved kit is filled in next time
    await page.reload();
    await upload(page, DECKS.offBrand());
    await expect(page.getByLabel('A brand kit')).toBeChecked();
    await expect(page.getByLabel('Fonts', { exact: true })).toHaveValue('Calibri, Calibri Light');
    await page.getByRole('button', { name: 'Check brand' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('7 deviations found');
    expect(offending()).toEqual([]);
  });

  test('Brand compliance: a brand kit typed in, with a logo', async ({ page }) => {
    await page.goto('/tools/brand-compliance');
    await upload(page, DECKS.offBrand());
    await page.getByLabel('A brand kit').check();
    await expect(page.getByRole('button', { name: 'Check brand' })).toBeDisabled();
    await page.getByLabel('Fonts', { exact: true }).fill('Calibri, Calibri Light');
    await page.getByLabel('Colours', { exact: true }).fill('#4472C4, #ED7D31');
    await expect(page.getByTestId('swatches').locator('span')).toHaveCount(2);
    await page.getByTestId('logo-input').setInputFiles(DECKS.logo());
    await expect(page.getByText('Every slide should show logo.png')).toBeVisible();
    await page.getByRole('button', { name: 'Check brand' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('9 deviations found');
    await expect(page.getByTestId('brand-slide-2')).toContainText('The logo is not on this slide');
  });

  test('Spelling & consistency: dictionary from the site, one-click fixes, verified download', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    const dict: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/dict/')) dict.push(new URL(r.url()).pathname);
    });
    await FLOWS['spelling-and-consistency']!(page);
    // from the versioned folder (cached as immutable by the host)
    expect(dict.sort()).toEqual([`/${DICT_DIR}/en-GB.aff`, `/${DICT_DIR}/en-GB.dic`]);
    await expect(page.getByTestId('result-title')).toHaveText('9 things to check');
    await page
      .getByRole('button', { name: /^Change to “colour” \(for “color”, slide \d+\)$/ })
      .click();
    await expect(page.getByTestId('result-title')).toHaveText('8 things to check');
    await page.getByRole('button', { name: 'Make it one space' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('7 things to check');
    await expect(page.getByTestId('group-fixed')).toContainText('"Teh" → "The"');
    await expect(page.getByTestId('rule-number-format')).toContainText('Change it by hand');
    const out = await download(page);
    expect(out.name).toBe('Plan-checked.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    const texts = deck.slides.flatMap((s) =>
      s.shapes.flatMap((sh) => sh.paragraphs.map((p) => p.runs.map((r) => r.text).join(''))),
    );
    expect(texts).toContain('The color of the logo is fixed.'.replace('color', 'colour'));
    expect(texts).toContain('Revenue grew fast.');
    expect(texts).toContain('The team uses PowerPoint daily.');
    expect(offending()).toEqual([]);
  });

  test('Spelling & consistency: apply the safe fixes in one click, the rest stays listed', async ({
    page,
  }) => {
    await FLOWS['spelling-and-consistency']!(page);
    await expect(page.getByTestId('result-title')).toHaveText('9 things to check');
    await page.getByTestId('apply-cautious').click();
    await expect(page.getByTestId('result-title')).toHaveText(/^[1-8] things? to check$/);
    await expect(page.getByTestId('group-fixed')).toContainText('Fixed');
    // formats stay for the user
    await expect(page.getByTestId('rule-number-format')).toContainText('Change it by hand');
    const out = await download(page);
    const deck = loadDeck(checkDeck(out.bytes));
    const texts = deck.slides.flatMap((s) =>
      s.shapes.flatMap((sh) => sh.paragraphs.map((p) => p.runs.map((r) => r.text).join(''))),
    );
    expect(texts).toContain('The color of the logo is fixed.'.replace('color', 'colour'));
  });

  test('Spelling & consistency: consistency only, American English', async ({ page }) => {
    const dict: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/dict/')) dict.push(r.url());
    });
    await page.goto('/tools/spelling-and-consistency');
    await upload(page, DECKS.spelling());
    await page.getByTestId('english-variant').selectOption('en-US');
    await customise(page);
    await page.getByLabel('Check spelling with a dictionary').uncheck();
    await page.getByRole('button', { name: 'Check spelling' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('8 things to check');
    await expect(page.getByText('Spelling was not checked with a dictionary.')).toBeVisible();
    expect(dict).toEqual([]);
  });
});
