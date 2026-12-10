import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  offPageOf,
  overlapsOf,
  pdfWords,
  pixelDiff,
  rasterise,
  reachesEdge,
  toPdf,
} from './render.js';
import type { PdfFacts } from './render.js';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { fitSnapshot } from '@slidecraft/tools';
import type { RenderRow } from './report.js';
import type { Failure, JobResult } from './types.js';

export interface RenderPassOptions {
  out: string;
  tmp: string;
  parallel: number;
  build(caseId: string): Promise<Uint8Array>;
  nearIdentical: Set<string>;
  sameSlides: Set<string>;
}

/**
 * Pages (0-based, hidden slides left out as in the PDF) whose original already has text that
 * does not fit its box: there the words that overlap or cross the page edge depend on exactly
 * where lines break, so a change there is reported as P2 noise, not as a regression.
 */
export function overflowPages(bytes: Uint8Array): Set<number> {
  const out = new Set<number>();
  try {
    const deck = loadDeck(openPackage(bytes));
    const snap = fitSnapshot(deck);
    const bad = new Set([...snap.shapes.values()].filter((f) => !f.fits).map((f) => f.slide));
    let page = 0;
    for (const slide of deck.slides) {
      if (slide.hidden) continue;
      if (bad.has(slide.index)) out.add(page);
      page++;
    }
  } catch {
    /* refused decks have no pages to judge */
  }
  return out;
}

/** Rendering noise allowance per page (LibreOffice kerning can make 1 word pair touch). */
const TOLERANCE = 1;

/**
 * O6: renders every saved output and its original with LibreOffice, then compares text overlaps,
 * off-page words and page counts (and pixels for tools that should look the same).
 */
export async function renderPass(
  results: JobResult[],
  o: RenderPassOptions,
): Promise<{ rows: RenderRow[]; failures: Failure[] }> {
  const saved = results.filter((r) => r.saved?.length);
  const origs = new Map<string, string>();
  for (const r of saved) {
    if (origs.has(r.caseId)) continue;
    const dir = join(o.out, 'files', r.caseId);
    mkdirSync(dir, { recursive: true });
    const p = join(dir, 'orig.pptx');
    if (!existsSync(p)) writeFileSync(p, await o.build(r.caseId));
    origs.set(r.caseId, p);
  }
  const files = [...origs.values(), ...saved.map((r) => r.saved![0]!)];
  const pdfs = await toPdf(files, {
    parallel: o.parallel,
    batch: 6,
    timeoutMs: 300000,
    tmp: o.tmp,
  });
  const facts = new Map<string, PdfFacts | null>();
  const factsOf = async (pdf: string | null | undefined): Promise<PdfFacts | null> => {
    if (!pdf) return null;
    if (!facts.has(pdf))
      try {
        facts.set(pdf, await pdfWords(pdf));
      } catch {
        facts.set(pdf, null);
      }
    return facts.get(pdf)!;
  };
  const rows: RenderRow[] = [];
  const failures: Failure[] = [];
  for (const r of saved) {
    const repro = `pnpm --filter @slidecraft/stress stress --case ${r.caseId} --tool ${r.tool} --render`;
    const fail = (sev: Failure['severity'], cause: string, message: string) =>
      failures.push({
        caseId: r.caseId,
        family: r.family,
        tool: r.tool,
        oracle: 'O6',
        severity: sev,
        cause: `O6:${cause}`,
        message,
        repro,
      });
    const origPdf = pdfs.get(origs.get(r.caseId)!);
    const outPdf = pdfs.get(r.saved![0]!);
    const a = await factsOf(origPdf);
    const b = await factsOf(outPdf);
    if (a && !b)
      fail(
        'P0',
        'convertFailed',
        'LibreOffice could not convert the output (it converted the original)',
      );
    if (!a || !b) continue;
    const same = o.sameSlides.has(r.tool);
    if (same && a.pages.length !== b.pages.length)
      fail('P0', 'pageCount', `pages ${a.pages.length} -> ${b.pages.length}`);
    let extraOverlap = 0;
    let extraOff = 0;
    const worse: string[] = [];
    const noisy: string[] = [];
    const overflowing = overflowPages(await o.build(r.caseId));
    const pages = same ? Math.min(a.pages.length, b.pages.length) : 0;
    for (let i = 0; i < pages; i++) {
      const oa = overlapsOf(a.pages[i]!);
      const ob = overlapsOf(b.pages[i]!);
      const fa = offPageOf(a.pages[i]!);
      const fb = offPageOf(b.pages[i]!);
      const list = overflowing.has(i) ? noisy : worse;
      if (ob > oa + TOLERANCE) {
        if (list === worse) extraOverlap += ob - oa;
        list.push(`p${i + 1} overlaps ${oa}->${ob}`);
      }
      // text that already ran past the page edge: which line straddles the edge is noise
      if (fb > fa + TOLERANCE) {
        const edge = reachesEdge(a.pages[i]!) ? noisy : list;
        if (edge === worse) extraOff += fb - fa;
        edge.push(`p${i + 1} off-page ${fa}->${fb}`);
      }
    }
    if (worse.length)
      fail(
        r.tool.startsWith('translateDeck') || r.tool.includes('hostile') ? 'P1' : 'P0',
        extraOverlap ? 'overlap' : 'offPage',
        worse.slice(0, 5).join('; '),
      );
    else if (noisy.length)
      fail('P2', 'onOverflowingSlide', `already overflowing: ${noisy.slice(0, 5).join('; ')}`);
    let diff: number | null = null;
    if (
      o.nearIdentical.has(r.tool) &&
      same &&
      a.pages.length === b.pages.length &&
      a.pages.length <= 40
    ) {
      try {
        const dir = join(o.out, 'png', r.caseId);
        const ia = await rasterise(origPdf!, 12, join(dir, 'orig'));
        const ib = await rasterise(outPdf!, 12, join(dir, r.tool.replace(/:/g, '__')));
        const ds = ia.map((p, k) => (ib[k] ? pixelDiff(p, ib[k]) : 1));
        diff = ds.reduce((s, x) => s + x, 0) / Math.max(1, ds.length);
        const worst = Math.max(...ds);
        if (worst > 0.04)
          fail(
            'P2',
            'pixelDiff',
            `page differs visually by ${(worst * 100).toFixed(1)}% (mean ${(diff * 100).toFixed(1)}%) for a tool that should look the same`,
          );
      } catch {
        diff = null;
      }
    }
    const sum = (f: PdfFacts, g: (p: PdfFacts['pages'][number]) => number) =>
      f.pages.reduce((s, p) => s + g(p), 0);
    rows.push({
      caseId: r.caseId,
      family: r.family,
      tool: r.tool,
      origPages: a.pages.length,
      outPages: b.pages.length,
      origOverlaps: sum(a, overlapsOf),
      outOverlaps: sum(b, overlapsOf),
      origOffPage: sum(a, offPageOf),
      outOffPage: sum(b, offPageOf),
      pixelDiff: diff,
      score: extraOverlap + extraOff * 2 + (diff ?? 0) * 100,
    });
  }
  return { rows, failures };
}
