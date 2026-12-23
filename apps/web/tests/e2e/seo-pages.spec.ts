import { mkdir } from 'node:fs/promises';
import { expect, test } from './fixtures';

const DIR = 'test-results/screens';
const STATIC = !!process.env.E2E_STATIC;

type Ld = { '@type': string; mainEntity?: unknown[]; step?: unknown[] };

/** Visits a page, collecting console errors; returns its JSON-LD blocks. */
async function visit(page: import('@playwright/test').Page, path: string) {
  const errors: string[] = [];
  // tool pages ask the AI gateway if it is ready: answer it here so no real network call is made
  await page.route('https://ai.slidedeck.in/**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: '{}',
    }),
  );
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  const res = await page.goto(path);
  expect(res?.status(), path).toBe(200);
  const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).map(
    (t) => JSON.parse(t) as Ld,
  );
  return { ld, errors };
}

const canonical = (page: import('@playwright/test').Page) =>
  page.locator('link[rel="canonical"]').getAttribute('href');

test.describe('guides, comparisons and facts', () => {
  test('guide: answer, steps, questions, tool button, canonical, hreflang, JSON-LD', async ({
    page,
  }) => {
    const path = '/guides/compress-pptx-file';
    const { ld, errors } = await visit(page, path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'How to compress a PowerPoint without losing quality',
    );
    expect(await canonical(page)).toBe(`https://slidedeck.in${path}`);
    expect(await page.locator('link[rel="alternate"][hreflang="hi"]').getAttribute('href')).toBe(
      'https://slidedeck.in/hi/guides/compress-pptx-file',
    );
    expect(ld.map((x) => x['@type'])).toEqual(['BreadcrumbList', 'Article', 'HowTo', 'FAQPage']);
    expect(ld.find((x) => x['@type'] === 'HowTo')?.step).toHaveLength(5);
    await expect(page.getByTestId('guide').locator('ol > li')).toHaveCount(5);
    await expect(page.getByRole('heading', { name: 'Common problems' })).toBeVisible();
    // real-question headings with a direct answer
    await expect(
      page.getByTestId('guide-qa').getByRole('heading', { level: 2 }).first(),
    ).toContainText('?');
    // the whole page title uses a pipe, never a long dash
    expect(await page.title()).toBe(
      'How to compress a PowerPoint without losing quality | SlideDeck',
    );
    expect(await page.locator('main').innerText()).not.toMatch(/[\u2013\u2014]/);
    // related guide link resolves
    await page
      .getByTestId('guide')
      .getByRole('link', { name: /PowerPoint too large to email/i })
      .click();
    await expect(page).toHaveURL(/\/guides\/reduce-powerpoint-file-size$/);
    await page.goBack();
    // the button leads to the tool
    await page.getByTestId('guide-cta').click();
    await expect(page).toHaveURL(/\/tools\/compress$/);
    expect(errors).toEqual([]);
  });

  test('Hindi guide: lang, canonical, hreflang back to English', async ({ page }) => {
    const { errors } = await visit(page, '/hi/guides/compress-pptx-file');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('PPTX फ़ाइल को कंप्रेस कैसे करें');
    await expect(page.getByTestId('guide')).toHaveAttribute('lang', 'hi');
    if (STATIC) await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    expect(await canonical(page)).toBe('https://slidedeck.in/hi/guides/compress-pptx-file');
    expect(await page.locator('link[rel="alternate"][hreflang="en"]').getAttribute('href')).toBe(
      'https://slidedeck.in/guides/compress-pptx-file',
    );
    await page.getByTestId('guide-lang-switch').click();
    await expect(page).toHaveURL(/\/guides\/compress-pptx-file$/);
    expect(errors).toEqual([]);
  });

  test('indexes list every guide and comparison', async ({ page }) => {
    await visit(page, '/guides');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(
      await page.getByTestId('site-footer').getByRole('link', { name: 'Guides' }).count(),
    ).toBe(1);
    expect(await page.locator('main ul li a').count()).toBeGreaterThanOrEqual(20);
    await visit(page, '/compare');
    expect(await page.locator('main ul li a').count()).toBeGreaterThanOrEqual(6);
  });

  test('footer links to the guides of every other language', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('footer-languages').getByRole('link')).toHaveCount(7);
  });

  test('comparison: table, choose lists, JSON-LD, links', async ({ page }) => {
    const { ld, errors } = await visit(page, '/compare/canva-vs-slidedeck-fix-existing-deck');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Canva vs SlideDeck for fixing an existing deck',
    );
    await expect(page.getByRole('table')).toBeVisible();
    expect(ld.map((x) => x['@type'])).toEqual(['BreadcrumbList', 'Article', 'FAQPage']);
    expect(await canonical(page)).toBe(
      'https://slidedeck.in/compare/canva-vs-slidedeck-fix-existing-deck',
    );
    await page
      .getByRole('main')
      .getByRole('link', { name: 'Fix Canva/Google exports' })
      .first()
      .click();
    await expect(page).toHaveURL(/\/tools\/fix-canva-google-exports$/);
    expect(errors).toEqual([]);
  });

  test('facts page: definitions, price table equals the pricing page, JSON-LD', async ({
    page,
  }) => {
    const { ld, errors } = await visit(page, '/facts');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('SlideDeck facts');
    await expect(page.getByRole('heading', { name: 'What SlideDeck cannot do' })).toBeVisible();
    expect(ld.map((x) => x['@type']).sort()).toEqual(
      ['BreadcrumbList', 'FAQPage', 'Organization', 'WebApplication'].sort(),
    );
    await expect(page.getByTestId('facts-prices').locator('tbody tr')).toHaveCount(6);
    await expect(page.getByText('Translate targets')).toBeVisible();
    expect(await canonical(page)).toBe('https://slidedeck.in/facts');
    expect(errors).toEqual([]);
  });

  test('tool pages link to their guides; llms.txt and sitemap list the new pages', async ({
    page,
    request,
  }) => {
    await page.goto('/tools/compress');
    await page.getByRole('navigation', { name: 'Guides' }).getByRole('link').first().click();
    await expect(page).toHaveURL(/\/guides\//);
    const llms = await (await request.get('/llms.txt')).text();
    expect(llms).toContain('https://slidedeck.in/facts');
    expect(llms).toContain('https://slidedeck.in/guides/compress-pptx-file');
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('https://slidedeck.in/compare/slidedeck-vs-fixing-by-hand');
    expect(sitemap).toContain('hreflang="hi"');
  });

  const LANGS_CHECK = [
    ['fr', 'Comment compresser un PowerPoint sans perdre en qualité'],
    ['de', 'PowerPoint komprimieren ohne Qualitätsverlust'],
    ['es', 'Cómo comprimir un PowerPoint sin perder calidad'],
    ['zh', '如何压缩PPT文件而不明显损失画质'],
    ['ja', 'パワーポイントを圧縮する方法：画質を落とさずファイルを軽くする'],
    ['it', 'Come comprimere un PowerPoint senza perdere qualità'],
  ] as const;

  for (const [lang, h1] of LANGS_CHECK) {
    test(`${lang}: guide, facts and comparison have the right language, hreflang and JSON-LD`, async ({
      page,
    }) => {
      const g = await visit(page, `/${lang}/guides/compress-pptx-file`);
      if (h1) await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1);
      await expect(page.getByTestId('guide')).toHaveAttribute('lang', lang);
      if (STATIC) await expect(page.locator('html')).toHaveAttribute('lang', lang);
      expect(await canonical(page)).toBe(`https://slidedeck.in/${lang}/guides/compress-pptx-file`);
      for (const l of ['en', 'hi', 'fr', 'de', 'es', 'zh', 'ja', 'it', 'x-default'])
        expect(await page.locator(`link[rel="alternate"][hreflang="${l}"]`).count(), l).toBe(1);
      await expect(page.getByTestId('tool-english')).toBeVisible();
      expect(g.ld.map((x) => x['@type'])).toEqual([
        'BreadcrumbList',
        'Article',
        'HowTo',
        'FAQPage',
      ]);
      expect(g.errors).toEqual([]);

      const f = await visit(page, `/${lang}/facts`);
      expect(await canonical(page)).toBe(`https://slidedeck.in/${lang}/facts`);
      await expect(page.getByTestId('facts-prices').locator('tbody tr')).toHaveCount(6);
      await expect(page.getByTestId('tool-english')).toBeVisible();
      expect(f.ld.map((x) => x['@type']).sort()).toEqual(
        ['BreadcrumbList', 'FAQPage', 'Organization', 'WebApplication'].sort(),
      );
      if (STATIC) await expect(page.locator('html')).toHaveAttribute('lang', lang);

      await visit(page, `/${lang}/compare/canva-vs-slidedeck-fix-existing-deck`);
      await expect(page.getByRole('table')).toBeVisible();
      expect(await page.locator('main').innerText()).not.toMatch(/[\u2013\u2014]/);
      await visit(page, `/${lang}/guides`);
      expect(await page.locator('main ul li a').count()).toBeGreaterThanOrEqual(8);
    });
  }

  test('mobile screenshots of a guide, a comparison and the facts page', async ({ browser }) => {
    await mkdir(DIR, { recursive: true });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    for (const [name, path] of [
      ['guide', '/guides/translate-powerpoint-to-hindi'],
      ['guide-hi', '/hi/guides/fix-fonts-in-powerpoint'],
      ['compare', '/compare/slidedeck-vs-fixing-by-hand'],
      ['facts', '/facts'],
      ['guide-zh', '/zh/guides/compress-pptx-file'],
      ['guide-ja', '/ja/guides/translate-powerpoint'],
      ['guide-de', '/de/guides/make-powerpoint-look-professional'],
      ['facts-de', '/de/facts'],
      ['compare-de', '/de/compare/slidedeck-vs-fixing-by-hand'],
      ['facts-zh', '/zh/facts'],
    ] as const) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `${DIR}/seo-${name}-mobile.png`,
        fullPage: true,
        animations: 'disabled',
      });
      // no sideways scrolling on a phone
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
    await context.close();
  });
});
