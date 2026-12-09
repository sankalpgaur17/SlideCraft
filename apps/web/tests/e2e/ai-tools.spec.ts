import { expect, test } from './fixtures';
import { loadDeck, readChartData } from '@slidecraft/pptx-core';
import { AI_GATEWAY_URL } from '../../scripts/ai-gateway-config.mjs';
import { mockGateway } from './ai';
import type { GatewayMode } from './ai';
import { checkDeck, DECKS, download } from './files';
import { AI_FLOWS, toReview } from './flows';
import { upload, watchRequests } from './helpers';
import { NOTE5, SALES, TEXT } from '../unit/ai-mock';

const CONSENT =
  'Your slide text (and pictures, for Alt text) is sent to our AI to do this. It is not stored. Your file stays on your device.';

const textOf = (bytes: Uint8Array, id: string) =>
  loadDeck(checkDeck(bytes))
    .getParagraph(id)
    .runs.map((r) => r.text)
    .join('');

/** The run button and deck of each AI tool page. */
const TOOLS = [
  ['tighten-text', 'Tighten text', DECKS.ai],
  ['tone', 'Change tone', DECKS.ai],
  ['better-titles', 'Suggest better titles', DECKS.ai],
  ['translate', 'Translate', DECKS.ai],
  ['alt-text', 'Write alt text', DECKS.ai],
  ['speaker-notes', 'Write speaker notes', DECKS.ai],
  ['data-to-chart', 'Suggest charts', DECKS.tables],
] as const;

test.describe('AI tools', () => {
  test('Tighten text: accept one, skip one, refused item listed, verified download', async ({
    page,
  }) => {
    const offending = watchRequests(page, { ai: true });
    await toReview(page, 'tighten-text', DECKS.ai, 'Tighten text', '2 shorter versions to review');
    const items = page.getByTestId('review-item');
    await expect(items).toHaveCount(2);
    await expect(items.first().getByTestId('before')).toHaveText(TEXT.growth);
    await expect(items.first().getByTestId('after')).toHaveText(
      'Revenue grew 12% in Q3 on strong demand from new customers in India',
    );
    await expect(page.getByText('1 suggestion was refused by our checks')).toBeVisible();
    await page.getByTestId('group-unsure').locator('summary').click();
    await expect(page.getByTestId('group-unsure')).toContainText(TEXT.injection.slice(0, 30));
    await items.nth(1).getByRole('checkbox').uncheck();
    await page.getByRole('button', { name: 'Apply 1 change' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('1 paragraph tightened');
    await expect(page.getByTestId('refused-note')).toContainText('1 item was refused');
    await page.getByTestId('group-kept').locator('summary').click();
    await expect(page.getByTestId('group-kept')).toContainText('Skipped by you');
    const out = await download(page);
    expect(out.name).toBe('Results-tighten-text.pptx');
    expect(textOf(out.bytes, 's1-3/p0')).toBe(
      'Revenue grew 12% in Q3 on strong demand from new customers in India',
    );
    expect(textOf(out.bytes, 's1-3/p4')).toBe(`${TEXT.linkA}${TEXT.linkB}${TEXT.linkC}`);
    expect(textOf(out.bytes, 's1-6/p0')).toBe(TEXT.injection);
    expect(offending()).toEqual([]);
  });

  test('Tone: the chosen tone is sent, the rewrite applied', async ({ page }) => {
    const seen = await mockGateway(page);
    await page.goto('/tools/tone');
    await upload(page, DECKS.ai());
    await page.getByRole('radio', { name: /^Friendly/ }).check();
    await page.getByRole('button', { name: 'Change tone' }).click();
    await expect(page.getByTestId('review-title')).toHaveText('1 rewrite to review');
    expect(JSON.stringify(seen[0]!.input)).toContain('friendly');
    await page.getByRole('button', { name: 'Apply 1 change' }).click();
    const out = await download(page);
    expect(out.name).toBe('Results-tone.pptx');
    expect(textOf(out.bytes, 's1-3/p0')).toMatch(/^Our revenue rose by 12% in Q3/);
  });

  test('Better titles: new title applied, a title with a new number refused', async ({ page }) => {
    await AI_FLOWS['better-titles']!(page);
    await page.getByTestId('group-unsure').locator('summary').click();
    await expect(page.getByTestId('group-unsure')).toContainText('Next steps');
    const out = await download(page);
    expect(textOf(out.bytes, 's1-2/p0')).toBe('Revenue grew 12% in Q3');
    expect(textOf(out.bytes, 's5-2/p0')).toBe(TEXT.s5title);
  });

  test('Translate: French on slides 1 to 2, skip one, verified', async ({ page }) => {
    const seen = await mockGateway(page);
    await page.goto('/tools/translate');
    await upload(page, DECKS.ai());
    await page.getByTestId('translate-to').selectOption('fr');
    await page.getByRole('radio', { name: 'Slides', exact: true }).check();
    await page.getByLabel('To slide').fill('2');
    await page.getByRole('button', { name: 'Translate' }).click();
    await expect(page.getByTestId('review-title')).toHaveText(/^\d+ translations to review$/);
    expect(seen.every((r) => r.task === 'translate')).toBe(true);
    const items = page.getByTestId('review-item');
    const n = await items.count();
    const title = items.filter({ hasText: 'Résultats trimestriels' });
    await title.getByRole('checkbox').uncheck();
    await page.getByRole('button', { name: `Apply ${n - 1} changes` }).click();
    await expect(page.getByTestId('result-title')).toHaveText(`${n - 1} items translated`);
    const out = await download(page);
    expect(out.name).toBe('Results-translate.pptx');
    expect(textOf(out.bytes, 's1-2/p0')).toBe(TEXT.title);
    expect(textOf(out.bytes, 's1-3/p0')).toMatch(/^Notre chiffre/);
  });

  test('Alt text: picture described, tiny picture refused', async ({ page }) => {
    await AI_FLOWS['alt-text']!(page);
    await expect(page.getByTestId('refused-note')).toContainText('refused');
    const out = await download(page);
    expect(out.name).toBe('Results-alt-text.pptx');
    expect(loadDeck(checkDeck(out.bytes)).getShape('s2-2').altText).toBe(
      'Colourful noise pattern used as a placeholder photo',
    );
  });

  test('Speaker notes: notes written for slide 5, a note with a new number refused', async ({
    page,
  }) => {
    await AI_FLOWS['speaker-notes']!(page);
    const out = await download(page);
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.notesParagraphs(5).map((p) => p.text)).toEqual(NOTE5.split('\n'));
    expect(deck.notesParagraphs(1).map((p) => p.text)).toEqual([TEXT.notes]);
  });

  test('Data to chart: previews, accept one chart, the other skipped, refused listed', async ({
    page,
  }) => {
    const offending = watchRequests(page, { ai: true });
    await toReview(
      page,
      'data-to-chart',
      DECKS.tables,
      'Suggest charts',
      '2 charts to review',
      (p) => p.getByLabel('Replace the table').check(),
    );
    await expect(page.getByTestId('chart-preview')).toHaveCount(2);
    await expect(page.getByRole('img', { name: 'column chart: Sales by quarter' })).toBeVisible();
    await expect(page.getByText('1 suggestion was refused by our checks')).toBeVisible();
    await page.getByTestId('review-item').nth(1).getByRole('checkbox').uncheck();
    await page.getByRole('button', { name: 'Add 1 chart' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('1 chart added');
    const out = await download(page);
    expect(out.name).toBe('Figures-data-to-chart.pptx');
    const pkg = checkDeck(out.bytes);
    const deck = loadDeck(pkg);
    const s1 = deck.slides[0]!.shapes;
    expect(s1.some((s) => s.kind === 'table')).toBe(false);
    const chart = s1.find((s) => s.kind === 'chart')!;
    expect(chart).toBeDefined();
    const data = readChartData(pkg.getXml(chart.chartPart!));
    expect(data?.categories).toEqual(SALES.slice(1).map((r) => r[0]));
    expect(deck.slides[1]!.shapes.some((s) => s.kind === 'chart')).toBe(false);
    expect(offending()).toEqual([]);
  });

  test('every AI page: consent line, AI tag, no long dashes', async ({ page }) => {
    await mockGateway(page);
    for (const [slug] of TOOLS) {
      await page.goto(`/tools/${slug}`);
      await expect(page.getByTestId('ai-consent')).toHaveText(CONSENT);
      const body = await page.locator('body').innerText();
      expect(body).not.toMatch(/[–—]/);
      expect(body).not.toMatch(/never leaves? your device/);
      await expect(
        page
          .getByTestId('sidebar')
          .getByRole('link', { name: /AI (Premium|Max)$/ })
          .first(),
      ).toBeVisible();
    }
  });

  test('without a gateway the pages show "coming soon" and call nothing', async ({ page }) => {
    test.skip(!!AI_GATEWAY_URL, 'a gateway is configured in ai-gateway.json');
    const offending = watchRequests(page);
    for (const [slug] of TOOLS) {
      await page.goto(`/tools/${slug}`);
      await expect(page.getByTestId('ai-coming-soon')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'AI tools are coming soon' })).toBeVisible();
      await expect(page.getByTestId('file-input')).toHaveCount(0);
    }
    expect(offending()).toEqual([]);
  });

  const STATES: Array<[GatewayMode, string]> = [
    ['closed', 'AI tools are coming soon'],
    ['busy', 'Our AI is busy'],
    ['offline', 'We couldn’t reach our AI'],
  ];
  for (const [slug, run, deck] of TOOLS)
    for (const [mode, heading] of STATES)
      test(`${slug}: a ${mode} gateway shows "${heading}"`, async ({ page }) => {
        const seen = await mockGateway(page, mode);
        await page.goto(`/tools/${slug}`);
        await upload(page, deck());
        await page.getByRole('button', { name: run }).click();
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        if (mode === 'closed') await expect(page.getByTestId('ai-coming-soon')).toBeVisible();
        else await expect(page.getByTestId('error')).toContainText(/(not|Nothing was) changed/);
        await expect(page.getByTestId('download')).toHaveCount(0);
        // a closed gateway gets no deck text at all (the page asked /v1/health first)
        if (mode === 'closed') expect(seen).toEqual([]);
      });
});
