import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { deckFile, upload } from './helpers';

const PAGES = ['/', '/tools', '/tools/fix-fonts', '/pricing', '/pass', '/about'];
const VIEWPORTS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** The launcher's box while it is on screen (null once it slid away under the fold). */
const launcherBox = async (page: Page, vh: number): Promise<Box | null> => {
  const b = await page.getByTestId('slidey-launcher').boundingBox();
  return b && b.y < vh && (await page.getByTestId('slidey-launcher').isVisible()) ? b : null;
};

async function checkCta(page: Page, testId: string, vh: number, label: string) {
  const cta = page.getByTestId(testId).first();
  await expect(cta, label).toBeVisible();
  for (const block of ['center', 'end'] as const) {
    await cta.evaluate((el, b) => el.scrollIntoView({ block: b }), block);
    await expect
      .poll(
        async () => {
          const c = (await cta.boundingBox())!;
          const l = await launcherBox(page, vh);
          return !l || !overlaps(c, l);
        },
        { message: `${label} ${block}`, timeout: 3000 },
      )
      .toBe(true);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect
    .poll(async () => {
      const c = await cta.boundingBox();
      const l = await launcherBox(page, vh);
      return !c || !l || !overlaps(c, l);
    })
    .toBe(true);
}

test.describe('Slidey never covers a primary call to action', () => {
  for (const vp of VIEWPORTS)
    test(`${vp.width}x${vp.height}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.goto('/pricing');
      for (const id of ['choose-premium', 'choose-max'])
        await checkCta(page, id, vp.height, `/pricing ${id}`);
      await page.goto('/');
      for (const id of ['strip-buy-premium', 'strip-buy-max'])
        await checkCta(page, id, vp.height, `/ ${id}`);
      await page.goto('/tools/fix-fonts');
      await upload(page, await deckFile());
      await page.getByRole('button', { name: 'Fix fonts' }).click();
      await checkCta(page, 'download', vp.height, 'fix-fonts download');
    });
});

test.describe('no glow outside the pay elements', () => {
  for (const scheme of ['light', 'dark'] as const)
    test(scheme, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: scheme });
      const page = await context.newPage();
      for (const path of [...PAGES, '/help', '/feedback', '/nope']) {
        await page.goto(path);
        const bad = await page.evaluate(() => {
          const out: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>('body *')) {
            if (el.closest('[data-pay]')) continue;
            const cs = getComputedStyle(el);
            if (/radial-gradient|conic-gradient/.test(cs.backgroundImage))
              out.push(`${el.tagName}.${el.className}: gradient`);
            if (cs.textShadow !== 'none') out.push(`${el.tagName}.${el.className}: text-shadow`);
            if (/drop-shadow|blur/.test(cs.filter) || /blur/.test(cs.backdropFilter))
              out.push(`${el.tagName}.${el.className}: filter`);
            if (cs.boxShadow !== 'none')
              for (const part of cs.boxShadow.split(/,(?![^(]*\))/)) {
                const px = [...part.replace(/rgba?\([^)]*\)/g, '').matchAll(/(-?[\d.]+)px/g)].map(
                  (m) => Number(m[1]),
                );
                if ((px[2] ?? 0) > 12) out.push(`${el.tagName}.${el.className}: ${part}`);
              }
          }
          return out;
        });
        expect(bad, path).toEqual([]);
      }
      await context.close();
    });
});

test.describe('accessibility (axe)', () => {
  for (const scheme of ['light', 'dark'] as const)
    for (const path of PAGES)
      test(`${path} ${scheme}`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme: scheme, reducedMotion: 'reduce' });
        const page = await context.newPage();
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        const result = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        const issues = result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
        );
        expect(issues, path).toEqual([]);
        await context.close();
      });
});

test.describe('early-bird offer', () => {
  test('bar, sticker, savings chips and Buy buttons', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('offer-bar')).toBeVisible();
    const sticker = page.getByTestId('offer-sticker');
    await expect(sticker).toHaveText(/Early bird\s+up to \d+% off/i);
    await expect(sticker).toHaveAttribute('href', '/pricing');
    await expect(page.getByTestId('sidebar').getByTestId('early-bird-pill')).toBeVisible();
    const strip = page.getByTestId('pricing-strip');
    await strip.getByRole('radio', { name: '₹ INR' }).click();
    await expect(strip.getByTestId('strip-savings-premium')).toHaveText('Save ₹150');
    await expect(strip.getByTestId('strip-savings-max')).toHaveText('Save ₹200');
    await strip.getByRole('radio', { name: /^Year/ }).click();
    await expect(strip.getByTestId('strip-savings-max')).toHaveText('Save ₹850');
    await strip.getByTestId('strip-buy-max').click();
    await expect(page).toHaveURL(/\/pricing\?plan=max&period=year$/);
    // the chosen plan opens with its checkout
    await expect(page.getByTestId('plan-max').getByTestId('buy-panel')).toBeVisible();
    await page.getByRole('radio', { name: '$ USD' }).first().click();
    await page
      .getByRole('radio', { name: /^Month/ })
      .first()
      .click();
    await expect(page.getByTestId('savings-premium')).toHaveText('Save $5');
    await expect(page.getByTestId('choose-premium')).toHaveText('Buy Premium');
  });

  for (const scheme of ['light', 'dark'] as const)
    test(`offer components reach AA (${scheme})`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: scheme });
      const page = await context.newPage();
      await page.goto('/');
      const ratios = await page.evaluate(() => {
        const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
        const lum = (c: number[]) => {
          const [r, g, b] = c.map((v) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          }) as [number, number, number];
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const bgOf = (el: Element | null): string => {
          for (let e = el; e; e = e.parentElement) {
            const b = getComputedStyle(e).backgroundColor;
            if (b && !/rgba\(.*,\s*0\)$/.test(b) && b !== 'transparent') return b;
          }
          return 'rgb(255,255,255)';
        };
        const ratio = (sel: string) => {
          const el = document.querySelector(sel)!;
          const a = lum(rgb(getComputedStyle(el).color));
          const b = lum(rgb(bgOf(el)));
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        };
        return {
          bar: ratio('[data-testid="offer-bar"] p'),
          barButton: ratio('[data-testid="offer-bar-link"]'),
          sticker: ratio('[data-testid="offer-sticker"] strong'),
          savings: ratio('[data-testid="strip-savings-max"]'),
          discount: ratio('[data-testid="offer-max"] [data-testid="discount"]'),
          pill: ratio('[data-testid="early-bird-pill"]'),
        };
      });
      for (const [k, v] of Object.entries(ratios)) expect(v, k).toBeGreaterThanOrEqual(4.5);
      await context.close();
    });
});

test('the head references the new icons, which exist', async ({ page, request }) => {
  await page.goto('/');
  const hrefs = await page
    .locator('head link[rel="icon"], head link[rel="apple-touch-icon"]')
    .evaluateAll((ls) => ls.map((l) => l.getAttribute('href') ?? ''));
  for (const f of ['/favicon.ico', '/favicon.svg', '/favicon-32.png', '/icon-app-180.png'])
    expect(
      hrefs.some((h) => h.startsWith(f)),
      f,
    ).toBe(true);
  for (const h of hrefs) expect((await request.get(h)).status(), h).toBe(200);
  const og = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(og).toContain('/social-1200x630.png');
  for (const f of ['/brand/logo-mark.svg', '/brand/logo-mark-512.png', '/logo-light.svg'])
    expect((await request.get(f)).status(), f).toBe(200);
  const colours = await page
    .locator('meta[name="theme-color"]')
    .evaluateAll((ms) => ms.map((m) => m.getAttribute('content')));
  expect(colours.every((c) => c === '#F6F5F8' || c === '#17151D')).toBe(true);
});
