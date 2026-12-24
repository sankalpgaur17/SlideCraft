import {
  beginEdit,
  fontView,
  loadDeck,
  mergeTextBoxesProblem,
  openPackage,
} from '@slidecraft/pptx-core';
import type {
  Bounds,
  Deck,
  EditSession,
  FontSlot,
  Operation,
  PlaceholderBinding,
  RunPropsExpect,
  Shape,
} from '@slidecraft/pptx-core';
import {
  animatedShapeIds,
  clip,
  emptyReport,
  EMU_PER_PT,
  finish,
  flatShapes,
  partSet,
  shapeLabel,
  shapeParagraphs,
} from './common.js';
import type { FixItem, FixReport, FixResult } from './common.js';
import { shapeIdOf } from './common.js';
import { FitGate, unchangedResult } from '../fit/guard.js';
import type { ExcludeOptions } from '../fit/guard.js';
import { runJudged } from '../ai/judged.js';
import type {
  AiOptions,
  JudgeCandidate,
  MaybeProvider,
  NoProvider,
  WithProvider,
} from '../ai/judged.js';

export interface CanvaOptions extends AiOptions, ExcludeOptions {
  /** Font names with a style in them (`Montserrat Bold`) → family + bold/italic; default true. */
  fontNames?: boolean;
  /** Merge per-line text boxes into one box with paragraphs; default true. */
  mergeLines?: boolean;
  /** Make the largest, top-most text the slide title when the layout has one; default true. */
  titles?: boolean;
}

export interface CanvaResult extends FixResult {
  /** Fonts the text uses that are not the theme fonts (hand off to Fix fonts). */
  offThemeFonts: string[];
}

/** Boxes whose left edges are this close (EMU) line up. */
export const LEFT_EDGE_TOLERANCE = 45720; // 0.05 in
/** Pictures whose edges are this close (EMU) touch. */
export const TILE_TOLERANCE = 9144; // 0.01 in

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SLOTS: FontSlot[] = ['latin', 'eastAsian', 'complexScript'];
/** `Family Bold Italic`, `Family-BoldItalic`, `Family Regular` …: a style written into the name. */
const STYLED = /^(.*?\S)[ -](Bold ?Italic|Bold|Italic|Regular)$/i;
/** Weights and widths that are font families of their own on Windows (kept as they are). */
const WEIGHT =
  /[ -](Thin|Hairline|Extra ?Light|Ultra ?Light|Light|Book|Medium|Semi ?Bold|Demi ?Bold|Extra ?Bold|Ultra ?Bold|Black|Heavy|Condensed|Narrow)( ?Italic)?$/i;

export interface FontNameFix {
  /** The font name as written. */
  name: string;
  family: string;
  bold: boolean;
  italic: boolean;
  /** Runs (with slots) that use it on the run itself. */
  runs: Array<{ id: string; slots: FontSlot[] }>;
  /** Runs whose name comes from a style level (left for review). */
  inherited: string[];
  /**
   * The file embeds a font of this very name: renaming would break the link to it, so the
   * name is left for review.
   */
  embedded: boolean;
}

/** Splits `Montserrat Bold` → { family: Montserrat, bold }; null for other names. */
export function splitStyledName(
  name: string,
): { family: string; bold: boolean; italic: boolean } | null {
  const m = STYLED.exec(name.trim());
  if (!m || WEIGHT.test(name.trim()) || WEIGHT.test(m[1]!)) return null;
  const style = m[2]!.toLowerCase().replace(' ', '');
  return { family: m[1]!, bold: style.startsWith('bold'), italic: style.endsWith('italic') };
}

interface TextBox {
  shape: Shape;
  bounds: Bounds;
  /** Style of the first text run plus paragraph alignment and the text body settings. */
  key: string;
  size: number;
  text: string;
  animated: boolean;
  /** Position in the slide's z-order (top-level shapes). */
  z: number;
  /** The text does not wrap (`wrap="none"`), so the box width does not matter. */
  noWrap: boolean;
  /** Expected distance (EMU) from this box's first line to the next box's: its lines' height. */
  pitch: { min: number; max: number };
}

/** Why a chain of line boxes is left for review instead of merged. */
export type MergeBlock =
  'mergeBoxesDiffer' | 'mergeAnimated' | 'mergeWidths' | 'mergeLineSpacing' | 'mergeCovered';

export interface MergeChain {
  slide: number;
  ids: string[];
  text: string;
  /** Set when merging would change the slide: the chain is left for review. */
  blocked: { reason: MergeBlock; detail: string } | null;
}

export interface TitleCandidate {
  slide: number;
  shapeId: string;
  text: string;
  type: PlaceholderBinding;
  /** `promote`, or why it is left for review. */
  status: 'promote' | 'lowOnSlide' | 'longText';
}

export interface CanvaAnalysis {
  fontNames: FontNameFix[];
  merges: MergeChain[];
  titles: TitleCandidate[];
  /** Pictures that touch edge to edge (likely one image split into tiles), per group. */
  tiles: Array<{ slide: number; ids: string[] }>;
  /** Word boxes: boxes on one line with the same style (left for review). */
  splitWords: Array<{ slide: number; ids: string[]; text: string }>;
  /** Effective fonts that are not theme fonts (after the name fixes). */
  offThemeFonts: string[];
  /** Slides with text whose layout has no title placeholder. */
  noTitleLayout: number[];
}

const textOf = (s: Shape): string =>
  shapeParagraphs(s)
    .map(({ para }) => para.runs.map((r) => r.text).join(''))
    .join('\n');

function styleKey(deck: Deck, s: Shape): { key: string; size: number } | null {
  const para = s.paragraphs.find((p) => p.runs.some((r) => r.kind === 'text' && r.text.trim()));
  const run = para?.runs.find((r) => r.kind === 'text' && r.text.trim());
  if (!para || !run) return null;
  const r = deck.resolveRun(run.id);
  let size = 0;
  for (const p of s.paragraphs)
    for (const x of p.runs)
      if (x.kind !== 'break' && x.text.trim())
        size = Math.max(size, deck.resolveRun(x.id).renderedSize ?? 0);
  const key = JSON.stringify([
    fontView(r),
    r.size.value,
    r.bold.value,
    r.italic.value,
    r.underline.value,
    r.colour.value?.rgb,
    deck.resolveParagraph(para.id).alignment.value,
    deck.textBodyKey(s.id),
  ]);
  return { key, size };
}

/**
 * Single line spacing is 1.05-1.5 × the font size, depending on the font (no font metrics
 * here): a next box further away than that means a gap that merging would close.
 */
const LINE_MIN = 1.05;
const LINE_MAX = 1.5;

/** Range of the distance its paragraphs take when set one after another (EMU). */
function pitchOf(deck: Deck, s: Shape, size: number): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const p of s.paragraphs) {
    const rp = deck.resolveParagraph(p.id);
    const ls = rp.lineSpacing.value;
    const extra = (sp: { unit: 'pct' | 'pt'; value: number } | undefined, lo: boolean) =>
      !sp ? 0 : sp.unit === 'pt' ? sp.value : sp.value * size * (lo ? LINE_MIN : LINE_MAX);
    if (ls?.unit === 'pt') {
      min += ls.value;
      max += ls.value;
    } else {
      const f = ls?.value ?? 1;
      min += f * size * LINE_MIN;
      max += f * size * LINE_MAX;
    }
    min += extra(rp.spaceBefore.value, true) + extra(rp.spaceAfter.value, true);
    max += extra(rp.spaceBefore.value, false) + extra(rp.spaceAfter.value, false);
  }
  return { min: min * EMU_PER_PT, max: max * EMU_PER_PT };
}

/** Plain text boxes of a slide: top-level, not placeholders, with text and a position. */
function textBoxes(deck: Deck, slideIndex: number): TextBox[] {
  const slide = deck.slides[slideIndex - 1]!;
  const animated = animatedShapeIds(deck, slide.partName);
  const out: TextBox[] = [];
  slide.shapes.forEach((s, z) => {
    if (s.kind !== 'shape' || s.placeholder) return;
    const r = deck.resolveShape(s.id);
    const b = r.bounds.value;
    if (!b || r.bounds.source !== 'shape' || r.rotation.value !== 0) return;
    const style = styleKey(deck, s);
    if (!style) return;
    out.push({
      shape: s,
      bounds: b,
      key: style.key,
      size: style.size,
      text: textOf(s),
      animated: animated.has(s.nvId),
      z,
      noWrap: /<[^>]*bodyPr\b[^>]*\swrap="none"/.test(deck.textBodyKey(s.id) ?? ''),
      pitch: pitchOf(deck, s, style.size),
    });
  });
  return out;
}

function analyseFontNames(deck: Deck): FontNameFix[] {
  const byName = new Map<string, FontNameFix>();
  const embedded = new Set(deck.embeddedFonts().map((f) => f.toLowerCase()));
  for (const slide of deck.slides)
    for (const s of flatShapes(slide.shapes))
      for (const { para } of shapeParagraphs(s))
        for (const run of para.runs) {
          if (run.kind === 'break') continue;
          const r = deck.resolveRun(run.id);
          const slots: FontSlot[] = [];
          for (const slot of SLOTS) {
            const name = r.fonts[slot].value;
            const split = name ? splitStyledName(name) : null;
            if (!name || !split) continue;
            let fix = byName.get(name);
            if (!fix)
              byName.set(
                name,
                (fix = {
                  name,
                  ...split,
                  runs: [],
                  inherited: [],
                  embedded: embedded.has(name.toLowerCase()),
                }),
              );
            if (deck.fontOrigin(run.id, slot)?.kind === 'run') slots.push(slot);
            else if (!fix.inherited.includes(run.id)) fix.inherited.push(run.id);
          }
          for (const slot of slots) {
            const name = r.fonts[slot].value!;
            const fix = byName.get(name)!;
            const entry = fix.runs.find((x) => x.id === run.id);
            if (entry) entry.slots.push(slot);
            else fix.runs.push({ id: run.id, slots: [slot] });
          }
        }
  return [...byName.values()];
}

/** Chains of boxes, top to bottom, with the same left edge and style and no line gap. */
function findMerges(deck: Deck, slideIndex: number, boxes: TextBox[]): MergeChain[] {
  const sorted = [...boxes].sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
  const chains: TextBox[][] = [];
  for (const b of sorted) {
    const chain = chains.find((c) => {
      const last = c[c.length - 1]!;
      const gap = b.bounds.y - (last.bounds.y + last.bounds.cy);
      return (
        Math.abs(last.bounds.x - b.bounds.x) <= LEFT_EDGE_TOLERANCE &&
        last.key === b.key &&
        gap >= -last.bounds.cy / 2 &&
        gap <= (Math.max(last.size, b.size) * EMU_PER_PT) / 2
      );
    });
    if (chain && !b.animated) chain.push(b);
    else chains.push([b]);
  }
  const shapes = deck.slides[slideIndex - 1]!.shapes;
  return chains
    .filter((c) => c.length >= 2)
    .map((c) => ({
      slide: slideIndex,
      ids: c.map((b) => b.shape.id),
      text: c.map((b) => b.text).join(' '),
      blocked: mergeBlock(deck, c, shapes),
    }));
}

const overlaps = (a: Bounds, b: Bounds): boolean =>
  a.x < b.x + b.cx && b.x < a.x + a.cx && a.y < b.y + b.cy && b.y < a.y + a.cy;

/** Why merging a chain would change how the slide looks or behaves, or null. */
function mergeBlock(deck: Deck, chain: TextBox[], shapes: readonly Shape[]): MergeChain['blocked'] {
  const n = chain.length;
  const boxes = plural(n, 'text box', 'text boxes');
  if (chain[0]!.animated)
    return {
      reason: 'mergeAnimated',
      detail: `${boxes} look like one text split into lines, but the first is animated; merged, every line would play its animation`,
    };
  const problem = mergeTextBoxesProblem(
    deck,
    chain.map((b) => b.shape.id),
  );
  if (problem)
    return {
      reason: 'mergeBoxesDiffer',
      detail: /alt text|action/.test(problem)
        ? `${boxes} look like one text split into lines, but merging them would lose a box’s alt text or link`
        : `${boxes} look like one text split into lines, but the boxes are drawn differently (fill, outline or effects)`,
    };
  const first = chain[0]!.bounds;
  const right = first.x + first.cx;
  if (
    !chain[0]!.noWrap &&
    chain.some(
      (b) =>
        Math.abs(b.bounds.cx - first.cx) > LEFT_EDGE_TOLERANCE &&
        Math.abs(b.bounds.x + b.bounds.cx - right) > LEFT_EDGE_TOLERANCE,
    )
  )
    return {
      reason: 'mergeWidths',
      detail: `${boxes} look like one text split into lines, but they have different widths; merged, the lines would wrap differently`,
    };
  for (let i = 1; i < n; i++) {
    const prev = chain[i - 1]!;
    const pitch = chain[i]!.bounds.y - prev.bounds.y;
    if (pitch < prev.pitch.min || pitch > prev.pitch.max)
      return {
        reason: 'mergeLineSpacing',
        detail: `${boxes} look like one text split into lines, but the lines are spaced differently from normal line spacing; merged, they would move`,
      };
  }
  const ids = new Set(chain.map((b) => b.shape.id));
  const lo = Math.min(...chain.map((b) => b.z));
  const hi = Math.max(...chain.map((b) => b.z));
  const union: Bounds = {
    x: Math.min(...chain.map((b) => b.bounds.x)),
    y: Math.min(...chain.map((b) => b.bounds.y)),
    cx: 0,
    cy: 0,
  };
  union.cx = Math.max(...chain.map((b) => b.bounds.x + b.bounds.cx)) - union.x;
  union.cy = Math.max(...chain.map((b) => b.bounds.y + b.bounds.cy)) - union.y;
  for (let z = lo + 1; z < hi; z++) {
    const s = shapes[z]!;
    if (ids.has(s.id)) continue;
    const b = deck.resolveShape(s.id).bounds.value;
    if (!b || overlaps(b, union))
      return {
        reason: 'mergeCovered',
        detail: `${boxes} look like one text split into lines, but another shape sits between them; merged, it would cover or uncover lines`,
      };
  }
  return null;
}

/** Boxes on one line (same top, same style) a word or two apart: text split into words. */
function findSplitWords(slideIndex: number, boxes: TextBox[]) {
  const out: Array<{ slide: number; ids: string[]; text: string }> = [];
  const used = new Set<string>();
  const sorted = [...boxes].sort((a, b) => a.bounds.x - b.bounds.x);
  for (const a of sorted) {
    if (used.has(a.shape.id)) continue;
    const row = [a];
    for (const b of sorted) {
      const last = row[row.length - 1]!;
      if (b === a || used.has(b.shape.id) || b.key !== a.key) continue;
      const gap = b.bounds.x - (last.bounds.x + last.bounds.cx);
      if (
        Math.abs(b.bounds.y - a.bounds.y) <= LEFT_EDGE_TOLERANCE &&
        gap >= -LEFT_EDGE_TOLERANCE &&
        gap <= a.size * EMU_PER_PT
      )
        row.push(b);
    }
    if (row.length < 2) continue;
    for (const b of row) used.add(b.shape.id);
    out.push({
      slide: slideIndex,
      ids: row.map((b) => b.shape.id),
      text: row.map((b) => b.text).join(' '),
    });
  }
  return out;
}

const TITLE_TYPES = new Set(['title', 'ctrTitle']);
const MAX_TITLE = 150;

function findTitle(
  deck: Deck,
  slideIndex: number,
  boxes: TextBox[],
  noTitleLayout: number[],
): TitleCandidate | null {
  const slide = deck.slides[slideIndex - 1]!;
  if (slide.shapes.some((s) => TITLE_TYPES.has(s.placeholder?.type ?? ''))) return null;
  if (!boxes.length) return null;
  const types = deck.layoutPlaceholderTypes(slideIndex);
  const type: PlaceholderBinding | null = types.includes('title')
    ? 'title'
    : types.includes('ctrTitle')
      ? 'ctrTitle'
      : null;
  if (!type) {
    noTitleLayout.push(slideIndex);
    return null;
  }
  const best = [...boxes].sort((a, b) => b.size - a.size || a.bounds.y - b.bounds.y)[0]!;
  const status =
    best.bounds.y + best.bounds.cy / 2 > deck.slideSize.cy / 2
      ? 'lowOnSlide'
      : best.text.length > MAX_TITLE
        ? 'longText'
        : 'promote';
  return { slide: slideIndex, shapeId: best.shape.id, text: best.text, type, status };
}

/** Finds the export artefacts the tool repairs or reports. */
/** Blocked merges the AI may approve: the text only wraps or spaces a little differently. */
const AI_MERGEABLE = new Set<MergeBlock>(['mergeWidths', 'mergeLineSpacing']);
const mergeKey = (first: string): string => `merge:${first}`;
const titleKey = (id: string): string => `title:${id}`;

export function analyseCanvaExport(
  deck: Deck,
  options: CanvaOptions = {},
  approved: ReadonlySet<string> = new Set(),
): CanvaAnalysis {
  const fontNames = options.fontNames === false ? [] : analyseFontNames(deck);
  const merges: MergeChain[] = [];
  const titles: TitleCandidate[] = [];
  const tiles: CanvaAnalysis['tiles'] = [];
  const splitWords: CanvaAnalysis['splitWords'] = [];
  const noTitleLayout: number[] = [];
  for (const slide of deck.slides) {
    const boxes = textBoxes(deck, slide.index);
    const split = findSplitWords(slide.index, boxes);
    for (const x of split) splitWords.push(x);
    // a box that is one piece of a split line is neither merged with the boxes above or below
    // it (they hold other words) nor made the title (it would be one word of it)
    const pieces = new Set(split.flatMap((x) => x.ids));
    if (options.mergeLines !== false)
      for (const m of findMerges(
        deck,
        slide.index,
        boxes.filter((b) => !pieces.has(b.shape.id)),
      )) {
        if (m.blocked && AI_MERGEABLE.has(m.blocked.reason) && approved.has(mergeKey(m.ids[0]!)))
          m.blocked = null;
        merges.push(m);
      }
    if (options.titles !== false) {
      // a merged chain counts as one box (its first) for the title
      const gone = new Set(
        merges.filter((m) => m.slide === slide.index && !m.blocked).flatMap((m) => m.ids.slice(1)),
      );
      const t = findTitle(
        deck,
        slide.index,
        boxes.filter((b) => !gone.has(b.shape.id) && !pieces.has(b.shape.id)),
        noTitleLayout,
      );
      if (t && t.status !== 'promote' && approved.has(titleKey(t.shapeId))) t.status = 'promote';
      if (t) titles.push(t);
    }
    for (const x of findTiles(deck, slide.index)) tiles.push(x);
  }
  // fonts after the name fixes, against the theme fonts of each slide's master
  const renamed = new Map(
    fontNames.filter((f) => f.runs.length && !f.embedded).map((f) => [f.name, f.family]),
  );
  const off = new Set<string>();
  for (const slide of deck.slides) {
    const theme = slide.masterPart ? deck.themeFonts(slide.masterPart) : null;
    const themeFaces = new Set(
      theme
        ? [theme.major.latin, theme.minor.latin, theme.major.eastAsian, theme.minor.eastAsian]
        : [],
    );
    for (const s of flatShapes(slide.shapes))
      for (const { para } of shapeParagraphs(s))
        for (const run of para.runs) {
          if (run.kind === 'break' || !run.text.trim()) continue;
          const face = deck.resolveRun(run.id).effectiveFont.value;
          if (!face) continue;
          const name = renamed.get(face) ?? face;
          if (!themeFaces.has(name)) off.add(name);
        }
  }
  return {
    fontNames,
    merges,
    titles,
    tiles,
    splitWords,
    offThemeFonts: [...off].sort(),
    noTitleLayout,
  };
}

function findTiles(deck: Deck, slideIndex: number): Array<{ slide: number; ids: string[] }> {
  const pics: Array<{ id: string; b: Bounds }> = [];
  for (const s of deck.slides[slideIndex - 1]!.shapes) {
    if (s.kind !== 'picture') continue;
    const r = deck.resolveShape(s.id);
    if (r.bounds.value && r.rotation.value === 0) pics.push({ id: s.id, b: r.bounds.value });
  }
  const parent = pics.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const overlap = (a0: number, a1: number, b0: number, b1: number) =>
    Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  const near = (a: number, b: number) => Math.abs(a - b) <= TILE_TOLERANCE;
  for (let i = 0; i < pics.length; i++)
    for (let j = i + 1; j < pics.length; j++) {
      const a = pics[i]!.b;
      const b = pics[j]!.b;
      const side =
        (near(a.x + a.cx, b.x) || near(b.x + b.cx, a.x)) &&
        overlap(a.y, a.y + a.cy, b.y, b.y + b.cy) >= 0.9 * Math.min(a.cy, b.cy);
      const stack =
        (near(a.y + a.cy, b.y) || near(b.y + b.cy, a.y)) &&
        overlap(a.x, a.x + a.cx, b.x, b.x + b.cx) >= 0.9 * Math.min(a.cx, b.cx);
      if (side || stack) parent[root(i)] = root(j);
    }
  const groups = new Map<number, string[]>();
  pics.forEach((p, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), p.id]));
  return [...groups.values()]
    .filter((g) => g.length >= 2)
    .map((ids) => ({ slide: slideIndex, ids }));
}

/** What a reader sees of some text shapes: every paragraph's and run's resolved formatting. */
function lookOf(deck: Deck, ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const id of ids) {
    for (const p of deck.getShape(id).paragraphs) {
      const rp = deck.resolveParagraph(p.id);
      const runs = p.runs.map((x) => {
        if (x.kind === 'break') return 'break';
        const r = deck.resolveRun(x.id);
        return [
          x.kind,
          x.text,
          fontView(r),
          r.fonts.symbol.value,
          r.size.value,
          r.renderedSize,
          r.bold.value,
          r.italic.value,
          r.underline.value,
          r.strike.value,
          r.caps.value,
          r.baseline.value,
          r.colour.value,
          r.highlight.value,
          r.lang.value,
          r.hyperlink,
          r.charSpacing.value,
          r.kern.value,
          r.textEffects.value,
        ];
      });
      out.push(
        JSON.stringify([
          rp.alignment.value,
          rp.indent.value,
          rp.marginLeft.value,
          rp.lineSpacing.value,
          rp.spaceBefore.value,
          rp.spaceAfter.value,
          rp.bullet.value,
          rp.rtl.value,
          deck.endParagraphSize(p.id).value,
          runs,
        ]),
      );
    }
  }
  return out;
}

const shapeLook = (deck: Deck, id: string): string => {
  const r = deck.resolveShape(id);
  return JSON.stringify([r.bounds.value, r.fill.value, r.outline.value, r.rotation.value]);
};

/** Applies one operation and keeps it only when `check` passes afterwards. */
function tryApply(edit: EditSession, op: Operation, check: () => boolean): boolean {
  const [record] = edit.apply([op]);
  if (check()) return true;
  edit.undo(record!.id);
  return false;
}

/**
 * Fix Canva/Google exports: font names with a style in them become family + bold/italic,
 * per-line text boxes with the same left edge and style are merged into one box, and the
 * largest top-most text becomes the slide title when the layout has a title placeholder -
 * each only when the text looks exactly as before. Pictures split into tiles and text split
 * into word boxes are listed for review; fonts outside the theme are handed to Fix fonts.
 */
export function fixCanvaExport(
  input: Uint8Array,
  options: CanvaOptions & WithProvider,
): Promise<CanvaResult>;
export function fixCanvaExport(
  input: Uint8Array,
  options: CanvaOptions & MaybeProvider,
): CanvaResult | Promise<CanvaResult>;
export function fixCanvaExport(input: Uint8Array, options?: CanvaOptions & NoProvider): CanvaResult;
export function fixCanvaExport(
  input: Uint8Array,
  options: CanvaOptions = {},
): CanvaResult | Promise<CanvaResult> {
  if (!options.provider) return canvaCore(input, options);
  const deck = loadDeck(openPackage(input));
  const a = analyseCanvaExport(deck, options);
  const candidates: JudgeCandidate[] = [];
  for (const m of a.merges) {
    if (!m.blocked || !AI_MERGEABLE.has(m.blocked.reason)) continue;
    const first = m.ids[0]!;
    candidates.push({
      id: mergeKey(first),
      kind: 'canvaMerge',
      slide: m.slide,
      text: clip(m.text),
      facts: {
        boxes: m.ids.length,
        lines: m.ids.map((id) => clip(textOf(deck.getShape(id)), 60)).join(' | '),
        why: m.blocked.reason === 'mergeWidths' ? 'differentWidths' : 'unusualLineSpacing',
      },
      ids: [first],
      match: (item: FixItem, group: 'fixed' | 'unsure' | 'kept') =>
        item.id === first &&
        (group === 'fixed'
          ? item.reason === 'linesMerged'
          : item.reason === m.blocked!.reason || item.reason === 'mergeChangesLook'),
    });
  }
  for (const t of a.titles) {
    if (t.status === 'promote') continue;
    const others = deck.slides[t.slide - 1]!.shapes.filter((s) => s.id !== t.shapeId)
      .map((s) => textOf(s).trim())
      .filter(Boolean);
    candidates.push({
      id: titleKey(t.shapeId),
      kind: 'canvaTitle',
      slide: t.slide,
      text: clip(t.text),
      facts: {
        text: t.text,
        why: t.status,
        otherText: clip(others.join(' / '), 160),
      },
      ids: [t.shapeId],
      match: (item: FixItem, group: 'fixed' | 'unsure' | 'kept') =>
        item.id === t.shapeId &&
        (group === 'fixed'
          ? item.reason === 'titleSet'
          : item.reason === t.status || item.reason === 'titleChangesLook'),
    });
  }
  return runJudged(options as CanvaOptions & WithProvider, candidates, (approved) =>
    canvaCore(input, options, new Set(approved.keys())),
  );
}

function canvaCore(
  input: Uint8Array,
  options: CanvaOptions,
  approved: ReadonlySet<string> = new Set(),
): CanvaResult {
  const guarded = new FitGate(input).guard(
    (exclude) => canvaOnce(input, options, approved, exclude),
    options.exclude,
  );
  if (guarded) return { ...guarded.result, fit: guarded.fit };
  return { ...unchangedResult(input, emptyReport()), offThemeFonts: [] };
}

function canvaOnce(
  input: Uint8Array,
  options: CanvaOptions,
  approved: ReadonlySet<string>,
  exclude: ReadonlySet<string>,
): CanvaResult {
  const deck = loadDeck(openPackage(input));
  const a = analyseCanvaExport(deck, options, approved);
  // shapes the fit guard left out keep their text exactly as it is
  const out = (id: string) => exclude.has(shapeIdOf(id));
  a.fontNames = a.fontNames.map((f) => ({ ...f, runs: f.runs.filter((r) => !out(r.id)) }));
  a.merges = a.merges.filter((m) => !m.ids.some(out));
  a.titles = a.titles.filter((t) => !out(t.shapeId));
  const report: FixReport = emptyReport();
  const edit = beginEdit(deck);
  const expectedFonts = new Map<string, Partial<Record<FontSlot, string>>>();
  const expectedRunProps = new Map<string, RunPropsExpect>();
  // 1. font names
  const fontOps: Operation[] = [];
  for (const f of a.fontNames) {
    if (f.embedded) {
      const all = [...f.runs.map((r) => r.id), ...f.inherited];
      report.unsure.push({
        id: all[0]!,
        slide: Number(/^s(\d+)-/.exec(all[0]!)?.[1] ?? 0),
        text: f.name,
        reason: 'fontNameEmbedded',
        detail: `${f.name} is embedded in the file under this name; renaming it would stop the embedded font being used, so ${plural(all.length, 'text run')} were left as they are`,
        signals: { runs: all.length },
      });
      continue;
    }
    for (const r of f.runs) {
      const rr = deck.resolveRun(r.id);
      for (const slot of r.slots) {
        fontOps.push({
          op: 'setFontRef',
          target: { kind: 'run', id: r.id },
          slot,
          typeface: f.family,
        });
        expectedFonts.set(r.id, { ...expectedFonts.get(r.id), [slot]: f.family });
      }
      const props: RunPropsExpect = {};
      if (f.bold && !rr.bold.value) props.bold = true;
      if (f.italic && !rr.italic.value) props.italic = true;
      if (props.bold || props.italic) {
        fontOps.push({ op: 'setRunStyle', runId: r.id, ...props });
        expectedRunProps.set(r.id, props);
      }
    }
    const style = [f.bold ? 'bold' : '', f.italic ? 'italic' : ''].filter(Boolean).join(' ');
    if (f.runs.length)
      report.fixed.push({
        id: f.runs[0]!.id,
        slide: Number(/^s(\d+)-/.exec(f.runs[0]!.id)?.[1] ?? 0),
        text: f.name,
        reason: 'fontName',
        detail: `${f.name} → ${f.family}${style ? `, ${style}` : ''} (${plural(f.runs.length, 'text run')})`,
      });
    if (f.inherited.length)
      report.unsure.push({
        id: f.inherited[0]!,
        slide: Number(/^s(\d+)-/.exec(f.inherited[0]!)?.[1] ?? 0),
        text: f.name,
        reason: 'fontNameInStyle',
        detail: `${f.name} is set in a text style, not on the text; ${plural(f.inherited.length, 'text run')} left as they are`,
        signals: { runs: f.inherited.length },
      });
  }
  if (fontOps.length) edit.apply(fontOps);
  // 2. merge per-line boxes, only when the merged text looks the same
  const expectedMerges = new Map<string, string[]>();
  const expectedBounds = new Map<string, Partial<Bounds>>();
  for (const m of a.merges) {
    if (m.blocked) {
      report.unsure.push({
        id: m.ids[0]!,
        slide: m.slide,
        text: clip(m.text),
        reason: m.blocked.reason,
        detail: m.blocked.detail,
      });
      continue;
    }
    const before = lookOf(deck, m.ids);
    const ok = tryApply(
      edit,
      { op: 'mergeTextBoxes', ids: m.ids },
      () => lookOf(deck, [m.ids[0]!]).join('|') === before.join('|'),
    );
    const base = { id: m.ids[0]!, slide: m.slide, text: clip(m.text) };
    if (!ok) {
      report.unsure.push({
        ...base,
        reason: 'mergeChangesLook',
        detail: `${plural(m.ids.length, 'text box', 'text boxes')} look like one text split into lines, but merging them would change how the text looks`,
      });
      continue;
    }
    expectedMerges.set(m.ids[0]!, m.ids.slice(1));
    expectedBounds.set(m.ids[0]!, { ...deck.resolveShape(m.ids[0]!).bounds.value! });
    report.fixed.push({
      ...base,
      reason: 'linesMerged',
      detail: `${plural(m.ids.length, 'text box', 'text boxes')} (one per line) merged into one`,
    });
  }
  // 3. titles
  const expectedPlaceholders = new Map<string, PlaceholderBinding>();
  for (const t of a.titles) {
    const base = { id: t.shapeId, slide: t.slide, text: clip(t.text) };
    if (t.status !== 'promote') {
      report.unsure.push({
        ...base,
        reason: t.status,
        detail:
          t.status === 'lowOnSlide'
            ? 'The slide has no title; its largest text is low on the slide, so it was not made the title'
            : 'The slide has no title; its largest text is long, so it was not made the title',
      });
      continue;
    }
    const before = [...lookOf(deck, [t.shapeId]), shapeLook(deck, t.shapeId)].join('|');
    const ok = tryApply(
      edit,
      { op: 'setPlaceholder', id: t.shapeId, type: t.type },
      () => [...lookOf(deck, [t.shapeId]), shapeLook(deck, t.shapeId)].join('|') === before,
    );
    if (!ok) {
      report.unsure.push({
        ...base,
        reason: 'titleChangesLook',
        detail: 'The slide has no title, but making this text the title would change how it looks',
      });
      continue;
    }
    expectedPlaceholders.set(t.shapeId, t.type);
    report.fixed.push({
      ...base,
      reason: 'titleSet',
      detail: 'Now the slide title (screen readers, outline view and slide lists see it)',
    });
  }
  for (const n of a.noTitleLayout)
    report.kept.push({
      id: `slide:${n}`,
      slide: n,
      text: `Slide ${n}`,
      reason: 'noTitleLayout',
      detail: 'The slide has no title, and its layout has no title placeholder',
    });
  for (const t of a.tiles)
    report.unsure.push({
      id: t.ids[0]!,
      slide: t.slide,
      text: shapeLabel(deck.getShape(t.ids[0]!)),
      reason: 'tiledImage',
      detail: `${plural(t.ids.length, 'picture')} touch edge to edge - probably one image split into tiles; replace them with the whole image if you have it`,
      signals: { pictures: t.ids.length },
    });
  for (const w of a.splitWords)
    report.unsure.push({
      id: w.ids[0]!,
      slide: w.slide,
      text: clip(w.text),
      reason: 'splitWords',
      detail: `${plural(w.ids.length, 'text box', 'text boxes')} on one line hold one piece of text; join them by hand if you want to edit it as one`,
    });
  if (a.offThemeFonts.length)
    report.notes.push(
      `Fonts outside the theme: ${a.offThemeFonts.join(', ')}. Use Fix fonts to make them one heading and one body font.`,
    );
  const done = finish(
    input,
    edit,
    {
      allowedParts: partSet(deck.slides.map((s) => s.partName)),
      expectedFonts,
      expectedRunProps,
      expectedMerges,
      expectedBounds,
      expectedPlaceholders,
    },
    'fixCanvaExport',
  );
  return { ...done, report, offThemeFonts: a.offThemeFonts };
}
