import {
  assertEditOk,
  beginEdit,
  ErrorCode,
  fontView,
  loadDeck,
  openPackage,
  PptxError,
  verifyEdit,
} from '@slidecraft/pptx-core';
import type {
  ChangeRecord,
  Deck,
  EditExpectations,
  EditReport,
  EditSession,
  FontSlot,
} from '@slidecraft/pptx-core';
import { assertScope } from '../scope/guard.js';
import { AI_CALL_TIMEOUT_MS } from '../ai/provider.js';
import type { AiProvider, Usage } from '../ai/provider.js';
import { classifyUnsure } from '../ai/classify.js';
import type { AiDecisionRecord, AiReport } from '../ai/judged.js';
import type { ClassifiedRole } from '../ai/classify.js';
import { buildFixBrief, reviewFix } from '../ai/review.js';
import type { ReviewFinding } from '../ai/review.js';
import { ToolError, ToolErrorCode } from '../errors.js';
import { analyseFonts } from './analyse.js';
import type { FontAnalysis } from './analyse.js';
import { planWith } from './plan.js';
import type { FontFixPlan, UnsureItem } from './plan.js';
import { suggestFonts } from './suggest.js';
import { FONT_WIDTHS, UNKNOWN_FONT_WIDTH } from '../fit/estimate.js';
import { FIT_ROUNDS } from '../fit/guard.js';
import { fitRegressions, fitSnapshot } from '../fit/report.js';
import type { FitCheck } from '../fit/guard.js';
import { shapeIdOf } from '../fixers/common.js';
import type { FontChoice } from './suggest.js';

export interface FontFixResult {
  bytes: Uint8Array;
  changes: ChangeRecord[];
  report: {
    fixed: number;
    kept: { runId: string; reason: string }[];
    unsure: UnsureItem[];
    /** Unplanned runs whose undefined font became defined by a new theme script entry. */
    fontNowDefined: string[];
    aiNotes: string[];
    findings: ReviewFinding[];
    usage: Usage & { calls: number };
    /** What the AI layer did; only present when a provider was given. */
    ai?: AiReport;
  };
  verify: EditReport;
  /** What the verifier allowed (against the input), so a pipeline can verify the union. */
  expectations: EditExpectations;
  /** The fit check against the input (runs whose new font would not fit are kept). */
  fit: FitCheck;
}

export interface FixFontsOptions {
  /** Shape ids whose fonts must stay as they are. */
  exclude?: ReadonlySet<string>;
  choice?: Partial<FontChoice>;
  /** AI provider for the unsure items and the final review (spec §5.5); rules-only without. */
  provider?: AiProvider;
  /** Older name of `provider` (still accepted; `provider` wins). */
  ai?: AiProvider;
  /** Passed on to the provider (absent: sensitive). */
  sensitive?: boolean;
  /** Run the AI review of the fix (default true; Make it professional reviews once at the end). */
  review?: boolean;
  /** Longest wait for one AI call in ms (default `AI_CALL_TIMEOUT_MS`); a timeout counts as a provider error. */
  aiTimeoutMs?: number;
}

const MAX_ATTEMPTS = 3;
const DEFAULT_AI_TIMEOUT_MS = AI_CALL_TIMEOUT_MS;

/** Timers exist in browsers and Node alike; typed here as the libs include neither DOM nor Node. */
const timers = globalThis as unknown as {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
};

/**
 * A provider whose calls reject when the wrapped provider does not answer within `ms`; it sets
 * `sensitive` when given and records the providers and models that answered.
 */
function withTimeout(
  provider: AiProvider,
  ms: number,
  sensitive?: boolean,
  seen?: { providers: string[]; models: string[] },
): AiProvider {
  return {
    complete(r) {
      const req = sensitive === undefined ? r : { ...r, sensitive };
      let timer: unknown;
      const timeout = new Promise<never>((_, reject) => {
        timer = timers.setTimeout(() => reject(new Error(`AI call timed out after ${ms} ms`)), ms);
      });
      // start the call inside the chain so a synchronous throw still clears the timer
      const call = Promise.resolve().then(() => provider.complete(req));
      return Promise.race([call, timeout])
        .then((res) => {
          if (seen && typeof res?.provider === 'string' && !seen.providers.includes(res.provider))
            seen.providers.push(res.provider);
          if (seen && typeof res?.model === 'string' && !seen.models.includes(res.model))
            seen.models.push(res.model);
          return res;
        })
        .finally(() => timers.clearTimeout(timer));
    },
  };
}

function checkTimeout(ms: number | undefined): number {
  if (ms === undefined) return DEFAULT_AI_TIMEOUT_MS;
  if (!Number.isFinite(ms) || ms <= 0)
    throw new ToolError(ToolErrorCode.INVALID_OPTION, 'aiTimeoutMs must be a positive number', {
      aiTimeoutMs: ms,
    });
  return ms;
}

function checkChoice(choice: Partial<FontChoice> | undefined): void {
  const faces = [choice?.heading, choice?.body, ...Object.values(choice?.scripts ?? {})];
  for (const f of faces)
    if (f !== undefined && (typeof f !== 'string' || f.trim() === '' || f.length > 128))
      throw new ToolError(ToolErrorCode.INVALID_CHOICE, 'A chosen font name is empty or too long', {
        font: f,
      });
}

/** Parts the font fixer may change: slides, layouts, masters, themes and presentation.xml. */
function allowedPartsOf(deck: Deck, mainPart: string): (part: string) => boolean {
  const allowed = new Set(
    [
      ...deck.slides.map((s) => s.partName),
      ...deck.layoutParts,
      ...deck.masterParts,
      ...deck.themeParts,
      mainPart,
    ].map((p) => p.toLowerCase()),
  );
  return (part) => allowed.has(part.toLowerCase());
}

type FontView = Record<FontSlot, string | undefined>;
const SLOTS: FontSlot[] = ['latin', 'eastAsian', 'complexScript'];

const matches = (now: FontView, want: Partial<Record<FontSlot, string>>): boolean =>
  (Object.keys(want) as FontSlot[]).every((s) => now[s] === want[s]);
const atTarget = (deck: Deck, id: string, want: Partial<Record<FontSlot, string>>): boolean =>
  matches(fontView(deck.resolveRun(id)), want);

/** Running totals of the AI steps for the report. */
class AiTally {
  readonly usage = { inputTokens: 0, outputTokens: 0, calls: 0 };
  readonly notes: string[] = [];
  add(step: { usage: Usage; calls: number; notes: string[] }): void {
    this.usage.inputTokens += step.usage.inputTokens;
    this.usage.outputTokens += step.usage.outputTokens;
    this.usage.calls += step.calls;
    for (const x of step.notes) this.notes.push(x);
  }
}

/** Review brief input: every analysed run, changed runs first. */
function briefRuns(
  deck: Deck,
  analysis: FontAnalysis,
  overrides: ReadonlyMap<string, ClassifiedRole> | undefined,
  plan: FontFixPlan,
) {
  const kept = new Set(plan.kept.map((k) => k.runId));
  const runs = analysis.runs.map((r) => ({
    runId: r.runId,
    slide: r.slide,
    text: r.text,
    role: kept.has(r.runId) ? 'keep' : (overrides?.get(r.runId) ?? r.role),
    before: r.font,
    after: deck.resolveRun(r.runId).effectiveFont.value,
  }));
  return [...runs.filter((r) => r.before !== r.after), ...runs.filter((r) => r.before === r.after)];
}

/**
 * Undoes the changes the review asked to revert (and the later changes that depend on them).
 * Every run must then be either at its planned fonts or back at its original fonts; runs back
 * at their original fonts lose their expectation (the verifier then checks they equal the
 * original). Otherwise the reverts are dropped (the plan is re-applied) with a note.
 */
function applyReverts(
  deck: Deck,
  edit: EditSession,
  plan: FontFixPlan,
  original: ReadonlyMap<string, FontView>,
  findings: readonly ReviewFinding[],
  notes: string[],
): { expected: Map<string, Partial<Record<FontSlot, string>>>; reverted: string[] } {
  const expected = new Map(plan.expectedFonts);
  const asked = findings.filter((f) => f.action === 'revert').map((f) => f.changeId!);
  if (!asked.length) return { expected, reverted: [] };
  for (const id of asked) {
    try {
      edit.undo(id);
    } catch (e) {
      if (!(e instanceof PptxError) || e.code !== ErrorCode.OP_TARGET_NOT_FOUND) throw e;
      notes.push(`review: change ${id} was already undone`);
    }
  }
  const reverted: string[] = [];
  for (const [id, old] of original) {
    const now = fontView(deck.resolveRun(id));
    const want = plan.expectedFonts.get(id);
    if (want && matches(now, want)) continue;
    if (SLOTS.every((s) => now[s] === old[s])) {
      if (want) {
        expected.delete(id);
        reverted.push(id);
      }
      continue;
    }
    edit.undoAll();
    if (plan.ops.length) edit.apply(plan.ops);
    notes.push(
      `review: changes ${asked.join(', ')} not reverted: undoing them would leave fonts in a mixed state`,
    );
    return { expected: new Map(plan.expectedFonts), reverted: [] };
  }
  return { expected, reverted };
}

/**
 * Fixes the fonts of a deck: open → analyse → suggest (merged with `options.choice`) →
 * [AI: classify the unsure runs] → plan → apply → re-check every planned run (any not at its
 * target is left unchanged and reported as unsure, then the plan is recomputed) → [AI: review,
 * reverting changes it rejects] → write → verify against the original bytes. Without
 * `options.ai`, or when an AI step fails (including a call over `options.aiTimeoutMs`), the
 * result is rules-only (with notes). Never mutates `input`; a failed verification throws
 * `PptxError(EDIT_VERIFY_FAILED)`.
 */
export async function fixFonts(
  input: Uint8Array,
  options: FixFontsOptions = {},
): Promise<FontFixResult> {
  checkChoice(options.choice);
  const timeoutMs = checkTimeout(options.aiTimeoutMs);
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const analysis = analyseFonts(deck);
  const suggested = suggestFonts(analysis);
  const choice: FontChoice = {
    heading: options.choice?.heading ?? suggested.heading,
    body: options.choice?.body ?? suggested.body,
    scripts: { ...suggested.scripts, ...options.choice?.scripts },
  };
  const given = options.provider ?? options.ai;
  const seen = { providers: [] as string[], models: [] as string[] };
  const ai = given && withTimeout(given, timeoutMs, options.sensitive, seen);
  const decisions: AiDecisionRecord[] = [];
  const tally = new AiTally();
  const original = new Map(analysis.runs.map((r) => [r.runId, fontView(deck.resolveRun(r.runId))]));

  let overrides: Map<string, ClassifiedRole> | undefined;
  if (ai) {
    const unsure = planWith(deck, analysis, choice, undefined, new Set()).unsure;
    if (unsure.length) {
      const classified = await classifyUnsure(ai, unsure);
      tally.add(classified);
      if (classified.roles.size) overrides = classified.roles;
      for (const u of unsure) {
        const role = classified.roles.get(u.id);
        decisions.push({
          id: u.id,
          kind: 'fontRole',
          slide: u.slide,
          text: u.text.slice(0, 60),
          decision: role && role !== 'keep' ? 'apply' : 'keep',
          ...(role && role !== 'keep' ? { choice: role } : {}),
          reason:
            classified.reasons.get(u.id) ?? 'No usable AI answer, so the run was left as it is',
          source: role ? 'ai' : 'default',
          outcome: role === 'keep' ? 'kept' : role ? 'fixed' : 'unsure',
        });
      }
    }
  }

  // fit guard: when text would no longer fit (or would wrap or overlap) in the new fonts, all
  // text that looks like it (same font, size, weight and role, deck-wide, so a grid of card
  // headings stays alike) first gets the body font when that is narrower, else keeps its fonts
  const excluded = new Set(
    analysis.runs.filter((r) => options.exclude?.has(shapeIdOf(r.runId))).map((r) => r.runId),
  );
  const fitBefore = fitSnapshot(deck);
  const lookOf = new Map(
    analysis.runs.map((r) => {
      const rr = deck.resolveRun(r.runId);
      const role = overrides?.get(r.runId) ?? r.role;
      return [r.runId, `${r.font}|${rr.size.value}|${rr.bold.value}|${role}`] as const;
    }),
  );
  const stage = new Map<string, 'body' | 'keep'>();
  // runs a trial plan gave another font (only those are kept back and reported)
  const wouldChange = new Set<string>();
  const fitKept = new Set<string>();
  const toBody = new Map<string, ClassifiedRole>();
  const fitExcluded: FitCheck['excluded'] = [];
  const narrower =
    widthOf(choice.body) < widthOf(choice.heading) && !sameFace(choice.body, choice.heading);
  let plan: FontFixPlan;
  let edit: EditSession;
  for (let round = 0; ; round++) {
    const roles = toBody.size ? new Map([...(overrides ?? []), ...toBody]) : overrides;
    const demoted = new Set<string>();
    for (let attempt = 1; ; attempt++) {
      plan = planWith(deck, analysis, choice, roles, demoted, fitKept, excluded);
      edit = beginEdit(deck);
      if (plan.ops.length) edit.apply(plan.ops);
      const missed = [...plan.expectedFonts]
        .filter(([id, want]) => !atTarget(deck, id, want))
        .map(([id]) => id);
      if (!missed.length || attempt === MAX_ATTEMPTS) break;
      edit.undoAll();
      for (const id of missed) demoted.add(id);
    }
    const regs = fitRegressions(fitBefore, fitSnapshot(deck));
    if (!regs.length || round === FIT_ROUNDS) break;
    for (const r of analysis.runs)
      if (deck.resolveRun(r.runId).effectiveFont.value !== r.font) wouldChange.add(r.runId);
    const shapes = new Set(regs.map((r) => r.shapeId));
    let changed = false;
    for (const r of analysis.runs) {
      if (!shapes.has(shapeIdOf(r.runId)) || excluded.has(r.runId) || !wouldChange.has(r.runId))
        continue;
      const key = lookOf.get(r.runId)!;
      const now = stage.get(key);
      if (now === 'keep') continue;
      const heading = (overrides?.get(r.runId) ?? r.role) === 'heading';
      stage.set(key, !now && narrower && heading ? 'body' : 'keep');
      changed = true;
    }
    if (!changed) break;
    toBody.clear();
    fitKept.clear();
    for (const r of analysis.runs) {
      const st = stage.get(lookOf.get(r.runId)!);
      if (st === 'body') toBody.set(r.runId, 'body');
      else if (st === 'keep' && wouldChange.has(r.runId)) fitKept.add(r.runId);
    }
    for (const r of regs)
      if (!fitExcluded.some((x) => x.shapeId === r.shapeId)) fitExcluded.push(r);
    edit.undoAll();
  }

  let findings: ReviewFinding[] = [];
  let expectedFonts = plan.expectedFonts;
  let reverted: string[] = [];
  if (ai && options.review !== false) {
    const brief = buildFixBrief({
      runs: briefRuns(deck, analysis, overrides, plan),
      kept: plan.kept.map((k) => k.runId),
      unsure: plan.unsure.map((u) => u.id),
      changes: edit.changes(),
    });
    const review = await reviewFix(ai, brief);
    tally.add(review);
    findings = review.findings;
    ({ expected: expectedFonts, reverted } = applyReverts(
      deck,
      edit,
      plan,
      original,
      findings,
      tally.notes,
    ));
  }

  const bytes = edit.write();
  const expectations: EditExpectations = {
    allowedParts: allowedPartsOf(deck, pkg.mainPart),
    expectedFonts,
  };
  const verify = verifyEdit(input, bytes, expectations);
  assertEditOk(verify);
  assertScope('fixFonts', input, bytes);
  const revertedSet = new Set(reverted);
  return {
    bytes,
    changes: [...edit.changes()],
    report: {
      fixed: plan.fixedRuns.filter((id) => !revertedSet.has(id)).length,
      kept: [...plan.kept, ...reverted.map((runId) => ({ runId, reason: 'reviewReverted' }))],
      unsure: plan.unsure,
      fontNowDefined: plan.fontNowDefined,
      aiNotes: tally.notes,
      findings,
      usage: tally.usage,
      ...(given
        ? {
            ai: {
              used: tally.usage.calls > 0,
              calls: tally.usage.calls,
              usage: {
                inputTokens: tally.usage.inputTokens,
                outputTokens: tally.usage.outputTokens,
              },
              providers: seen.providers,
              models: seen.models,
              failed: tally.notes.some((n) => /provider|timed out/i.test(n)),
              notes: [...tally.notes],
              decisions,
            },
          }
        : {}),
    },
    verify,
    expectations,
    fit: {
      shapes: fitBefore.shapes.size,
      excluded: fitExcluded,
      regressions: fitRegressions(fitBefore, fitSnapshot(deck)),
    },
  };
}

/** Average width (regular) of a font for the fit guard's "narrower" test. */
const widthOf = (font: string): number =>
  (FONT_WIDTHS[font.trim().toLowerCase()] ?? UNKNOWN_FONT_WIDTH).regular;
const sameFace = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
