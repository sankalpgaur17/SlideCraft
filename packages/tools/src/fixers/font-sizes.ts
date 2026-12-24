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
import { estimateFit } from '../fit/estimate.js';
import type { FitEstimate, RunOverride } from '../fit/estimate.js';
import { leavesSlide } from '../fit/report.js';
import { FitGate, unchangedResult } from '../fit/guard.js';
import type { ExcludeOptions } from '../fit/guard.js';
import { runJudged } from '../ai/judged.js';
import { settleRuns } from './settle.js';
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

export interface FontSizeOptions extends AiOptions, ExcludeOptions {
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
   * kept: `display` (heading larger than the title size), `wordart`, `unknownSize`, `alike`
   * (stays at the size of the boxes drawn like it);
   * unsure: `role` (heading or body could not be told), `mixedSizes`, `wouldNotFit` (the
   * larger size would not fit its box); skip: `excluded` (the caller asked to leave it).
   */
  reason: string | null;
  /** The type-scale size when the text could only grow part of the way (or not at all). */
  wanted?: number;
  /**
   * The list it belongs to (`shape|level`): paragraphs of one level in one text body end at one
   * size, and lead-ins drawn bigger than the items one step above (see `unifyLists`).
   */
  list?: string;
  /** A lead-in (heading of a group of items) of its list. */
  lead?: boolean;
  signals: RunFontInfo['signals'] | null;
}

export interface FontSizeAnalysis {
  paragraphs: ParagraphSizeInfo[];
  scale: TypeScale;
  floor: number;
}

const FOOTER = new Set(['dt', 'ftr', 'sldNum', 'hdr', 'sldImg']);
const SHORT = 12;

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
    // text already drawn at the title size or bigger is the slide's title (a later short bold
    // line must not become a second one)
    let titleTaken =
      hasTitle ||
      shapes.some(
        (s) =>
          s.placeholder?.type !== 'subTitle' &&
          s.paragraphs.some((p) => {
            const ids = visible(p);
            const f = ids.length ? fonts.get(ids[0]!) : undefined;
            return (
              f?.role === 'heading' &&
              ids.every((id) => (deck.resolveRun(id).size.value ?? 0) >= scale.title - 0.005)
            );
          }),
      );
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
  unifyLists(deck, paragraphs, scale, floor);
  return { paragraphs, scale, floor };
}

/** Sizes text steps through (pt); a lead-in bigger than its items ends one step above them. */
const LADDER = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 80, 96];
export const stepAbove = (size: number): number =>
  LADDER.find((v) => v > size + 0.005) ?? Math.round(size * 1.2);

/** Least items of a list whose size can set the deck's list size. */
const DECK_LIST_ITEMS = 3;
const BODY_ROLES = new Set<SizeRole>(['body1', 'body2', 'body3']);
const HEAD_ROLES = new Set<SizeRole>(['title', 'subtitle']);

/**
 * One size per list: paragraphs of one level in one text body (not a title, footer or table)
 * that are body text, or whose role the rules could not tell, end at one size; lead-ins (short
 * headings among them) at the size of the items when they were drawn alike, else one step
 * above. Lists of text boxes (not placeholders) with at least three items take the deck's own
 * list size (the size most of those lists already use) when it is at least the body size of the
 * scale, so a deck of 28 pt bullet lists keeps 28 pt lists and the odd 32 pt one comes in line,
 * instead of every list shrinking to the scale. Mutates `paragraphs` (targets and statuses).
 */
function unifyLists(
  deck: Deck,
  paragraphs: ParagraphSizeInfo[],
  scale: TypeScale,
  floor: number,
): void {
  const groups = new Map<string, ParagraphSizeInfo[]>();
  for (const p of paragraphs) {
    if (p.status === 'skip' || (p.status === 'kept' && p.reason !== null)) continue;
    if (p.status === 'unsure' && p.reason !== 'role') continue;
    const shape = deck.getShape(p.shapeId);
    const ph = shape.placeholder?.type;
    if (ph === 'title' || ph === 'ctrTitle' || ph === 'subTitle') continue;
    const para = shape.paragraphs.find((x) => x.id === p.paragraphId);
    if (!para || p.sizes.length !== 1) continue;
    const k = `${p.shapeId}|${para.level}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const lists: Array<{ key: string; items: ParagraphSizeInfo[]; leads: ParagraphSizeInfo[] }> = [];
  for (const [key, list] of groups) {
    const items = list.filter((p) => p.role !== null && BODY_ROLES.has(p.role));
    if (!items.length) continue;
    const itemSizes = new Set(items.map((p) => p.sizes[0]!));
    const bulleted = (p: ParagraphSizeInfo) =>
      (deck.resolveParagraph(p.paragraphId).bullet.value?.type ?? 'none') !== 'none';
    const leads: ParagraphSizeInfo[] = [];
    for (const p of list) {
      if (items.includes(p)) continue;
      const bold = p.runIds.every((id) => deck.resolveRun(id).bold.value);
      if (p.role !== null && HEAD_ROLES.has(p.role) && bold) leads.push(p);
      // text the rules could not place, at the items' size: an item of the list
      // (a first line without a bullet may be the box's heading: left to the rules and the AI)
      else if (p.role === null && itemSizes.has(p.sizes[0]!) && (p !== list[0] || bulleted(p)))
        items.push(p);
      else if (p.role === 'caption' && itemSizes.has(p.sizes[0]!)) items.push(p);
    }
    if (items.length + leads.length < 2) continue;
    lists.push({ key, items, leads });
  }
  // the deck's list size: the most common item size of the text-box lists with enough items
  const level0 = lists.filter(
    ({ key, items }) =>
      key.endsWith('|0') &&
      !deck.getShape(items[0]!.shapeId).placeholder &&
      items.length >= DECK_LIST_ITEMS,
  );
  const votes = new Map<number, number>();
  for (const { items } of level0) {
    const s = Math.max(...items.map((p) => p.sizes[0]!));
    votes.set(s, (votes.get(s) ?? 0) + 1);
  }
  const ranked = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const deckSize =
    ranked[0] && ranked[0][1] >= 2 && ranked[0][0] >= Math.max(scale.body1, floor) - 0.005
      ? Math.min(ranked[0][0], scale.title)
      : undefined;
  for (const { key, items, leads } of lists) {
    const roleTarget = Math.max(scale[items.find((p) => p.role)?.role ?? 'body1'], floor);
    const useDeck = deckSize !== undefined && level0.some((l) => l.key === key);
    const target = useDeck ? deckSize : roleTarget;
    const itemMax = Math.max(...items.map((p) => p.sizes[0]!));
    const set = (p: ParagraphSizeInfo, t: number, role: SizeRole, lead: boolean) => {
      p.list = key;
      p.lead = lead;
      p.role = role;
      p.target = t;
      p.reason = null;
      p.status = Math.abs(p.sizes[0]! - t) < 0.005 ? 'ok' : 'fix';
    };
    const level = items.find((p) => p.role && BODY_ROLES.has(p.role))?.role ?? 'body1';
    for (const p of items) set(p, target, level, false);
    for (const p of leads)
      set(
        p,
        p.sizes[0]! <= itemMax + 0.005 ? target : Math.max(stepAbove(target), floor),
        p.role!,
        true,
      );
  }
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
  else if (headingAt && words <= SHORT && !font?.list) role = headingAt;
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

const STEP = 1;

/** Sizes from `target` down to just above `from`, whole points below the target. */
function candidates(target: number, from: number): number[] {
  const out = [target];
  for (let v = Math.ceil(target) - STEP; v > from + 0.005; v -= STEP) if (v < target) out.push(v);
  return out;
}

/**
 * Keeps enlarged text inside its box (the fit guard of Font sizes): a paragraph planned to grow
 * gets the largest size up to its target at which its shape still fits (fit estimate with a
 * safety margin) and a one-line box stays on one line; paragraphs of one role that had the same
 * size grow by the same amount (the smallest any of them can take), so a grid of card headings
 * stays alike. Text that cannot grow at all is left for review (`wouldNotFit`). Shrinking is
 * never limited. Paragraphs of `exclude`d shapes are left unchanged. Mutates `analysis`.
 */
export function limitSizesToFit(
  deck: Deck,
  analysis: FontSizeAnalysis,
  exclude: ReadonlySet<string> = new Set(),
): void {
  for (const p of analysis.paragraphs)
    if (exclude.has(p.shapeId) && p.status === 'fix') {
      p.status = 'skip';
      p.target = null;
      p.reason = 'excluded';
    }
  const fixes = analysis.paragraphs.filter((p) => p.status === 'fix');
  const cur = (p: ParagraphSizeInfo) => Math.max(...p.sizes);
  const growing = fixes.filter((p) => p.target! > cur(p) + 0.005);
  const best = new Map<string, number>();
  const byShape = new Map<string, ParagraphSizeInfo[]>();
  for (const p of growing) byShape.set(p.shapeId, [...(byShape.get(p.shapeId) ?? []), p]);
  const slide = { w: deck.slideSize.cx / EMU_PER_PT, h: deck.slideSize.cy / EMU_PER_PT };
  for (const [shapeId, list] of byShape) {
    const base = estimateFit(deck, shapeId);
    if (!base) {
      // text the estimate cannot place (rotated, vertical) never grows; table cells (rows are
      // sized to their text) still reach the floor
      for (const p of list) best.set(p.paragraphId, p.role === null ? p.target! : cur(p));
      continue;
    }
    const here = fixes.filter((q) => q.shapeId === shapeId);
    const sizes = new Map(here.map((q) => [q.paragraphId, list.includes(q) ? cur(q) : q.target!]));
    const fits = (try_: ReadonlyMap<string, number>): boolean => {
      const runs = new Map<string, RunOverride>();
      for (const q of here)
        for (const id of q.runIds) runs.set(id, { size: try_.get(q.paragraphId)! });
      const e = estimateFit(deck, shapeId, { runs });
      return (
        !!e &&
        e.fits &&
        !(base.lines === 1 && Math.max(...e.paragraphLines) > 1) &&
        // inside the slide (boxes that grow with their text, or do not wrap, spread past it)
        !leavesSlide(base.ink, e.ink, slide)
      );
    };
    for (const p of list) {
      const pick = candidates(p.target!, cur(p)).find((v) =>
        fits(new Map([...sizes, [p.paragraphId, v]])),
      );
      best.set(p.paragraphId, pick ?? cur(p));
    }
    // together: lower every growing paragraph a step at a time until the shape fits
    const joint = new Map([
      ...sizes,
      ...list.map((p) => [p.paragraphId, best.get(p.paragraphId)!] as const),
    ]);
    while (!fits(joint) && list.some((p) => joint.get(p.paragraphId)! > cur(p) + 0.005))
      for (const p of list)
        joint.set(p.paragraphId, Math.max(cur(p), Math.ceil(joint.get(p.paragraphId)!) - STEP));
    for (const p of list) best.set(p.paragraphId, joint.get(p.paragraphId)!);
  }
  // one size per role and starting size, so alike text stays alike
  const groupKey = (p: ParagraphSizeInfo) => `${p.role ?? 'floor'}|${p.sizes.join(',')}`;
  const groupMin = new Map<string, number>();
  for (const p of growing) {
    const k = groupKey(p);
    groupMin.set(k, Math.min(groupMin.get(k) ?? Infinity, best.get(p.paragraphId)!));
  }
  for (const p of growing) {
    const size = groupMin.get(groupKey(p))!;
    if (size >= p.target! - 0.005) continue;
    p.wanted = p.target!;
    if (size <= cur(p) + 0.005) {
      p.status = 'unsure';
      p.reason = 'wouldNotFit';
      p.target = null;
    } else p.target = size;
  }
  sameSizeForAlikeBoxes(deck, analysis);
  sameSizeInLists(analysis);
  shrinkOverflowing(deck, analysis, exclude, slide);
}

/**
 * A list ends at one size: its items at the smallest size any item ends at (so when the list
 * cannot grow together, none grows, and larger items come down to it), its lead-ins likewise
 * (one step above the items when they were drawn bigger, never above where they would end).
 */
function sameSizeInLists(analysis: FontSizeAnalysis): void {
  const cur = (p: ParagraphSizeInfo) => Math.max(...p.sizes);
  const endOf = (p: ParagraphSizeInfo) =>
    p.status === 'fix' ? p.target! : p.status === 'ok' ? p.target! : cur(p);
  const lists = new Map<string, ParagraphSizeInfo[]>();
  for (const p of analysis.paragraphs)
    if (p.list && p.status !== 'skip') lists.set(p.list, [...(lists.get(p.list) ?? []), p]);
  for (const list of lists.values()) {
    const items = list.filter((p) => !p.lead);
    if (!items.length) continue;
    const size = Math.min(...items.map(endOf));
    const itemMax = Math.max(...items.map(cur));
    const leads = list.filter((p) => p.lead);
    const leadSize = leads.length
      ? Math.min(
          ...leads.map((p) =>
            cur(p) <= itemMax + 0.005 ? size : Math.min(endOf(p), stepAbove(size)),
          ),
        )
      : size;
    for (const p of list) settleAt(p, p.lead && cur(p) > itemMax + 0.005 ? leadSize : size);
  }
}

/** Ends `p` at `size`: unchanged, a change, or left (it wanted more than it can have). */
function settleAt(p: ParagraphSizeInfo, size: number): void {
  const cur = Math.max(...p.sizes);
  const end = p.status === 'fix' || p.status === 'ok' ? p.target! : cur;
  if (Math.abs(end - size) < 0.005 && p.status !== 'unsure') return;
  if (p.status === 'fix' || p.status === 'ok') p.wanted ??= p.target!;
  if (Math.abs(size - cur) < 0.005 && p.sizes.length === 1) {
    if (p.status === 'fix' && p.target! > cur) {
      p.status = 'unsure';
      p.reason = 'wouldNotFit';
      p.target = null;
    } else if (p.status === 'fix' || p.status === 'ok') {
      p.status = 'ok';
      p.target = size;
      delete p.wanted;
    }
    return;
  }
  if (size > cur + 0.005 && p.status === 'unsure') return;
  p.status = 'fix';
  p.reason = null;
  p.target = size;
  if (p.wanted !== undefined && Math.abs(p.wanted - size) < 0.005) delete p.wanted;
}

/** Words a text body needs before it counts as long text that may shrink to fit its slide. */
const LONG_TEXT_WORDS = 40;
/** Body text never shrinks below this to fit its slide (tables and footnotes: the floor). */
export const SHRINK_FLOOR = 14;

/**
 * Text that already ran out of its box or past the slide edge in the original (long paragraphs
 * on one slide) shrinks, all its paragraphs by the same factor, to the largest size that fits,
 * but its body text never below `SHRINK_FLOOR` (captions and footnotes never below the floor);
 * when even that does not fit it is left as it was and listed (`tooMuchText`).
 */
function shrinkOverflowing(
  deck: Deck,
  analysis: FontSizeAnalysis,
  exclude: ReadonlySet<string>,
  slide: { w: number; h: number },
): void {
  const byShape = new Map<string, ParagraphSizeInfo[]>();
  for (const p of analysis.paragraphs)
    if (p.status !== 'skip' && p.status !== 'kept' && p.role !== 'title' && p.sizes.length)
      byShape.set(p.shapeId, [...(byShape.get(p.shapeId) ?? []), p]);
  const inside = (e: FitEstimate) =>
    e.ink.x >= -0.5 &&
    e.ink.y >= -0.5 &&
    e.ink.x + e.ink.w <= slide.w + 0.5 &&
    e.ink.y + e.ink.h <= slide.h + 0.5;
  for (const [shapeId, list] of byShape) {
    if (exclude.has(shapeId)) continue;
    // a paragraph the rules could not judge leaves the shape as it is; only long text
    if (list.some((p) => p.status === 'unsure' && p.reason !== 'wouldNotFit')) continue;
    const words = list.reduce((n, p) => n + p.text.split(/\s+/).filter(Boolean).length, 0);
    if (words < LONG_TEXT_WORDS) continue;
    const shape = deck.getShape(shapeId);
    if (
      shape.table ||
      shape.placeholder?.type === 'title' ||
      shape.placeholder?.type === 'ctrTitle'
    )
      continue;
    // clearly too much text in the original (no safety margin)
    const was = estimateFit(deck, shapeId, { margin: 0 });
    if (!was || (was.fits && inside(was))) continue;
    const endOf = (p: ParagraphSizeInfo) =>
      p.status === 'fix' || p.status === 'ok' ? p.target! : Math.max(...p.sizes);
    const main = Math.max(...list.filter((p) => p.role !== 'caption').map(endOf), 0);
    if (!main) continue;
    const sized = (v: number) => {
      const runs = new Map<string, RunOverride>();
      const out = new Map<string, number>();
      for (const p of list) {
        const t = Math.max(analysis.floor, Math.round((endOf(p) * v * 2) / main) / 2);
        out.set(p.paragraphId, t);
        for (const id of p.runIds) runs.set(id, { size: t });
      }
      return { runs, out };
    };
    let pick: Map<string, number> | null = null;
    for (let v = Math.floor(main); v >= Math.min(main, SHRINK_FLOOR); v -= 1) {
      const { runs, out } = sized(v);
      const e = estimateFit(deck, shapeId, { runs });
      if (e && e.fits && inside(e)) {
        pick = out;
        break;
      }
    }
    for (const p of list) {
      if (!pick) {
        if (p.status === 'unsure') continue;
        p.status = 'unsure';
        p.reason = 'tooMuchText';
        p.target = null;
        delete p.wanted;
        continue;
      }
      const t = pick.get(p.paragraphId)!;
      if (p.sizes.length === 1 && Math.abs(p.sizes[0]! - t) < 0.005) {
        p.status = 'ok';
        p.target = t;
      } else {
        p.status = 'fix';
        p.reason = 'tooMuchText';
        p.target = t;
      }
      delete p.wanted;
    }
  }
}

/**
 * Boxes drawn alike (same box size, starting size, font and weight, e.g. the sub texts of a
 * row of cards) end at one size: the smallest any of them ends at, so a card whose text was
 * classed as a caption and one classed as body text do not end up at different sizes.
 */
function sameSizeForAlikeBoxes(deck: Deck, analysis: FontSizeAnalysis): void {
  const keyOf = (p: ParagraphSizeInfo): string | null => {
    const shape = deck.getShape(p.shapeId);
    const b = shape.kind === 'shape' ? deck.resolveShape(p.shapeId).bounds.value : undefined;
    if (!b || (p.status === 'skip' && p.reason !== 'excluded')) return null;
    const run = deck.resolveRun(p.runIds[0]!);
    const box = `${Math.round(b.cx / 12700)}x${Math.round(b.cy / 12700)}`;
    // the same paragraph of boxes with as many paragraphs (never two paragraphs of one box)
    const at = `${shape.paragraphs.length}/${p.paragraphId.slice(p.paragraphId.lastIndexOf('/'))}`;
    return `${box}|${at}|${p.sizes.join(',')}|${run.effectiveFont.value}|${run.bold.value}`;
  };
  const groups = new Map<string, ParagraphSizeInfo[]>();
  for (const p of analysis.paragraphs) {
    const k = keyOf(p);
    if (k) groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const cur = (p: ParagraphSizeInfo) => Math.max(...p.sizes);
  const endOf = (p: ParagraphSizeInfo) => (p.status === 'fix' ? p.target! : cur(p));
  for (const list of groups.values()) {
    if (list.length < 2 || !list.some((p) => p.status === 'fix')) continue;
    const size = Math.min(...list.map(endOf));
    for (const p of list) {
      if (p.status !== 'fix' || Math.abs(p.target! - size) < 0.005) continue;
      if (Math.abs(size - cur(p)) < 0.005) {
        p.status = 'kept';
        p.reason = 'alike';
        p.wanted = p.target!;
        p.target = null;
      } else p.target = size;
    }
  }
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

function reportOf(deck: Deck, analysis: FontSizeAnalysis): FixReport {
  const report = emptyReport();
  const KEPT: Record<string, string> = {
    display: 'Large display text (bigger than the title size) is kept as designed',
    wordart: 'Styled text (WordArt-like) keeps its size',
    unknownSize: 'Its size cannot be read, so it is left as it is',
    alike: 'Kept at the size of the text boxes drawn like it, so they stay alike',
  };
  const UNSURE: Record<string, string> = {
    tooMuchText: `Too much text for this slide: it would not fit even at ${SHRINK_FLOOR} pt, so it is left as it is`,
    role: 'Could not tell whether this is a heading or body text',
    mixedSizes: 'Runs in this paragraph have different sizes; it may be deliberate emphasis',
  };
  for (const p of analysis.paragraphs) {
    const base = { id: p.paragraphId, slide: p.slide, text: clip(p.text) };
    if (p.status === 'fix')
      report.fixed.push({
        ...base,
        reason: p.role ?? 'floor',
        detail: `${p.role ? ROLE_LABEL[p.role] : 'Table text'}: ${p.sizes.map(fmt).join(', ')} → ${fmt(p.target!)}${p.reason === 'tooMuchText' ? ' (smaller, so the text fits its slide)' : p.wanted !== undefined ? ` (the largest that fits; ${fmt(p.wanted)} would not)` : ''}`,
      });
    else if (p.status === 'kept')
      report.kept.push({ ...base, reason: p.reason!, detail: KEPT[p.reason!]! });
    else if (p.status === 'unsure') {
      const detail =
        p.reason === 'wouldNotFit'
          ? `Left at ${p.sizes.map(fmt).join(', ')}: ${fmt(p.wanted!)} would not fit its box`
          : UNSURE[p.reason!]!;
      const item: UnsureFixItem = { ...base, reason: p.reason!, detail };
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
 * is planned the same, else per run; normAutofit stays in place. Text never grows past what
 * its box holds (`limitSizesToFit`; `wouldNotFit` under "Left for review"), and the output is
 * fit-checked against the input (`FitGate`): a shape that would overflow, wrap or overlap
 * other text is left unchanged and listed. Never mutates `input`; the output is verified
 * (sizes only) before it is returned.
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
  return runJudged(
    ai,
    sizeCandidates(analysis),
    (approved) => fontSizesCore(input, options, approved),
    // roles the AI chose change what the rules see on the result (a heading set at one size
    // turns its neighbour into body text): run again until nothing changes
    (first, approved, kept) =>
      settleRuns(input, first, (bytes) => fontSizesCore(bytes, options, approved), kept),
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
        ids: [p.paragraphId],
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
        ids: [p.paragraphId],
      });
  }
  return out;
}

function fontSizesCore(
  input: Uint8Array,
  options: FontSizeOptions,
  approved: ReadonlyMap<string, JudgeDecision> = new Map(),
): FixResult {
  const gate = new FitGate(input);
  const guarded = gate.guard(
    (exclude) => fontSizesOnce(input, options, approved, exclude),
    options.exclude,
  );
  if (guarded) return { ...guarded.result, fit: guarded.fit };
  return unchangedResult(input, emptyReport());
}

function fontSizesOnce(
  input: Uint8Array,
  options: FontSizeOptions,
  approved: ReadonlyMap<string, JudgeDecision>,
  exclude: ReadonlySet<string>,
): FixResult {
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const analysis = analyseFontSizes(deck, options, approved);
  limitSizesToFit(deck, analysis, exclude);
  const plan = planFontSizes(deck, analysis);
  const edit = beginEdit(deck);
  if (plan.ops.length) edit.apply(plan.ops);
  const report = reportOf(deck, analysis);
  const allowed = partSet([
    ...deck.slides.map((s) => s.partName),
    ...deck.layoutParts,
    ...deck.masterParts,
    pkg.mainPart,
  ]);
  const done = finish(
    input,
    edit,
    { allowedParts: allowed, expectedSizes: plan.expectedSizes },
    'fixFontSizes',
  );
  return { ...done, report };
}

export type { FixItem };
