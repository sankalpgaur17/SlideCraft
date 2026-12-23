import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { AI_GATEWAY_ORIGIN } from '../../scripts/ai-gateway-config.mjs';
import { mixedDeck, pptxgenDeck } from '../unit/decks';

export const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export async function deckFile(kind: 'mixed' | 'pptxgen' = 'mixed') {
  const bytes = kind === 'mixed' ? mixedDeck() : await pptxgenDeck();
  return { name: 'Quarterly review.pptx', mimeType: PPTX_MIME, buffer: Buffer.from(bytes) };
}

/** Uploads a file through the (hidden) file input of the page's drop zone. */
export async function upload(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByTestId('file-input').setInputFiles(file);
}

export async function setTheme(page: Page, pref: 'light' | 'dark' | 'system') {
  await page
    .getByRole('radio', { name: { light: 'Light', dark: 'Dark', system: 'System' }[pref] })
    .click();
}

export const theme = (page: Page) =>
  page.evaluate(() => document.documentElement.getAttribute('data-theme'));

/** Drops a file on the element matching `selector` (dispatches dragenter/dragover/drop). */
export async function dropFile(
  page: Page,
  selector: string,
  file: { name: string; mimeType: string; buffer: Buffer },
) {
  const dt = await page.evaluateHandle(
    ({ name, type, data }) => {
      const t = new DataTransfer();
      t.items.add(new File([new Uint8Array(data)], name, { type }));
      return t;
    },
    { name: file.name, type: file.mimeType, data: [...file.buffer] },
  );
  for (const type of ['dragenter', 'dragover', 'drop'])
    await page.dispatchEvent(selector, type, { dataTransfer: dt });
}

/** Path of the mocked AI gateway on the site's own origin (see `mockGateway`). */
export const MOCK_GATEWAY_PATH = '/__e2e-ai';

/**
 * Records every request after this call. Returns the requests that are not same-origin GETs of
 * static assets (pages, scripts, styles, fonts, images, the worker) - i.e. anything that could
 * carry deck data off the device. AI calls are allowed only to the configured gateway
 * (`ai-gateway.json`, when set) and, with `ai`, to the e2e mock gateway.
 */
export function watchRequests(page: Page, o: { ai?: boolean; pass?: boolean } = {}) {
  const seen: { method: string; url: string }[] = [];
  page.on('request', (r) => seen.push({ method: r.method(), url: r.url() }));
  return () =>
    seen.filter(({ method, url }) => {
      const u = new URL(url);
      if (u.protocol === 'blob:' || u.protocol === 'data:') return false;
      const gateway =
        (AI_GATEWAY_ORIGIN && u.origin === AI_GATEWAY_ORIGIN) ||
        ((o.ai || o.pass) &&
          u.origin === 'http://localhost:3100' &&
          u.pathname.startsWith(MOCK_GATEWAY_PATH));
      // completions (POST) and the readiness question (GET /v1/health, no content)
      if (gateway && method === 'POST' && u.pathname.endsWith('/v1/complete')) return false;
      if (gateway && method === 'GET' && u.pathname.endsWith('/v1/health')) return false;
      // pass endpoints carry an email, a plan or this browser's pass token, never deck content
      if (gateway && /\/v1\/(checkout|pass\/[a-z/]+)$/.test(u.pathname)) return false;
      const sameOrigin = u.origin === 'http://localhost:3100';
      // the static export prefetches pages as `<page>/__next.*.txt` (GET) and probes them (HEAD)
      const asset =
        /^\/(_next\/static\/|pdfjs\/|dict\/|(tools(\/[a-z0-9-]+)?|help|about|feedback|pricing|pass(\/welcome|\/connect)?|((fr|de|es|zh|ja|it|hi)\/)?(guides|compare)(\/[a-z0-9-]+)?|((fr|de|es|zh|ja|it|hi)\/)?facts)(\/__next[\w.$-]*\.txt)?$|$|showcase\/[\w.-]+\.webp$|[\w.-]+\.(svg|png|ico|txt|xml)$)/.test(
          u.pathname,
        );
      return !(sameOrigin && (method === 'GET' || method === 'HEAD') && asset);
    });
}

/** Opens the start card's "More options" disclosure (closed by default: the defaults work). */
export async function customise(page: Page) {
  const box = page.getByTestId('more-options');
  if ((await box.getAttribute('open')) !== null) return;
  await box.locator('summary').first().click();
  await expect(box).toHaveAttribute('open', '');
}

/** Opens the result's "Details" disclosure (the full lists sit there, closed). */
export async function details(page: Page) {
  const box = page.getByTestId('details');
  if ((await box.getAttribute('open')) !== null) return;
  await box.locator('summary').first().click();
  await expect(box).toHaveAttribute('open', '');
}
