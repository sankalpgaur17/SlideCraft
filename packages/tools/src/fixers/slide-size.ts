import {
  aspectChange,
  beginEdit,
  cropForAspect,
  loadDeck,
  openPackage,
  resizedBounds,
} from '@slidecraft/pptx-core';
import type { Bounds, Deck, Operation, Shape, SlideSize, SrcRect } from '@slidecraft/pptx-core';
import { ToolError, ToolErrorCode } from '../errors.js';
import { emptyReport, finish, flatShapes, inches, partSet, shapeLabel } from './common.js';
import type { FixItem, FixResult } from './common.js';
import { estimateFit } from '../fit/estimate.js';
import type { RunOverride } from '../fit/estimate.js';
import { leavesSlide } from '../fit/report.js';
import { runJudged } from '../ai/judged.js';
import type {
  AiOptions,
  JudgeCandidate,
  MaybeProvider,
  NoProvider,
  WithProvider,
} from '../ai/judged.js';

export type SlideAspect = '16:9' | '4:3';

/** PowerPoint's default sizes: widescreen 13.33 × 7.5 in and standard 10 × 7.5 in. */
export const SLIDE_SIZES: Record<SlideAspect, SlideSize> = {
  '16:9': { cx: 12192000, cy: 6858000 },
  '4:3': { cx: 9144000, cy: 6858000 },
};

export interface SlideSizeOptions extends AiOptions {
  /** Target shape of the slides. */
  to: SlideAspect;
}

/**
 * One top-level slide shape: `stretch` (a full-width/-height bar), `scale` (a placeholder with
 * its own position, stretched like its layout), `follow` (a placeholder inheriting its layout's
 * new position: nothing written), `fit` (a picture placeholder fitted inside its stretched box at
 * its own proportions), `shift` (re-centred at its size); `kept`: position unknown. A shape
 * filled with a stretched picture that changes shape gets a `crop` that keeps the picture
 * undistorted.
 */
export interface SizeMove {
  shapeId: string;
  slide: number;
  name: string;
  how: 'stretch' | 'scale' | 'follow' | 'fit' | 'shift' | 'shrink' | 'kept';
  from: Bounds | null;
  to: Bounds | null;
  /** Inside the old slide but (partly) outside the new one. */
  offSlide: boolean;
  /**
   * A stretched picture fill whose box changes shape: its new crop (it is cut evenly so the
   * picture is not distorted); `own` when the fill is the shape's own (else its layout's).
   */
  crop: { rect: SrcRect; own: boolean } | null;
  /** Pushed off the new slide, then moved back inside it (AI-approved). */
  movedInside?: boolean;
  /**
   * `shrink`: the factor its box (and its text) is scaled by so that the slide's free-standing
   * content stays on the new slide (1 when it only moves).
   */
  scale?: number;
}

export interface SlideSizeAnalysis {
  from: SlideSize;
  to: SlideSize;
  /** The deck already has the target size: nothing to do. */
  unchanged: boolean;
  moves: SizeMove[];
  /** Slides whose background picture is cropped to the new shape → its new crop. */
  backgroundCrops: Map<number, SrcRect>;
  /** Slides whose background picture comes from the theme (it stretches; left for review). */
  pictureBackgrounds: number[];
}

/** Aspect of a slide size, when it is one of the two (within 1 %). */
export function aspectOf(size: SlideSize): SlideAspect | 'other' {
  const r = size.cx / size.cy;
  if (Math.abs(r / (16 / 9) - 1) < 0.01) return '16:9';
  if (Math.abs(r / (4 / 3) - 1) < 0.01) return '4:3';
  return 'other';
}

const TOL = 12700; // 1 pt
const insideX = (b: Bounds, s: SlideSize): boolean => b.x >= -TOL && b.x + b.cx <= s.cx + TOL;
const insideY = (b: Bounds, s: SlideSize): boolean => b.y >= -TOL && b.y + b.cy <= s.cy + TOL;
const inside = (b: Bounds, s: SlideSize): boolean => insideX(b, s) && insideY(b, s);

/** `b` at the proportions of `like`, as large as fits inside `box`, centred. */
function fitInside(box: Bounds, like: Bounds): Bounds {
  if (like.cx <= 0 || like.cy <= 0) return box;
  const s = Math.min(box.cx / like.cx, box.cy / like.cy);
  const cx = Math.round(like.cx * s);
  const cy = Math.round(like.cy * s);
  return {
    x: box.x + Math.round((box.cx - cx) / 2),
    y: box.y + Math.round((box.cy - cy) / 2),
    cx,
    cy,
  };
}

/** `b` moved fully inside the slide at its size, or null when it is bigger than the slide. */
function movedInside(b: Bounds, s: SlideSize): Bounds | null {
  if (b.cx > s.cx || b.cy > s.cy) return null;
  return {
    ...b,
    x: Math.min(Math.max(b.x, 0), s.cx - b.cx),
    y: Math.min(Math.max(b.y, 0), s.cy - b.cy),
  };
}

function planShape(
  deck: Deck,
  s: Shape,
  from: SlideSize,
  to: SlideSize,
  moveInside = false,
): SizeMove {
  const r = deck.resolveShape(s.id);
  const b = r.bounds.value ?? null;
  const move: SizeMove = {
    shapeId: s.id,
    slide: s.slideIndex,
    name: shapeLabel(s),
    how: 'kept',
    from: b,
    to: null,
    offSlide: false,
    crop: null,
  };
  if (!b) return move;
  const own = r.bounds.source === 'shape';
  const frame = s.kind === 'shape' || s.kind === 'connector';
  const scaled = resizedBounds(b, from, to, { scale: true, stretchable: false });
  if (s.placeholder && s.kind === 'shape') {
    move.how = own ? 'scale' : 'follow';
    move.to = scaled;
  } else if (s.placeholder && s.kind === 'picture') {
    move.how = 'fit';
    move.to = fitInside(scaled, b);
  } else {
    const nb = resizedBounds(b, from, to, {
      scale: false,
      stretchable: frame && r.rotation.value === 0,
    });
    move.how = nb.cx !== b.cx || nb.cy !== b.cy ? 'stretch' : 'shift';
    move.to = nb;
  }
  move.offSlide = inside(b, from) && !inside(move.to, to);
  // AI-approved: moved back fully inside the new slide at the same size
  const back =
    move.offSlide && moveInside && move.how !== 'follow' ? movedInside(move.to, to) : null;
  if (back) {
    move.to = back;
    move.offSlide = false;
    move.movedInside = true;
  }
  const fill = r.fill.value;
  const k = aspectChange(b, move.to);
  if (
    s.kind === 'shape' &&
    fill?.type === 'picture' &&
    fill.mode !== 'tile' &&
    Math.abs(k - 1) > 1e-6
  )
    move.crop = { rect: cropForAspect(fill.crop, k), own: deck.pictureInfo(s.id) !== null };
  return move;
}

/**
 * When re-centring would push a slide's free-standing shapes (not placeholders, not bars)
 * off the new slide, they are moved and scaled together instead: their common box is scaled
 * down (never up) just enough to fit, keeping proportions and the gaps between them, and placed
 * at the same relative position (a box at the top stays at the top). Their text is scaled with
 * them (`scale`), so nothing that was on the slide ends up off it.
 */
/** A full-width (or full-height) shape this thin, as a share of the slide, is a bar. */
const BAR_MAX = 0.03;
/** Content this near an edge (as a share of the slide) keeps its margin's share. */
const EDGE_NEAR = 0.1;
/** Content that must move keeps at least this share of the new slide free at every edge. */
const EDGE_ROOM = 0.04;
/** A box nearer than this share of the slide to an edge (and was not before) is crowding it. */
const EDGE_MIN = 0.02;
/** The margin content keeps at one side: its share when near the edge, else the minimum room. */
const margin = (m: number, f: number, t: number): number =>
  m / f < EDGE_NEAR ? (m / f) * t : EDGE_ROOM * t;

/**
 * A box that now sits closer to an edge than the minimum room (or closer than it was, as a
 * share of the slide, when it was nearer to begin with): a footer pushed against the bottom.
 */
function crowdsEdge(b: Bounds, nb: Bounds, from: SlideSize, to: SlideSize): boolean {
  const gaps = (x: Bounds, s: SlideSize): number[] => [
    x.x / s.cx,
    (s.cx - x.x - x.cx) / s.cx,
    x.y / s.cy,
    (s.cy - x.y - x.cy) / s.cy,
  ];
  const g0 = gaps(b, from);
  return gaps(nb, to).some((g, i) => g < Math.min(EDGE_MIN, g0[i]!) - 1e-3);
}

function keepOnSlide(
  moves: SizeMove[],
  from: SlideSize,
  to: SlideSize,
  hasText: (id: string) => boolean,
): void {
  const free = moves.filter(
    (m) =>
      (m.how === 'shift' || m.how === 'stretch') &&
      m.from &&
      m.to &&
      !m.movedInside &&
      // inside the old slide along at least one axis: a box whose autofit height ends past the
      // bottom is still held to the slide's width
      (insideX(m.from, from) || insideY(m.from, from)),
  );
  const troubled = (m: SizeMove): boolean => {
    const [a, b] = [m.from!, m.to!];
    return (
      (insideX(a, from) && !insideX(b, to)) ||
      (insideY(a, from) && !insideY(b, to)) ||
      (inside(a, from) && crowdsEdge(a, b, from, to))
    );
  };
  if (!free.some(troubled)) return;
  // a bar keeps its stretch along the axis it spans; it is placed like the rest on the other
  // a full-width box with text (a poster's title band) is content, not a bar: it keeps its
  // stretch but its thickness and text scale with the rest
  const spansX = (m: SizeMove) => m.how === 'stretch' && m.to!.cx !== m.from!.cx;
  const spansY = (m: SizeMove) => m.how === 'stretch' && m.to!.cy !== m.from!.cy;
  // only a thin bar (a rule, a stripe) keeps its thickness; a thick band scales like content
  const thin = (m: SizeMove) =>
    spansX(m) ? m.from!.cy <= BAR_MAX * from.cy : m.from!.cx <= BAR_MAX * from.cx;
  const isBar = (m: SizeMove) => (spansX(m) || spansY(m)) && !hasText(m.shapeId) && thin(m);
  const range = (list: SizeMove[], pos: 'x' | 'y', ext: 'cx' | 'cy'): [number, number] =>
    list.length
      ? [
          Math.min(...list.map((m) => m.from![pos])),
          Math.max(...list.map((m) => m.from![pos] + m.from![ext])),
        ]
      : [0, 0];
  // a box that sticks out of the old slide along an axis does not set that axis's range
  const [x0, x1] = range(
    free.filter((m) => !spansX(m) && insideX(m.from!, from)),
    'x',
    'cx',
  );
  const [y0, y1] = range(
    free.filter((m) => !spansY(m) && insideY(m.from!, from)),
    'y',
    'cy',
  );
  const w = x1 - x0;
  const h = y1 - y0;
  // content near an edge (a footer, a slide number, a title) keeps its margin's share of the
  // slide: filling the whole new height would leave a footer flush with the edge
  const kept = (lo: number, hi: number, f: number, t: number): number =>
    [lo, f - hi].reduce((n, m) => n + margin(m, f, t), 0);
  const k = Math.min(
    1,
    w > 0 ? (to.cx - kept(x0, x1, from.cx, to.cx)) / w : 1,
    h > 0 ? (to.cy - kept(y0, y1, from.cy, to.cy)) / h : 1,
  );
  // the common box keeps its relative place in the room left around it
  // (a margin near an edge keeps its share; the far side takes the rest)
  const place = (p: number, ext: number, f: number, t: number): number => {
    const room = t - ext * k;
    if (!(f - ext > 0)) return room / 2;
    const lo = p;
    const hi = f - p - ext;
    const near = (m: number) => m / f < EDGE_NEAR;
    const nLo = margin(lo, f, t);
    const nHi = margin(hi, f, t);
    const extra = room - nLo - nHi;
    if (extra < 0) return Math.min(Math.max((p * room) / (f - ext), 0), room);
    const [wLo, wHi] = near(lo) && near(hi) ? [lo, hi] : [near(lo) ? 0 : lo, near(hi) ? 0 : hi];
    const share = wLo + wHi > 0 ? wLo / (wLo + wHi) : 0.5;
    return Math.min(Math.max(nLo + extra * share, 0), room);
  };
  const nx = place(x0, w, from.cx, to.cx);
  const ny = place(y0, h, from.cy, to.cy);
  for (const m of free) {
    const b = m.from!;
    const bar = isBar(m);
    m.to = {
      x: spansX(m) ? m.to!.x : Math.round(nx + (b.x - x0) * k),
      y: spansY(m) ? m.to!.y : Math.round(ny + (b.y - y0) * k),
      cx: spansX(m) ? m.to!.cx : Math.round(b.cx * (bar ? 1 : k)),
      cy: spansY(m) ? m.to!.cy : Math.round(b.cy * (bar ? 1 : k)),
    };
    // a bar keeps its thickness (its text is not scaled), so it is kept inside the slide
    if (bar) {
      m.to.x = Math.min(Math.max(m.to.x, 0), Math.max(0, to.cx - m.to.cx));
      m.to.y = Math.min(Math.max(m.to.y, 0), Math.max(0, to.cy - m.to.cy));
    }
    m.offSlide = false;
    m.crop = null;
    if (bar) continue;
    m.how = 'shrink';
    m.scale = k;
  }
}

/**
 * A shape re-centred at its size (`shift`) that sits on a text box which stretches (a card on
 * body text) keeps its distance from that box's top: placed on its own it would land on other
 * lines of the text. Not when that would put it off the new slide.
 */
function stayOnHost(moves: SizeMove[], to: SlideSize, hasText: (id: string) => boolean): void {
  const meets = (a: Bounds, b: Bounds) =>
    Math.min(a.x + a.cx, b.x + b.cx) > Math.max(a.x, b.x) &&
    Math.min(a.y + a.cy, b.y + b.cy) > Math.max(a.y, b.y);
  for (const m of moves) {
    if (m.how !== 'shift' || !m.from || !m.to || m.movedInside || !hasText(m.shapeId)) continue;
    const host = moves
      .filter(
        (h) =>
          h !== m &&
          (h.how === 'scale' || h.how === 'stretch') &&
          h.from &&
          h.to &&
          h.from.cx * h.from.cy > m.from!.cx * m.from!.cy &&
          meets(h.from, m.from!) &&
          hasText(h.shapeId),
      )
      .sort((a, b) => b.from!.cx * b.from!.cy - a.from!.cx * a.from!.cy)[0];
    if (!host) continue;
    // down, at the same distance from its top (its lines stay where they were); across, it is
    // placed as before
    const x = m.to.x;
    const y = host.to!.y + (m.from.y - host.from!.y);
    if (x < 0 || y < 0 || x + m.to.cx > to.cx || y + m.to.cy > to.cy) continue;
    m.to = { ...m.to, x, y };
  }
}

/** Plans the new slide size: where every top-level shape of every slide goes. */
export function analyseSlideSize(
  deck: Deck,
  options: SlideSizeOptions,
  approved: ReadonlySet<string> = new Set(),
): SlideSizeAnalysis {
  if (!options || !(options.to in SLIDE_SIZES))
    throw new ToolError(ToolErrorCode.INVALID_OPTION, 'to must be "16:9" or "4:3"', {
      to: options?.to,
    });
  const from = deck.slideSize;
  // a deck already of that shape (e.g. the old 16:9 size 10 × 5.63 in) is left as it is:
  // rescaling it would make its text look smaller than the rest of the layout
  const unchanged = aspectOf(from) === options.to;
  const to = unchanged ? from : SLIDE_SIZES[options.to];
  const moves: SizeMove[] = [];
  const backgroundCrops = new Map<number, SrcRect>();
  const pictureBackgrounds: number[] = [];
  const k = aspectChange({ x: 0, y: 0, ...from }, { x: 0, y: 0, ...to });
  if (!unchanged)
    for (const slide of deck.slides) {
      const mine = slide.shapes.map((s) => planShape(deck, s, from, to, approved.has(s.id)));
      const hasText = (id: string) =>
        deck.getShape(id).paragraphs.some((p) => p.runs.some((r) => r.text.trim() !== ''));
      keepOnSlide(mine, from, to, hasText);
      stayOnHost(mine, to, hasText);
      for (const x of mine) moves.push(x);
      const bg = deck.resolveBackground(slide.index).value;
      if (bg?.type !== 'picture' || bg.mode === 'tile') continue;
      if (deck.backgroundSource(slide.index)?.kind === 'fill')
        backgroundCrops.set(slide.index, cropForAspect(bg.crop, k));
      else pictureBackgrounds.push(slide.index);
    }
  return { from, to, unchanged, moves, backgroundCrops, pictureBackgrounds };
}

/** Text scale steps tried for a box the new size makes smaller (see `textFactor`). */
const TEXT_STEP = 0.05;

/**
 * The factor a smaller box's text is scaled by (1: unchanged) so that it fits its new box as
 * well as before: no overflow where it fitted, no more lines than it had. Tried from 1 down in
 * 5% steps to the box's own factor (the smaller of its width and height change), which is
 * used when nothing fits better.
 */
function textFactor(deck: Deck, id: string, from: Bounds, to: Bounds): number {
  const lo = Math.min(to.cx / from.cx, to.cy / from.cy);
  if (!(lo < 0.995) || !deck.getShape(id).paragraphs.length) return 1;
  const before = estimateFit(deck, id);
  if (!before) return 1;
  const ok = (f: number): boolean => {
    const runs = new Map<string, RunOverride>();
    if (f < 1)
      for (const p of deck.getShape(id).paragraphs)
        for (const r of p.runs) {
          const size = deck.resolveRun(r.id).size.value;
          if (size) runs.set(r.id, { size: Math.max(1, Math.floor(size * f * 2) / 2) });
        }
    const e = estimateFit(deck, id, { bounds: to, runs });
    return !!e && (e.fits || !before.fits) && e.lines <= before.lines;
  };
  const floor = Math.max(0.1, lo);
  for (let f = 1; f > floor + 1e-6; f -= TEXT_STEP) if (ok(f)) return f;
  return floor;
}

/** The runs of a shape at `f` times their size (half points). */
function runsAt(deck: Deck, id: string, f: number): Map<string, RunOverride> {
  const runs = new Map<string, RunOverride>();
  if (f < 1)
    for (const p of deck.getShape(id).paragraphs)
      for (const r of p.runs) {
        const size = deck.resolveRun(r.id).size.value;
        if (size) runs.set(r.id, { size: Math.max(1, Math.floor(size * f * 2) / 2) });
      }
  return runs;
}

/** Text is never scaled below this share of its size to keep it on the slide. */
const SLIDE_FLOOR = 0.5;

/**
 * The text factor (at most `f0`) at which the text of a shape in its new box stays inside the
 * new slide, edge margin included: text that does not wrap (it runs past its box) or a box
 * crowding an edge. `f0` when it already does, or when no factor down to `SLIDE_FLOOR` helps.
 */
function slideFactor(
  deck: Deck,
  id: string,
  bounds: Bounds,
  f0: number,
  from: SlideSize,
  to: SlideSize,
): number {
  if (!deck.getShape(id).paragraphs.some((p) => p.runs.some((r) => r.text.trim()))) return f0;
  const before = estimateFit(deck, id)?.ink;
  if (!before) return f0;
  const [a, b] = [
    { w: from.cx / 12700, h: from.cy / 12700 },
    { w: to.cx / 12700, h: to.cy / 12700 },
  ];
  for (let f = f0; f >= SLIDE_FLOOR - 1e-6; f -= TEXT_STEP) {
    const e = estimateFit(deck, id, { bounds, runs: runsAt(deck, id, f) });
    if (!e || !leavesSlide(before, e.ink, a, b)) return f;
  }
  return f0;
}

export function planSlideSize(
  deck: Deck,
  analysis: SlideSizeAnalysis,
): {
  ops: Operation[];
  expectedBounds: Map<string, Partial<Bounds>>;
  expectedCrops: Map<string, SrcRect>;
  expectedSizes: Map<string, number>;
} {
  const ops: Operation[] = [];
  const last: Operation[] = [];
  const expectedBounds = new Map<string, Partial<Bounds>>();
  const expectedCrops = new Map<string, SrcRect>();
  const expectedSizes = new Map<string, number>();
  if (analysis.unchanged) return { ops, expectedBounds, expectedCrops, expectedSizes };
  ops.push({ op: 'setSlideSize', cx: analysis.to.cx, cy: analysis.to.cy });
  for (const m of analysis.moves) {
    if (m.how === 'kept' || !m.to || !m.from) continue;
    expectedBounds.set(m.shapeId, { ...m.to });
    const shape = deck.getShape(m.shapeId);
    // children of a group move (and scale) with it
    const k = m.scale ?? 1;
    const map = (cb: Bounds): Bounds => ({
      x: Math.round(m.to!.x + (cb.x - m.from!.x) * k),
      y: Math.round(m.to!.y + (cb.y - m.from!.y) * k),
      cx: Math.round(cb.cx * k),
      cy: Math.round(cb.cy * k),
    });
    for (const c of flatShapes(shape.children)) {
      const cb = deck.resolveShape(c.id).bounds.value;
      if (cb) expectedBounds.set(c.id, k === 1 ? { x: map(cb).x, y: map(cb).y } : map(cb));
    }
    // a box made smaller by the new size (a bar or placeholder narrowed, a slide number box
    // flattened) keeps its text as it was: the text shrinks as little as needed, at most by
    // the box's own factor, so it fits (and keeps its lines) as well as before
    const kf =
      k < 0.995
        ? 1
        : slideFactor(
            deck,
            shape.id,
            m.to,
            textFactor(deck, shape.id, m.from, m.to),
            analysis.from,
            analysis.to,
          );
    if (kf < 0.995)
      for (const p of shape.paragraphs)
        for (const r of p.runs) {
          const size = deck.resolveRun(r.id).size.value;
          if (!size) continue;
          const nsz = Math.max(1, Math.floor(size * kf * 2) / 2);
          ops.push({ op: 'setFontSize', target: { kind: 'run', id: r.id }, size: nsz });
          expectedSizes.set(r.id, nsz);
        }
    // text scales with a shrunk shape (half points)
    if (k < 0.995)
      for (const t of [shape, ...flatShapes(shape.children)]) {
        // the insets do not shrink, so the text shrinks a little more to keep its line breaks
        const tb = t.paragraphs.length ? deck.textBodyProps(t.id) : null;
        const tbox = deck.resolveShape(t.id).bounds.value;
        const room = (ext: number, pad: number): number =>
          ext - pad > 0 ? (k * ext - pad) / (ext - pad) : k;
        const kt = Math.max(
          0.1,
          Math.min(
            k,
            tb && tbox ? room(tbox.cx, tb.insets.l + tb.insets.r) : k,
            tb && tbox ? room(tbox.cy, tb.insets.t + tb.insets.b) : k,
          ),
        );
        const tb2 = deck.resolveShape(t.id).bounds.value;
        const kk = tb2 ? slideFactor(deck, t.id, map(tb2), kt, analysis.from, analysis.to) : kt;
        for (const p of t.paragraphs)
          for (const r of p.runs) {
            const size = deck.resolveRun(r.id).size.value;
            if (!size) continue;
            const nsz = Math.max(1, Math.floor(size * kk * 2) / 2);
            ops.push({ op: 'setFontSize', target: { kind: 'run', id: r.id }, size: nsz });
            expectedSizes.set(r.id, nsz);
          }
      }
    if (m.crop) expectedCrops.set(m.shapeId, m.crop.rect);
    // an inherited picture fill is cropped on its layout by setSlideSize
    if (m.how === 'follow' && !m.crop?.own) continue;
    const op: Operation =
      m.how === 'fit'
        ? { op: 'setPictureFit', id: m.shapeId, bounds: { ...m.to } }
        : m.crop?.own
          ? { op: 'setPictureFit', id: m.shapeId, bounds: { ...m.to }, srcRect: m.crop.rect }
          : { op: 'setShapeBounds', id: m.shapeId, ...m.to };
    // connectors last, so that shapes they follow do not move them again
    (shape.kind === 'connector' ? last : ops).push(op);
  }
  return { ops: [...ops, ...last], expectedBounds, expectedCrops, expectedSizes };
}

const HOW: Record<string, string> = {
  stretch: 'stretched',
  scale: 'stretched with the layout',
  follow: 'stretched with the layout',
  fit: 'fitted at its proportions',
  shift: 're-centred',
  shrink: 'moved and scaled with the slide content so they stay on the slide',
};

/**
 * 4:3 → 16:9 (and back): changes the slide size; layouts and masters are fitted to it, slide
 * placeholders take the new layout positions, full-width bars stretch, everything else keeps
 * its size and is re-centred. Pictures are never distorted: picture fills and background
 * pictures that change shape are trimmed evenly at the edges (theme background pictures, which
 * cannot be, are listed for review, as are shapes that would fall off the slide). A deck that
 * already has the target shape (any size) is left unchanged. Never mutates `input`.
 */
export function convertSlideSize(
  input: Uint8Array,
  options: SlideSizeOptions & WithProvider,
): Promise<FixResult>;
export function convertSlideSize(
  input: Uint8Array,
  options: SlideSizeOptions & MaybeProvider,
): FixResult | Promise<FixResult>;
export function convertSlideSize(
  input: Uint8Array,
  options: SlideSizeOptions & NoProvider,
): FixResult;
export function convertSlideSize(
  input: Uint8Array,
  options: SlideSizeOptions,
): FixResult | Promise<FixResult> {
  if (!options?.provider) return slideSizeCore(input, options);
  const deck = loadDeck(openPackage(input));
  const a = analyseSlideSize(deck, options);
  const candidates: JudgeCandidate[] = [];
  for (const m of a.moves) {
    if (!m.offSlide || m.how === 'follow' || !m.to) continue;
    const back = movedInside(m.to, a.to);
    if (!back) continue;
    candidates.push({
      id: m.shapeId,
      kind: 'resizeOffSlide',
      slide: m.slide,
      text: m.name,
      facts: {
        name: m.name,
        kind: deck.getShape(m.shapeId).kind,
        widthIn: m.to.cx / 914400,
        heightIn: m.to.cy / 914400,
        xIn: m.to.x / 914400,
        yIn: m.to.y / 914400,
        newX: back.x / 914400,
        newY: back.y / 914400,
        slideWidthIn: a.to.cx / 914400,
      },
      ids: [m.shapeId],
      match: (item: FixItem, group: 'fixed' | 'unsure' | 'kept') =>
        group === 'unsure'
          ? item.id === m.shapeId && item.reason === 'offSlide'
          : item.id === m.shapeId && item.reason === 'movedInside',
    });
  }
  return runJudged(options as SlideSizeOptions & WithProvider, candidates, (approved) =>
    slideSizeCore(input, options, new Set(approved.keys())),
  );
}

function slideSizeCore(
  input: Uint8Array,
  options: SlideSizeOptions,
  approved: ReadonlySet<string> = new Set(),
): FixResult {
  const deck = loadDeck(openPackage(input));
  const analysis = analyseSlideSize(deck, options, approved);
  const plan = planSlideSize(deck, analysis);
  const edit = beginEdit(deck);
  if (plan.ops.length) edit.apply(plan.ops);
  const report = emptyReport();
  const size = (s: SlideSize) => `${inches(s.cx).replace(' in', '')} × ${inches(s.cy)}`;
  if (analysis.unchanged)
    report.notes.push(
      `The slides are already ${options.to} (${size(analysis.from)}); nothing changed.`,
    );
  else {
    report.fixed.push({
      id: 'deck',
      slide: 0,
      text: `${size(analysis.from)} → ${size(analysis.to)}`,
      reason: 'slideSize',
      detail: `Slide size changed to ${options.to}; layouts and masters fitted to it`,
    });
    for (const slide of deck.slides) {
      const mine = analysis.moves.filter((m) => m.slide === slide.index && m.how !== 'kept');
      if (!mine.length) continue;
      const counts = new Map<string, number>();
      for (const m of mine) counts.set(HOW[m.how]!, (counts.get(HOW[m.how]!) ?? 0) + 1);
      report.fixed.push({
        id: `slide:${slide.index}`,
        slide: slide.index,
        text: `Slide ${slide.index}`,
        reason: 'slideFitted',
        detail: [...counts]
          .map(([how, n]) => `${n} ${n === 1 ? 'shape' : 'shapes'} ${how}`)
          .join(', '),
      });
    }
  }
  for (const m of analysis.moves) {
    const base = { id: m.shapeId, slide: m.slide, text: m.name };
    if (m.how === 'kept')
      report.kept.push({
        ...base,
        reason: 'unknownPosition',
        detail: 'Its position is not known, so it was left where it is',
      });
    if (m.movedInside)
      report.fixed.push({
        ...base,
        reason: 'movedInside',
        detail:
          'The new slide size pushed it partly off the slide; moved back inside at the same size',
      });
    if (m.offSlide)
      report.unsure.push({
        ...base,
        reason: 'offSlide',
        detail: 'Now partly outside the slide; move or resize it by hand',
        signals: { x: m.to!.x, y: m.to!.y, cx: m.to!.cx, cy: m.to!.cy },
      });
  }
  const cropped = analysis.moves.filter((m) => m.crop).length;
  if (cropped)
    report.notes.push(
      `${cropped} ${cropped === 1 ? 'shape filled with a picture was' : 'shapes filled with pictures were'} resized; ${cropped === 1 ? 'its picture was' : 'their pictures were'} trimmed evenly at the edges so ${cropped === 1 ? 'it is' : 'they are'} not stretched.`,
    );
  if (analysis.backgroundCrops.size)
    report.notes.push(
      'Background pictures were trimmed evenly at the edges to fit the new slide shape, so they are not stretched.',
    );
  for (const n of analysis.pictureBackgrounds)
    report.unsure.push({
      id: `slide:${n}`,
      slide: n,
      text: `Slide ${n}`,
      reason: 'backgroundStretched',
      detail:
        'The background picture comes from the theme and stretches to the new slide shape; check it still looks right',
    });
  const parts = [...deck.slides.map((s) => s.partName), ...deck.layoutParts, ...deck.masterParts];
  const listed = partSet(parts);
  const done = finish(
    input,
    edit,
    {
      // the slide size lives in the main part (presentation.xml)
      allowedParts: (p) => listed(p) || /\/presentation\.xml$/i.test(p),
      expectedBounds: plan.expectedBounds,
      expectedCrops: plan.expectedCrops,
      expectedSizes: plan.expectedSizes,
      expectedBackgroundCrops: analysis.backgroundCrops,
      ...(analysis.unchanged ? {} : { expectedSlideSize: analysis.to }),
    },
    'convertSlideSize',
  );
  return { ...done, report };
}
