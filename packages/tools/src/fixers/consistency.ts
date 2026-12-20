import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Bounds, Deck, Operation, Paragraph, Shape } from '@slidecraft/pptx-core';
import { estimateFit } from '../fit/estimate.js';
import { FitGate, unchangedResult } from '../fit/guard.js';
import type { ExcludeOptions } from '../fit/guard.js';
import { clip, EMU_PER_PT, emptyReport, finish, flatShapes, partSet } from './common.js';
import type { FixReport, FixResult } from './common.js';

export interface ConsistencyOptions extends ExcludeOptions {
  /**
   * Justified paragraphs become left aligned when most of the deck's body paragraphs are
   * justified (wide word gaps on slides); default true.
   */
  justifiedToLeft?: boolean;
}

/** Most a title or a body box moves to line up with the others (0.25 in). */
export const SNAP_MAX_PT = 18;
/** Title sizes that count as the same title style (pt apart). */
const TITLE_SIZE_SLACK = 4;
const TITLE_TOP = 0.2;
const TITLE_MIN_PT = 24;
const TITLE_WORDS = 12;
/** Least shapes that make a majority worth following. */
const MAJORITY_MIN = 3;
/** Smaller differences (pt) are left: nobody sees them, and rounding would make them flap. */
const MOVE_MIN_PT = 0.01;

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
const textOf = (p: Paragraph) => p.runs.map((r) => r.text).join('');
const visible = (s: Shape) => s.paragraphs.filter((p) => textOf(p).trim() !== '');
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const runIds = (p: Paragraph) =>
  p.runs.filter((r) => r.kind !== 'break' && r.text.trim()).map((r) => r.id);

interface Title {
  shape: Shape;
  slide: number;
  b: Bounds;
  size: number;
}

/** Each slide's title: a title placeholder, or a short single line at the top in the slide's largest text. */
function titles(deck: Deck): Title[] {
  const out: Title[] = [];
  const h = deck.slideSize.cy;
  for (const slide of deck.slides) {
    const shapes = flatShapes(slide.shapes).filter(
      (s) => s.kind === 'shape' && !s.hidden && visible(s).length,
    );
    const sizeOf = (s: Shape) =>
      Math.max(
        0,
        ...visible(s).flatMap((p) => runIds(p).map((id) => deck.resolveRun(id).size.value ?? 0)),
      );
    const biggest = Math.max(0, ...shapes.map(sizeOf));
    const pick =
      shapes.find((s) => s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle') ??
      shapes.find((s) => {
        const b = deck.resolveShape(s.id).bounds.value;
        const v = visible(s);
        return (
          !s.placeholder &&
          b !== undefined &&
          b.y < TITLE_TOP * h &&
          v.length === 1 &&
          words(textOf(v[0]!)) <= TITLE_WORDS &&
          sizeOf(s) >= TITLE_MIN_PT &&
          sizeOf(s) >= biggest - 0.005
        );
      });
    if (!pick) continue;
    const b = deck.resolveShape(pick.id).bounds.value;
    const r = deck.resolveShape(pick.id);
    if (!b || r.groupTransformed || (r.rotation.value ?? 0) !== 0) continue;
    out.push({ shape: pick, slide: slide.index, b, size: sizeOf(pick) });
  }
  return out;
}

/** The largest group of items that agree with one of them (`near`), when it is a majority. */
function majority<T>(items: readonly T[], near: (a: T, b: T) => boolean): T[] | null {
  let best: T[] = [];
  for (const a of items) {
    const g = items.filter((b) => near(a, b));
    if (g.length > best.length) best = g;
  }
  return best.length >= MAJORITY_MIN && best.length * 2 > items.length ? best : null;
}

interface Plan {
  ops: Operation[];
  bounds: Map<string, Partial<Bounds>>;
  sizes: Map<string, number>;
  props: Map<string, Record<string, unknown>>;
  report: FixReport;
  /** Shapes whose position this step sets (moved or already in place): titles, body boxes. */
  owned: Set<string>;
}

/**
 * Plans the consistency touches: titles that nearly agree with most slides' titles take their
 * place and size; body boxes whose left edges nearly agree share one left edge; bulleted
 * paragraphs of one level in a box share one indent and one paragraph gap; justified text
 * becomes left aligned when the deck justifies most of its body text. Majority rule only, moves
 * of at most `SNAP_MAX_PT`; a cover or closing slide drawn differently is left as it is.
 */
export function planConsistency(
  deck: Deck,
  options: ConsistencyOptions = {},
  exclude: ReadonlySet<string> = new Set(),
): Plan {
  const plan: Plan = {
    ops: [],
    bounds: new Map(),
    sizes: new Map(),
    props: new Map(),
    report: emptyReport(),
    owned: new Set(),
  };
  const T = SNAP_MAX_PT * EMU_PER_PT;
  const fixed = (shape: Shape, slide: number, reason: string, detail: string) =>
    plan.report.fixed.push({
      id: `${reason}:${shape.id}`,
      slide,
      text: clip(visible(shape).map(textOf).join(' ')),
      reason,
      detail,
    });

  // titles
  const ts = titles(deck).filter((t) => !exclude.has(t.shape.id));
  const group = majority(
    ts,
    (a, b) =>
      Math.abs(a.b.x - b.b.x) <= T &&
      Math.abs(a.b.y - b.b.y) <= T &&
      Math.abs(a.size - b.size) <= TITLE_SIZE_SLACK,
  );
  const titleIds = new Set(ts.map((t) => t.shape.id));
  if (group) {
    const x = Math.round(median(group.map((t) => t.b.x)));
    const y = Math.round(median(group.map((t) => t.b.y)));
    const counts = new Map<number, number>();
    for (const t of group) counts.set(t.size, (counts.get(t.size) ?? 0) + 1);
    const size = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]![0];
    for (const t of ts) {
      if (Math.abs(t.b.x - x) > T || Math.abs(t.b.y - y) > T) continue;
      plan.owned.add(t.shape.id);
      const moved =
        Math.abs(t.b.x - x) > MOVE_MIN_PT * EMU_PER_PT ||
        Math.abs(t.b.y - y) > MOVE_MIN_PT * EMU_PER_PT;
      const resize = Math.abs(t.size - size) > 0.005 && Math.abs(t.size - size) <= TITLE_SIZE_SLACK;
      if (moved) {
        plan.ops.push({ op: 'setShapeBounds', id: t.shape.id, x, y });
        plan.bounds.set(t.shape.id, { x, y });
      }
      if (resize)
        for (const id of visible(t.shape).flatMap(runIds)) {
          plan.ops.push({ op: 'setFontSize', target: { kind: 'run', id }, size });
          plan.sizes.set(id, size);
        }
      if (moved || resize)
        fixed(
          t.shape,
          t.slide,
          'title',
          `Title lined up with the other slides' titles${resize ? ` (${t.size} pt → ${size} pt)` : ''}`,
        );
    }
  }

  // body boxes: one left edge
  const bodies: Array<{ shape: Shape; slide: number; b: Bounds }> = [];
  // content slides only (those with a title): a cover is drawn on purpose
  const titled = new Set(ts.map((t) => t.slide));
  for (const slide of deck.slides.filter((x) => titled.has(x.index)))
    for (const s of slide.shapes) {
      if (
        s.kind !== 'shape' ||
        s.placeholder ||
        s.hidden ||
        titleIds.has(s.id) ||
        exclude.has(s.id)
      )
        continue;
      if (visible(s).length < 2) continue;
      const r = deck.resolveShape(s.id);
      const b = r.bounds.value;
      if (!b || (r.rotation.value ?? 0) !== 0) continue;
      bodies.push({ shape: s, slide: slide.index, b });
    }
  const left = majority(bodies, (a, b) => Math.abs(a.b.x - b.b.x) <= T);
  if (left) {
    const x = Math.round(median(left.map((t) => t.b.x)));
    const w = deck.slideSize.cx;
    for (const t of bodies) {
      const d = Math.abs(t.b.x - x);
      if (d > T || x + t.b.cx > w) continue;
      plan.owned.add(t.shape.id);
      if (d <= MOVE_MIN_PT * EMU_PER_PT) continue;
      plan.ops.push({ op: 'setShapeBounds', id: t.shape.id, x });
      plan.bounds.set(t.shape.id, { x });
      fixed(t.shape, t.slide, 'leftEdge', "Left edge lined up with the other slides' text");
    }
  }

  // bullets of one level in a box: one indent and one gap
  for (const slide of deck.slides)
    for (const s of flatShapes(slide.shapes)) {
      if (s.kind !== 'shape' || exclude.has(s.id)) continue;
      const levels = new Map<number, Paragraph[]>();
      for (const p of visible(s)) {
        const pr = deck.resolveParagraph(p.id);
        if ((pr.bullet.value?.type ?? 'none') === 'none') continue;
        levels.set(p.level, [...(levels.get(p.level) ?? []), p]);
      }
      let touched = false;
      for (const list of levels.values()) {
        if (list.length < MAJORITY_MIN) continue;
        const key = (p: Paragraph) => {
          const pr = deck.resolveParagraph(p.id);
          return JSON.stringify([pr.marginLeft.value ?? 0, pr.indent.value ?? 0]);
        };
        const counts = new Map<string, number>();
        for (const p of list) counts.set(key(p), (counts.get(key(p)) ?? 0) + 1);
        const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
        if (counts.size < 2 || n * 2 <= list.length) continue;
        const [marginLeft, indent] = JSON.parse(top) as [number, number];
        for (const p of list) {
          if (key(p) === top) continue;
          plan.ops.push({ op: 'setParagraphProps', paragraphId: p.id, marginLeft, indent });
          plan.props.set(p.id, { ...plan.props.get(p.id), marginLeft, indent });
          touched = true;
        }
      }
      if (touched) fixed(s, slide.index, 'bullets', 'Bullets of one level given one indent');
    }

  // justified body text, when the deck justifies most of it
  if (options.justifiedToLeft !== false) {
    const body: Array<{ p: Paragraph; s: Shape; slide: number }> = [];
    for (const slide of deck.slides)
      for (const s of flatShapes(slide.shapes)) {
        if (s.kind !== 'shape' || titleIds.has(s.id)) continue;
        const e = estimateFit(deck, s.id);
        if (!e) continue;
        s.paragraphs.forEach((p, i) => {
          if ((e.paragraphLines[i] ?? 0) >= 2 && textOf(p).trim())
            body.push({ p, s, slide: slide.index });
        });
      }
    const just = body.filter(({ p }) => deck.resolveParagraph(p.id).alignment.value === 'just');
    if (just.length * 2 > body.length) {
      const shapes = new Map<string, { s: Shape; slide: number }>();
      for (const { p, s, slide } of just) {
        if (exclude.has(s.id)) continue;
        plan.ops.push({ op: 'setParagraphProps', paragraphId: p.id, alignment: 'l' });
        plan.props.set(p.id, { ...plan.props.get(p.id), alignment: 'l' });
        shapes.set(s.id, { s, slide });
      }
      for (const { s, slide } of shapes.values())
        fixed(s, slide, 'justified', 'Justified text left aligned (no wide gaps between words)');
    }
  }
  return plan;
}

/**
 * Consistency: makes alike things alike without changing the layout (`planConsistency`),
 * fit-checked against the input (a shape whose change would make text overflow, wrap, leave
 * the slide or overlap other text is left as it is and listed) and verified (only the planned
 * positions, title sizes and paragraph properties change). Never mutates `input`.
 */
/**
 * Shapes whose position the Consistency step sets across slides (titles in the majority place,
 * body boxes on the shared left edge). Make it professional keeps Alignment from moving them,
 * so a box is not lined up across slides and then pulled back to its own slide's edges (the two
 * steps would undo each other on every run).
 */
export function consistencyOwned(input: Uint8Array, options: ConsistencyOptions = {}): Set<string> {
  return planConsistency(loadDeck(openPackage(input)), options, new Set(options.exclude ?? []))
    .owned;
}

export function fixConsistency(input: Uint8Array, options: ConsistencyOptions = {}): FixResult {
  const gate = new FitGate(input);
  const guarded = gate.guard(
    (exclude) => consistencyOnce(input, options, exclude),
    options.exclude,
  );
  if (guarded) return { ...guarded.result, fit: guarded.fit };
  return unchangedResult(input, emptyReport());
}

function consistencyOnce(
  input: Uint8Array,
  options: ConsistencyOptions,
  exclude: ReadonlySet<string>,
): FixResult {
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const plan = planConsistency(deck, options, exclude);
  const edit = beginEdit(deck);
  if (plan.ops.length) edit.apply(plan.ops);
  const done = finish(input, edit, {
    allowedParts: partSet(deck.slides.map((s) => s.partName)),
    ...(plan.bounds.size ? { expectedBounds: plan.bounds } : {}),
    ...(plan.sizes.size ? { expectedSizes: plan.sizes } : {}),
    ...(plan.props.size ? { expectedParagraphProps: plan.props } : {}),
  });
  return { ...done, report: plan.report };
}
