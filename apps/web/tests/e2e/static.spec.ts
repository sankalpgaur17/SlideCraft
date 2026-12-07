import { DICT_DIR, PDFJS_DIR } from '../../scripts/asset-paths.mjs';
import { test as unguarded } from '@playwright/test';
import { expect, test } from './fixtures';

// What Cloudflare serves from `out/` (scripts/serve-static.mjs applies the same rules).
test.describe('static hosting', () => {
  test.skip(!process.env.E2E_STATIC, 'only against the static export (E2E_STATIC=1)');

  test('pages carry the security headers and a per-page CSP', async ({ request }) => {
    for (const path of ['/', '/tools/fix-fonts', '/tools/pdf-to-ppt']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const h = res.headers();
      expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(h['strict-transport-security']).toContain('max-age=31536000');
      expect(h['x-content-type-options']).toBe('nosniff');
      expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(h['permissions-policy']).toContain('camera=()');
      // the host's default for pages: always revalidated, so a deploy is live at once
      expect(h['cache-control']).toBe('public, max-age=0, must-revalidate');
      const html = await res.text();
      expect(html).toMatch(/<meta charSet="utf-8"\/><meta http-equiv="Content-Security-Policy"/);
      expect(html).not.toContain("'unsafe-eval'");
    }
  });

  // not under the CSP guard: this test provokes a violation on purpose
  unguarded('the CSP blocks a script injected into a page', async ({ page }) => {
    const blocked: string[] = [];
    page.on('console', (m) => blocked.push(m.text()));
    await page.goto('/');
    const ran = await page.evaluate(() => {
      const s = document.createElement('script');
      s.textContent = 'window.__injected = true';
      document.head.append(s);
      return (window as { __injected?: boolean }).__injected === true;
    });
    expect(ran).toBe(false);
    expect(blocked.some((t) => /Content Security Policy/i.test(t))).toBe(true);
  });

  test('hashed assets and versioned data files are cached as immutable', async ({
    page,
    request,
  }) => {
    const assets: string[] = [];
    page.on('response', (r) => {
      if (new URL(r.url()).pathname.startsWith('/_next/static/')) assets.push(r.url());
    });
    await page.goto('/');
    expect(assets.length).toBeGreaterThan(0);
    for (const url of [
      assets[0]!,
      `/${DICT_DIR}/en-US.aff`,
      `/${PDFJS_DIR}/standard_fonts/FoxitSerif.pfb`,
    ]) {
      const res = await request.get(url);
      expect(res.status(), url).toBe(200);
      expect(res.headers()['cache-control'], url).toBe('public, max-age=31536000, immutable');
    }
  });

  test('clean URLs, .html redirects and the 404 page', async ({ page, request }) => {
    const res = await request.get('/tools/fix-fonts.html', { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()['location']).toBe('/tools/fix-fonts');
    const missing = await page.goto('/tools/no-such-tool');
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect((await request.get('/_headers')).status()).toBe(404);
    for (const path of ['/sitemap.xml', '/robots.txt'])
      expect((await request.get(path)).status(), path).toBe(200);
  });
});
