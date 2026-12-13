import { expect, test } from './fixtures';
import { loadDeck } from '@slidecraft/pptx-core';
import { checkDeck, DECKS, download } from './files';
import { FLOWS } from './flows';
import { upload, watchRequests } from './helpers';
import { DICT_DIR } from '../../scripts/asset-paths.mjs';

test.describe('check tools', () => {
  test('Accessibility: findings by rule with fix links, safe fixes verified in the download', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await FLOWS.accessibility!(page);
    const alt = page.getByTestId('rule-alt-text');
    await expect(alt).toHaveAttribute('open', '');
    await expect(alt).toContainText('This picture has no alt text');
    // the faint text was given a readable colour, so contrast is not listed
    await expect(page.getByTestId('rule-low-contrast')).toHaveCount(0);
    await page.getByTestId('rule-small-text').locator('summary').click();
    await expect(
      page.getByTestId('rule-small-text').getByRole('link', { name: 'Fix with Font sizes' }),
    ).toBeVisible();
    await page.getByTestId('rule-reading-order').locator('summary').click();
    await expect(page.getByTestId('rule-reading-order')).toContainText(
      'The title is read after 1 other object',
    );
    await page.getByTestId('group-fixed').locator('summary').click();
    await expect(page.getByTestId('group-fixed')).toContainText('Language set to hi-IN');
    await expect(page.getByTestId('group-fixed')).toContainText('Text colour #CCCCCC');
    await expect(page.getByTestId('group-kept')).toHaveCount(1);
    const out = await download(page);
    expect(out.name).toBe('Town hall-accessible.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.tableHeaderRow('s2-3')).toBe(true);
    expect(deck.resolveRun('s1-6/p1/r0').lang.value).toBe('hi-IN');
    expect(deck.resolveRun('s2-6/p0/r0').colour.value?.rgb).not.toBe('CCCCCC');
    expect(offending()).toEqual([]);
  });

  test('Accessibility: with the fixes off nothing changes and nothing downloads', async ({
    page,
  }) => {
    await page.goto('/tools/accessibility');
    await upload(page, DECKS.a11y());
    await page.getByLabel('Set missing text languages').uncheck();
    await page.getByLabel('Mark bold first rows as table headers').uncheck();
    await page.getByLabel('Make faint text easier to read').uncheck();
    await page.getByRole('button', { name: 'Check accessibility' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('12 issues to look at');
    await expect(page.getByTestId('download')).toHaveCount(0);
  });

  test('Brand compliance: a reference deck, per-slide deviations, report and saved kit', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await FLOWS['brand-compliance']!(page);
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

  test('Spelling & consistency: consistency only, American English', async ({ page }) => {
    const dict: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/dict/')) dict.push(r.url());
    });
    await page.goto('/tools/spelling-and-consistency');
    await upload(page, DECKS.spelling());
    await page.getByLabel('American English').check();
    await page.getByLabel('Check spelling with a dictionary').uncheck();
    await page.getByRole('button', { name: 'Check spelling' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('8 things to check');
    await expect(page.getByText('Spelling was not checked with a dictionary.')).toBeVisible();
    expect(dict).toEqual([]);
  });
});
