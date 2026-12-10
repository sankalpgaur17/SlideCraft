import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck } from '@slidecraft/pptx-core';
import { clip, flatShapes } from '../fixers/common.js';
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
}

/** Fit facts of a deck: every text shape, and the pairs of text shapes whose text overlaps. */
export interface FitSnapshot {
  shapes: Map<string, ShapeFit>;
  /** `a|b` (a < b) for text areas that overlap → the overlapping area (pt²). */
  overlaps: Map<string, number>;
}

/** Why a shape counts as worse than in the original. */
export type FitRegressionKind = 'overflow' | 'moreLines' | 'overlap';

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
const meets = (a: FitArea, b: FitArea): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > OVERLAP_MIN && h > OVERLAP_MIN ? w * h : 0;
};
/** An overlap that already existed counts again when it grows by this share and area (pt²). */
const OVERLAP_GROWTH = 0.2;
const OVERLAP_GROWTH_MIN = 50;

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
  };
}

/** Fit facts of every text shape on the slides (hidden shapes left out). */
export function fitSnapshot(deck: Deck): FitSnapshot {
  const shapes = new Map<string, ShapeFit>();
  const overlaps = new Map<string, number>();
  for (const slide of deck.slides) {
    const here: ShapeFit[] = [];
    for (const s of flatShapes(slide.shapes)) {
      if (s.hidden) continue;
      const e = estimateFit(deck, s.id);
      if (!e) continue;
      const f = shapeFit(deck, e, slide.index);
      shapes.set(s.id, f);
      here.push(f);
    }
    for (let i = 0; i < here.length; i++)
      for (let j = i + 1; j < here.length; j++) {
        const area = meets(here[i]!.area, here[j]!.area);
        if (area > 0) overlaps.set(pairKey(here[i]!.id, here[j]!.id), area);
      }
  }
  return { shapes, overlaps };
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
export function fitRegressions(before: FitSnapshot, after: FitSnapshot): FitRegression[] {
  const out: FitRegression[] = [];
  for (const [id, a] of after.shapes) {
    const b = before.shapes.get(id);
    if (!b) continue;
    const base = { shapeId: id, slide: a.slide, text: a.text };
    if (!a.fits && (b.fits || a.overflowPt > b.overflowPt + OVERFLOW_SLACK))
      out.push({ ...base, kind: 'overflow' });
    else if (b.lines === 1 && a.maxParagraphLines > 1) out.push({ ...base, kind: 'moreLines' });
  }
  for (const [key, area] of after.overlaps) {
    const was = before.overlaps.get(key);
    if (
      was !== undefined &&
      !(area > was * (1 + OVERLAP_GROWTH) && area - was > OVERLAP_GROWTH_MIN)
    )
      continue;
    const [x, y] = key.split('|') as [string, string];
    // a new shape (e.g. an added slide number) on top of text counts against the new shape
    const both = before.shapes.has(x) && before.shapes.has(y);
    for (const [id, other] of [
      [x, y],
      [y, x],
    ] as const) {
      if (!both && before.shapes.has(id)) continue;
      const a = after.shapes.get(id)!;
      out.push({ shapeId: id, slide: a.slide, text: a.text, kind: 'overlap', other });
    }
  }
  return out;
}

export const FIT_REASON: Record<FitRegressionKind, string> = {
  overflow: 'wouldNotFit',
  moreLines: 'wouldWrap',
  overlap: 'wouldOverlap',
};

export const FIT_DETAIL: Record<FitRegressionKind, string> = {
  overflow: 'Left as it was: the change would make its text no longer fit the box',
  moreLines: 'Left as it was: the change would make this one-line text wrap onto another line',
  overlap: 'Left as it was: the change would make its text overlap other text on the slide',
};
