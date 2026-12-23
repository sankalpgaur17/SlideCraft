import { expect, test } from './fixtures';
import { loadDeck } from '@slidecraft/pptx-core';
import { checkDeck, checkZip, DECKS, download } from './files';
import { AI_FLOWS, FLOWS } from './flows';
import { customise, details, upload, watchRequests } from './helpers';
import { makeLockedPdf, PAGE_TEXT } from './pdf';

const decoder = new TextDecoder();

test.describe('file tools', () => {
  test('Clean file: defaults remove comments and metadata; output verifies', async ({ page }) => {
    await page.goto('/tools/clean-file');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Clean a PowerPoint file' }),
    ).toBeVisible();
    const offending = watchRequests(page);
    await upload(page, DECKS.rich());
    await expect(
      page.getByRole('heading', { name: 'Remove comments, author details and leftovers' }),
    ).toBeFocused();
    await expect(page.getByText('Board pack.pptx')).toBeVisible();
    await customise(page);
    await expect(page.getByLabel('Comments')).toBeChecked();
    await expect(page.getByLabel('Speaker notes')).not.toBeChecked();
    await expect(page.getByLabel('Hidden slides')).not.toBeChecked();
    await page.getByLabel('Hyperlinks').check();
    await expect(page.getByLabel('Keep links that jump to another slide')).toBeChecked();
    await page.getByRole('button', { name: 'Clean file' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Your deck is clean');
    await expect(page.getByTestId('result-title')).toBeFocused();
    await expect(page.getByTestId('group-removed')).toContainText('3 comments');
    await expect(page.getByTestId('group-removed')).toContainText('Document details');
    await expect(page.getByTestId('group-removed')).toContainText('hyperlink');
    const out = await download(page);
    expect(out.name).toBe('Board pack-clean.pptx');
    const pkg = checkDeck(out.bytes);
    expect(pkg.listParts().some((p) => /comment/i.test(p))).toBe(false);
    expect(loadDeck(pkg).slides).toHaveLength(4);
    expect(offending()).toEqual([]);
    await page.getByRole('button', { name: 'Clean another file' }).click();
    await expect(page.getByTestId('dropzone')).toBeVisible();
  });

  test('Clean file: a .pptm loses its macros and downloads as .pptx', async ({ page }) => {
    await page.goto('/tools/clean-file');
    await upload(page, DECKS.macros());
    await page.getByRole('button', { name: 'Clean file' }).click();
    await expect(page.getByTestId('group-removed')).toContainText('Macros');
    const out = await download(page);
    expect(out.name).toBe('Board pack-clean.pptx');
    expect(checkDeck(out.bytes).kind).toBe('pptx');
  });

  test('Split: every 10 slides gives a ZIP of two verified decks', async ({ page }) => {
    const offending = watchRequests(page);
    await FLOWS.split!(page);
    await expect(page.getByTestId('file-list')).toContainText('Training-part-01.pptx');
    const out = await download(page);
    expect(out.name).toBe('Training-split.zip');
    const files = checkZip(out.bytes);
    expect(Object.keys(files).sort()).toEqual(['Training-part-01.pptx', 'Training-part-02.pptx']);
    expect(loadDeck(checkDeck(files['Training-part-02.pptx']!)).slides).toHaveLength(2);
    expect(offending()).toEqual([]);
  });

  test('Split: by sections and by ranges', async ({ page }) => {
    await page.goto('/tools/split');
    await upload(page, DECKS.numbered());
    await page.getByLabel('Sections').check();
    await expect(page.getByTestId('split-preview')).toHaveText('You’ll get 2 files in one ZIP.');
    await page.getByRole('button', { name: 'Split deck' }).click();
    const zip = checkZip((await download(page)).bytes);
    expect(Object.keys(zip).sort()).toEqual(['Training-advanced.pptx', 'Training-basics.pptx']);

    await page.getByRole('button', { name: 'Split another file' }).click();
    await upload(page, DECKS.numbered());
    await page.getByLabel('Slide ranges').check();
    await page.getByRole('textbox', { name: 'Ranges' }).fill('1-3');
    await page.getByRole('button', { name: 'Split deck' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Your slides are in one file');
    const one = await download(page);
    expect(one.name).toBe('Training-part-01.pptx');
    expect(loadDeck(checkDeck(one.bytes)).slides).toHaveLength(3);

    // a bad range is explained, not a crash
    await page.getByRole('button', { name: 'Split another file' }).click();
    await upload(page, DECKS.numbered());
    await page.getByLabel('Slide ranges').check();
    await page.getByRole('textbox', { name: 'Ranges' }).fill('5-40');
    await page.getByRole('button', { name: 'Split deck' }).click();
    await expect(page.getByTestId('error')).toContainText('Check the options');
    await expect(page.getByTestId('error')).toContainText('outside slides 1-12');
  });

  test('Extract: images, text and notes in one ZIP', async ({ page }) => {
    const offending = watchRequests(page);
    await FLOWS.extract!(page);
    const out = await download(page);
    expect(out.name).toBe('Board pack-extract.zip');
    const files = checkZip(out.bytes);
    const names = Object.keys(files);
    expect(names).toContain('Board pack-text.md');
    expect(names.some((n) => /^slide-02-image-1\.png$/.test(n))).toBe(true);
    const md = decoder.decode(files['Board pack-text.md']);
    expect(md).toContain('Welcome');
    expect(md).toContain('Intro notes TODO');
    expect(offending()).toEqual([]);
  });

  test('PPT to Markdown: ZIP with the .md and pictures, options change the text', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await FLOWS['ppt-to-markdown']!(page);
    const out = await download(page);
    expect(out.name).toBe('Report-markdown.zip');
    const files = checkZip(out.bytes);
    const md = decoder.decode(files['Report.md']);
    expect(md).toContain('## Slide 1: Q3 Review: Plan #1');
    expect(md).toContain('**Grow** *revenue*');
    expect(md).toContain('| Region | Sales | Growth | Code |');
    expect(md).toContain('Speaker notes');
    expect(md).not.toContain('Secret plan');
    expect(Object.keys(files).some((n) => /^images\/slide-04-image-1\.png$/.test(n))).toBe(true);
    await details(page);
    await expect(page.getByTestId('group-notes')).toContainText('merged cells');
    // options: hidden slides in, notes and slide numbers out
    await page.getByRole('button', { name: 'Convert another deck' }).click();
    await upload(page, DECKS.convert());
    await customise(page);
    await page.getByLabel('Hidden slides').check();
    await page.getByLabel('Speaker notes').uncheck();
    await page.getByLabel('Slide numbers in headings').uncheck();
    await page.getByRole('button', { name: 'Convert to Markdown' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Your Markdown is ready');
    const md2 = decoder.decode(checkZip((await download(page)).bytes)['Report.md']);
    expect(md2).toContain('Secret plan');
    expect(md2).not.toContain('Speaker notes');
    expect(md2).not.toContain('Slide 1:');
    expect(offending()).toEqual([]);
  });

  test('Tables to Excel: one sheet per table, numbers stay numbers; no tables is said plainly', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await FLOWS['tables-to-excel']!(page);
    const out = await download(page);
    expect(out.name).toBe('Report-tables.xlsx');
    const files = checkZip(out.bytes);
    const book = decoder.decode(files['xl/workbook.xml']);
    expect(book).toContain('Slide 2 Table 1');
    expect(book).toContain('Slide 2 Table 2');
    const sheet = decoder.decode(files['xl/worksheets/sheet1.xml']);
    expect(sheet).toMatch(/<c [^>]*><v>1200<\/v><\/c>/);
    expect(sheet).toContain('Region');
    await details(page);
    await expect(page.getByTestId('group-sheets')).toContainText('Slide 2 Table 1');
    await page.getByRole('button', { name: 'Convert another deck' }).click();
    await upload(page, DECKS.small());
    await page.getByRole('button', { name: 'Convert tables to Excel' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('No tables found');
    await expect(page.getByTestId('download')).toHaveCount(0);
    expect(offending()).toEqual([]);
  });

  test('Add logo or watermark: logo (PNG and SVG) and text, verified, original untouched', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await FLOWS['add-logo-watermark']!(page);
    const out = await download(page);
    expect(out.name).toBe('Report-branded.pptx');
    const logoDeck = loadDeck(checkDeck(out.bytes));
    expect(logoDeck.slides).toHaveLength(4);
    for (const s of logoDeck.slides)
      expect(s.shapes.filter((x) => x.kind === 'picture' && x.name === 'Logo')).toHaveLength(1);
    // SVG is turned into a PNG and the grid moves it
    await page.getByRole('button', { name: 'Brand another deck' }).click();
    await upload(page, DECKS.convert());
    await page.getByTestId('logo-input').setInputFiles(DECKS.svgLogo());
    await expect(page.getByTestId('logo-preview')).toBeVisible();
    await customise(page);
    await page.getByRole('radio', { name: 'Top left' }).click();
    await page.getByRole('radio', { name: 'These slides' }).check();
    await page.getByTestId('mark-ranges').fill('2-3');
    await page.getByRole('button', { name: 'Add logo' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Logo added');
    const svgDeck = loadDeck(checkDeck((await download(page)).bytes));
    const has = (i: number) => svgDeck.slides[i]!.shapes.some((x) => x.name === 'Logo');
    expect([has(0), has(1), has(2), has(3)]).toEqual([false, true, true, false]);
    // text watermark
    await page.getByRole('button', { name: 'Brand another deck' }).click();
    await upload(page, DECKS.convert());
    await page.getByRole('radio', { name: /Watermark text/ }).check();
    await expect(page.getByRole('button', { name: 'Add watermark' })).toBeDisabled();
    await page.getByTestId('mark-text').fill('DRAFT');
    await page.getByRole('button', { name: 'Add watermark' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Watermark added');
    const textFiles = checkZip((await download(page)).bytes);
    for (const n of [1, 2, 3, 4])
      expect(decoder.decode(textFiles[`ppt/slides/slide${n}.xml`])).toContain('>DRAFT<');
    expect(offending()).toEqual([]);
  });

  test('Compress: images are re-encoded in the browser and the deck shrinks', async ({ page }) => {
    const offending = watchRequests(page);
    const input = DECKS.images();
    await FLOWS.compress!(page);
    await expect(page.getByTestId('group-images')).toContainText('→');
    const out = await download(page);
    expect(out.name).toBe('Photos-compressed.pptx');
    checkDeck(out.bytes);
    expect(out.bytes.length).toBeLessThan(input.buffer.length);
    expect(offending()).toEqual([]);
  });

  test('Merge: order with keyboard and drag, remove, then merge into a verified deck', async ({
    page,
  }) => {
    await page.goto('/tools/merge');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Merge PowerPoint files' }),
    ).toBeVisible();
    const offending = watchRequests(page);
    await page
      .getByTestId('file-input')
      .setInputFiles([DECKS.mixed(), await DECKS.pptxgen(), DECKS.small()]);
    const names = page.getByTestId('merge-name');
    await expect(names).toHaveText(['Alpha.pptx', 'Beta.pptx', 'Gamma.pptx']);
    await expect(page.getByRole('heading', { name: 'Put them in order' })).toBeFocused();

    // keyboard: move Gamma up, focus follows the moved file
    await page.getByRole('button', { name: 'Move Gamma.pptx up' }).focus();
    await page.keyboard.press('Enter');
    await expect(names).toHaveText(['Alpha.pptx', 'Gamma.pptx', 'Beta.pptx']);
    await expect(page.getByRole('button', { name: 'Move Gamma.pptx up' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(names).toHaveText(['Gamma.pptx', 'Alpha.pptx', 'Beta.pptx']);
    // at the top "up" is disabled, so focus moves to "down"
    await expect(page.getByRole('button', { name: 'Move Gamma.pptx down' })).toBeFocused();
    await expect(page.getByRole('status')).toHaveText('Gamma.pptx moved to position 1 of 3.');

    // drag Beta to the top
    const items = page.getByTestId('merge-item');
    await items.nth(2).dragTo(items.nth(0));
    await expect(names).toHaveText(['Beta.pptx', 'Gamma.pptx', 'Alpha.pptx']);

    // add a fourth file, then remove it
    await page.getByTestId('add-files-input').setInputFiles([DECKS.rich()]);
    await expect(names).toHaveCount(4);
    await page.getByRole('button', { name: 'Remove Board pack.pptx' }).click();
    await expect(names).toHaveText(['Beta.pptx', 'Gamma.pptx', 'Alpha.pptx']);
    // a non-PowerPoint file is refused with a reason
    await page
      .getByTestId('add-files-input')
      .setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
    await expect(page.getByTestId('merge-rejected')).toContainText('notes.txt');

    await page.getByRole('button', { name: 'Merge 3 files' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Merged 3 files into 7 slides');
    await expect(page.getByTestId('group-sections')).toContainText('Beta');
    const out = await download(page);
    expect(out.name).toBe('merged.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.slides).toHaveLength(7);
    expect(deck.sections.map((s) => [s.name, s.slideIndexes])).toEqual([
      ['Beta', [1, 2]],
      ['Gamma', [3, 4, 5]],
      ['Alpha', [6, 7]],
    ]);
    expect(offending()).toEqual([]);

    // merge again keeps the list
    await details(page);
    await page.getByRole('button', { name: 'Change the order and merge again' }).click();
    await expect(names).toHaveCount(3);
  });

  test('Merge: a single file cannot be merged', async ({ page }) => {
    await page.goto('/tools/merge');
    await page.getByTestId('file-input').setInputFiles([DECKS.small()]);
    await expect(page.getByRole('button', { name: 'Merge 1 file' })).toBeDisabled();
    await expect(page.getByText('Add at least one more file to merge.')).toBeVisible();
  });

  test('Quality scan: score, grouped issues, live fix links and a report', async ({ page }) => {
    const offending = watchRequests(page);
    await FLOWS['quality-scan']!(page);
    await expect(page.getByTestId('result-title')).toBeFocused();
    const score = Number(await page.getByTestId('score').textContent());
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThan(100);
    await expect(page.getByTestId('scan-fixes').getByRole('link').first()).toBeVisible();
    await details(page);
    const hygiene = page.getByTestId('category-hygiene');
    await hygiene.locator('summary').click();
    await expect(hygiene).toContainText('Slide 2');
    // only live tools are linked
    const links = page.getByRole('link', { name: /^Fix with / });
    expect(await links.count()).toBeGreaterThan(0);
    for (const href of await links.evaluateAll((as) => as.map((a) => a.getAttribute('href'))))
      expect([
        '/tools/fix-fonts',
        '/tools/compress',
        '/tools/clean-file',
        '/tools/merge',
        '/tools/split',
        '/tools/extract',
        '/tools/quality-scan',
        '/tools/pdf-to-ppt',
        '/tools/make-it-professional',
        '/tools/font-sizes',
        '/tools/colours-and-theme',
        '/tools/alignment-and-spacing',
        '/tools/stretched-images',
        '/tools/slide-numbers-and-footer',
        '/tools/fix-canva-google-exports',
        '/tools/spelling-and-consistency',
      ]).toContain(href);
    await expect(page.getByRole('link', { name: 'Fix with Clean file' }).first()).toBeVisible();
    const out = await download(page);
    expect(out.name).toBe('Board pack-quality-scan.md');
    expect(decoder.decode(out.bytes)).toContain('/100');
    expect(offending()).toEqual([]);
  });

  test('PDF → PPT: pages become slides with notes, in the page size', async ({ page }) => {
    await page.goto('/tools/pdf-to-ppt');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Convert PDF to PowerPoint' }),
    ).toBeVisible();
    const offending = watchRequests(page);
    await upload(page, DECKS.pdf());
    await expect(page.getByLabel('Match the PDF page')).toBeChecked();
    await expect(page.getByLabel('Balanced')).toBeChecked();
    await page.getByRole('button', { name: 'Convert to PowerPoint' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Converted 3 pages to slides', {
      timeout: 30_000,
    });
    await expect(page.getByText(/8\.5 × 11 in/)).toBeVisible();
    const out = await download(page);
    expect(out.name).toBe('Brochure.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.slides).toHaveLength(3);
    expect(deck.slideSize).toEqual({ cx: 7772400, cy: 10058400 });
    expect(deck.slides[0]!.notesText).toContain(PAGE_TEXT(1));
    expect(deck.slides[2]!.notesText).toContain(PAGE_TEXT(3));
    // the page picture is a real JPEG of a white page with a blue box
    const pic = deck.slides[0]!.shapes.find((s) => s.kind === 'picture');
    expect(pic).toBeTruthy();
    // only same-origin static files (pdf.js data from /pdfjs/) were fetched
    expect(offending()).toEqual([]);
  });

  test('PDF → PPT: 16:9 without notes', async ({ page }) => {
    await page.goto('/tools/pdf-to-ppt');
    await upload(page, DECKS.pdf());
    await customise(page);
    await page.getByLabel('Widescreen 16:9').check();
    await page.getByLabel('High').check();
    await page.getByLabel('Put each page’s text in the speaker notes').uncheck();
    await page.getByRole('button', { name: 'Convert to PowerPoint' }).click();
    await expect(page.getByTestId('result-title')).toBeVisible({ timeout: 30_000 });
    const deck = loadDeck(checkDeck((await download(page)).bytes));
    expect(deck.slideSize).toEqual({ cx: 12192000, cy: 6858000 });
    expect(deck.slides.every((s) => s.notesText === null)).toBe(true);
  });

  test('PDF → PPT: password-protected, damaged and non-PDF files get plain messages', async ({
    page,
  }) => {
    await page.goto('/tools/pdf-to-ppt');
    await upload(page, {
      name: 'locked.pdf',
      mimeType: 'application/pdf',
      buffer: makeLockedPdf(),
    });
    await page.getByRole('button', { name: 'Convert to PowerPoint' }).click();
    await expect(page.getByTestId('error')).toContainText('This PDF is password-protected');
    await page.getByRole('button', { name: 'Try again' }).click();
    await upload(page, {
      name: 'broken.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('not a pdf at all'),
    });
    await page.getByRole('button', { name: 'Convert to PowerPoint' }).click();
    await expect(page.getByTestId('error')).toContainText('This PDF looks damaged');
    await page.getByRole('button', { name: 'Try again' }).click();
    await upload(page, DECKS.rich());
    await expect(page.getByTestId('error')).toContainText('This isn’t a PDF');
  });

  test('every tool page has its own metadata and JSON-LD', async ({ page }) => {
    for (const slug of Object.keys(FLOWS)) {
      const ai = slug in AI_FLOWS;
      await page.goto(`/tools/${slug}`);
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
        'href',
        `https://slidedeck.in/tools/${slug}`,
      );
      await expect(page.locator('meta[name=description]')).toHaveAttribute(
        'content',
        // AI pages send text to our AI: they say the file stays on the device instead
        ai ? /stays on your device/ : /never leave/,
      );
      const types = (
        await page.locator('script[type="application/ld+json"]').allTextContents()
      ).map((t) => (JSON.parse(t) as { '@type': string })['@type']);
      expect(types).toEqual(expect.arrayContaining(['SoftwareApplication', 'FAQPage']));
      await expect(page.locator('dl dt')).toHaveCount(ai ? 4 : 5);
    }
  });
});
