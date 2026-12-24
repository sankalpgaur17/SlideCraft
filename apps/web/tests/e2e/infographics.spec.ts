import { expect, test } from './fixtures';
import { loadDeck } from '@slidecraft/pptx-core';
import type { AiRequest } from '@slidecraft/tools';
import { mockAnswer } from '../unit/ai-mock';
import { mockGateway } from './ai';
import { checkDeck, DECKS, download } from './files';
import { infographicFlow } from './flows';
import { customise, details, MOCK_GATEWAY_PATH, upload, watchRequests } from './helpers';

const groupText = (bytes: Uint8Array, slide: number): string[] => {
  const deck = loadDeck(checkDeck(bytes));
  const g = deck.slides[slide - 1]!.shapes.find((s) => s.name === 'Infographic');
  return (g?.children ?? []).flatMap((c) =>
    c.paragraphs.map((p) => p.runs.map((r) => r.text).join('')),
  );
};

test.describe('Infographics', () => {
  test('one button builds the best style; edit an item and build again after the original', async ({
    page,
  }) => {
    const offending = watchRequests(page, { ai: true });
    const seen = await mockGateway(page);
    await page.goto('/tools/infographics');
    await expect(page.getByTestId('ai-consent')).toContainText('We do not store it');
    await upload(page, DECKS.info());
    await expect(page.getByTestId('slide-picker')).toHaveValue('1');
    // the gallery waits under More options: fitting styles first, drawn with the slide's text
    await customise(page);
    const gallery = page.getByTestId('gallery');
    await expect(gallery.locator('li')).toHaveCount(33);
    await expect(page.getByTestId('group-process')).toContainText('fit this slide');
    await expect(page.getByTestId('style-process')).toBeEnabled();
    await expect(page.getByTestId('style-kpi')).toBeDisabled();
    await expect(page.getByTestId('style-kpi')).toContainText('Needs a number on each point');
    await expect(page.getByRole('img', { name: 'Process steps preview' })).toBeVisible();
    // the AI looked at the slide: suggestions with a plain reason each, best one preselected
    await expect(page.getByTestId('chosen-by')).toHaveText('Chosen by AI');
    const suggested = page.getByTestId('suggested');
    await expect(suggested).toContainText('Suggested for this slide');
    await expect(suggested.getByTestId('suggest-reason').first()).toContainText(
      'points in order suit',
    );
    await expect(suggested.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Make infographic' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Infographic added as slide 2');
    await expect(page.getByTestId('result-preview')).toBeVisible();
    // one call chose the style and placed the text, one last look at the built slide
    expect(seen.map((r) => r.task)).toEqual(['infographicChoose', 'slideEdit']);
    await details(page);
    await expect(page.getByTestId('review-by')).toContainText('Our AI chose this style');
    await expect(page.getByTestId('review-polish')).toContainText('found nothing to tidy');
    await page.getByTestId('edit-text').click();
    const items = page.getByTestId('mapping-item');
    await expect(items.first()).toBeVisible();
    const label = items.first().getByTestId('item-label');
    const before = await label.inputValue();
    expect(before.length).toBeGreaterThan(0);
    await label.fill('Listen');
    await page.getByRole('button', { name: 'Build infographic' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Infographic added as slide 2');
    const out = await download(page);
    expect(out.name).toBe('Plan-infographic.pptx');
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.slides).toHaveLength(4);
    const texts = groupText(out.bytes, 2);
    expect(texts).toContain('Listen');
    expect(deck.notesParagraphs(2).map((p) => p.text)).toEqual(['Mention the 30 minute call']);
    expect(offending()).toEqual([]);
  });

  test('More options: replace the slide with KPI cards in theme accents', async ({ page }) => {
    await mockGateway(page);
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await page.getByTestId('slide-picker').selectOption('2');
    await customise(page);
    await expect(page.getByTestId('style-kpi')).toBeEnabled();
    await page.getByRole('radio', { name: /^Replace the slide/ }).check();
    await page.getByRole('radio', { name: /^Theme accents/ }).check();
    await page.getByTestId('style-kpi').click();
    await expect(page.getByTestId('result-title')).toHaveText('Slide 2 rebuilt as an infographic');
    await expect(page.getByTestId('result-summary')).toContainText('KPI cards');
    const out = await download(page);
    const deck = loadDeck(checkDeck(out.bytes));
    expect(deck.slides).toHaveLength(3);
    expect(deck.slides[1]!.shapes.map((s) => s.name)).toEqual([
      'Title 1',
      'Footer 7',
      'Infographic',
    ]);
  });

  test('replacing with an item removed is refused in plain words, nothing rebuilt', async ({
    page,
  }) => {
    await mockGateway(page);
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await customise(page);
    await page.getByRole('radio', { name: /^Replace the slide/ }).check();
    await page.getByTestId('style-process').click();
    await expect(page.getByTestId('result-title')).toHaveText('Slide 1 rebuilt as an infographic');
    await details(page);
    await page.getByTestId('edit-text').click();
    await page.getByRole('button', { name: 'Remove item 4' }).click();
    await page.getByRole('button', { name: 'Build infographic' }).click();
    await expect(page.getByTestId('build-error')).toContainText('would drop text');
    await expect(page.getByTestId('download')).toHaveCount(0);
  });

  test('a closed gateway shows "coming soon" and gets no slide text', async ({ page }) => {
    const seen = await mockGateway(page, 'closed');
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await page.getByRole('button', { name: 'Make infographic' }).click();
    await expect(page.getByTestId('ai-coming-soon')).toBeVisible();
    expect(seen).toEqual([]);
  });

  test('a busy gateway falls back to the rules mapping', async ({ page }) => {
    await mockGateway(page, 'busy');
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await page.getByRole('button', { name: 'Make infographic' }).click();
    await expect(page.getByTestId('result-title')).toBeVisible({ timeout: 30_000 });
    await details(page);
    await expect(page.getByTestId('review-by')).toContainText('Our rules chose this style');
  });

  test('another suggestion can be picked and is built from the AI text without a second call', async ({
    page,
  }) => {
    const seen = await mockGateway(page);
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await expect(page.getByTestId('chosen-by')).toHaveText('Chosen by AI');
    const cards = page.getByTestId('suggested').getByRole('radio');
    expect(await cards.count()).toBeGreaterThan(1);
    const second = cards.nth(1);
    const name = (await second.locator('.font-medium').textContent()) ?? '';
    await second.click();
    await expect(second).toHaveAttribute('aria-checked', 'true');
    await expect(cards.first()).toHaveAttribute('aria-checked', 'false');
    await page.getByRole('button', { name: 'Make infographic' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Infographic added as slide 2');
    await expect(page.getByTestId('result-summary')).toContainText(name);
    expect(seen.map((r) => r.task)).toEqual(['infographicChoose', 'slideEdit']);
  });

  test('when no style suits, the AI says so and the best standard styles are offered', async ({
    page,
  }) => {
    await mockGateway(page);
    await page.context().route(`**${MOCK_GATEWAY_PATH}/v1/complete`, async (route) => {
      const req = JSON.parse(route.request().postData() ?? '{}') as AiRequest;
      if (req.task !== 'infographicChoose')
        return route.fulfill({ status: 200, json: mockAnswer(req) });
      const id = (req.input as { items: Array<{ id: string }> }).items[0]!.id;
      return route.fulfill({
        status: 200,
        json: {
          output: {
            items: [
              {
                id,
                kind: 'other',
                noneFit: true,
                noneReason: 'It is one long story with no steps or figures',
                suggestions: [],
              },
            ],
          },
          usage: { inputTokens: 10, outputTokens: 10 },
          model: 'mock-model',
          provider: 'mock',
        },
      });
    });
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await expect(page.getByTestId('none-fit')).toContainText('No style suits this slide perfectly');
    await expect(page.getByTestId('none-fit')).toContainText('one long story');
    await expect(page.getByTestId('suggested').getByRole('radio').first()).toBeVisible();
    await page.getByRole('button', { name: 'Make infographic' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Infographic added as slide 2');
  });

  test('an AI choice with invented text is refused and our rules choose', async ({ page }) => {
    await mockGateway(page);
    await page.context().route(`**${MOCK_GATEWAY_PATH}/v1/complete`, async (route) => {
      const req = JSON.parse(route.request().postData() ?? '{}') as AiRequest;
      const ok = mockAnswer(req) as { output: { items: Array<Record<string, unknown>> } };
      if (req.task === 'infographicChoose')
        for (const item of ok.output.items)
          for (const sug of item.suggestions as Array<{
            items: Array<{ detail: string }>;
          }>)
            sug.items[0]!.detail = 'A promise the slide never made';
      return route.fulfill({ status: 200, json: ok });
    });
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await expect(page.getByTestId('chosen-by')).toHaveText('Chosen by our rules');
    await expect(page.getByTestId('suggested').getByRole('radio').first()).toBeVisible();
    await page.getByRole('button', { name: 'Make infographic' }).click();
    await expect(page.getByTestId('result-title')).toHaveText('Infographic added as slide 2');
  });

  test('without a pass or gateway the rules suggest styles and no AI call is made', async ({
    page,
  }) => {
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await expect(page.getByTestId('chosen-by')).toHaveText('Chosen by our rules');
    await expect(page.getByTestId('suggested').getByRole('radio')).toHaveCount(3);
  });

  test('suggestions fit a phone screen', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockGateway(page);
    await page.goto('/tools/infographics');
    await upload(page, DECKS.info());
    await expect(page.getByTestId('chosen-by')).toHaveText('Chosen by AI');
    await page.getByTestId('suggested').scrollIntoViewIfNeeded();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: testInfo.outputPath('suggestions-mobile.png'), fullPage: true });
  });

  test('the flow used by the screenshots ends with a download; another style can be tried', async ({
    page,
  }) => {
    await infographicFlow(page);
    await expect(page.getByTestId('download')).toBeVisible();
    const first = await page.getByTestId('result-summary').textContent();
    await page.getByTestId('another-style').click();
    await expect(page.getByTestId('result-title')).toHaveText('Infographic added as slide 2');
    await expect(page.getByTestId('result-summary')).not.toHaveText(first ?? '');
  });
});
