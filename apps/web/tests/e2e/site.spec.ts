import { AI_GATEWAY_ORIGIN } from '../../scripts/ai-gateway-config.mjs';
import { expect, test } from './fixtures';

/** Tools taken off the site: their old URLs are plain 404s. */
const REMOVED = ['alt-text', 'better-titles', 'accessibility', 'find-and-replace'];

test.describe('site', () => {
  test('home: hero, Slidey bar, feature cards, steps, plans and FAQ', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('SlideDeck | AI PowerPoint editor');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'The AI editor for PowerPoint decks',
    );
    await expect(
      page.getByText('Drop a messy deck, get it back clean and still editable.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose PowerPoint file' })).toBeVisible();
    await expect(page.getByTestId('before-after')).toBeVisible();
    await expect(
      page.getByTestId('slidey-bar').getByPlaceholder('Ask Slidey to change a slide'),
    ).toBeVisible();
    await expect(page.getByTestId('slidey-bar').getByRole('button')).toHaveCount(4);
    // four feature cards, the AI ones badged
    const features = page.getByTestId('features').getByRole('link');
    await expect(features).toHaveCount(4);
    await expect(page.getByTestId('feature-ai').getByTestId('ai-badge')).toBeVisible();
    await expect(page.getByTestId('feature-translate').getByTestId('ai-badge')).toBeVisible();
    await expect(page.getByTestId('feature-fix').getByTestId('ai-badge')).toHaveCount(0);
    await expect(page.getByTestId('steps').getByRole('listitem')).toHaveCount(3);
    await expect(page.getByText(/Fixes are made by rules you can check; AI writes/)).toBeVisible();
    await expect(page.getByText(/Your deck stays in your browser/)).toBeVisible();
    // plans strip
    const strip = page.getByTestId('pricing-strip');
    await expect(strip.getByTestId('offer-free')).toBeVisible();
    await expect(strip.getByTestId('offer-premium')).toBeVisible();
    await expect(strip.getByTestId('offer-max').getByTestId('discount')).toBeVisible();
    // FAQ: six closed accordions, a FAQPage with the same questions
    const faq = page.getByTestId('home-faq').locator('details');
    await expect(faq).toHaveCount(6);
    await expect(faq.first()).not.toHaveAttribute('open', '');
    await faq.first().locator('summary').click();
    await expect(faq.first().getByText(/never leaves your device/)).toBeVisible();
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents())
      .map((t) => JSON.parse(t) as { '@type': string; mainEntity?: { name: string }[] })
      .find((x) => x['@type'] === 'FAQPage');
    expect(ld?.mainEntity).toHaveLength(6);
    // no infographics section, no long tool list on the home page (the hero player may show any tool)
    const text = await page.locator('main').evaluate((m) => {
      const c = m.cloneNode(true) as HTMLElement;
      c.querySelector('[data-testid="before-after"]')?.remove();
      return c.textContent ?? '';
    });
    expect(text).not.toMatch(/infographic/i);
    await expect(page.getByTestId('tool-list')).toHaveCount(0);
    await page.getByRole('main').getByRole('link', { name: 'See all tools' }).click();
    await expect(page).toHaveURL(/\/tools$/);
  });

  test('tools page: every tool in Fix, AI and Files groups, with plans', async ({ page }) => {
    await page.goto('/tools');
    await expect(page).toHaveTitle('All tools | SlideDeck');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('All tools');
    await expect(page.getByTestId('tool-card')).toHaveCount(30);
    await expect(page.getByTestId('group-fix').getByTestId('tool-card')).toHaveCount(14);
    await expect(page.getByTestId('group-ai').getByTestId('tool-card')).toHaveCount(7);
    await expect(page.getByTestId('group-files').getByTestId('tool-card')).toHaveCount(9);
    // every AI tool is badged, and only those
    await expect(
      page.getByTestId('group-ai').getByTestId('tool-card').getByTestId('ai-badge'),
    ).toHaveCount(7);
    await expect(page.getByTestId('group-fix').getByTestId('ai-badge')).toHaveCount(0);
    await expect(page.getByTestId('tool-card').getByRole('link')).toHaveCount(27);
    // jump links to the three groups
    await expect(
      page.getByRole('navigation', { name: 'Tool groups' }).getByRole('link'),
    ).toHaveCount(3);
    await expect(page.getByTestId('group-files').getByText('Free', { exact: true })).toHaveCount(8);
    await expect(
      page
        .getByTestId('group-ai')
        .getByRole('link', { name: /Translate/ })
        .getByTestId('plan-chip'),
    ).toHaveText('Max');
    await page
      .getByRole('link', { name: /Fix fonts/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/tools\/fix-fonts$/);
    await expect(page).toHaveTitle('Fix fonts in PowerPoint | SlideDeck');
    // linked from the sidebar
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByTestId('sidebar').getByRole('link', { name: 'All tools' }).click();
    await expect(page).toHaveURL(/\/tools$/);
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
    expect(await types()).toEqual(
      expect.arrayContaining(['Organization', 'WebSite', 'WebApplication', 'FAQPage']),
    );
    await expect(page.locator('meta[name=description]')).toHaveAttribute(
      'content',
      /^SlideDeck is an AI PowerPoint editor/,
    );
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
    expect(await meta('meta[property="og:site_name"]')).toBe('SlideDeck | AI PowerPoint editor');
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

  test('about and feedback pages, no beta labels', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('About SlideDeck');
    expect(await page.locator('body').innerText()).not.toMatch(/beta/i);
    expect(await page.locator('body').innerText()).not.toMatch(/[\u2013\u2014]/);
    await page.goto('/feedback');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Send feedback');
    await expect(page.getByLabel('Your feedback')).toBeVisible();
    await page.goto('/');
    expect(await page.locator('body').innerText()).not.toMatch(/beta/i);
  });

  test('llms.txt, llms-full.txt, robots and security.txt', async ({ request }) => {
    for (const path of ['/llms.txt', '/llms-full.txt', '/.well-known/security.txt']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()['content-type'], path).toMatch(/text\/plain/);
    }
    const llms = await (await request.get('/llms.txt')).text();
    expect(llms).toMatch(/^# SlideDeck/);
    expect(llms).toContain('https://slidedeck.in/tools/translate');
    expect(llms).not.toMatch(/[\u2013\u2014]/);
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('User-Agent: GPTBot');
    expect(robots).toContain('Disallow: /pass');
    expect(robots).toContain('Sitemap: https://slidedeck.in/sitemap.xml');
    const security = await (await request.get('/.well-known/security.txt')).text();
    expect(security).toMatch(/^Contact: mailto:/);
    expect(security).toMatch(/Expires: 20\d\d-/);
  });

  test('sitemap and robots', async ({ request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('<loc>https://slidedeck.in</loc>');
    expect(sitemap).toContain('<loc>https://slidedeck.in/tools</loc>');
    for (const slug of [
      'fix-fonts',
      'quality-scan',
      'compress',
      'merge',
      'split',
      'clean-file',
      'pdf-to-ppt',
      'extract',
      'ppt-to-markdown',
      'tables-to-excel',
      'add-logo-watermark',
      'translate',
      'tighten-text',
      'data-to-chart',
    ])
      expect(sitemap).toContain(`<loc>https://slidedeck.in/tools/${slug}</loc>`);
    expect(sitemap).not.toContain('/tools/apply-company-template');
    for (const slug of REMOVED) expect(sitemap).not.toContain(`/tools/${slug}<`);
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Sitemap: https://slidedeck.in/sitemap.xml');
    expect(robots).not.toMatch(/^Host:/im);
  });

  test('removed tools have no page', async ({ page }) => {
    for (const slug of REMOVED) {
      const res = await page.goto(`/tools/${slug}`);
      expect(res?.status(), slug).toBe(404);
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    }
  });

  test('404 page', async ({ page }) => {
    const res = await page.goto('/nope');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });

  test('no third-party requests', async ({ page }) => {
    const hosts = new Set<string>();
    page.on('request', (r) => hosts.add(new URL(r.url()).host));
    // the serif and sans fonts are self-hosted: no Google Fonts request on any page
    for (const path of ['/', '/pricing', '/about', '/pass', '/tools']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
    }
    for (const slug of [
      'fix-fonts',
      'merge',
      'pdf-to-ppt',
      'quality-scan',
      'translate',
      'tighten-text',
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
    '/tools',
    '/pricing',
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
