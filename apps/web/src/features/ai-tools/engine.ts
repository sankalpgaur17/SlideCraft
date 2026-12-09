import { beginEdit, loadDeck, openPackage, PptxError, verifyEdit } from '@slidecraft/pptx-core';
import type { ChartExpect, EditExpectations, Operation } from '@slidecraft/pptx-core';
import {
  applyAiEdits,
  betterTitles,
  changeTone,
  dataToChart,
  generateAltText,
  generateSpeakerNotes,
  tightenText,
  translateDeck,
} from '@slidecraft/tools';
import type { AiToolResult, ChartPlan, FixItem, FixReport, ImageCodec } from '@slidecraft/tools';
import { GatewayError, GatewayProvider, runDeadline } from './gateway';
import type { AiJob, AiSummary, AiToolName, SlideRange } from './protocol';

export interface AiDeps {
  codec: () => ImageCodec;
  /** For tests; the worker uses the global `fetch`. */
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  /** The clock of the run's soft deadline (tests pass a fake one; default `Date.now`). */
  now?: () => number;
}

type Progress = (done: number, total: number, label: string) => void;

/** Reason code of the Fixed entries per tool (as the tools write them). */
export const REASONS: Record<Exclude<AiToolName, 'chart'>, string> = {
  tighten: 'tightenText',
  tone: 'changeTone',
  titles: 'betterTitles',
  translate: 'translate',
  altText: 'altText',
  notes: 'speakerNotes',
};

/** A range of slides as the tools' `slides` option (omitted for all slides). */
export function slidesOption(r: SlideRange): { slides?: number[] } {
  if (r.all) return {};
  const from = Math.min(r.from, r.to);
  const to = Math.max(r.from, r.to);
  return { slides: Array.from({ length: to - from + 1 }, (_, i) => from + i) };
}

const asking = (progress: Progress) => (done: number, total: number) =>
  progress(
    done,
    total,
    total === 0
      ? 'Reading the slides…'
      : `Asking the AI: ${Math.min(done, total)} of ${total} done…`,
  );

/** The tool's AI failed: throw why (the page shows a plain message for each code). */
function failure(provider: GatewayProvider): never {
  if (provider.lastError) throw provider.lastError;
  // no gateway answer at all: the call timed out
  throw new GatewayError('AI_UNAVAILABLE', null, 'The AI service took too long to answer');
}

/** Runs one AI job in the worker. Throws `GatewayError` (with a code) when the AI fails. */
export async function runAiJob(
  job: AiJob,
  deps: AiDeps,
  progress: Progress,
): Promise<{ summary: AiSummary; bytes: Uint8Array | null }> {
  if (job.tool === 'aiApply') {
    const r = applyAiEdits(job.file.bytes, job.edits, { reason: REASONS[job.aiTool] });
    return {
      summary: { tool: 'aiApply', aiTool: job.aiTool, report: r.report, applied: r.applied.length },
      bytes: r.applied.length ? r.bytes : null,
    };
  }
  if (job.tool === 'chartApply') {
    const r = applyChartPlans(job.file.bytes, job.plans);
    return {
      summary: { tool: 'aiApply', aiTool: 'chart', report: r.report, applied: r.applied },
      bytes: r.applied ? r.bytes : null,
    };
  }
  const provider = new GatewayProvider(job.gateway, deps.fetch, runDeadline(deps.now));
  const c = job.choices;
  const deck = job.file.bytes;
  const common = { ...slidesOption(c.slides), onProgress: asking(progress) };
  progress(0, 0, 'Reading the slides…');
  if (c.tool === 'chart') {
    const r = await dataToChart({
      deck,
      provider,
      options: { ...common, replaceTable: c.replaceTable },
    });
    if (r.ai.failed) failure(provider);
    return {
      summary: {
        tool: 'ai',
        aiTool: 'chart',
        report: r.report,
        edits: [],
        charts: r.charts,
        ai: r.ai,
      },
      bytes: null,
    };
  }
  let r: AiToolResult;
  switch (c.tool) {
    case 'tighten':
      r = await tightenText({
        deck,
        provider,
        options: { ...common, strength: c.strength, keepLength: c.keepLength },
      });
      break;
    case 'tone':
      r = await changeTone({ deck, provider, options: { ...common, tone: c.tone } });
      break;
    case 'titles':
      r = await betterTitles({ deck, provider, options: common });
      break;
    case 'translate':
      r = await translateDeck({
        deck,
        provider,
        options: {
          ...common,
          to: c.to,
          ...(c.from ? { from: c.from } : {}),
          notes: c.notes,
          altText: c.altText,
        },
      });
      break;
    case 'altText':
      r = await generateAltText({
        deck,
        provider,
        options: { ...common, language: c.language, overwrite: c.overwrite, codec: deps.codec() },
      });
      break;
    case 'notes':
      r = await generateSpeakerNotes({
        deck,
        provider,
        options: { ...common, length: c.length, language: c.language, overwrite: c.overwrite },
      });
      break;
  }
  if (r.ai.failed) failure(provider);
  return {
    summary: { tool: 'ai', aiTool: c.tool, report: r.report, edits: r.edits, charts: [], ai: r.ai },
    bytes: null,
  };
}

const relsOf = (part: string): string => {
  const i = part.lastIndexOf('/');
  return `${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`;
};

const chartItem = (p: ChartPlan, reason: string, detail: string): FixItem => ({
  id: p.tableId,
  slide: p.slide,
  text: p.spec.title ?? 'Table',
  reason,
  detail,
});

/**
 * Adds the accepted charts (from a Data to chart run) to a copy of the deck, each with its
 * table removed when it was planned to replace it, and verifies the output against the
 * original: only those charts added (same numbers, workbook and place) and those tables gone.
 * A chart the engine refuses is listed and left out; a failed check returns the original.
 */
export function applyChartPlans(
  input: Uint8Array,
  plans: readonly ChartPlan[],
): { bytes: Uint8Array; report: FixReport; applied: number } {
  const report: FixReport = { fixed: [], kept: [], unsure: [], notes: [] };
  const deck = loadDeck(openPackage(input));
  const edit = beginEdit(deck);
  const done: ChartPlan[] = [];
  for (const plan of plans) {
    const ops: Operation[] = [
      { op: 'createChart', slide: plan.slide, bounds: plan.bounds, ...plan.spec },
    ];
    if (plan.replacedTable) ops.push({ op: 'deleteShape', id: plan.tableId });
    try {
      edit.apply(ops);
      done.push(plan);
    } catch (e) {
      if (!(e instanceof PptxError)) throw e;
      report.unsure.push(
        chartItem(
          plan,
          'applyFailed',
          `Left unchanged: the chart could not be added (${e.message})`,
        ),
      );
    }
  }
  if (!done.length) return { bytes: input.slice(), report, applied: 0 };
  const charts = new Map<number, ChartExpect[]>();
  for (const p of done)
    charts.set(p.slide, [...(charts.get(p.slide) ?? []), { ...p.spec, bounds: p.bounds }]);
  const slideParts = [...charts.keys()].map((n) => deck.slides[n - 1]!.partName);
  const allowed = new Set([...slideParts, ...slideParts.map(relsOf)].map((p) => p.toLowerCase()));
  const deleted = new Set(done.filter((p) => p.replacedTable).map((p) => p.tableId));
  const expectations: EditExpectations = {
    allowedParts: (part) => allowed.has(part.toLowerCase()),
    expectedCharts: charts,
    ...(deleted.size ? { deletedShapes: deleted } : {}),
  };
  const bytes = edit.write();
  const verify = verifyEdit(input, bytes, expectations);
  if (!verify.ok) {
    const first = verify.differences[0]!;
    for (const p of done)
      report.unsure.push(
        chartItem(
          p,
          'verifyFailed',
          `Left unchanged: the check after the change failed (${first.where}: ${first.detail})`,
        ),
      );
    return { bytes: input.slice(), report, applied: 0 };
  }
  for (const p of done)
    report.fixed.push(
      chartItem(
        p,
        'dataToChart',
        `${p.spec.chartType[0]!.toUpperCase()}${p.spec.chartType.slice(1)} chart added ${
          p.replacedTable ? 'in place of the table' : 'next to the table'
        }, numbers taken from the table`,
      ),
    );
  return { bytes, report, applied: done.length };
}
