import { AI_GATEWAY_ORIGIN } from '../../scripts/ai-gateway-config.mjs';
import { expect, test } from './fixtures';

test.describe('site', () => {
  test('home: heading, drop zone, tool list and SEO', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('SlideDeck | the all-in-one PowerPoint toolkit');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Fix any PowerPoint in seconds',
    );
    await expect(
      page.getByText(/^Make a deck look professional in one click, or fix fonts, sizes, colours/),
    ).toBeVisible();
    await expect(page.getByText(/never uploaded/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose PowerPoint file' })).toBeVisible();
    const list = page.getByTestId('tool-list');
    await expect(list.getByRole('listitem')).toHaveCount(29);
    await expect(list.getByText('Soon', { exact: true })).toHaveCount(2);
    await expect(list.getByRole('link')).toHaveCount(27);
    await expect(
      page.getByText(
        '27 tools are live, 8 of them always free. During the beta every tool is free to use. More are on the way.',
      ),
    ).toBeVisible();
    // secondary link to Fix fonts under the drop zone
    await expect(page.getByRole('main').getByRole('link', { name: 'Fix fonts' })).toHaveCount(2);
    await list.getByRole('link', { name: 'Fix fonts' }).click();
    await expect(page).toHaveURL(/\/tools\/fix-fonts$/);
    await expect(page).toHaveTitle('Fix fonts in PowerPoint | SlideDeck');
  });

  test('metadata, canonical URLs and JSON-LD', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
      'href',
      'https://slidedeck.in',
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /social-1200x630\.png$/,
    );
    const types = async () =>
      (await page.locator('script[type="application/ld+json"]').allTextContents()).map(
        (t) => (JSON.parse(t) as { '@type': string })['@type'],
      );
    expect(await types()).toEqual(expect.arrayContaining(['Organization', 'WebSite']));
    await page.goto('/tools/fix-fonts');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
      'href',
      'https://slidedeck.in/tools/fix-fonts',
    );
    await expect(page.locator('meta[name=description]')).toHaveAttribute(
      'content',
      /never leaves your device/,
    );
    expect(await types()).toEqual(expect.arrayContaining(['SoftwareApplication', 'FAQPage']));
    const meta = (sel: string) => page.locator(sel).getAttribute('content');
    expect(await meta('meta[name="twitter:title"]')).toBe('Fix fonts in PowerPoint | SlideDeck');
    expect(await meta('meta[name="twitter:description"]')).toMatch(/one heading font/);
    expect(await meta('meta[property="og:site_name"]')).toBe(
      'SlideDeck | the all-in-one PowerPoint toolkit',
    );
    expect(await meta('meta[property="og:type"]')).toBe('website');
    expect(await meta('meta[property="og:url"]')).toBe('https://slidedeck.in/tools/fix-fonts');
  });

  test('help page, favicon and no long dashes', async ({ page, request }) => {
    await page.goto('/help');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Help and contact');
    await expect(page.getByRole('link', { name: 'gaursankalp08@gmail.com' })).toHaveAttribute(
      'href',
      'mailto:gaursankalp08@gmail.com',
    );
    await expect(page.locator('link[rel="icon"][href="/favicon.svg"]')).toHaveCount(1);
    expect((await request.get('/favicon.ico')).status()).toBe(200);
    expect(await page.locator('body').innerText()).not.toMatch(/[\u2013\u2014]/);
    await page.goto('/');
    expect(await page.locator('body').innerText()).not.toMatch(/[\u2013\u2014]/);
    await expect(page.getByRole('link', { name: 'Help and contact' }).first()).toBeVisible();
  });

  test('about and feedback pages, beta labels', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('About SlideDeck');
    await expect(page.getByText('SlideDeck is in beta.')).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(/[\u2013\u2014]/);
    await page.goto('/feedback');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Send feedback');
    await expect(page.getByLabel('Your feedback')).toBeVisible();
    await page.goto('/');
    await expect(page.getByText('Beta:', { exact: false }).first()).toBeVisible();
    await expect(page.getByTestId('sidebar').getByText('Beta', { exact: true })).toBeVisible();
  });

  test('sitemap and robots', async ({ request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('<loc>https://slidedeck.in</loc>');
    for (const slug of [
      'fix-fonts',
      'quality-scan',
      'compress',
      'merge',
      'split',
      'clean-file',
      'pdf-to-ppt',
      'extract',
      'translate',
      'tighten-text',
      'data-to-chart',
    ])
      expect(sitemap).toContain(`<loc>https://slidedeck.in/tools/${slug}</loc>`);
    expect(sitemap).not.toContain('/tools/apply-company-template');
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Sitemap: https://slidedeck.in/sitemap.xml');
    expect(robots).not.toMatch(/^Host:/im);
  });

  test('404 page', async ({ page }) => {
    const res = await page.goto('/nope');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });

  test('no third-party requests', async ({ page }) => {
    const hosts = new Set<string>();
    page.on('request', (r) => hosts.add(new URL(r.url()).host));
    await page.goto('/');
    for (const slug of [
      'fix-fonts',
      'merge',
      'pdf-to-ppt',
      'quality-scan',
      'translate',
      'alt-text',
    ]) {
      await page.goto(`/tools/${slug}`);
      await page.waitForLoadState('networkidle');
    }
    // the only other host allowed is the configured AI gateway (asked if AI is ready, no content)
    const gatewayHost = AI_GATEWAY_ORIGIN ? new URL(AI_GATEWAY_ORIGIN).host : '';
    expect([...hosts].filter((h) => h !== gatewayHost)).toEqual(['localhost:3100']);
  });

  for (const path of [
    '/',
    '/tools/fix-fonts',
    '/tools/merge',
    '/tools/quality-scan',
    '/tools/pdf-to-ppt',
    '/tools/clean-file',
  ]) {
    test(`no horizontal scroll at 360 px: ${path}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
      const page = await context.newPage();
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        const { scroll, client } = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          client: document.documentElement.clientWidth,
        }));
        expect(scroll).toBeLessThanOrEqual(client);
      }
      await context.close();
    });
  }
});
