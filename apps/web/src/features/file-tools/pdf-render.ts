import type { PdfRenderer, RenderedPage } from './engine';
import { WebToolError } from './engine';

/**
 * Renders PDF pages to JPEG inside the tool's Web Worker with pdf.js. pdf.js runs its parser in
 * this same worker ("fake worker": its worker module is bundled and registered on `globalThis`),
 * draws on `OffscreenCanvas`, and loads its data files (standard fonts, CJK maps, decoders) from
 * the site's own `/pdfjs/` folder - no CDN and no third-party requests.
 */

type PdfJs = typeof import('pdfjs-dist');

let loaded: Promise<PdfJs> | null = null;

function loadPdfJs(): Promise<PdfJs> {
  loaded ??= (async () => {
    const worker = await import('pdfjs-dist/build/pdf.worker.mjs');
    (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
    return import('pdfjs-dist');
  })();
  return loaded;
}

class OffscreenCanvasFactory {
  create(width: number, height: number) {
    if (width <= 0 || height <= 0) throw new Error('Invalid canvas size');
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, context: canvas.getContext('2d', { willReadFrequently: true }) };
  }
  reset(cc: { canvas: OffscreenCanvas | null }, width: number, height: number) {
    if (!cc.canvas) throw new Error('Canvas is not specified');
    cc.canvas.width = width;
    cc.canvas.height = height;
  }
  destroy(cc: { canvas: OffscreenCanvas | null; context: unknown }) {
    if (cc.canvas) cc.canvas.width = cc.canvas.height = 0;
    cc.canvas = null;
    cc.context = null;
  }
  getNoAlphaContext(canvas: OffscreenCanvas) {
    return canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  }
}

/** Filters (transfer maps, high contrast) need SVG in a document; rendered without them here. */
class NoFilterFactory {
  addFilter() {
    return 'none';
  }
  addHCMFilter() {
    return 'none';
  }
  addAlphaFilter() {
    return 'none';
  }
  addLuminosityFilter() {
    return 'none';
  }
  addKnockoutFilter() {
    return 'none';
  }
  addHighlightHCMFilter() {
    return 'none';
  }
  addSelectionHCMFilter() {
    return 'none';
  }
  addSelectionFilter() {
    return 'none';
  }
  createSelectionStyle() {
    return null;
  }
  destroy() {}
}

/** Largest page image (pixels): keeps memory bounded on huge pages. */
const MAX_PIXELS = 40_000_000;

function pageText(items: readonly unknown[]): string {
  let out = '';
  for (const it of items as { str?: string; hasEOL?: boolean }[]) {
    if (typeof it.str !== 'string') continue;
    out += it.str;
    if (it.hasEOL) out += '\n';
  }
  return out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

export const renderPdf: PdfRenderer = async (bytes, options, progress) => {
  const pdfjs = await loadPdfJs();
  // versioned folder set at build time (scripts/asset-paths.mjs)
  const base = `${self.location.origin}${process.env.NEXT_PUBLIC_PDFJS_BASE ?? '/pdfjs/'}`;
  const task = pdfjs.getDocument({
    data: bytes,
    CanvasFactory: OffscreenCanvasFactory,
    FilterFactory: NoFilterFactory,
    standardFontDataUrl: `${base}standard_fonts/`,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    isEvalSupported: false,
    enableXfa: false,
    disableWorkerRendering: true,
  } as Parameters<PdfJs['getDocument']>[0]);
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    await task.destroy().catch(() => {});
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : '';
    if (name === 'PasswordException')
      throw new WebToolError('PDF_PASSWORD', 'The PDF is password-protected');
    throw new WebToolError('PDF_DAMAGED', e instanceof Error ? e.message : 'Unreadable PDF');
  }
  try {
    const total = doc.numPages;
    if (total > options.maxPages)
      throw new WebToolError('PDF_TOO_MANY_PAGES', `The PDF has ${total} pages`);
    const out: RenderedPage[] = [];
    for (let n = 1; n <= total; n++) {
      progress(n - 1, total);
      const page = await doc.getPage(n);
      const base1 = page.getViewport({ scale: 1 });
      let scale = options.ppi / 72;
      const px = base1.width * base1.height * scale * scale;
      if (px > MAX_PIXELS) scale *= Math.sqrt(MAX_PIXELS / px);
      const viewport = page.getViewport({ scale });
      const w = Math.max(1, Math.round(viewport.width));
      const h = Math.max(1, Math.round(viewport.height));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new WebToolError('PDF_RENDER_FAILED', '2D canvas is not available');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      await page.render({
        canvas: canvas as unknown as HTMLCanvasElement,
        viewport,
        background: '#ffffff',
      } as Parameters<typeof page.render>[0]).promise;
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: options.quality });
      const text = options.text ? pageText((await page.getTextContent()).items) : '';
      out.push({
        bytes: new Uint8Array(await blob.arrayBuffer()),
        widthPx: w,
        heightPx: h,
        widthPt: base1.width,
        heightPt: base1.height,
        text,
      });
      page.cleanup();
      canvas.width = canvas.height = 0;
    }
    progress(total, total);
    return out;
  } finally {
    await task.destroy().catch(() => {});
  }
};
