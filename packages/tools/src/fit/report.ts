import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck, Shape } from '@slidecraft/pptx-core';
import { clip, EMU_PER_PT, flatShapes } from '../fixers/common.js';
import { estimateFit } from './estimate.js';
import type { FitArea, FitEstimate } from './estimate.js';

/** Fit facts of one text shape. */
export interface ShapeFit {
  id: string;
  slide: number;
  text: string;
  fits: boolean;
  /** Height the text needs beyond the space it has (pt; 0 or less when it fits). */
  overflowPt: number;
  lines: number;
  maxParagraphLines: number;
  area: FitArea;
  /** Where its paragraphs' text is drawn. */
  rects: FitArea[];
  /** Characters (not spaces) of each paragraph, matching `rects` (absent for obstacles). */
  chars?: number[];
  /** The shape's box (slide points). */
  box?: FitArea | undefined;
  /** Lines of each paragraph, matching `rects`. */
  paragraphLines?: number[];
  /** Where the text may be drawn on the slide, however a renderer places it (`FitEstimate.ink`). */
  ink?: FitArea;
}

/** Fit facts of a deck: every text shape, and the pairs of text shapes whose text overlaps. */
export interface FitSnapshot {
  shapes: Map<string, ShapeFit>;
  /** `a|b` (a < b) for text areas that overlap → the overlapping area (pt²). */
  overlaps: Map<string, number>;
  /**
   * `a>b` → about how many characters of each of `a`'s paragraphs lie under `b`'s box (a
   * paragraph's characters spread evenly over its lines), for overlapping pairs. Smaller text can
   * put more words under a box that already covered some without the covered area growing.
   */
  covered?: Map<string, number[]>;
  /**
   * Text shapes the estimate cannot judge (rotated, vertical text, in a rotated group): their
   * box, so that text moving onto them still counts as an overlap.
   */
  obstacles?: Map<string, ShapeFit>;
  /** The slide size (pt). */
  slide?: { w: number; h: number };
}

/** Why a shape counts as worse than in the original. */
export type FitRegressionKind = 'overflow' | 'moreLines' | 'overlap' | 'offSlide';

export interface FitRegression {
  shapeId: string;
  slide: number;
  text: string;
  kind: FitRegressionKind;
  /** The other shape of a new overlap. */
  other?: string;
}

/** Overlaps smaller than this in either direction (pt) do not count. */
const OVERLAP_MIN = 1;
/** Overflow growth below this (pt) does not count. */
const OVERFLOW_SLACK = 0.5;

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Overlapping area of two text areas (pt²), 0 when they do not meet. */
const meet = (a: FitArea, b: FitArea): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > OVERLAP_MIN && h > OVERLAP_MIN ? w * h : 0;
};
/** Overlapping area of two shapes' text, paragraph by paragraph (pt²). */
const meets = (a: ShapeFit, b: ShapeFit): number => {
  let n = 0;
  for (const x of a.rects) for (const y of b.rects) n += meet(x, y);
  return n;
};
/** An overlap that already existed counts again when it grows by this share and area (pt²). */
const OVERLAP_GROWTH = 0.2;
const OVERLAP_GROWTH_MIN = 50;
/** ... or when a paragraph's characters under the other box grow at all (half a character). */
const COVER_GROWTH = 0;
const COVER_GROWTH_MIN = 0.5;

/** Characters of `a`'s text under `b`'s whole text area (a card covers its box, not only its words). */
const under = (a: ShapeFit, b: ShapeFit): number[] =>
  a.rects.map((r, i) => {
    // wrapped lines run across the whole text area, whatever the widest line measures
    const wide = a.box ?? a.area;
    const x = (a.paragraphLines?.[i] ?? 1) > 1 ? { ...r, x: wide.x, w: wide.w } : r;
    const area = x.w * x.h;
    return area > 0 ? (a.chars?.[i] ?? 0) * Math.min(1, meet(x, b.box ?? b.area) / area) : 0;
  });

export interface FitRegressionOptions {
  /**
   * The text itself changes (a translation): text under another box is judged by the
   * characters under it, not by any change of its lines.
   */
  textChanges?: boolean;
}

/** A paragraph of `a` → `b` has more characters under `b`'s box than before. */
const more = (before: FitSnapshot, after: FitSnapshot, k: string): boolean => {
  const c0 = before.covered?.get(k) ?? [];
  return (after.covered?.get(k) ?? []).some((c1, i) => {
    const was = c0[i] ?? 0;
    return c1 > was * (1 + COVER_GROWTH) && c1 - was > COVER_GROWTH_MIN;
  });
};

/** Moved, resized or drawn differently (by more than half a point). */
const MOVE_TOLERANCE = 0.5;
const sameArea = (a: FitArea | undefined, b: FitArea | undefined): boolean =>
  !a || !b
    ? a === b
    : Math.abs(a.x - b.x) <= MOVE_TOLERANCE &&
      Math.abs(a.y - b.y) <= MOVE_TOLERANCE &&
      Math.abs(a.w - b.w) <= MOVE_TOLERANCE &&
      Math.abs(a.h - b.h) <= MOVE_TOLERANCE;
/** `a` in the frame of `o`'s box (its box's place, and its text, relative to `o`). */
const frame = (a: ShapeFit, o: ShapeFit): FitArea[] => {
  const ox = o.box?.x ?? o.area.x;
  const oy = o.box?.y ?? o.area.y;
  const at = (r: FitArea): FitArea => ({ ...r, x: r.x - ox, y: r.y - oy });
  return [at({ ...(a.box ?? a.area), w: 0, h: 0 }), ...a.rects.map(at)];
};
const ORIGIN: ShapeFit = {
  id: '',
  slide: 0,
  text: '',
  fits: true,
  overflowPt: 0,
  lines: 0,
  maxParagraphLines: 0,
  area: { x: 0, y: 0, w: 0, h: 0 },
  rects: [],
  box: { x: 0, y: 0, w: 0, h: 0 },
};

/**
 * `a`'s box or text moved relative to `o`'s box (by more than half a point): a nudge, a new
 * size or font, a rewrap. Moving or growing both together (a new slide size) is not a change.
 */
const changed = (a1: ShapeFit, o1: ShapeFit, a0: ShapeFit, o0: ShapeFit): boolean => {
  const [x, y] = [frame(a1, o1), frame(a0, o0)];
  return x.length !== y.length || x.some((r, i) => !sameArea(r, y[i]));
};

function shapeFit(deck: Deck, e: FitEstimate, slide: number): ShapeFit {
  const s = deck.getShape(e.shapeId);
  return {
    id: e.shapeId,
    slide,
    text: clip(s.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join(' ')),
    fits: e.fits,
    overflowPt: e.needPt - e.availablePt,
    lines: e.lines,
    maxParagraphLines: Math.max(...e.paragraphLines),
    area: e.area,
    rects: e.rects,
    box: boxOf(deck, s),
    paragraphLines: e.paragraphLines,
    ink: e.ink,
    chars: s.paragraphs.map(
      (p) =>
        p.runs
          .map((r) => r.text)
          .join('')
          .replace(/\s/g, '').length,
    ),
  };
}

/** A text shape the estimate cannot judge, as its box (null without text or position). */
function boxOf(deck: Deck, s: Shape): FitArea | undefined {
  const b = deck.resolveShape(s.id).bounds.value;
  return b
    ? { x: b.x / EMU_PER_PT, y: b.y / EMU_PER_PT, w: b.cx / EMU_PER_PT, h: b.cy / EMU_PER_PT }
    : undefined;
}

function obstacleOf(deck: Deck, s: Shape, slide: number): ShapeFit | null {
  if (!s.paragraphs.some((p) => p.runs.some((r) => r.kind !== 'break' && r.text.trim())))
    return null;
  const b = deck.resolveShape(s.id).bounds.value;
  if (!b) return null;
  const area = {
    x: b.x / EMU_PER_PT,
    y: b.y / EMU_PER_PT,
    w: b.cx / EMU_PER_PT,
    h: b.cy / EMU_PER_PT,
  };
  return {
    id: s.id,
    slide,
    text: clip(s.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join(' ')),
    fits: true,
    overflowPt: 0,
    lines: 0,
    maxParagraphLines: 0,
    area,
    rects: [area],
    box: area,
  };
}

/** Fit facts of every text shape on the slides (hidden shapes left out). */
export function fitSnapshot(deck: Deck): FitSnapshot {
  const shapes = new Map<string, ShapeFit>();
  const overlaps = new Map<string, number>();
  const covered = new Map<string, number[]>();
  const obstacles = new Map<string, ShapeFit>();
  for (const slide of deck.slides) {
    const here: ShapeFit[] = [];
    for (const s of flatShapes(slide.shapes)) {
      if (s.hidden || s.kind !== 'shape') continue;
      const e = estimateFit(deck, s.id);
      if (!e) {
        const o = obstacleOf(deck, s, slide.index);
        if (o) {
          obstacles.set(s.id, o);
          here.push(o);
        }
        continue;
      }
      const f = shapeFit(deck, e, slide.index);
      shapes.set(s.id, f);
      here.push(f);
    }
    for (let i = 0; i < here.length; i++)
      for (let j = i + 1; j < here.length; j++) {
        if (obstacles.has(here[i]!.id) && obstacles.has(here[j]!.id)) continue;
        const area = meets(here[i]!, here[j]!);
        if (area <= 0) continue;
        const key = pairKey(here[i]!.id, here[j]!.id);
        overlaps.set(key, area);
        const [a, b] = [here[i]!, here[j]!];
        covered.set(`${a.id}>${b.id}`, under(a, b));
        covered.set(`${b.id}>${a.id}`, under(b, a));
      }
  }
  return {
    shapes,
    overlaps,
    covered,
    obstacles,
    slide: { w: deck.slideSize.cx / EMU_PER_PT, h: deck.slideSize.cy / EMU_PER_PT },
  };
}

/** Text keeps at least this share of the slide's width or height free at each edge... */
export const EDGE_MARGIN = 0.02;
/** ... unless it was closer before; it only counts as worse beyond this (pt). */
const EDGE_SLACK = 0.5;

/**
 * Text drawn at `after` (on a slide of `slideAfter`) is closer to an edge of the slide than it
 * may be: at each edge the text keeps the edge margin (`EDGE_MARGIN` of the slide's width or
 * height), or, when it was closer than that at `before`, at least the distance it had (text
 * already past an edge may not go further). Distances are compared as shares of the slide, so a
 * new slide size that scales the content is no change.
 */
export function leavesSlide(
  before: FitArea,
  after: FitArea,
  slideBefore: { w: number; h: number },
  slideAfter: { w: number; h: number } = slideBefore,
): boolean {
  const gaps = (a: FitArea, s: { w: number; h: number }) => [
    a.x / s.w,
    (s.w - a.x - a.w) / s.w,
    a.y / s.h,
    (s.h - a.y - a.h) / s.h,
  ];
  const [g0, g1] = [gaps(before, slideBefore), gaps(after, slideAfter)];
  return g1.some((g, i) => {
    const dim = i < 2 ? slideAfter.w : slideAfter.h;
    return g < Math.min(EDGE_MARGIN, g0[i]!) - EDGE_SLACK / dim;
  });
}

/** `fitSnapshot` of deck bytes. */
export const fitSnapshotOf = (bytes: Uint8Array): FitSnapshot =>
  fitSnapshot(loadDeck(openPackage(bytes)));

/**
 * Shapes that are worse in `after` than in `before`: text that no longer fits (or overflows
 * more), one-line text that now wraps, and text that newly overlaps other text or overlaps it
 * clearly more than before (a shape new in `after` counts when its text overlaps any other
 * text). Shapes deleted or merged away are not compared.
 */
export function fitRegressions(
  before: FitSnapshot,
  after: FitSnapshot,
  options: FitRegressionOptions = {},
): FitRegression[] {
  const out: FitRegression[] = [];
  for (const [id, a] of after.shapes) {
    const b = before.shapes.get(id);
    if (!b) continue;
    const base = { shapeId: id, slide: a.slide, text: a.text };
    if (!a.fits && (b.fits || a.overflowPt > b.overflowPt + OVERFLOW_SLACK))
      out.push({ ...base, kind: 'overflow' });
    else if (b.lines === 1 && a.maxParagraphLines > 1) out.push({ ...base, kind: 'moreLines' });
    if (
      a.ink &&
      b.ink &&
      after.slide &&
      before.slide &&
      leavesSlide(b.ink, a.ink, before.slide, after.slide)
    )
      out.push({ ...base, kind: 'offSlide' });
  }
  for (const [key, area] of after.overlaps) {
    const was = before.overlaps.get(key);
    const [x, y] = key.split('|') as [string, string];
    // a new shape (e.g. an added slide number) on top of text counts against the new shape
    const had = (id: string) => before.shapes.has(id) || (before.obstacles?.has(id) ?? false);
    const both = had(x) && had(y);
    // text already under another shape: the estimate cannot vouch that a change puts no more
    // words under it (real fonts wrap differently), so any change to either shape counts
    // (only where the boxes themselves overlap: a card on text, not text spilling out of its box)
    const fit = (s: FitSnapshot, id: string) => s.shapes.get(id) ?? s.obstacles?.get(id);
    const [bx, by] = [fit(before, x), fit(before, y)];
    const covers = !!bx?.box && !!by?.box && meet(bx.box, by.box) > 0;
    const moved = (id: string): boolean => {
      const o = id === x ? y : x;
      const [a1, o1, a0, o0] = [fit(after, id), fit(after, o), fit(before, id), fit(before, o)];
      if (options.textChanges) return false;
      if (!covers || !a1 || !o1 || !a0 || !o0 || !changed(a1, o1, a0, o0)) return false;
      // blamed only when it changed itself (a card left where it was is not to blame)
      return changed(a1, ORIGIN, a0, ORIGIN);
    };
    const blame =
      was === undefined
        ? [x, y]
        : [x, y].filter(
            (id) =>
              moved(id) ||
              (area > was * (1 + OVERLAP_GROWTH) && area - was > OVERLAP_GROWTH_MIN) ||
              more(before, after, `${id}>${id === x ? y : x}`),
          );
    for (const id of blame) {
      const other = id === x ? y : x;
      if (!both && had(id)) continue;
      // text the estimate cannot judge is not blamed (unless it is new)
      const a = after.shapes.get(id) ?? (both ? undefined : after.obstacles?.get(id));
      if (!a) continue;
      out.push({ shapeId: id, slide: a.slide, text: a.text, kind: 'overlap', other });
    }
  }
  return out;
}

export const FIT_REASON: Record<FitRegressionKind, string> = {
  overflow: 'wouldNotFit',
  moreLines: 'wouldWrap',
  overlap: 'wouldOverlap',
  offSlide: 'wouldLeaveSlide',
};

export const FIT_DETAIL: Record<FitRegressionKind, string> = {
  overflow: 'Left as it was: the change would make its text no longer fit the box',
  moreLines: 'Left as it was: the change would make this one-line text wrap onto another line',
  overlap: 'Left as it was: the change would make its text overlap other text on the slide',
  offSlide: 'Left as it was: the change would push its text past the edge of the slide',
};
