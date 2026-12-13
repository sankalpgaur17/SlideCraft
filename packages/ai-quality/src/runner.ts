import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import type { Shape } from '@slidecraft/pptx-core';
import {
  betterTitles,
  changeTone,
  checkAccessibility,
  dataToChart,
  fitRegressions,
  fitSnapshotOf,
  fixAlignment,
  fixColours,
  fixFontSizes,
  fixFooter,
  fixStretchedImages,
  generateAltText,
  generateSpeakerNotes,
  makeProfessional,
  NOTES_LIMITS,
  tightenText,
  translateDeck,
} from '@slidecraft/tools';
import type { AiEdit, AiReport, AiToolResult, NotesLength } from '@slidecraft/tools';
import type { AiProvider } from '@slidecraft/tools/ai';
import {
  checkAltText,
  checkChart,
  checkNoRefusal,
  checkNotes,
  checkRewrite,
  checkTranslation,
  failures,
} from './checks.js';
import type { CheckResult } from './checks.js';
import type { QualityDeck } from './decks.js';
import type { CallRecord } from './paced.js';

export type ToolName =
  'tighten' | 'tone' | 'titles' | 'translate' | 'altText' | 'notes' | 'dataToChart' | 'aiCheck';

export type AiCheckFixer =
  'fontSizes' | 'alignment' | 'colours' | 'stretched' | 'footer' | 'accessibility' | 'professional';

/** One planned run: a tool on a deck with options. */
export interface RunSpec {
  tool: ToolName;
  deck: string;
  options?: Record<string, unknown>;
  /** For `aiCheck`: which fix or check tool runs with the AI check on. */
  fixer?: AiCheckFixer;
}

/** One AI change (or AI decision) with its checks. */
export interface ItemRecord {
  id: string;
  slide: number;
  kind: 'paragraph' | 'notes' | 'altText' | 'chart' | 'decision';
  before: string;
  after: string;
  checks: CheckResult[];
}

export type RunStatus = 'ok' | 'partial' | 'refused' | 'noop' | 'error' | 'skipped';

export interface RunRecord {
  tool: ToolName;
  label: string;
  deck: string;
  status: RunStatus;
  error?: string;
  ms: number;
  calls: number;
  failedCalls: number;
  inputTokens: number;
  outputTokens: number;
  models: string[];
  /** Run-level checks: output opens, verified, original unchanged, no fit regressions, applied. */
  deckChecks: CheckResult[];
  items: ItemRecord[];
  /** Items the tool left for review (AI answers its validators refused, and why). */
  unsure: Array<{ id: string; slide: number; reason: string; detail: string; text: string }>;
  kept: number;
  notes: string[];
  /** AI check runs: what the judgement layer decided, and the rules-only result to compare. */
  aiCheck?: {
    used: boolean;
    failed: boolean;
    decisions: { ai: number; default: number; apply: number; keep: number };
    fixedWithAi: number;
    fixedRulesOnly: number;
  };
}

export interface RunContext {
  provider: AiProvider;
  /** The call log the provider writes (to count calls and latency per run). */
  calls: readonly CallRecord[];
  /** Why calls stopped, when they did (later runs are skipped). */
  stopped: () => string | null;
  /** Longest wait for one AI call inside the tools (ms). */
  aiTimeoutMs: number;
  now?: () => number;
  log?: (line: string) => void;
  /** Called before and after each run (recording, state). */
  beforeRun?: (spec: RunSpec) => void;
  afterRun?: (spec: RunSpec, rec: RunRecord) => void;
}

/** A short label of the options (`translate to=hi`). */
export function labelOf(spec: RunSpec): string {
  const opts = Object.entries(spec.options ?? {})
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(' ');
  return [spec.tool === 'aiCheck' ? `aiCheck:${spec.fixer}` : spec.tool, opts]
    .filter(Boolean)
    .join(' ');
}

const same = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);

const check = (name: string, ok: boolean, detail: string): CheckResult =>
  ok ? { name, ok, severity: 'fail' } : { name, ok, severity: 'fail', detail };

/** Output opens and passes the package check; the tool's own verification passed. */
function outputChecks(
  input: Uint8Array,
  copy: Uint8Array,
  output: Uint8Array,
  verifyOk: boolean | undefined,
): CheckResult[] {
  const out: CheckResult[] = [];
  let opens = true;
  let detail = '';
  try {
    loadDeck(openPackage(output));
    const integrity = verifyPackage(output);
    if (!integrity.ok) {
      opens = false;
      detail = integrity.problems
        .slice(0, 3)
        .map((p) => JSON.stringify(p))
        .join('; ');
    }
  } catch (e) {
    opens = false;
    detail = e instanceof Error ? e.message : String(e);
  }
  out.push(check('outputValid', opens, detail));
  if (verifyOk !== undefined)
    out.push(check('engineVerified', verifyOk, 'the engine verification found differences'));
  out.push(check('originalUnchanged', same(input, copy), 'the input bytes were modified'));
  let regressions: string[];
  try {
    regressions = fitRegressions(fitSnapshotOf(input), fitSnapshotOf(output)).map(
      (r) => `${r.kind} on slide ${r.slide} (${r.shapeId})`,
    );
  } catch (e) {
    regressions = [`fit check failed: ${e instanceof Error ? e.message : String(e)}`];
  }
  out.push(check('noFitRegressions', regressions.length === 0, regressions.slice(0, 5).join('; ')));
  return out;
}

/** Each applied paragraph edit is in the output exactly as the review screen shows it. */
function appliedChecks(output: Uint8Array, edits: readonly AiEdit[]): CheckResult {
  const deck = loadDeck(openPackage(output));
  const wrong: string[] = [];
  for (const e of edits) {
    if (e.kind !== 'paragraph') continue;
    try {
      const text = deck
        .getParagraph(e.id)
        .runs.map((r) => r.text)
        .join('');
      if (text !== e.after) wrong.push(e.id);
    } catch {
      wrong.push(`${e.id} (missing)`);
    }
  }
  return check('appliedAsShown', wrong.length === 0, `differs: ${wrong.slice(0, 5).join(', ')}`);
}

function shapeNameOf(bytes: Uint8Array, id: string): string {
  try {
    return loadDeck(openPackage(bytes)).getShape(id).name;
  } catch {
    return '';
  }
}

/** Every text on a slide (shapes and tables), for checks that allow the slide's own facts. */
function slideTextOf(bytes: Uint8Array, slide: number): string {
  const deck = loadDeck(openPackage(bytes));
  const texts: string[] = [];
  const walk = (shapes: readonly Shape[]): void => {
    for (const s of shapes) {
      for (const p of s.paragraphs) texts.push(p.runs.map((r) => r.text).join(''));
      for (const c of s.table?.cells ?? [])
        for (const p of c.paragraphs) texts.push(p.runs.map((r) => r.text).join(''));
      walk(s.children);
    }
  };
  walk(deck.slides[slide - 1]?.shapes ?? []);
  return texts.join('\n');
}

function editItems(spec: RunSpec, deck: QualityDeck, edits: readonly AiEdit[]): ItemRecord[] {
  const o = spec.options ?? {};
  return edits.map((e) => {
    let checks: CheckResult[];
    const before = e.before ?? '';
    const after = e.after ?? '';
    if (spec.tool === 'translate') checks = checkTranslation(before, after, String(o.to));
    else if (e.kind === 'altText')
      checks = e.decorative
        ? [checkNoRefusal(after)]
        : checkAltText(e.after, shapeNameOf(deck.bytes, e.id), String(o.language ?? 'en'));
    else if (e.kind === 'notes')
      checks = checkNotes(
        after,
        NOTES_LIMITS[(o.length as NotesLength | undefined) ?? 'medium'],
        String(o.language ?? 'en'),
      );
    else
      checks = checkRewrite(spec.tool as 'tighten' | 'tone' | 'titles', before, after, {
        keepLength: o.keepLength === true,
        ...(spec.tool === 'titles' ? { context: slideTextOf(deck.bytes, e.slide) } : {}),
      });
    return {
      id: e.id,
      slide: e.slide,
      kind: e.kind,
      before,
      after: e.kind === 'altText' && e.decorative ? '(marked decorative)' : after,
      checks,
    };
  });
}

type ToolRun = (
  bytes: Uint8Array,
  provider: AiProvider,
  aiTimeoutMs: number,
) => Promise<AiToolResult>;

function aiToolOf(spec: RunSpec): ToolRun {
  const o = spec.options ?? {};
  switch (spec.tool) {
    case 'tighten':
      return (deck, provider, aiTimeoutMs) =>
        tightenText({ deck, provider, options: { ...o, aiTimeoutMs } });
    case 'tone':
      return (deck, provider, aiTimeoutMs) =>
        changeTone({
          deck,
          provider,
          options: { ...(o as { tone: 'formal' }), aiTimeoutMs },
        });
    case 'titles':
      return (deck, provider, aiTimeoutMs) =>
        betterTitles({ deck, provider, options: { ...o, aiTimeoutMs } });
    case 'translate':
      return (deck, provider, aiTimeoutMs) =>
        translateDeck({ deck, provider, options: { ...(o as { to: 'hi' }), aiTimeoutMs } });
    case 'altText':
      return (deck, provider, aiTimeoutMs) =>
        generateAltText({ deck, provider, options: { ...o, aiTimeoutMs } });
    case 'notes':
      return (deck, provider, aiTimeoutMs) =>
        generateSpeakerNotes({ deck, provider, options: { ...o, aiTimeoutMs } });
    default:
      throw new Error(`not an AI writing tool: ${spec.tool}`);
  }
}

type Fixed = {
  bytes: Uint8Array;
  verify?: { ok: boolean };
  report: { fixed?: unknown[]; ai?: AiReport; totals?: { fixed: number } };
};

function fixerOf(
  fixer: AiCheckFixer,
): (
  bytes: Uint8Array,
  ai: { provider: AiProvider; sensitive: false; aiTimeoutMs: number } | null,
) => Promise<Fixed> {
  return async (bytes, ai) => {
    const opts = ai ?? {};
    switch (fixer) {
      case 'fontSizes':
        return fixFontSizes(bytes, { ...opts, provider: ai?.provider });
      case 'alignment':
        return fixAlignment(bytes, { ...opts, provider: ai?.provider });
      case 'colours':
        return fixColours(bytes, { ...opts, provider: ai?.provider });
      case 'stretched':
        return fixStretchedImages(bytes, { ...opts, provider: ai?.provider });
      case 'footer':
        return fixFooter(bytes, { slideNumber: true, ...opts, provider: ai?.provider });
      case 'accessibility':
        return checkAccessibility(bytes, { ...opts, provider: ai?.provider });
      case 'professional':
        return makeProfessional(bytes, opts);
    }
  };
}

const fixedCount = (r: Fixed): number => r.report.totals?.fixed ?? r.report.fixed?.length ?? 0;

/** Runs one planned tool run and checks everything it produced. */
export async function runOne(
  spec: RunSpec,
  deck: QualityDeck,
  ctx: RunContext,
): Promise<RunRecord> {
  const now = ctx.now ?? (() => Date.now());
  const base: RunRecord = {
    tool: spec.tool,
    label: labelOf(spec),
    deck: deck.name,
    status: 'ok',
    ms: 0,
    calls: 0,
    failedCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    models: [],
    deckChecks: [],
    items: [],
    unsure: [],
    kept: 0,
    notes: [],
  };
  const stopped = ctx.stopped();
  if (stopped) return { ...base, status: 'skipped', error: stopped };
  const firstCall = ctx.calls.length;
  const t0 = now();
  const input = deck.bytes;
  const copy = input.slice();
  const finish = (r: RunRecord): RunRecord => {
    const calls = ctx.calls.slice(firstCall);
    return {
      ...r,
      ms: now() - t0,
      calls: calls.length,
      failedCalls: calls.filter((c) => !c.ok).length,
      inputTokens: calls.reduce((n, c) => n + c.inputTokens, 0),
      outputTokens: calls.reduce((n, c) => n + c.outputTokens, 0),
      models: [...new Set(calls.flatMap((c) => (c.model ? [c.model] : [])))],
    };
  };
  try {
    if (spec.tool === 'aiCheck') {
      const run = fixerOf(spec.fixer!);
      const rules = await run(input, null);
      const res = await run(input, {
        provider: ctx.provider,
        sensitive: false,
        aiTimeoutMs: ctx.aiTimeoutMs,
      });
      const ai = res.report.ai;
      const decisions = ai?.decisions ?? [];
      const items: ItemRecord[] = decisions.map((d) => ({
        id: d.id,
        slide: d.slide,
        kind: 'decision',
        before: `${d.kind}: ${d.text}`,
        after: `${d.decision}${d.choice ? ` (${d.choice})` : ''} [${d.source}] ${d.reason}`,
        checks: [
          checkNoRefusal(d.reason),
          d.source === 'ai'
            ? { name: 'aiDecided', ok: true, severity: 'warn' }
            : {
                name: 'aiDecided',
                ok: false,
                severity: 'warn',
                detail: 'no usable AI answer: the rules result stands',
              },
          d.reason.trim() !== '' || d.source !== 'ai'
            ? { name: 'reasonGiven', ok: true, severity: 'warn' }
            : { name: 'reasonGiven', ok: false, severity: 'warn', detail: 'empty reason' },
        ],
      }));
      const deckChecks = outputChecks(input, copy, res.bytes, res.verify?.ok);
      if (ai?.failed)
        deckChecks.push(check('aiAnswered', false, ai.notes.slice(0, 2).join('; ') || 'AI failed'));
      const rec: RunRecord = {
        ...base,
        items,
        deckChecks,
        notes: ai?.notes ?? [],
        status: ai?.failed ? 'error' : !ai?.used ? 'noop' : 'ok',
        ...(ai?.failed ? { error: ai.notes[0] ?? 'AI failed' } : {}),
        aiCheck: {
          used: ai?.used ?? false,
          failed: ai?.failed ?? false,
          decisions: {
            ai: decisions.filter((d) => d.source === 'ai').length,
            default: decisions.filter((d) => d.source === 'default').length,
            apply: decisions.filter((d) => d.decision === 'apply').length,
            keep: decisions.filter((d) => d.decision === 'keep').length,
          },
          fixedWithAi: fixedCount(res),
          fixedRulesOnly: fixedCount(rules),
        },
      };
      return finish(rec);
    }
    if (spec.tool === 'dataToChart') {
      const res = await dataToChart({
        deck: input,
        provider: ctx.provider,
        options: { ...(spec.options ?? {}), aiTimeoutMs: ctx.aiTimeoutMs },
      });
      const items: ItemRecord[] = res.charts.map((c) => ({
        id: c.tableId,
        slide: c.slide,
        kind: 'chart',
        before: `table ${c.tableId}`,
        after: `${c.spec.chartType}${c.spec.grouping ? ` (${c.spec.grouping})` : ''}: ${c.spec.series
          .map((s) => `${s.name} = ${s.values.join(', ')}`)
          .join('; ')} by ${c.spec.categories.join(', ')}; ${c.reason}`,
        checks: checkChart(c.spec, deck.tableNumbers, deck.tableLabels),
      }));
      const rec: RunRecord = {
        ...base,
        items,
        deckChecks: outputChecks(input, copy, res.bytes, res.verify.ok),
        unsure: res.report.unsure.map((u) => ({ ...u, text: u.text ?? '' })),
        kept: res.report.kept.length,
        notes: [...res.ai.notes, ...res.report.notes],
      };
      return finish({ ...rec, ...statusOf(rec, res.ai.failed, res.ai.notes) });
    }
    const res = await aiToolOf(spec)(input, ctx.provider, ctx.aiTimeoutMs);
    const deckChecks = outputChecks(input, copy, res.bytes, res.verify.ok);
    deckChecks.push(appliedChecks(res.bytes, res.edits));
    const rec: RunRecord = {
      ...base,
      items: editItems(spec, deck, res.edits),
      deckChecks,
      unsure: res.report.unsure.map((u) => ({ ...u, text: u.text ?? '' })),
      kept: res.report.kept.length,
      notes: [...res.ai.notes, ...res.report.notes],
    };
    return finish({ ...rec, ...statusOf(rec, res.ai.failed, res.ai.notes) });
  } catch (e) {
    return finish({ ...base, status: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}

const NOT_AI = new Set(['aiUnavailable', 'timeUp']);

function statusOf(
  rec: RunRecord,
  failed: boolean,
  notes: readonly string[],
): Pick<RunRecord, 'status'> & { error?: string } {
  if (failed) return { status: 'error', error: notes[0] ?? 'the AI provider failed' };
  const refused = rec.unsure.filter((u) => !NOT_AI.has(u.reason)).length;
  const unanswered = rec.unsure.length - refused;
  if (rec.items.length === 0 && rec.unsure.length === 0) return { status: 'noop' };
  if (rec.items.length === 0 && refused > 0) return { status: 'refused' };
  if (refused > 0 || unanswered > 0) return { status: 'partial' };
  return { status: 'ok' };
}

/** Runs the plan in order (sequentially: free models are rate limited). */
export async function runPlan(
  plan: readonly RunSpec[],
  decks: readonly QualityDeck[],
  ctx: RunContext,
): Promise<RunRecord[]> {
  const byName = new Map(decks.map((d) => [d.name, d]));
  const out: RunRecord[] = [];
  for (const [i, spec] of plan.entries()) {
    const deck = byName.get(spec.deck);
    if (!deck) throw new Error(`unknown deck in the plan: ${spec.deck}`);
    const first = ctx.calls.length;
    ctx.beforeRun?.(spec);
    const rec = await runOne(spec, deck, ctx);
    ctx.afterRun?.(spec, rec);
    const fails =
      rec.items.flatMap((x) => failures(x.checks, 'fail')).length +
      failures(rec.deckChecks, 'fail').length;
    ctx.log?.(
      `[${i + 1}/${plan.length}] ${rec.label} on ${rec.deck}: ${rec.status}, ${rec.items.length} changed, ${rec.unsure.length} for review, ${fails} check failures, ${rec.calls} calls, ${(rec.ms / 1000).toFixed(1)} s${rec.error ? ` (${rec.error.slice(0, 160)})` : ''}`,
    );
    // the details people need without the artifact: why calls failed and which deck checks broke
    for (const c of ctx.calls.slice(first))
      if (!c.ok)
        ctx.log?.(`    call failed (${c.task}, ${c.errorKind}): ${(c.error ?? '').slice(0, 400)}`);
    for (const c of failures(rec.deckChecks, 'fail'))
      ctx.log?.(`    deck check failed: ${c.name}: ${(c.detail ?? '').slice(0, 300)}`);
    out.push(rec);
  }
  return out;
}
