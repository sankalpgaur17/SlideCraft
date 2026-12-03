import { assertEditOk, loadDeck, openPackage, verifyEdit } from '@slidecraft/pptx-core';
import type { EditExpectations, EditReport } from '@slidecraft/pptx-core';
import { ToolError, ToolErrorCode } from '../errors.js';
import { analyseFonts } from '../font-fixer/analyse.js';
import { fixFonts } from '../font-fixer/fix.js';
import type { FontChoice } from '../font-fixer/suggest.js';
import { fixAlignment } from './alignment.js';
import { fixColours } from './colours.js';
import { clip, emptyReport } from './common.js';
import type { FixItem, FixReport, UnsureFixItem } from './common.js';
import { fixEmptyPlaceholders } from './empty-placeholders.js';
import { fixFontSizes } from './font-sizes.js';
import { analyseFooter, fixFooter } from './footer.js';
import { fixOffSlide } from './off-slide.js';
import { fixStretchedImages } from './stretched-images.js';

/** The steps of Make it professional, in the order they run. */
export const PRO_STEPS = [
  'fonts',
  'fontSizes',
  'colours',
  'alignment',
  'stretchedImages',
  'emptyPlaceholders',
  'offSlide',
  'slideNumbers',
] as const;

export type ProStep = (typeof PRO_STEPS)[number];

export const PRO_STEP_LABELS: Record<ProStep, string> = {
  fonts: 'Fonts',
  fontSizes: 'Font sizes',
  colours: 'Colours',
  alignment: 'Alignment & spacing',
  stretchedImages: 'Stretched images',
  emptyPlaceholders: 'Empty placeholders',
  offSlide: 'Shapes off the slide',
  slideNumbers: 'Slide numbers',
};

export interface MakeProfessionalOptions {
  /** Per-step switches; every step is on unless set to false. */
  steps?: Partial<Record<ProStep, boolean>>;
  /** Heading/body (and script) fonts for the Fonts step; suggested from the deck otherwise. */
  fonts?: Partial<FontChoice>;
  /** Called before each step and once at the end (`done === total`). */
  onProgress?: (done: number, total: number, step: ProStep | null) => void;
}

export interface ProStepReport extends FixReport {
  tool: ProStep;
  /** `done`; `off` (switched off); `failed` (skipped: the reason is in `notes`). */
  status: 'done' | 'off' | 'failed';
  /** Number of change records the step made. */
  changes: number;
}

export interface MakeProfessionalReport {
  steps: ProStepReport[];
  totals: { fixed: number; kept: number; unsure: number; failed: number };
}

export interface MakeProfessionalResult {
  bytes: Uint8Array;
  report: MakeProfessionalReport;
  /** The final output verified against the original with every step's allowances. */
  verify: EditReport;
}

interface StepOutput {
  bytes: Uint8Array;
  report: FixReport;
  changes: number;
  expectations: EditExpectations;
}

/** Fix fonts' report in the shared shape: one fixed item per run whose font changed. */
async function fontsStep(input: Uint8Array, choice?: Partial<FontChoice>): Promise<StepOutput> {
  const before = analyseFonts(loadDeck(openPackage(input)));
  const r = await fixFonts(input, choice ? { choice } : {});
  const after = new Map(
    analyseFonts(loadDeck(openPackage(r.bytes))).runs.map((x) => [x.runId, x.font]),
  );
  const byId = new Map(before.runs.map((x) => [x.runId, x]));
  const report = emptyReport();
  const name = (f: string | undefined) => f ?? 'Default font';
  for (const run of before.runs) {
    const now = after.get(run.runId);
    if (now === run.font) continue;
    report.fixed.push({
      id: run.runId,
      slide: run.slide,
      text: clip(run.text),
      reason: run.role === 'heading' ? 'heading' : 'body',
      detail: `${name(run.font)} → ${name(now)}`,
    });
  }
  for (const k of r.report.kept) {
    const run = byId.get(k.runId);
    report.kept.push({
      id: k.runId,
      slide: run?.slide ?? 0,
      text: clip(run?.text ?? ''),
      reason: k.reason,
      detail: `${name(run?.font)} kept (${k.reason})`,
    });
  }
  for (const u of r.report.unsure) {
    const item: UnsureFixItem = {
      id: u.id,
      slide: u.slide,
      text: clip(u.text),
      reason: u.reason,
      detail: `${name(u.currentFont)}: heading or body could not be decided`,
      signals: { ...u.signals },
    };
    if (u.size !== undefined) item.size = u.size;
    report.unsure.push(item);
  }
  report.notes.push(...r.report.aiNotes);
  return {
    bytes: r.bytes,
    report,
    changes: r.changes.length,
    expectations: r.expectations,
  };
}

const sync =
  (
    fix: (b: Uint8Array) => {
      bytes: Uint8Array;
      report: FixReport;
      changes: readonly unknown[];
      expectations: EditExpectations;
    },
  ) =>
  (b: Uint8Array): StepOutput => {
    const r = fix(b);
    return {
      bytes: r.bytes,
      report: r.report,
      changes: r.changes.length,
      expectations: r.expectations,
    };
  };

/** Slide numbers: made consistent only when some slides already have one. */
function slideNumbersStep(input: Uint8Array): StepOutput {
  const counts = analyseFooter(loadDeck(openPackage(input))).counts;
  if (counts.slideNumber === 0) {
    const report = emptyReport();
    report.notes.push('No slide has a slide number, so none were added');
    return { bytes: input, report, changes: 0, expectations: { allowedParts: () => false } };
  }
  return sync((b) => fixFooter(b, { slideNumber: true }))(input);
}

function mergeMaps<V>(
  maps: Array<ReadonlyMap<string, V> | undefined>,
  combine: (a: V, b: V) => V = (_, b) => b,
): Map<string, V> | undefined {
  const present = maps.filter((m): m is ReadonlyMap<string, V> => m !== undefined);
  if (!present.length) return undefined;
  const out = new Map<string, V>();
  for (const m of present)
    for (const [k, v] of m) out.set(k, out.has(k) ? combine(out.get(k)!, v) : v);
  return out;
}

const anyOf =
  <A extends unknown[]>(fns: Array<((...a: A) => boolean) | undefined>) =>
  (...a: A): boolean =>
    fns.some((f) => f?.(...a) ?? false);

/**
 * The union of several steps' allowances, for verifying the final output against the
 * original: a later step's value wins for the same id (bounds and fonts merge per field).
 */
export function unionExpectations(list: readonly EditExpectations[]): EditExpectations {
  const pick = <K extends keyof EditExpectations>(k: K) => list.map((e) => e[k]);
  const out: EditExpectations = { allowedParts: anyOf(pick('allowedParts')) };
  const set = <K extends keyof EditExpectations>(k: K, v: EditExpectations[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  set(
    'expectedFonts',
    mergeMaps(pick('expectedFonts'), (a, b) => ({ ...a, ...b })),
  );
  set('expectedSizes', mergeMaps(pick('expectedSizes')));
  set('expectedRunColours', mergeMaps(pick('expectedRunColours')));
  set('expectedFillColours', mergeMaps(pick('expectedFillColours')));
  set('expectedLineColours', mergeMaps(pick('expectedLineColours')));
  set(
    'expectedBounds',
    mergeMaps(pick('expectedBounds'), (a, b) => ({ ...a, ...b })),
  );
  set('expectedText', mergeMaps(pick('expectedText')));
  set('expectedPartText', mergeMaps(pick('expectedPartText')));
  set('expectedAltText', mergeMaps(pick('expectedAltText')));
  set('expectedCrops', mergeMaps(pick('expectedCrops')));
  const deleted = pick('deletedShapes').filter((s) => s !== undefined);
  if (deleted.length) out.deletedShapes = new Set(deleted.flatMap((s) => [...s!]));
  const footers = pick('footerMayChange').filter((f) => f !== undefined);
  if (footers.length) out.footerMayChange = anyOf(footers);
  const footerSteps = list.filter((e) => e.footerMayChange);
  if (footerSteps.length && footerSteps.every((e) => e.footerTypes))
    out.footerTypes = new Set(footerSteps.flatMap((e) => [...e.footerTypes!]));
  if (list.some((e) => e.themeColoursChanged)) out.themeColoursChanged = true;
  const mayGo = pick('partMayGo').filter((f) => f !== undefined);
  if (mayGo.length) out.partMayGo = anyOf(mayGo);
  return out;
}

const errorText = (e: unknown): string => {
  const code =
    e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? `${e.code}: ` : '';
  return `${code}${e instanceof Error ? e.message : String(e)}`;
};

/**
 * Make it professional: runs, in order, Fix fonts → Font sizes → Colours (mapping only) →
 * Alignment & spacing → Stretched images → empty-placeholder removal → off-slide nudges →
 * slide numbers (made consistent only when some slides have them). Each step works on the
 * previous step's output and verifies itself; a step that fails is skipped (reported) and the
 * run goes on. The final output is verified against the original with the union of every
 * step's allowances. Never mutates `input`.
 */
export async function makeProfessional(
  input: Uint8Array,
  options: MakeProfessionalOptions = {},
): Promise<MakeProfessionalResult> {
  const on = (s: ProStep) => options.steps?.[s] !== false;
  for (const [k, v] of Object.entries(options.steps ?? {}))
    if (!(PRO_STEPS as readonly string[]).includes(k) || typeof v !== 'boolean')
      throw new ToolError(ToolErrorCode.INVALID_OPTION, `Unknown step "${k}"`, { step: k });
  if (!PRO_STEPS.some(on))
    throw new ToolError(ToolErrorCode.INVALID_OPTION, 'Choose at least one step', {});
  // opens the original once up front, so a broken file fails the whole run with its own error
  loadDeck(openPackage(input));

  const runners: Record<ProStep, (b: Uint8Array) => StepOutput | Promise<StepOutput>> = {
    fonts: (b) => fontsStep(b, options.fonts),
    fontSizes: sync((b) => fixFontSizes(b)),
    colours: sync((b) => fixColours(b, { map: true })),
    alignment: sync((b) => fixAlignment(b)),
    stretchedImages: sync((b) => fixStretchedImages(b)),
    emptyPlaceholders: sync((b) => fixEmptyPlaceholders(b)),
    offSlide: sync((b) => fixOffSlide(b)),
    slideNumbers: slideNumbersStep,
  };

  let bytes = input;
  const steps: ProStepReport[] = [];
  const allowances: EditExpectations[] = [];
  for (const [i, tool] of PRO_STEPS.entries()) {
    if (!on(tool)) {
      steps.push({ tool, status: 'off', changes: 0, ...emptyReport() });
      continue;
    }
    options.onProgress?.(i, PRO_STEPS.length, tool);
    try {
      const out = await runners[tool](bytes);
      steps.push({ tool, status: 'done', changes: out.changes, ...out.report });
      if (out.changes > 0) {
        bytes = out.bytes;
        allowances.push(out.expectations);
      }
    } catch (e) {
      steps.push({
        tool,
        status: 'failed',
        changes: 0,
        ...emptyReport(),
        notes: [`This step was skipped: ${errorText(e)}`],
      });
    }
  }
  options.onProgress?.(PRO_STEPS.length, PRO_STEPS.length, null);

  if (bytes === input) bytes = input.slice();
  const verify = verifyEdit(input, bytes, unionExpectations(allowances));
  assertEditOk(verify);
  const count = (k: 'fixed' | 'kept' | 'unsure') => steps.reduce((n, s) => n + s[k].length, 0);
  return {
    bytes,
    report: {
      steps,
      totals: {
        fixed: count('fixed'),
        kept: count('kept'),
        unsure: count('unsure'),
        failed: steps.filter((s) => s.status === 'failed').length,
      },
    },
    verify,
  };
}

export type { FixItem };
