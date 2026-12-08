import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck, FontTarget, Operation, Paragraph, Shape } from '@slidecraft/pptx-core';
import { analyseFonts } from '../font-fixer/analyse.js';
import type { RunFontInfo } from '../font-fixer/analyse.js';
import { ToolError, ToolErrorCode } from '../errors.js';
import {
  checkNumber,
  clip,
  EMU_PER_PT,
  emptyReport,
  finish,
  flatShapes,
  partSet,
  shapeParagraphs,
} from './common.js';
import type { FixItem, FixReport, FixResult, UnsureFixItem } from './common.js';
import { runJudged } from '../ai/judged.js';
import type {
  AiOptions,
  JudgeCandidate,
  MaybeProvider,
  NoProvider,
  WithProvider,
} from '../ai/judged.js';
import type { JudgeDecision } from '../ai/judge.js';

/** Target sizes (pt) per text role. */
export interface TypeScale {
  title: number;
  subtitle: number;
  /** Body text, list levels 1, 2 and 3 (and deeper). */
  body1: number;
  body2: number;
  body3: number;
  caption: number;
}

export type SizeRole = keyof TypeScale;

export const DEFAULT_TYPE_SCALE: Readonly<TypeScale> = Object.freeze({
  title: 32,
  subtitle: 24,
  body1: 20,
  body2: 18,
  body3: 16,
  caption: 12,
});
export const DEFAULT_SIZE_FLOOR = 12;

export interface FontSizeOptions extends AiOptions {
  scale?: Partial<TypeScale>;
  /** Smallest size any text may end up at (pt); default 12. */
  floor?: number;
}

const ROLE_LABEL: Record<SizeRole, string> = {
  title: 'Title',
  subtitle: 'Subtitle',
  body1: 'Body text',
  body2: 'Body text (level 2)',
  body3: 'Body text (level 3)',
  caption: 'Caption',
};

/** Size facts and the decision for one paragraph. */
export interface ParagraphSizeInfo {
  paragraphId: string;
  shapeId: string;
  slide: number;
  text: string;
  /** Text and field runs with visible text. */
  runIds: string[];
  /** Distinct nominal sizes (pt) of those runs, before autofit scaling. */
  sizes: number[];
  role: SizeRole | null;
  /** Size the paragraph should have (pt), after the floor. */
  target: number | null;
  /**
   * `fix`: change to target; `ok`: already at target; `kept`/`unsure`: left unchanged
   * (see `reason`); `skip`: not text the tool sizes (footers), never reported.
   */
  status: 'fix' | 'ok' | 'kept' | 'unsure' | 'skip';
  /**
   * kept: `display` (heading larger than the title size), `wordart`, `unknownSize`;
   * unsure: `role` (heading or body could not be told), `mixedSizes`.
   */
  reason: string | null;
  signals: RunFontInfo['signals'] | null;
}

export interface FontSizeAnalysis {
  paragraphs: ParagraphSizeInfo[];
  scale: TypeScale;
  floor: number;
}

const FOOTER = new Set(['dt', 'ftr', 'sldNum', 'hdr', 'sldImg']);
const SHORT = 12;
const BOX_INSET_X = 14.4; // default lIns + rIns, pt
const BOX_INSET_Y = 7.2; // default tIns + bIns, pt
const LINE = 1.2;
const CHAR_WIDTH = 0.5;

function checkOptions(o: FontSizeOptions): { scale: TypeScale; floor: number } {
  const floor = o.floor ?? DEFAULT_SIZE_FLOOR;
  checkNumber('floor', floor, 6, 72);
  const scale = { ...DEFAULT_TYPE_SCALE };
  for (const [k, v] of Object.entries(o.scale ?? {})) {
    if (!(k in DEFAULT_TYPE_SCALE))
      throw new ToolError(ToolErrorCode.INVALID_OPTION, `Unknown type scale role "${k}"`, {
        role: k,
      });
    if (v === undefined) continue;
    checkNumber(`scale.${k}`, v, 6, 200);
    scale[k as SizeRole] = v;
  }
  return { scale, floor };
}

const near = (a: number | undefined, b: number): boolean =>
  a !== undefined && Math.abs(a - b) < 0.005;

const visible = (p: Paragraph): string[] =>
  p.runs.filter((r) => r.kind !== 'break' && r.text.trim() !== '').map((r) => r.id);

/**
 * Assigns each paragraph a role (title / subtitle / body level / caption) from the font
 * fixer's heading/body analysis and its placeholder, and decides what to do with it.
 */
export function analyseFontSizes(
  deck: Deck,
  options: FontSizeOptions = {},
  judged: ReadonlyMap<string, JudgeDecision> = new Map(),
): FontSizeAnalysis {
  const { scale, floor } = checkOptions(options);
  const fonts = new Map(analyseFonts(deck).runs.map((r) => [r.runId, r]));
  const paragraphs: ParagraphSizeInfo[] = [];
  for (const slide of deck.slides) {
    const shapes = flatShapes(slide.shapes);
    const hasTitle = shapes.some(
      (s) =>
        (s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle') &&
        s.paragraphs.some((p) => visible(p).length > 0),
    );
    let titleTaken = hasTitle;
    for (const shape of shapes) {
      for (const { para, cellId } of shapeParagraphs(shape)) {
        const runIds = visible(para);
        if (!runIds.length) continue;
        const info = decide(
          deck,
          shape,
          para,
          cellId,
          runIds,
          fonts,
          scale,
          floor,
          () => {
            if (titleTaken) return false;
            titleTaken = true;
            return true;
          },
          judged.get(para.id),
        );
        paragraphs.push({ ...info, slide: slide.index });
      }
    }
  }
  return { paragraphs, scale, floor };
}

function decide(
  deck: Deck,
  shape: Shape,
  para: Paragraph,
  cellId: string | null,
  runIds: string[],
  fonts: ReadonlyMap<string, RunFontInfo>,
  scale: TypeScale,
  floor: number,
  claimTitle: () => boolean,
  judged?: JudgeDecision,
): Omit<ParagraphSizeInfo, 'slide'> {
  const resolved = runIds.map((id) => deck.resolveRun(id));
  const nominal = resolved.map((r) => r.size.value);
  const sizes = [...new Set(nominal.filter((x): x is number => x !== undefined))];
  const text = para.runs.map((r) => r.text).join('');
  const font = fonts.get(runIds[0]!);
  const base = {
    paragraphId: para.id,
    shapeId: shape.id,
    text,
    runIds,
    sizes,
    signals: font?.signals ?? null,
  };
  const out = (
    status: ParagraphSizeInfo['status'],
    role: SizeRole | null,
    target: number | null,
    reason: string | null = null,
  ) => ({ ...base, status, role, target, reason });
  const ph = shape.placeholder?.type;
  if (ph && FOOTER.has(ph)) return out('skip', null, null);
  if (nominal.some((x) => x === undefined)) return out('kept', null, null, 'unknownSize');
  if (runIds.some((id) => fonts.get(id)?.keep === 'wordart'))
    return out('kept', null, null, 'wordart');
  // tables keep their sizes (rows are sized to them); only the floor applies
  if (cellId !== null) {
    const low = Math.min(...sizes) < floor;
    return out(low ? 'fix' : 'skip', null, low ? floor : null, low ? 'floor' : null);
  }
  // super/subscript runs are drawn smaller anyway; other runs must agree on one size
  const plain = runIds.filter((_, i) => (resolved[i]!.baseline.value ?? 0) === 0);
  const plainSizes = new Set(plain.map((id) => deck.resolveRun(id).size.value));
  const words = text.split(/\s+/).filter(Boolean).length;
  // short text outside placeholders already at a heading size of the scale stays a heading
  // (resizing body text can take away the "bigger" heading signal on a second run)
  const headingAt = (['title', 'subtitle'] as const).find(
    (r) => sizes.length === 1 && near(sizes[0], Math.max(scale[r], floor)),
  );
  const level: SizeRole = para.level === 0 ? 'body1' : para.level === 1 ? 'body2' : 'body3';
  const biggest = Math.max(...sizes);
  const caption =
    !ph &&
    font?.role !== 'heading' &&
    words <= SHORT &&
    (biggest < scale.body3 || near(biggest, Math.max(scale.caption, floor)));
  let role: SizeRole;
  if (ph === 'title' || ph === 'ctrTitle') role = 'title';
  else if (ph === 'subTitle') role = 'subtitle';
  else if (ph) role = level;
  else if (headingAt && words <= SHORT) role = headingAt;
  else if (caption) role = 'caption';
  else if (font?.role === 'unsure') {
    // the AI may pick the role the rules could not tell
    const pick = judged?.choice;
    if (!pick) return out('unsure', null, null, 'role');
    role = pick === 'body' ? level : (pick as SizeRole);
  } else if (font?.role === 'heading') {
    if (biggest > scale.title) return out('kept', null, null, 'display');
    role = font.signals.top && claimTitle() ? 'title' : 'subtitle';
  } else role = level;
  if (plainSizes.size > 1 && judged?.decision !== 'apply')
    return out('unsure', role, null, 'mixedSizes');
  const target = Math.max(scale[role], floor);
  return out(sizes.every((s) => Math.abs(s - target) < 0.005) ? 'ok' : 'fix', role, target);
}

export interface FontSizePlan {
  ops: Operation[];
  /** Run id → size (pt) after the fix (verifier expectations). */
  expectedSizes: Map<string, number>;
  /** Paragraphs planned for a change. */
  fixed: ParagraphSizeInfo[];
}

/**
 * Plans `setFontSize` operations: at the style level that defines a run's size when every run
 * inheriting from it is planned with the same size (never master text styles, presentation
 * defaults or table styles while a layout or master draws text of its own, see
 * `Deck.drawnTemplateText`), otherwise on the run; then pins every other
 * visible run the level changes would resize. Works out the effect in a trial edit that is
 * undone before returning (temporarily mutates `deck`).
 */
export function planFontSizes(deck: Deck, analysis: FontSizeAnalysis): FontSizePlan {
  const fixed = analysis.paragraphs.filter((p) => p.status === 'fix');
  const want = new Map<string, number>();
  for (const p of fixed) for (const id of p.runIds) want.set(id, p.target!);
  const visibleRuns = new Set(analysis.paragraphs.flatMap((p) => p.runIds));
  const all = allRuns(deck);
  const before = new Map(all.map((id) => [id, deck.resolveRun(id).size.value]));

  const ops: Operation[] = [];
  const levels = new Map<string, boolean>();
  // shared levels also style text that layouts and masters draw themselves (unverified): only
  // edit them when no layout or master draws text of its own
  const sharedOk = deck.drawnTemplateText().length === 0;
  for (const [id, target] of want) {
    if (near(before.get(id), target)) continue;
    const origin = deck.sizeOrigin(id);
    if (origin?.kind === 'level' && (sharedOk || !SHARED_OWNERS.has(origin.owner))) {
      const key = JSON.stringify(origin);
      let shared = levels.get(key);
      if (shared === undefined) {
        shared = deck
          .sizeInheritors(origin)
          .filter((r) => visibleRuns.has(r))
          .every((r) => want.get(r) === target);
        levels.set(key, shared);
        if (shared) ops.push(sizeOp(origin, target));
      }
      if (shared) continue;
    }
    ops.push(sizeOp({ kind: 'run', id }, target));
  }

  const expectedSizes = new Map<string, number>();
  const edit = beginEdit(deck);
  try {
    if (ops.length) edit.apply(ops);
    const pins: Operation[] = [];
    for (const id of all) {
      const now = deck.resolveRun(id).size.value;
      const old = before.get(id);
      const target = want.get(id);
      if (target !== undefined) {
        if (!near(now, target)) pins.push(sizeOp({ kind: 'run', id }, target));
        expectedSizes.set(id, target);
      } else if (now !== old && now !== undefined) {
        // a level change reached a run that is not planned: invisible runs may follow it,
        // visible ones keep their size
        if (visibleRuns.has(id) && old !== undefined) pins.push(sizeOp({ kind: 'run', id }, old));
        else expectedSizes.set(id, now);
      }
    }
    return { ops: [...ops, ...pins], expectedSizes, fixed };
  } finally {
    edit.undoAll();
  }
}

/** Style levels that non-placeholder text on layouts and masters can inherit from. */
const SHARED_OWNERS = new Set(['masterTextStyle', 'presentationDefault', 'tableStyle']);

const sizeOp = (target: FontTarget, size: number): Operation => ({
  op: 'setFontSize',
  target,
  size,
});

function allRuns(deck: Deck): string[] {
  const out: string[] = [];
  for (const slide of deck.slides)
    for (const s of flatShapes(slide.shapes))
      for (const { para } of shapeParagraphs(s)) for (const r of para.runs) out.push(r.id);
  return out;
}

const fmt = (n: number): string => `${Math.round(n * 10) / 10} pt`;

/** Likely overflow of a text box without autofit (characters × size estimate; report only). */
function overflow(deck: Deck, shape: Shape, sizeOf: (runId: string) => number | undefined) {
  if (shape.kind !== 'shape' || !shape.paragraphs.length) return null;
  const r = deck.resolveShape(shape.id);
  const b = r.bounds.value;
  if (!b || (r.autofit.value && r.autofit.value.type !== 'none')) return null;
  const width = b.cx / EMU_PER_PT - BOX_INSET_X;
  const height = b.cy / EMU_PER_PT - BOX_INSET_Y;
  if (width <= 0) return null;
  let need = 0;
  for (const p of shape.paragraphs) {
    const sizes = p.runs.map((x) => sizeOf(x.id)).filter((x): x is number => x !== undefined);
    const size = sizes.length ? Math.max(...sizes) : 0;
    const chars = p.runs.reduce((n, x) => n + (x.kind === 'break' ? 0 : x.text.length), 0);
    const lines =
      Math.max(1, Math.ceil((chars * size * CHAR_WIDTH) / width)) +
      p.runs.filter((x) => x.kind === 'break').length;
    need += lines * size * LINE;
  }
  return need > height ? { need, height } : null;
}

function reportOf(deck: Deck, analysis: FontSizeAnalysis): FixReport {
  const report = emptyReport();
  const KEPT: Record<string, string> = {
    display: 'Large display text (bigger than the title size) is kept as designed',
    wordart: 'Styled text (WordArt-like) keeps its size',
    unknownSize: 'Its size cannot be read, so it is left as it is',
  };
  const UNSURE: Record<string, string> = {
    role: 'Could not tell whether this is a heading or body text',
    mixedSizes: 'Runs in this paragraph have different sizes; it may be deliberate emphasis',
  };
  for (const p of analysis.paragraphs) {
    const base = { id: p.paragraphId, slide: p.slide, text: clip(p.text) };
    if (p.status === 'fix')
      report.fixed.push({
        ...base,
        reason: p.role ?? 'floor',
        detail: `${p.role ? ROLE_LABEL[p.role] : 'Table text'}: ${p.sizes.map(fmt).join(', ')} → ${fmt(p.target!)}`,
      });
    else if (p.status === 'kept')
      report.kept.push({ ...base, reason: p.reason!, detail: KEPT[p.reason!]! });
    else if (p.status === 'unsure') {
      const item: UnsureFixItem = { ...base, reason: p.reason!, detail: UNSURE[p.reason!]! };
      const size = deck.resolveRun(p.runIds[0]!).renderedSize;
      if (size !== undefined) item.size = size;
      if (p.signals) item.signals = { ...p.signals };
      report.unsure.push(item);
    }
  }
  return report;
}

/**
 * Font sizes: one type scale per role (title / subtitle / body levels 1-3 / caption) with a
 * floor; tables only get the floor. Applies at the defining style level where every inheritor
 * is planned the same, else per run; normAutofit stays in place. Warns about likely overflow
 * (characters × size × 0.5 against the box) under "Left for review" (`mayOverflow`). Never
 * mutates `input`; the output is verified (sizes only) before it is returned.
 */
export function fixFontSizes(
  input: Uint8Array,
  options: FontSizeOptions & WithProvider,
): Promise<FixResult>;
export function fixFontSizes(
  input: Uint8Array,
  options: FontSizeOptions & MaybeProvider,
): FixResult | Promise<FixResult>;
export function fixFontSizes(input: Uint8Array, options?: FontSizeOptions & NoProvider): FixResult;
export function fixFontSizes(
  input: Uint8Array,
  options: FontSizeOptions = {},
): FixResult | Promise<FixResult> {
  if (!options.provider) return fontSizesCore(input, options);
  const ai = options as FontSizeOptions & WithProvider;
  const analysis = analyseFontSizes(loadDeck(openPackage(input)), options);
  return runJudged(ai, sizeCandidates(analysis), (approved) =>
    fontSizesCore(input, options, approved),
  );
}

const SIZE_CHOICES = ['title', 'subtitle', 'body', 'caption'];

/** Paragraphs whose role or mixed sizes the rules left open, for the AI to judge. */
function sizeCandidates(analysis: FontSizeAnalysis): JudgeCandidate[] {
  const out: JudgeCandidate[] = [];
  for (const p of analysis.paragraphs) {
    if (p.status !== 'unsure') continue;
    const facts = {
      text: p.text,
      sizesPt: p.sizes.join(', '),
      ...(p.signals ? { ...p.signals } : {}),
    };
    const match = (item: FixItem, group: 'fixed' | 'unsure' | 'kept') =>
      item.id === p.paragraphId && (group === 'fixed' || item.reason === p.reason);
    if (p.reason === 'role')
      out.push({
        id: p.paragraphId,
        kind: 'sizeRole',
        slide: p.slide,
        text: clip(p.text),
        facts,
        choices: SIZE_CHOICES,
        match,
      });
    else
      out.push({
        id: p.paragraphId,
        kind: 'sizeMixed',
        slide: p.slide,
        text: clip(p.text),
        facts: {
          ...facts,
          role: p.role,
          target: p.role ? Math.max(analysis.scale[p.role], analysis.floor) : null,
        },
        match,
      });
  }
  return out;
}

function fontSizesCore(
  input: Uint8Array,
  options: FontSizeOptions,
  approved: ReadonlyMap<string, JudgeDecision> = new Map(),
): FixResult {
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const analysis = analyseFontSizes(deck, options, approved);
  const plan = planFontSizes(deck, analysis);
  const edit = beginEdit(deck);
  if (plan.ops.length) edit.apply(plan.ops);
  const report = reportOf(deck, analysis);
  const changedShapes = new Set(plan.fixed.map((p) => p.shapeId));
  for (const id of changedShapes) {
    const shape = deck.getShape(id);
    const o = overflow(deck, shape, (r) => deck.resolveRun(r).size.value);
    if (o)
      report.unsure.push({
        id,
        slide: shape.slideIndex,
        text: clip(shape.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join(' ')),
        reason: 'mayOverflow',
        detail: 'The text may no longer fit its box at the new size',
        signals: { neededPt: Math.round(o.need), boxPt: Math.round(o.height) },
      });
  }
  const allowed = partSet([
    ...deck.slides.map((s) => s.partName),
    ...deck.layoutParts,
    ...deck.masterParts,
    pkg.mainPart,
  ]);
  const done = finish(input, edit, { allowedParts: allowed, expectedSizes: plan.expectedSizes });
  return { ...done, report };
}

export type { FixItem };
