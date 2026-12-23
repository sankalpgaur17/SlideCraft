import { createPictureDeck, loadDeck, openPackage } from '@slidecraft/pptx-core';
import {
  applyCautiousFixes,
  applySpellingFix,
  brandKitFromDeck,
  checkBrand,
  checkSpelling,
  analyseFooter,
  aspectOf,
  cleanFile,
  convertSlideSize,
  fixCanvaExport,
  compressDeck,
  extractContent,
  pptToMarkdown,
  tablesToExcel,
  addMark,
  fixAlignment,
  fixColours,
  fixFontSizes,
  fixFooter,
  fixStretchedImages,
  makeProfessional,
  polishSlides,
  mergeDecks,
  PRO_STEP_LABELS,
  PRO_STEPS,
  judgeScan,
  scanDeck,
  scanDictionaryFor,
  scanReportMarkdown,
  splitDeck,
} from '@slidecraft/tools';
import type {
  AiImage,
  AiProvider,
  FixResult,
  FooterOptions,
  ImageCodec,
  Speller,
} from '@slidecraft/tools';
import { AiCheckProvider, withAiCheck } from '../ai-check/engine';
import type { AiCheckOutcome } from '../ai-check/engine';
import { runDeadline } from '../ai-tools/gateway';
import { runAiJob } from '../ai-tools/engine';
import { runInfoJob } from '../infographics/engine';
import { AI_SUFFIX } from '../ai-tools/names';
import { brandReportMarkdown } from '../check-tools/reports';
import { summariseAnalysis } from '../fix-fonts/engine';
import { mimeFor } from '../fix-fonts/messages';
import { PDF_MAX_PAGES_LOW_MEMORY } from './device';
import { aiReportOf } from './ai-report';
import { AI_CHECK_TOOLS } from './protocol';
import type {
  AiCheckTool,
  ColourChoices,
  DeckInfo,
  FixerName,
  FooterChoices,
  InFile,
  OutFile,
  PdfChoices,
  PdfSummary,
  ToolJob,
  ToolResult,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

export const ZIP_MIME = 'application/zip';
export const PPTX_MIME = mimeFor('x.pptx');
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** A failure in the web layer (PDF reading), with a code the page turns into a plain message. */
export class WebToolError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'WebToolError';
    this.code = code;
  }
}

export const PDF_MAX_PAGES = 300;
export { PDF_MAX_PAGES_LOW_MEMORY };

export const PDF_QUALITY = {
  balanced: { ppi: 150, quality: 0.85 },
  high: { ppi: 220, quality: 0.9 },
} as const;

/** One PDF page rendered to a JPEG. */
export interface RenderedPage {
  bytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  /** Page size in PDF points (1/72 in). */
  widthPt: number;
  heightPt: number;
  /** Page text in reading order ('' when not asked for). */
  text: string;
}

export type PdfRenderer = (
  bytes: Uint8Array,
  options: { ppi: number; quality: number; text: boolean; maxPages: number },
  progress: (done: number, total: number) => void,
) => Promise<RenderedPage[]>;

export interface EngineDeps {
  codec: () => ImageCodec;
  renderPdf: PdfRenderer;
  /** Loads a spelling dictionary (from `/dict/` on the site); absent: consistency only. */
  speller?: (dictionary: 'en-US' | 'en-GB') => Promise<Speller>;
  /**
   * A picture of one slide of a deck for the AI's last look (the worker draws it); absent: the
   * AI check works from the slide brief alone and the last look is skipped.
   */
  renderSlide?: (bytes: Uint8Array, slide: number) => Promise<AiImage | null>;
  /** The AI tools' gateway calls (tests pass a mock; the worker uses the global `fetch`). */
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  /** The clock of an AI run's soft deadline (tests pass a fake one; default `Date.now`). */
  now?: () => number;
}

type Progress = (done: number, total: number, label: string) => void;

/** "Processing 3 of 12…": the item being worked on (the last one once all are done). */
export function processing(done: number, total: number, what: 'file' | 'image' | 'page'): string {
  if (total === 0) return 'Processing…';
  const n = Math.min(done + 1, total);
  return `Processing ${what} ${n} of ${total}…`;
}

const EMU_PER_PT = 12700;
const MIN_EMU = 914400; // 1 in
const MAX_EMU = 51206400; // 56 in

/** Slide size for a PDF: its first page's size (kept within PowerPoint's limits) or a preset. */
export function pdfSlideSize(
  choice: PdfChoices['slideSize'],
  page: { widthPt: number; heightPt: number } | undefined,
): { cx: number; cy: number } {
  if (choice === '16:9' || !page) return { cx: 12192000, cy: 6858000 };
  if (choice === '4:3') return { cx: 9144000, cy: 6858000 };
  let cx = page.widthPt * EMU_PER_PT;
  let cy = page.heightPt * EMU_PER_PT;
  const down = Math.min(1, MAX_EMU / Math.max(cx, cy));
  cx *= down;
  cy *= down;
  const up = Math.max(1, MIN_EMU / Math.min(cx, cy));
  cx = Math.min(MAX_EMU, cx * up);
  cy = Math.min(MAX_EMU, cy * up);
  return { cx: Math.round(cx), cy: Math.round(cy) };
}

export const stem = (name: string): string => {
  const leaf = name.split(/[\\/]/).pop() ?? '';
  return leaf.replace(/\.[^.]+$/, '').trim() || 'presentation';
};

async function pdfToDeck(
  file: InFile,
  choices: PdfChoices,
  deps: EngineDeps,
  progress: Progress,
): Promise<{ out: OutFile; summary: PdfSummary }> {
  const q = PDF_QUALITY[choices.quality];
  const maxPages = choices.lowMemory ? PDF_MAX_PAGES_LOW_MEMORY : PDF_MAX_PAGES;
  let pages: RenderedPage[];
  try {
    pages = await deps.renderPdf(
      file.bytes,
      { ppi: q.ppi, quality: q.quality, text: choices.notes, maxPages },
      (done, total) => progress(done, total, processing(done, total, 'page')),
    );
  } catch (e) {
    if (choices.lowMemory && e instanceof WebToolError && e.code === 'PDF_TOO_MANY_PAGES')
      throw new WebToolError('PDF_TOO_MANY_PAGES_LOW_MEMORY', e.message);
    throw e;
  }
  if (pages.length === 0) throw new WebToolError('PDF_EMPTY', 'The PDF has no pages');
  const slideSize = pdfSlideSize(choices.slideSize, pages[0]);
  progress(pages.length, pages.length, 'Building the deck');
  const notes = (t: string) => t.replace(/[ \t]+/g, ' ').trim();
  const bytes = createPictureDeck({
    slideSize,
    title: stem(file.name),
    pages: pages.map((p, i) => ({
      image: {
        bytes: p.bytes,
        contentType: 'image/jpeg',
        widthPx: p.widthPx,
        heightPx: p.heightPx,
      },
      altText: `Page ${i + 1}`,
      ...(choices.notes && notes(p.text) ? { notes: notes(p.text) } : {}),
    })),
  });
  return {
    out: { name: `${stem(file.name)}.pptx`, mime: PPTX_MIME, bytes },
    summary: {
      pages: pages.length,
      notesPages: choices.notes ? pages.filter((p) => notes(p.text)).length : 0,
      slideSize,
      ppi: q.ppi,
    },
  };
}

/** `deck.pptx` → `deck-<suffix>.pptx`, keeping a PowerPoint extension. */
export function outName(name: string, suffix: string): string {
  const ext = /\.(pptx|pptm|potx|ppsx)$/i.exec(name)?.[0] ?? '.pptx';
  return `${stem(name)}-${suffix}${ext}`;
}

/** Footer choices → `fixFooter` options (`keep` leaves an element out). */
export function footerOptions(c: FooterChoices): Omit<FooterOptions, 'provider'> {
  const o: Omit<FooterOptions, 'provider'> = { skipTitleSlides: c.skipTitleSlides };
  if (c.slideNumber !== 'keep') o.slideNumber = c.slideNumber === 'add';
  if (c.date !== 'keep') o.date = c.date === 'add';
  if (c.footer === 'remove') o.footerText = null;
  else if (c.footer === 'add') o.footerText = c.footerText.trim();
  return o;
}

const colourOptions = (c: ColourChoices) => ({
  map: c.map,
  ...(c.palette === 'keep' ? {} : { palette: c.palette }),
});

/**
 * The AI's last look at what the rules produced (4:3 / 16:9, Canva exports): slides that still
 * show a problem are sent with a picture; the safe edits it proposes are verified by the engine.
 * Never required: any failure keeps the rules' result and says so in the notes.
 */
async function withLastLook(
  r: FixResult,
  provider: AiProvider | undefined,
  deps: EngineDeps,
  goal: string,
): Promise<FixResult> {
  if (!provider || !deps.renderSlide) return r;
  const render = deps.renderSlide;
  const look = await polishSlides({
    bytes: r.bytes,
    provider,
    goal,
    render: (deck, slide) => render(deck, slide),
  });
  if (look.note) r.report.notes.push(look.note);
  if (!look.applied) return r;
  r.report.notes.push(...look.sentences.map((t) => `AI look: ${t}`));
  return { ...r, bytes: look.bytes };
}

const fixed = (
  fixer: FixerName,
  file: InFile,
  r: FixResult,
  extra: { suffix?: string; offThemeFonts?: string[] } = {},
): ToolResult => ({
  summary: {
    tool: 'fix',
    fixer,
    report: r.report,
    ...(extra.offThemeFonts ? { offThemeFonts: extra.offThemeFonts } : {}),
  },
  ...single({
    name: outName(file.name, extra.suffix ?? 'fixed'),
    mime: PPTX_MIME,
    bytes: r.bytes,
  }),
});

const single = (out: OutFile): Pick<ToolResult, 'download' | 'files'> => ({
  download: out,
  files: [{ name: out.name, size: out.bytes.length }],
});

const many = (
  files: { name: string; bytes: Uint8Array; contentType?: string }[],
  zip: Uint8Array | undefined,
  zipName: string | undefined,
): Pick<ToolResult, 'download' | 'files'> => {
  const list = files.map((f) => ({ name: f.name, size: f.bytes.length }));
  if (zip && zipName)
    return { download: { name: zipName, mime: ZIP_MIME, bytes: zip }, files: list };
  const f = files[0];
  if (!f) return { download: null, files: [] };
  return {
    download: { name: f.name, mime: f.contentType ?? mimeFor(f.name), bytes: f.bytes },
    files: list,
  };
};

const isAiCheckTool = (tool: string): tool is AiCheckTool =>
  (AI_CHECK_TOOLS as readonly string[]).includes(tool);

/**
 * Runs one tool job. Throws typed errors (`PptxError`, `ToolError`, `WebToolError`). With a
 * `gateway` on a tool that takes the AI check, the AI decides the unclear items; when it is not
 * available (closed, busy, offline, failed) the rules-only result comes back with `aiCheck`
 * saying so, never an error.
 */
export async function runJob(
  job: ToolJob,
  deps: EngineDeps,
  progress: Progress,
): Promise<ToolResult> {
  if (job.gateway && isAiCheckTool(job.tool)) {
    const provider = new AiCheckProvider(job.gateway, deps.fetch, runDeadline(deps.now));
    const { result, aiCheck } = await withAiCheck(
      provider,
      (p) => runTool(job, deps, progress, p),
      (r) => aiReportOf(r.summary),
    );
    return { ...result, aiCheck };
  }
  return runTool(job, deps, progress, undefined);
}

async function runTool(
  job: ToolJob,
  deps: EngineDeps,
  progress: Progress,
  provider: AiProvider | undefined,
): Promise<ToolResult> {
  // without a provider every tool runs rules-only, exactly as before
  const ai = { provider, ...(provider ? { sensitive: false } : {}) };
  switch (job.tool) {
    case 'inspect': {
      const pkg = openPackage(job.file.bytes);
      const deck = loadDeck(pkg);
      const info: DeckInfo = {
        slides: deck.slides.length,
        hidden: deck.slides.filter((s) => s.hidden).length,
        sections: deck.sections.map((s) => ({ name: s.name, slides: s.slideIndexes.length })),
        kind: pkg.kind,
      };
      if (job.extras?.includes('fonts')) {
        const a = summariseAnalysis(job.file.bytes);
        info.fonts = { suggested: a.suggested, options: a.options };
      }
      if (job.extras?.includes('footer')) {
        const f = analyseFooter(deck);
        info.footer = {
          ...f.counts,
          footerText: f.slides.find((x) => x.footer)?.footer ?? null,
        };
      }
      if (job.extras?.includes('slideSize'))
        info.slideSize = { ...deck.slideSize, aspect: aspectOf(deck.slideSize) };
      return { summary: { tool: 'inspect', info }, download: null, files: [] };
    }
    case 'fontSizes': {
      const { floor, ...sizes } = job.options;
      return fixed(
        'fontSizes',
        job.file,
        await fixFontSizes(job.file.bytes, {
          floor,
          scale: {
            title: sizes.title,
            subtitle: sizes.subtitle,
            body1: sizes.body,
            body2: Math.max(floor, sizes.body - 2),
            body3: Math.max(floor, sizes.body - 4),
            caption: sizes.caption,
          },
          ...ai,
        }),
      );
    }
    case 'colours':
      return fixed(
        'colours',
        job.file,
        await fixColours(job.file.bytes, { ...colourOptions(job.options), ...ai }),
      );
    case 'alignment':
      return fixed(
        'alignment',
        job.file,
        await fixAlignment(job.file.bytes, {
          tolerance: Math.round(job.options.tolerance * 914400),
          ...ai,
        }),
      );
    case 'stretched':
      return fixed(
        'stretched',
        job.file,
        await fixStretchedImages(
          job.file.bytes,
          job.options.flagLowResolution ? ai : { minPpi: 1, ...ai },
        ),
      );
    case 'footer':
      return fixed(
        'footer',
        job.file,
        await fixFooter(job.file.bytes, { ...footerOptions(job.options), ...ai }),
      );
    case 'slideSize':
      return fixed(
        'slideSize',
        job.file,
        await withLastLook(
          await convertSlideSize(job.file.bytes, { ...job.options, ...ai }),
          provider,
          deps,
          `The slide size was just changed to ${job.options.to}. Fix only text that is cut off, overlaps other text or touches a slide edge; keep every word and picture.`,
        ),
        {
          suffix: job.options.to === '16:9' ? '16x9' : '4x3',
        },
      );
    case 'canva': {
      const rules = await fixCanvaExport(job.file.bytes, { ...job.options, ...ai });
      const r = {
        ...(await withLastLook(
          rules,
          provider,
          deps,
          'This deck was exported from Canva or Google Slides and just cleaned up. Fix only text that is cut off, overlaps other text or looks broken into pieces; keep every word and picture.',
        )),
        offThemeFonts: rules.offThemeFonts,
      };
      return fixed('canva', job.file, r, { offThemeFonts: r.offThemeFonts });
    }
    case 'pro': {
      const { steps, heading, body } = job.options;
      const fonts = { ...(heading ? { heading } : {}), ...(body ? { body } : {}) };
      // the Spelling step fixes clear typos with the deck language's dictionary (loaded lazily;
      // offline it changes nothing and says so)
      let speller: Speller | null = null;
      const dictionary = scanDictionaryFor(job.file.bytes);
      if (steps.spelling !== false && deps.speller) {
        progress(0, PRO_STEPS.length + 1, 'Loading the dictionary…');
        try {
          speller = await deps.speller(dictionary);
        } catch {
          speller = null;
        }
      }
      const r = await makeProfessional(job.file.bytes, {
        steps,
        speller,
        variant: dictionary,
        ...(heading || body ? { fonts } : {}),
        ...ai,
        onProgress: (done, total, step) =>
          progress(
            done,
            total,
            step
              ? `Step ${done + 1} of ${total}: ${PRO_STEP_LABELS[step]}…`
              : 'Checking the result…',
          ),
      });
      return {
        summary: { tool: 'pro', report: r.report },
        ...single({
          name: outName(job.file.name, 'professional'),
          mime: PPTX_MIME,
          bytes: r.bytes,
        }),
      };
    }
    case 'brand': {
      const from = job.reference ? 'reference' : 'kit';
      if (!job.reference && !job.kit)
        throw new WebToolError(
          'BRAND_KIT_MISSING',
          'Choose a reference deck or fill in a brand kit',
        );
      const kit = job.reference ? brandKitFromDeck(job.reference.bytes) : job.kit!;
      progress(1, 2, 'Checking slides…');
      const result = await checkBrand(job.file.bytes, kit, ai);
      const md = new TextEncoder().encode(brandReportMarkdown(result, kit, job.file.name));
      return {
        summary: { tool: 'brand', result, kit, from },
        ...single({
          name: `${stem(job.file.name)}-brand-check.md`,
          mime: 'text/markdown',
          bytes: md,
        }),
      };
    }
    case 'spelling': {
      const dictionary = job.options.variant === 'en-US' ? 'en-US' : 'en-GB';
      let speller: Speller | null = null;
      let dictionaryNote: string | undefined;
      if (job.options.dictionary) {
        progress(0, 2, 'Loading the dictionary…');
        try {
          if (!deps.speller) throw new Error('no dictionary loader');
          speller = await deps.speller(dictionary);
        } catch {
          dictionaryNote =
            'The dictionary could not be loaded, so only consistency was checked. Try again when you are online.';
        }
        progress(1, 2, 'Checking spelling…');
      }
      const result = await checkSpelling(job.file.bytes, {
        speller,
        variant: job.options.variant,
        ...ai,
      });
      return {
        summary: {
          tool: 'spelling',
          result,
          dictionary: speller ? dictionary : null,
          ...(dictionaryNote ? { dictionaryNote } : {}),
        },
        download: null,
        files: [],
      };
    }
    case 'spellFix': {
      const r = applySpellingFix(job.file.bytes, job.fix, job.replacement);
      return {
        summary: { tool: 'spellFix', report: r.report, replaced: r.replaced },
        ...single({ name: outName(job.file.name, 'checked'), mime: PPTX_MIME, bytes: r.bytes }),
      };
    }
    case 'spellAll': {
      const dictionary = job.options.variant === 'en-US' ? 'en-US' : 'en-GB';
      let speller: Speller | null = null;
      if (job.options.dictionary && deps.speller) {
        progress(0, 1, 'Loading the dictionary…');
        try {
          speller = await deps.speller(dictionary);
        } catch {
          speller = null;
        }
      }
      progress(0, 1, 'Applying the cautious fixes…');
      const r = applyCautiousFixes(job.file.bytes, { speller, variant: job.options.variant });
      return {
        summary: {
          tool: 'spellAll',
          report: r.report,
          applied: r.applied.length,
          remaining: r.remaining.length,
        },
        ...(r.applied.length
          ? single({ name: outName(job.file.name, 'checked'), mime: PPTX_MIME, bytes: r.bytes })
          : { download: null, files: [] }),
      };
    }
    case 'clean': {
      const r = cleanFile(job.file.bytes, { fileName: job.file.name, ...job.options });
      return {
        summary: { tool: 'clean', report: r.report },
        ...single({ name: r.fileName, mime: mimeFor(r.fileName), bytes: r.bytes }),
      };
    }
    case 'split': {
      const r = splitDeck(job.file.bytes, {
        fileName: job.file.name,
        mode: job.mode,
        onProgress: (done, total) => progress(done, total, processing(done, total, 'file')),
      });
      return {
        summary: { tool: 'split', slideCount: r.report.slideCount, parts: r.report.parts },
        ...many(r.files, r.zip, r.zipName),
      };
    }
    case 'extract': {
      const r = extractContent(job.file.bytes, { fileName: job.file.name, ...job.options });
      return { summary: { tool: 'extract', report: r.report }, ...many(r.files, r.zip, r.zipName) };
    }
    case 'markdown': {
      const r = pptToMarkdown(job.file.bytes, { fileName: job.file.name, ...job.options });
      return {
        summary: { tool: 'markdown', report: r.report },
        ...many(r.files, r.zip, r.zipName),
      };
    }
    case 'tables': {
      const r = tablesToExcel(job.file.bytes, { fileName: job.file.name, ...job.options });
      return {
        summary: { tool: 'tables', report: r.report },
        ...(r.xlsx && r.xlsxName
          ? single({ name: r.xlsxName, mime: XLSX_MIME, bytes: r.xlsx })
          : { download: null, files: [] }),
      };
    }
    case 'mark': {
      const r = addMark(job.file.bytes, { fileName: job.file.name, ...job.options });
      return {
        summary: { tool: 'mark', report: r.report },
        ...single({ name: outName(job.file.name, 'branded'), mime: PPTX_MIME, bytes: r.bytes }),
      };
    }
    case 'compress': {
      const r = await compressDeck(
        job.file.bytes,
        {
          fileName: job.file.name,
          ...job.options,
          onProgress: (done, total) => progress(done, total, processing(done, total, 'image')),
        },
        deps.codec(),
      );
      return {
        summary: { tool: 'compress', report: r.report },
        ...single({ name: r.fileName, mime: mimeFor(r.fileName), bytes: r.bytes }),
      };
    }
    case 'merge': {
      const n = job.files.length;
      progress(0, n, processing(0, n, 'file'));
      const r = mergeDecks(job.files, {
        onProgress: (done, total) => progress(done, total, processing(done, total, 'file')),
      });
      return {
        summary: { tool: 'merge', report: r.report },
        ...single({ name: r.fileName, mime: PPTX_MIME, bytes: r.bytes }),
      };
    }
    case 'scan': {
      const bytes = job.file.bytes;
      const dictionary = scanDictionaryFor(bytes);
      let speller: Speller | null = null;
      if (deps.speller) {
        progress(0, 3, 'Loading the dictionary…');
        try {
          speller = await deps.speller(dictionary);
        } catch {
          // offline: the scan runs without its spelling rule
        }
      }
      progress(1, 3, 'Scanning your deck…');
      let result = scanDeck(bytes, { speller, variant: dictionary });
      let aiCheck: AiCheckOutcome | undefined;
      if (job.gateway) {
        // the free AI check: free models, no pass; any problem keeps the rules' report
        progress(2, 3, 'Checking the findings with AI…');
        const provider = new AiCheckProvider(job.gateway, deps.fetch, runDeadline(deps.now), {
          publicTask: true,
        });
        // never fails the scan: an unexpected error keeps the rules' report too
        const judged = await judgeScan(bytes, result, { provider, sensitive: false }).catch(
          () => null,
        );
        if (judged?.ai && !judged.ai.failed) {
          result = judged;
          aiCheck = { status: 'used', code: null };
        } else aiCheck = { status: 'fallback', code: provider.lastError?.code ?? null };
      }
      const md = new TextEncoder().encode(scanReportMarkdown(result, job.file.name));
      return {
        summary: {
          tool: 'scan',
          result,
          dictionary: speller ? dictionary : null,
          ...(aiCheck ? { aiCheck } : {}),
        },
        ...single({
          name: `${stem(job.file.name)}-quality-scan.md`,
          mime: 'text/markdown',
          bytes: md,
        }),
      };
    }
    case 'pdf': {
      const { out, summary } = await pdfToDeck(job.file, job.options, deps, progress);
      return { summary: { tool: 'pdf', summary }, ...single(out) };
    }
    case 'ai':
    case 'aiApply':
    case 'chartApply': {
      const { summary, bytes } = await runAiJob(job, deps, progress);
      if (!bytes) return { summary, download: null, files: [] };
      return {
        summary,
        ...single({
          name: outName(job.file.name, AI_SUFFIX[summary.aiTool]),
          mime: PPTX_MIME,
          bytes,
        }),
      };
    }
    case 'infoRead':
    case 'infoSlide':
    case 'infoChoose':
    case 'infoPlan':
    case 'infoApply': {
      const { summary, bytes } = await runInfoJob(job, deps);
      if (!bytes) return { summary, download: null, files: [] };
      return {
        summary,
        ...single({ name: outName(job.file.name, 'infographic'), mime: PPTX_MIME, bytes }),
      };
    }
    default:
      throw new WebToolError('UNKNOWN_TOOL', 'Unknown tool');
  }
}

const errorCode = (e: unknown): string | null =>
  e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : null;

/** Handles one worker request; never throws (errors become `error` responses). */
export async function handleRequest(
  req: WorkerRequest,
  deps: EngineDeps,
  post: (msg: WorkerResponse, transfer: ArrayBuffer[]) => void,
): Promise<void> {
  try {
    const result = await runJob(req, deps, (done, total, label) =>
      post({ id: req.id, type: 'progress', done, total, label }, []),
    );
    const buf = result.download?.bytes.buffer;
    post({ id: req.id, type: 'done', result }, buf instanceof ArrayBuffer ? [buf] : []);
  } catch (e) {
    post(
      {
        id: req.id,
        type: 'error',
        code: errorCode(e),
        message: e instanceof Error ? e.message : String(e),
      },
      [],
    );
  }
}

export { aiReportOf };
