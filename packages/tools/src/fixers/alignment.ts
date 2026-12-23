import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Bounds, Deck, Operation, Shape } from '@slidecraft/pptx-core';
import {
  checkNumber,
  emptyReport,
  EMU_PER_INCH,
  finish,
  inches,
  partSet,
  shapeLabel,
} from './common.js';
import type { FixItem, FixResult, UnsureFixItem } from './common.js';
import { flatShapes } from './common.js';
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

export interface AlignmentOptions extends AiOptions, ExcludeOptions {
  /** Edges closer than this (EMU) are snapped together; default 0.05 in. */
  tolerance?: number;
}

export const DEFAULT_ALIGN_TOLERANCE = Math.round(0.05 * EMU_PER_INCH);
/**
 * Gaps that differ by at most this much (EMU) are equalised (larger spreads are usually a
 * deliberate grouping, e.g. a pair plus one); up to `GAP_UNSURE` they are left for review.
 */
export const GAP_SPREAD = Math.round(0.1 * EMU_PER_INCH);
export const GAP_UNSURE = Math.round(0.5 * EMU_PER_INCH);
/** Sizes within this fraction of each other count as near-equal (rows and columns). */
const SIZE_SPREAD = 0.1;
/** Most snapping rounds per slide (see `analyseAlignment`). */
const SNAP_ROUNDS = 4;
/** Whole snap-and-gap passes per slide (see `analyseAlignment`). */
const PASSES = 4;
const FULL = 0.95;

type Edge = 'left' | 'right' | 'top' | 'bottom';
const EDGE_LABEL: Record<Edge, string> = {
  left: 'Left edge',
  right: 'Right edge',
  top: 'Top edge',
  bottom: 'Bottom edge',
};

/** One planned move of a shape. */
export interface AlignMove {
  shapeId: string;
  slide: number;
  name: string;
  from: Bounds;
  x?: number;
  y?: number;
  /** What moved it: edges snapped and/or gaps equalised. */
  why: string[];
}

export interface AlignmentAnalysis {
  moves: AlignMove[];
  /** Shapes left in place although they line up with others (rotated, locked …). */
  kept: FixItem[];
  /** Near misses and uneven gaps the rules leave alone. */
  unsure: UnsureFixItem[];
  /** Deck-level notes (e.g. groups without a position of their own, left alone). */
  notes: string[];
  tolerance: number;
}

interface Item {
  shape: Shape;
  b: Bounds;
  /** Moves allowed (false: an anchor that others may align to). */
  movable: boolean;
  reason: string | null;
  x: number;
  y: number;
  movedX: boolean;
  movedY: boolean;
  /**
   * Already lines up exactly with another shape along this axis (shares a left or right, top
   * or bottom edge): it is a target for others but does not move, so a second run of the tool
   * does not pull it to another edge (idempotence).
   */
  anchorX?: boolean;
  anchorY?: boolean;
  why: string[];
}

const val = (it: Item, e: Edge): number =>
  e === 'left' ? it.x : e === 'right' ? it.x + it.b.cx : e === 'top' ? it.y : it.y + it.b.cy;

function itemsOf(
  deck: Deck,
  shapes: readonly Shape[],
  notes: string[],
  exclude: ReadonlySet<string>,
): Item[] {
  const { cx: W, cy: H } = deck.slideSize;
  const out: Item[] = [];
  for (const s of shapes) {
    if (s.kind === 'connector' || s.kind === 'unknown' || s.hidden) continue;
    const r = deck.resolveShape(s.id);
    const b = r.bounds.value;
    if (!b && s.kind === 'group')
      notes.push(
        `Slide ${s.slideIndex}: the group "${shapeLabel(s)}" has no position of its own, so it was left where it is`,
      );
    if (!b || (b.cx >= FULL * W && b.cy >= FULL * H)) continue;
    const reason = flatShapes([s]).some((x) => exclude.has(x.id))
      ? 'excluded'
      : (r.rotation.value ?? 0) % 360 !== 0
        ? 'rotated'
        : s.noMove
          ? 'locked'
          : s.placeholder && r.bounds.source !== 'shape'
            ? 'inheritedPosition'
            : null;
    out.push({
      shape: s,
      b,
      movable: reason === null,
      reason,
      x: b.x,
      y: b.y,
      movedX: false,
      movedY: false,
      why: [],
    });
  }
  return out;
}

/** Groups items whose edge values lie within `tol` of the cluster's first value. */
function clusters(items: Item[], e: Edge, tol: number): Item[][] {
  const sorted = [...items].sort((a, b) => val(a, e) - val(b, e));
  const out: Item[][] = [];
  let cur: Item[] = [];
  for (const it of sorted) {
    if (cur.length && val(it, e) - val(cur[0]!, e) > tol) {
      out.push(cur);
      cur = [];
    }
    cur.push(it);
  }
  if (cur.length) out.push(cur);
  return out.filter((c) => c.length >= 2);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[(s.length - 1) >> 1]!;
}

/** Marks items that already share an edge exactly with another item (see `anchorX`). */
function anchorAligned(items: Item[]): void {
  for (const [a, b, flag] of [
    ['left', 'right', 'anchorX'],
    ['top', 'bottom', 'anchorY'],
  ] as const) {
    for (const e of [a, b]) {
      const count = new Map<number, number>();
      for (const it of items) count.set(val(it, e), (count.get(val(it, e)) ?? 0) + 1);
      for (const it of items) if ((count.get(val(it, e)) ?? 0) > 1) it[flag] = true;
    }
  }
}

function snapEdges(items: Item[], tol: number, kept: Map<string, Item>): void {
  anchorAligned(items);
  for (const e of ['left', 'right', 'top', 'bottom'] as const) {
    const horizontal = e === 'left' || e === 'right';
    for (const c of clusters(items, e, tol)) {
      const values = c.map((it) => val(it, e));
      if (Math.max(...values) === Math.min(...values)) continue;
      const held = (it: Item) =>
        horizontal ? it.movedX || !!it.anchorX : it.movedY || !!it.anchorY;
      const fixed = c.filter((it) => !it.movable || held(it));
      const target = fixed.length ? val(fixed[0]!, e) : median(values);
      for (const it of c) {
        if (val(it, e) === target) continue;
        if (!it.movable) {
          kept.set(it.shape.id, it);
          continue;
        }
        if (held(it)) continue;
        const d = target - val(it, e);
        if (horizontal) {
          it.x += d;
          it.movedX = true;
        } else {
          it.y += d;
          it.movedY = true;
        }
        it.why.push(`${EDGE_LABEL[e]} aligned (moved ${inches(Math.abs(d))})`);
      }
    }
  }
}

/** Shapes in a row (same top, near-equal width) or column (same left, near-equal height). */
function equaliseGaps(
  items: Item[],
  slide: number,
  unsure: UnsureFixItem[],
  approved: ReadonlySet<string>,
): void {
  for (const dir of ['row', 'column'] as const) {
    const row = dir === 'row';
    const keyOf = (it: Item) => (row ? it.y : it.x);
    const lines = new Map<number, Item[]>();
    for (const it of items.filter((i) => i.movable)) {
      const k = [...lines.keys()].find((x) => Math.abs(x - keyOf(it)) <= 2) ?? keyOf(it);
      lines.set(k, [...(lines.get(k) ?? []), it]);
    }
    for (const line of lines.values()) {
      if (line.length < 3) continue;
      const size = (it: Item) => (row ? it.b.cx : it.b.cy);
      const cross = (it: Item) => (row ? it.b.cy : it.b.cx);
      const m = median(line.map(size));
      const mc = median(line.map(cross));
      if (
        line.some(
          (it) =>
            Math.abs(size(it) - m) > SIZE_SPREAD * m || Math.abs(cross(it) - mc) > SIZE_SPREAD * mc,
        )
      )
        continue;
      const pos = (it: Item) => (row ? it.x : it.y);
      line.sort((a, b) => pos(a) - pos(b));
      const gaps = line.slice(1).map((it, i) => pos(it) - pos(line[i]!) - size(line[i]!));
      if (gaps.some((g) => g < 0)) continue;
      const spread = Math.max(...gaps) - Math.min(...gaps);
      if (spread <= 2) continue;
      const middle = line.slice(1, -1);
      const blocked = middle.some((it) => (row ? it.movedX : it.movedY));
      // the AI may approve evening out a spread the rules leave for review
      const ok = spread <= GAP_UNSURE && approved.has(gapsKey(line[0]!.shape.id, dir));
      if (blocked || (spread > GAP_SPREAD && !ok)) {
        if (spread <= GAP_UNSURE)
          unsure.push({
            id: line[0]!.shape.id,
            slide,
            text: line.map((it) => shapeLabel(it.shape)).join(', '),
            reason: 'unevenGaps',
            detail: `The gaps between these ${line.length} shapes differ by ${inches(spread)}; they may be spaced on purpose`,
            signals: { spreadEmu: spread, direction: dir },
          });
        continue;
      }
      const total = pos(line.at(-1)!) + size(line.at(-1)!) - pos(line[0]!);
      const gap = (total - line.reduce((n, it) => n + size(it), 0)) / (line.length - 1);
      let at = pos(line[0]!) + size(line[0]!);
      for (const it of middle) {
        const want = Math.round(at + gap);
        const d = want - pos(it);
        if (d !== 0) {
          if (row) it.x = want;
          else it.y = want;
          it.why.push(
            `Spacing evened out in a ${dir} of ${line.length} (moved ${inches(Math.abs(d))})`,
          );
        }
        at = want + size(it);
      }
    }
  }
}

/** Edge pairs a little beyond the tolerance: maybe deliberate, maybe sloppy. */
function nearMisses(
  items: Item[],
  tol: number,
  slide: number,
  unsure: UnsureFixItem[],
  approved: ReadonlySet<string>,
): void {
  const movable = items.filter((i) => i.movable);
  const seen = new Set<string>();
  for (const e of ['left', 'right', 'top', 'bottom'] as const) {
    // a shape that already lines up exactly with another along this axis is settled there:
    // snapping it would break that line, and after an approved snap both shapes are settled,
    // so the next run does not ask about a near miss the snap created (idempotence)
    const anchored = (it: Item) =>
      e === 'left' || e === 'right' ? !!it.anchorX || it.movedX : !!it.anchorY || it.movedY;
    for (let i = 0; i < movable.length; i++)
      for (let j = i + 1; j < movable.length; j++) {
        const a = movable[i]!;
        const b = movable[j]!;
        if (anchored(a) || anchored(b)) continue;
        const d = Math.abs(val(a, e) - val(b, e));
        const key = `${a.shape.id}|${b.shape.id}`;
        if (d <= tol || d > 2 * tol || seen.has(key)) continue;
        seen.add(key);
        if (approved.has(nearKey(a.shape.id, b.shape.id)) && snapPair(a, b, e, items, tol))
          continue;
        unsure.push({
          id: a.shape.id,
          slide,
          text: `${shapeLabel(a.shape)}, ${shapeLabel(b.shape)}`,
          reason: 'nearlyAligned',
          detail: `${EDGE_LABEL[e]}s are ${inches(d)} apart; the offset may be intentional`,
          signals: { edge: e, offsetEmu: d, other: b.shape.id },
        });
      }
  }
}

const gapsKey = (first: string, dir: string): string => `gaps:${first}:${dir}`;
const nearKey = (a: string, b: string): string => `near:${a}|${b}`;

/**
 * Lines up edge `e` of one of the pair with the other's (AI-approved near miss). Not when the
 * move would bring the mover's edges within `tol` of another shape's (the rules would snap
 * those on the next run, so one click would not settle the slide).
 */
function snapPair(a: Item, b: Item, e: Edge, items: readonly Item[], tol: number): boolean {
  const horizontal = e === 'left' || e === 'right';
  const moved = (it: Item) => (horizontal ? it.movedX : it.movedY);
  const [mover, anchor] = !moved(a) ? [a, b] : !moved(b) ? [b, a] : [null, null];
  if (!mover || !anchor) return false;
  const d = val(anchor, e) - val(mover, e);
  const edges: Edge[] = horizontal ? ['left', 'right'] : ['top', 'bottom'];
  for (const other of items) {
    if (other === mover) continue;
    for (const x of edges) {
      const gap = Math.abs(val(mover, x) + d - val(other, x));
      if (gap > 0 && gap <= tol) return false;
    }
  }
  if (horizontal) {
    mover.x += d;
    mover.movedX = true;
  } else {
    mover.y += d;
    mover.movedY = true;
  }
  mover.why.push(`${EDGE_LABEL[e]} aligned (moved ${inches(Math.abs(d))})`);
  return true;
}

const KEPT_DETAIL: Record<string, string> = {
  rotated: 'Rotated, so it is left where it is',
  locked: 'Locked against moving',
  inheritedPosition: 'Its position comes from the layout, so it is left there',
};

/**
 * Alignment & spacing per slide (top-level shapes only): edges within the tolerance snap to
 * the median edge (or to an edge that cannot move), then 3+ shapes in a row or column with
 * near-equal sizes get equal gaps when the gaps differ by at most 0.1 in (up to 0.5 in: review). Rotated, locked,
 * hidden and layout-positioned placeholders never move; connectors follow moved shapes.
 */
export function analyseAlignment(
  deck: Deck,
  options: AlignmentOptions = {},
  approved: ReadonlySet<string> = new Set(),
): AlignmentAnalysis {
  const tolerance = options.tolerance ?? DEFAULT_ALIGN_TOLERANCE;
  checkNumber('tolerance', tolerance, 0, EMU_PER_INCH);
  const moves: AlignMove[] = [];
  const kept: FixItem[] = [];
  const unsure: UnsureFixItem[] = [];
  const notes: string[] = [];
  for (const slide of deck.slides) {
    const items = itemsOf(deck, slide.shapes, notes, options.exclude ?? new Set());
    const keptItems = new Map<string, Item>();
    // snapped edges can bring other edges within the tolerance (clusters chain): snap again
    // until the slide settles, so a second run of the tool has nothing left to snap
    const where = () => items.map((it) => `${it.x},${it.y}`).join(';');
    // a whole pass (snaps, then gaps) runs again on its own result as a second run of the tool
    // would (snapped middle shapes block evening their gaps, and evened gaps can bring edges
    // within the tolerance), until nothing moves; only the last pass's questions are asked
    let questions: UnsureFixItem[] = [];
    for (let pass = 0; pass < PASSES; pass++) {
      const before = where();
      if (pass > 0)
        for (const it of items) {
          it.movedX = false;
          it.movedY = false;
          delete it.anchorX;
          delete it.anchorY;
        }
      for (let round = 0; round < SNAP_ROUNDS; round++) {
        const at = where();
        snapEdges(items, tolerance, keptItems);
        if (where() === at) break;
      }
      questions = [];
      equaliseGaps(items, slide.index, questions, approved);
      if (pass > 0 && where() === before) break;
    }
    for (const q of questions) unsure.push(q);
    nearMisses(items, tolerance, slide.index, unsure, approved);
    for (const it of keptItems.values())
      if (it.reason !== 'excluded')
        kept.push({
          id: it.shape.id,
          slide: slide.index,
          text: shapeLabel(it.shape),
          reason: it.reason!,
          detail: KEPT_DETAIL[it.reason!]!,
        });
    for (const it of items) {
      if (it.x === it.b.x && it.y === it.b.y) continue;
      const m: AlignMove = {
        shapeId: it.shape.id,
        slide: slide.index,
        name: shapeLabel(it.shape),
        from: it.b,
        why: it.why,
      };
      if (it.x !== it.b.x) m.x = it.x;
      if (it.y !== it.b.y) m.y = it.y;
      moves.push(m);
    }
  }
  return { moves, kept, unsure, notes, tolerance };
}

export function planAlignment(analysis: AlignmentAnalysis): {
  ops: Operation[];
  expectedBounds: Map<string, Partial<Bounds>>;
} {
  const ops: Operation[] = [];
  const expectedBounds = new Map<string, Partial<Bounds>>();
  for (const m of analysis.moves) {
    const want: Partial<Bounds> = {};
    if (m.x !== undefined) want.x = m.x;
    if (m.y !== undefined) want.y = m.y;
    ops.push({ op: 'setShapeBounds', id: m.shapeId, ...want });
    expectedBounds.set(m.shapeId, want);
  }
  return { ops, expectedBounds };
}

/**
 * Alignment & spacing (see `analyseAlignment`); a move that would make text overlap other text
 * is not made (the shape stays where it is and is listed under "Left for review"). Never
 * mutates `input`; output verified.
 */
export function fixAlignment(
  input: Uint8Array,
  options: AlignmentOptions & WithProvider,
): Promise<FixResult>;
export function fixAlignment(
  input: Uint8Array,
  options: AlignmentOptions & MaybeProvider,
): FixResult | Promise<FixResult>;
export function fixAlignment(input: Uint8Array, options?: AlignmentOptions & NoProvider): FixResult;
export function fixAlignment(
  input: Uint8Array,
  options: AlignmentOptions = {},
): FixResult | Promise<FixResult> {
  if (!options.provider) return alignmentCore(input, options);
  const candidates: JudgeCandidate[] = [];
  for (const u of analyseAlignment(loadDeck(openPackage(input)), options).unsure) {
    const sig = u.signals ?? {};
    const names = new Set(u.text.split(', '));
    const match = (item: FixItem, group: 'fixed' | 'unsure' | 'kept') =>
      group === 'unsure'
        ? item.id === u.id && item.reason === u.reason && item.text === u.text
        : item.reason === 'moved' &&
          (u.reason === 'nearlyAligned'
            ? item.id === u.id || item.id === sig.other
            : names.has(item.text) && item.slide === u.slide);
    if (u.reason === 'nearlyAligned')
      candidates.push({
        id: nearKey(u.id, String(sig.other)),
        ids: [u.id, String(sig.other)],
        kind: 'alignNearMiss',
        slide: u.slide,
        text: u.text,
        facts: {
          shapes: u.text,
          edge: String(sig.edge),
          offsetIn: Number(sig.offsetEmu) / EMU_PER_INCH,
        },
        match,
      });
    else if (u.reason === 'unevenGaps')
      candidates.push({
        id: gapsKey(u.id, String(sig.direction)),
        kind: 'alignGaps',
        slide: u.slide,
        text: u.text,
        facts: {
          shapes: u.text,
          direction: String(sig.direction),
          spreadIn: Number(sig.spreadEmu) / EMU_PER_INCH,
        },
        match,
      });
  }
  return runJudged(options as AlignmentOptions & WithProvider, candidates, (approved) =>
    alignmentCore(input, options, new Set(approved.keys())),
  );
}

function alignmentCore(
  input: Uint8Array,
  options: AlignmentOptions,
  approved: ReadonlySet<string> = new Set(),
): FixResult {
  const guarded = new FitGate(input).guard(
    (exclude) => alignmentOnce(input, { ...options, exclude }, approved),
    options.exclude,
  );
  if (guarded) return { ...guarded.result, fit: guarded.fit };
  return unchangedResult(input, emptyReport());
}

function alignmentOnce(
  input: Uint8Array,
  options: AlignmentOptions,
  approved: ReadonlySet<string>,
): FixResult {
  const deck = loadDeck(openPackage(input));
  const analysis = analyseAlignment(deck, options, approved);
  const plan = planAlignment(analysis);
  const edit = beginEdit(deck);
  const records = plan.ops.length ? edit.apply(plan.ops) : [];
  const report = emptyReport();
  for (const m of analysis.moves)
    report.fixed.push({
      id: m.shapeId,
      slide: m.slide,
      text: m.name,
      reason: 'moved',
      detail: m.why.join('; '),
    });
  // Loops, not spread: a deck with thousands of shapes overflows the call stack with push(...x).
  for (const k of analysis.kept) report.kept.push(k);
  for (const u of analysis.unsure) report.unsure.push(u);
  for (const n of analysis.notes) report.notes.push(n);
  for (const r of records)
    for (const note of r.notes)
      report.unsure.push({
        id: r.targets[0] ?? '',
        slide: Number(/^s(\d+)-/.exec(r.targets[0] ?? '')?.[1] ?? 0),
        text: r.summary,
        reason: 'connectorNotFollowed',
        detail: note,
      });
  const done = finish(
    input,
    edit,
    {
      allowedParts: partSet(deck.slides.map((s) => s.partName)),
      expectedBounds: plan.expectedBounds,
    },
    'fixAlignment',
  );
  return { ...done, report };
}
