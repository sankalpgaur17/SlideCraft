import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { analyseFonts, fixFonts, SELECTABLE_FONTS, suggestFonts } from '@slidecraft/tools';
import type { AiProvider, FontAnalysis } from '@slidecraft/tools';
import { AiCheckProvider, withAiCheck } from '../ai-check/engine';
import type { AiCheckOutcome } from '../ai-check/engine';
import { runDeadline } from '../ai-tools/gateway';
import type { GatewayConfig } from '../ai-tools/gateway';
import type {
  AnalysisSummary,
  FixSummary,
  ReportItem,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

const MAX_TEXT = 80;
const MAX_ITEMS = 200;

const analyse = (bytes: Uint8Array): FontAnalysis => analyseFonts(loadDeck(openPackage(bytes)));

const clip = (s: string): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT - 1)}…` : t;
};

function options(analysis: FontAnalysis, extra: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (f: string | undefined) => {
    if (!f || seen.has(f.toLowerCase())) return;
    seen.add(f.toLowerCase());
    out.push(f);
  };
  add(analysis.themeFonts.major);
  add(analysis.themeFonts.minor);
  extra.forEach(add);
  SELECTABLE_FONTS.forEach(add);
  return out;
}

export function summariseAnalysis(bytes: Uint8Array): AnalysisSummary {
  const deck = loadDeck(openPackage(bytes));
  const analysis = analyseFonts(deck);
  const suggested = suggestFonts(analysis);
  return {
    slides: deck.slides.length,
    textRuns: analysis.runs.length,
    fonts: analysis.usage.map((u) => ({ font: u.font, chars: u.chars, runs: u.runs })),
    scripts: analysis.scripts.filter((s) => s !== 'Latn' && s !== 'other'),
    suggested,
    options: options(analysis, [
      suggested.heading,
      suggested.body,
      ...Object.values(suggested.scripts),
    ]),
  };
}

export interface FixDeps {
  /** For tests; the worker uses the global `fetch`. */
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  /** The clock of the AI check's soft deadline (default `Date.now`). */
  now?: () => number;
}

/**
 * Fixes the fonts. With `gateway` (the AI check) the AI decides the runs the rules are unsure
 * about and reviews the fix; when it is not available the rules-only fix comes back with
 * `aiCheck` saying so.
 */
export async function runFix(
  bytes: Uint8Array,
  choice: FixSummary['choice'],
  gateway?: GatewayConfig,
  deps: FixDeps = {},
): Promise<{ summary: FixSummary; bytes: Uint8Array }> {
  const fix = (provider: AiProvider | undefined) =>
    fixFonts(bytes, provider ? { choice, provider, sensitive: false } : { choice });
  let result: Awaited<ReturnType<typeof fix>>;
  let aiCheck: AiCheckOutcome | undefined;
  if (gateway) {
    ({ result, aiCheck } = await withAiCheck(
      new AiCheckProvider(gateway, deps.fetch, runDeadline(deps.now)),
      fix,
      (r) => r.report.ai,
    ));
  } else result = await fix(undefined);
  const ai = aiCheck?.status === 'used' ? result.report.ai : undefined;
  const why = new Map(
    (ai?.decisions ?? []).filter((d) => d.source === 'ai').map((d) => [d.id, d.reason]),
  );
  for (const f of result.report.findings)
    if (f.runId && f.action === 'revert') why.set(f.runId, f.issue);
  const before = analyse(bytes);
  const after = new Map(analyse(result.bytes).runs.map((r) => [r.runId, r.font]));
  const byId = new Map(before.runs.map((r) => [r.runId, r]));

  const groups = new Map<string, { from: string; to: string; runs: number }>();
  for (const r of before.runs) {
    const now = after.get(r.runId);
    if (now === r.font) continue;
    const from = r.font ?? 'Default font';
    const to = now ?? 'Default font';
    const key = `${from}\u0000${to}`;
    const g = groups.get(key) ?? { from, to, runs: 0 };
    g.runs++;
    groups.set(key, g);
  }

  const item = (runId: string, reason: string, font?: string): ReportItem => {
    const r = byId.get(runId);
    const note = why.get(runId);
    return {
      text: clip(r?.text ?? ''),
      slide: r?.slide ?? 0,
      font: font ?? r?.font ?? null,
      reason,
      ...(note ? { ai: note } : {}),
    };
  };
  return {
    bytes: result.bytes,
    summary: {
      // one source for the headline and the list: the per-run before/after comparison
      fixed: [...groups.values()].reduce((n, g) => n + g.runs, 0),
      changes: [...groups.values()].sort((a, b) => b.runs - a.runs),
      kept: result.report.kept.slice(0, MAX_ITEMS).map((k) => item(k.runId, k.reason)),
      unsure: result.report.unsure
        .slice(0, MAX_ITEMS)
        .map((u) => item(u.id, u.reason, u.currentFont)),
      choice,
      ...(aiCheck ? { aiCheck } : {}),
      ...(ai ? { ai } : {}),
    },
  };
}

const errorCode = (e: unknown): string | null =>
  e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : null;

/** Handles one worker request; never throws (errors become `error` responses). */
export async function handleRequest(
  req: WorkerRequest,
  deps: FixDeps = {},
): Promise<{ response: WorkerResponse; transfer: ArrayBuffer[] }> {
  try {
    if (req.type === 'analyse')
      return {
        response: { id: req.id, type: 'analysed', summary: summariseAnalysis(req.bytes) },
        transfer: [],
      };
    const { summary, bytes } = await runFix(req.bytes, req.choice, req.gateway, deps);
    return {
      response: { id: req.id, type: 'fixed', summary, bytes },
      transfer: bytes.buffer instanceof ArrayBuffer ? [bytes.buffer] : [],
    };
  } catch (e) {
    return {
      response: {
        id: req.id,
        type: 'error',
        code: errorCode(e),
        message: e instanceof Error ? e.message : String(e),
      },
      transfer: [],
    };
  }
}
