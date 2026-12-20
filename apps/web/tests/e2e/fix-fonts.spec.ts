import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { analyseFonts } from '@slidecraft/tools';
import { BODY_A, CODE } from '../unit/decks';
import { customise, deckFile, details, dropFile, upload, watchRequests } from './helpers';

test.describe('Fix fonts', () => {
  test('upload → report → fix → download a valid, fixed .pptx', async ({ page }) => {
    await page.goto('/tools/fix-fonts');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fix fonts in PowerPoint' }),
    ).toBeVisible();
    const file = await deckFile();
    // privacy: from here on, while deck data exists in the page, nothing may leave the origin
    const offending = watchRequests(page);
    await upload(page, file);

    const ready = page.getByRole('heading', { name: /^Headings in Arial, body text in / });
    await expect(ready).toBeVisible();
    await expect(ready).toBeFocused();
    await customise(page);
    await expect(page.getByRole('heading', { name: 'Fonts in this deck' })).toBeVisible();
    const usage = page.getByTestId('font-usage');
    await expect(usage).toContainText('Arial');
    await expect(usage).toContainText('Times New Roman');
    await expect(usage).toContainText('Consolas');
    await expect(page.getByLabel('Heading font')).toHaveValue('Arial');
    await page.getByLabel('Heading font').selectOption('Georgia');
    await page.getByLabel('Body font').selectOption('Verdana');
    await page.getByRole('button', { name: 'Fix fonts' }).click();

    await expect(page.getByTestId('result-title')).toContainText('Fixed fonts in 5 text runs');
    await expect(page.getByTestId('result-title')).toBeFocused();
    await expect(page.getByRole('status')).toHaveText(
      'Fonts fixed. Your file is ready to download.',
    );
    // exactly one live announcement for the state change (no duplicate alert + status)
    await expect(
      page.getByTestId('fix-fonts-tool').locator('[aria-live], [role=alert], [role=status]'),
    ).toHaveCount(1);
    await details(page);
    await expect(page.getByTestId('group-fixed')).toContainText('Times New Roman');
    await expect(page.getByTestId('group-fixed')).toContainText('Verdana');
    const kept = page.getByTestId('group-kept');
    await kept.locator('summary').click();
    await expect(kept).toContainText(CODE);
    await expect(kept).toContainText('Code or data font');
    await expect(page.getByTestId('group-review')).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download').click(),
    ]);
    expect(download.suggestedFilename()).toBe('Quarterly review-fixed.pptx');
    const bytes = new Uint8Array(await readFile((await download.path())!));
    expect(verifyPackage(bytes).ok).toBe(true);
    const runs = analyseFonts(loadDeck(openPackage(bytes))).runs;
    const font = (t: string) => runs.find((r) => r.text === t)?.font;
    expect(font('Annual review')).toBe('Georgia');
    expect(font(BODY_A)).toBe('Verdana');
    expect(font(CODE)).toBe('Consolas');
    expect(offending()).toEqual([]);

    await page.getByRole('button', { name: 'Fix another file' }).click();
    await expect(page.getByTestId('dropzone')).toBeVisible();
  });

  test('a pptxgenjs deck with Hindi text gets a script font choice', async ({ page }) => {
    await page.goto('/tools/fix-fonts');
    await upload(page, await deckFile('pptxgen'));
    await customise(page);
    await expect(page.getByText('Also contains: Devanagari (Hindi)')).toBeVisible();
    await expect(page.getByLabel('Devanagari (Hindi) font')).toBeVisible();
    await page.getByRole('button', { name: 'Fix fonts' }).click();
    await expect(page.getByTestId('download')).toBeVisible();
  });

  test('the home drop zone opens Make it professional with the file', async ({ page }) => {
    await page.goto('/');
    await upload(page, await deckFile());
    await expect(page).toHaveURL(/\/tools\/make-it-professional$/);
    await expect(
      page.getByRole('heading', { name: 'Fonts, sizes, colours and layout in one go' }),
    ).toBeVisible();
  });

  test('a non-PowerPoint file gets a plain message', async ({ page }) => {
    await page.goto('/tools/fix-fonts');
    await upload(page, { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(page.getByTestId('error')).toContainText('This isn’t a PowerPoint file');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('dropzone')).toBeVisible();
  });

  test('damaged and old files get plain messages from the engine', async ({ page }) => {
    await page.goto('/tools/fix-fonts');
    await upload(page, {
      name: 'broken.pptx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('not a zip'),
    });
    await expect(page.getByTestId('error')).toContainText('This file looks damaged');
    await page.getByRole('button', { name: 'Try again' }).click();
    await upload(page, {
      name: 'old.ppt',
      mimeType: 'application/vnd.ms-powerpoint',
      buffer: Buffer.from('x'),
    });
    await expect(page.getByTestId('error')).toContainText('Old .ppt files');
  });

  test('a file dropped anywhere on the page is accepted, without leaving the page', async ({
    page,
  }) => {
    await page.goto('/tools/fix-fonts');
    await dropFile(page, '[data-testid="sidebar"]', await deckFile());
    await expect(page.getByRole('heading', { name: /^Headings in / })).toBeVisible();
    await expect(page).toHaveURL(/\/tools\/fix-fonts$/);
    // dropping on the report starts over with the new file
    await dropFile(page, 'footer', {
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('x'),
    });
    await expect(page.getByTestId('error')).toContainText('This isn’t a PowerPoint file');
    await expect(page.getByRole('heading', { name: 'This isn’t a PowerPoint file' })).toBeFocused();
    await expect(
      page.getByTestId('fix-fonts-tool').locator('[aria-live], [role=alert], [role=status]'),
    ).toHaveCount(1);
  });

  test('a file dropped on a page without a drop zone does not leave the site', async ({ page }) => {
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    // the browser opens a dropped file unless dragover/drop are default-prevented (the guard is
    // set up once the page has hydrated)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const dt = new DataTransfer();
          dt.items.add(new File(['x'], 'deck.pptx'));
          const h1 = document.querySelector('h1')!;
          return ['dragover', 'drop'].map((type) => {
            const e = new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true });
            h1.dispatchEvent(e);
            return e.defaultPrevented;
          });
        }),
      )
      .toEqual([true, true]);
  });

  test('a file dropped anywhere on the home page opens Make it professional', async ({ page }) => {
    await page.goto('/');
    await dropFile(page, 'h1', await deckFile());
    await expect(page).toHaveURL(/\/tools\/make-it-professional$/);
    await expect(
      page.getByRole('heading', { name: 'Fonts, sizes, colours and layout in one go' }),
    ).toBeVisible();
  });
});
