import { expect, test } from '@playwright/test';
import { loadDeck } from '@slidecraft/pptx-core';
import { checkDeck, DECKS, download } from './files';
import { FLOWS } from './flows';
import { dropFile, upload, watchRequests } from './helpers';

const decoder = new TextDecoder();
const slideXml = (bytes: Uint8Array, n: number): string => {
  const pkg = checkDeck(bytes);
  return decoder.decode(pkg.getBytes(`/ppt/slides/slide${n}.xml`));
};

test.describe('fix & polish tools', () => {
  test('Make it professional: a messy deck gets every step, a per-step report and a verified output', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await page.goto('/tools/make-it-professional');
    await upload(page, DECKS.messy());
    await expect(page.getByRole('heading', { name: 'What to fix' })).toBeFocused();
    for (const label of [
      'Fonts',
      'Font sizes',
      'Colours',
      'Alignment & spacing',
      'Stretched images',
      'Empty placeholders',
      'Shapes off the slide',
      'Slide numbers',
    ])
      await expect(page.getByLabel(label, { exact: true })).toBeChecked();
    await expect(page.getByTestId('heading-font')).toContainText('Suggested:');
    await page.getByRole('button', { name: 'Make it professional' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Your deck looks more professional');
    const steps = page.getByTestId('pro-steps').getByRole('listitem');
    await expect(steps).toHaveCount(8);
    await expect(steps.nth(5)).toHaveText('Empty placeholders: 1 fixed');
    await expect(steps.nth(7)).toHaveText('Slide numbers: 2 fixed');
    await expect(page.getByTestId('fixed-stretchedImages')).toContainText(
      'original proportions restored',
    );
    await expect(page.getByTestId('fixed-offSlide')).toHaveCount(0);
    await page.getByTestId('group-unsure').locator('summary').click();
    await expect(page.getByTestId('unsure-offSlide')).toContainText('outside the slide');
    await expect(page.getByTestId('unsure-offSlide')).toContainText('overlap');
    const out = await download(page);
    expect(out.name).toBe('Pitch-professional.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.slides).toHaveLength(3);
    expect(deck.slides[1]!.shapes.some((s) => s.id === 's2-3')).toBe(false);
    expect(deck.slides.every((s) => s.shapes.some((x) => x.placeholder?.type === 'sldNum'))).toBe(
      true,
    );
    expect(offending()).toEqual([]);
  });

  test('Make it professional: steps can be switched off and the home page drop zone opens it', async ({
    page,
  }) => {
    await page.goto('/');
    await dropFile(page, '[data-testid="dropzone"]', DECKS.messy());
    await expect(page).toHaveURL(/\/tools\/make-it-professional$/);
    await expect(page.getByTestId('pro-options')).toBeVisible();
    for (const label of [
      'Fonts',
      'Font sizes',
      'Colours',
      'Alignment & spacing',
      'Stretched images',
      'Shapes off the slide',
      'Slide numbers',
    ])
      await page.getByLabel(label, { exact: true }).uncheck();
    await expect(page.getByTestId('heading-font')).toHaveCount(0);
    await page.getByRole('button', { name: 'Make it professional' }).click();
    await expect(page.getByTestId('pro-steps')).toContainText('Fonts: off');
    await expect(page.getByTestId('pro-steps')).toContainText('Empty placeholders: 1 fixed');
    const deck = loadDeck(checkDeck((await download(page)).bytes));
    expect(deck.resolveRun('s1-2/p0/r0').effectiveFont.value).toBe('Comic Sans MS');
  });

  test('Font sizes: titles and body text on the scale', async ({ page }) => {
    const offending = watchRequests(page);
    await page.goto('/tools/font-sizes');
    await upload(page, DECKS.messy());
    await expect(page.getByLabel('Titles', { exact: true })).toHaveValue('32');
    await page.getByLabel('Body text').fill('22');
    await page.getByRole('button', { name: 'Fix font sizes' }).click();
    await expect(page.getByTestId('group-fixed')).toContainText('Body text: 28 pt → 22 pt');
    const out = await download(page);
    expect(out.name).toBe('Pitch-fixed.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.resolveRun('s1-3/p0/r0').size.value).toBe(22);
    expect(deck.resolveRun('s1-2/p0/r0').size.value).toBe(32);
    expect(offending()).toEqual([]);
  });

  test('Colours & theme: mapping and a palette swap from the swatches', async ({ page }) => {
    const offending = watchRequests(page);
    await page.goto('/tools/colours-and-theme');
    await upload(page, DECKS.messy());
    await expect(page.getByLabel('Keep my theme colours')).toBeChecked();
    await page.getByLabel('Ocean').check();
    await page.getByLabel('Custom').check();
    await expect(page.getByTestId('custom-palette').locator('input[type=color]')).toHaveCount(6);
    await page.getByLabel('Forest').check();
    await page.getByRole('button', { name: 'Fix colours' }).click();
    await expect(page.getByTestId('group-fixed')).toContainText('theme colour accent1');
    await expect(page.getByTestId('group-fixed')).toContainText('Forest');
    const out = await download(page);
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.resolveRun('s1-3/p1/r0').colour.value?.ref).toEqual({
      kind: 'scheme',
      name: 'accent1',
    });
    expect(offending()).toEqual([]);
  });

  test('Alignment & spacing: nearly aligned boxes snap into line', async ({ page }) => {
    const offending = watchRequests(page);
    await FLOWS['alignment-and-spacing']!(page);
    await expect(page.getByTestId('group-fixed')).toContainText('Left edge aligned');
    const deck = loadDeck(checkDeck((await download(page)).bytes));
    const left = (id: string) => deck.resolveShape(id).bounds.value!.x;
    expect(new Set([left('s2-4'), left('s2-5'), left('s2-6')]).size).toBe(1);
    expect(offending()).toEqual([]);
  });

  test('Stretched images: the photo gets its proportions back', async ({ page }) => {
    const offending = watchRequests(page);
    await FLOWS['stretched-images']!(page);
    const deck = loadDeck(checkDeck((await download(page)).bytes));
    const b = deck.resolveShape('s3-4').bounds.value!;
    expect(b.cx / b.cy).toBeCloseTo(4 / 3, 2);
    expect(offending()).toEqual([]);
  });

  test('Slide numbers & footer: numbers added, footer text set, title slides skipped', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await page.goto('/tools/slide-numbers-and-footer');
    await upload(page, DECKS.messy());
    await page.getByRole('group', { name: 'Footer text' }).getByLabel('Set').check();
    await expect(page.getByRole('button', { name: 'Update slides' })).toBeDisabled();
    await page.getByRole('textbox', { name: 'Footer text' }).fill('Acme · Confidential');
    await page.getByRole('button', { name: 'Update slides' }).click();
    await expect(page.getByTestId('group-fixed')).toContainText('Slide number added');
    const out = await download(page);
    expect(slideXml(out.bytes, 2)).toContain('Acme · Confidential');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.slides.every((s) => s.shapes.some((x) => x.placeholder?.type === 'sldNum'))).toBe(
      true,
    );
    expect(offending()).toEqual([]);
  });

  test('4:3 → 16:9: widescreen chosen for a 4:3 deck, shapes re-centred, verified output', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await FLOWS['4-3-to-16-9']!(page);
    await expect(page.getByTestId('group-fixed')).toContainText('Slide size changed to 16:9');
    await expect(page.getByTestId('group-unsure')).toContainText('Nothing needs your review');
    const out = await download(page);
    expect(out.name).toBe('Old deck-16x9.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.slideSize).toEqual({ cx: 12192000, cy: 6858000 });
    // the background picture is trimmed top and bottom, not stretched
    const bgs = deck.slides.map((s) => deck.resolveBackground(s.index).value);
    expect(bgs.filter((b) => b?.type === 'picture')).toEqual([
      expect.objectContaining({ crop: { l: 0, t: 12500, r: 0, b: 12500 } }),
    ]);
    expect(deck.resolveShape('s1-4').bounds.value!.x).toBe(500000 + 1524000);
    expect(deck.resolveShape('s1-5').bounds.value!.cx).toBe(12192000);
    expect(offending()).toEqual([]);
  });

  test('4:3 → 16:9: a widescreen deck goes back to 4:3; choosing its own shape changes nothing', async ({
    page,
  }) => {
    await page.goto('/tools/4-3-to-16-9');
    await upload(page, DECKS.messy());
    await expect(page.getByLabel('Standard 4:3')).toBeChecked();
    await page.getByLabel('Widescreen 16:9').check();
    await expect(page.getByTestId('slide-size-hint')).toHaveText(
      'Your slides already have this shape, so nothing will change.',
    );
    await page.getByLabel('Standard 4:3').check();
    await page.getByRole('button', { name: 'Change to 4:3' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Slide size changed');
    const out = await download(page);
    expect(out.name).toBe('Pitch-4x3.pptx');
    expect(loadDeck(checkDeck(out.bytes)).slideSize).toEqual({ cx: 9144000, cy: 6858000 });
  });

  test('Fix Canva/Google exports: lines merged, font names split, titles set, fonts handed on', async ({
    page,
  }) => {
    const offending = watchRequests(page);
    await FLOWS['fix-canva-google-exports']!(page);
    const fixed = page.getByTestId('group-fixed');
    await expect(fixed).toContainText('Montserrat Bold → Montserrat, bold');
    await expect(fixed).toContainText('3 text boxes (one per line) merged into one');
    await expect(fixed).toContainText('Now the slide title');
    await page.getByTestId('group-unsure').locator('summary').click();
    await expect(page.getByTestId('group-unsure')).toContainText('split into tiles');
    await expect(page.getByTestId('fonts-handoff')).toContainText('Poppins SemiBold');
    const out = await download(page);
    expect(out.name).toBe('Canva design-fixed.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.getShape('s1-2').placeholder?.type).toBe('title');
    expect(deck.getShape('s1-3').paragraphs).toHaveLength(3);
    expect(deck.resolveRun('s1-2/p0/r0').fonts.latin.value).toBe('Montserrat');
    expect(offending()).toEqual([]);
    await page.getByRole('link', { name: 'Open Fix fonts' }).click();
    await expect(page).toHaveURL(/\/tools\/fix-fonts$/);
  });

  test('Fix Canva/Google exports: repairs can be switched off', async ({ page }) => {
    await page.goto('/tools/fix-canva-google-exports');
    await upload(page, DECKS.canva());
    for (const label of ['Font names', 'Text split into lines', 'Missing slide titles'])
      await page.getByLabel(label).uncheck();
    await expect(page.getByRole('button', { name: 'Fix export problems' })).toBeDisabled();
    await page.getByLabel('Font names').check();
    await page.getByRole('button', { name: 'Fix export problems' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('1 export problem fixed');
    const deck = loadDeck(checkDeck((await download(page)).bytes));
    expect(deck.getShape('s1-2').placeholder).toBeNull();
  });

  test('Find & replace: preview, untick, replace; numbers are protected', async ({ page }) => {
    const offending = watchRequests(page);
    await page.goto('/tools/find-and-replace');
    await upload(page, DECKS.mixed());
    await expect(page.getByRole('button', { name: 'Find matches' })).toBeDisabled();
    await page.getByLabel('Find', { exact: true }).fill('ALPHA');
    await page.getByLabel('Match case').check();
    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByTestId('preview-title')).toHaveText('No matches');
    await page.getByRole('button', { name: 'Change search' }).click();
    await page.getByLabel('Match case').uncheck();
    await page.getByLabel('Replace with').fill('omega');
    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByTestId('preview-title')).toHaveText('20 matches');
    await expect(page.getByTestId('match').first()).toContainText('Slide 1 · Slides');
    await page.getByRole('button', { name: 'Select none' }).click();
    await expect(page.getByRole('button', { name: 'Replace 0 matches' })).toBeDisabled();
    await page.getByRole('button', { name: 'Select all' }).click();
    await page.getByTestId('match').first().getByRole('checkbox').uncheck();
    await page.getByRole('button', { name: 'Replace 19 matches' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Replaced 19 matches');
    const out = await download(page);
    expect(out.name).toBe('Alpha-replaced.pptx');
    const xml = slideXml(out.bytes, 1);
    expect(xml.match(/omega/g)).toHaveLength(19);
    expect(xml.match(/alpha/g)).toHaveLength(1);

    // a number inside a longer number is shown but never replaced
    await page.getByRole('button', { name: 'Edit another file' }).click();
    await upload(page, DECKS.catastrophic());
    await page.getByLabel('Find', { exact: true }).fill('5');
    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByTestId('match')).toContainText('Part of a number — never changed');
    await expect(page.getByTestId('match').getByRole('checkbox')).toBeDisabled();
    expect(offending()).toEqual([]);
  });

  test('Find & replace: a catastrophic pattern is stopped with a friendly message', async ({
    page,
  }) => {
    await page.goto('/tools/find-and-replace');
    await upload(page, DECKS.catastrophic());
    await page.getByLabel('Find', { exact: true }).fill('(a+)+$');
    await page.getByLabel('Regular expression').check();
    const started = Date.now();
    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByTestId('find-problem')).toContainText('This pattern is too complex', {
      timeout: 3000,
    });
    expect(Date.now() - started).toBeLessThan(3000);
    // the page still works: a simple search runs right after
    await page.getByLabel('Regular expression').uncheck();
    await page.getByLabel('Find', { exact: true }).fill('Acme');
    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByTestId('preview-title')).toHaveText('1 match');
    // a broken pattern is explained
    await page.getByRole('button', { name: 'Change search' }).click();
    await page.getByLabel('Regular expression').check();
    await page.getByLabel('Find', { exact: true }).fill('(');
    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByTestId('find-problem')).toContainText('Check the pattern');
  });
});
