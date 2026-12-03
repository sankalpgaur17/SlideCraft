import { beginEdit, loadDeck, openPackage, resizedBounds } from '@slidecraft/pptx-core';
import type { Bounds, Deck, Operation, Shape, SlideSize } from '@slidecraft/pptx-core';
import { ToolError, ToolErrorCode } from '../errors.js';
import { emptyReport, finish, flatShapes, inches, partSet, shapeLabel } from './common.js';
import type { FixResult } from './common.js';

export type SlideAspect = '16:9' | '4:3';

/** PowerPoint's default sizes: widescreen 13.33 × 7.5 in and standard 10 × 7.5 in. */
export const SLIDE_SIZES: Record<SlideAspect, SlideSize> = {
  '16:9': { cx: 12192000, cy: 6858000 },
  '4:3': { cx: 9144000, cy: 6858000 },
};

export interface SlideSizeOptions {
  /** Target shape of the slides. */
  to: SlideAspect;
}

/**
 * One top-level slide shape: `stretch` (a full-width/-height bar), `scale` (a placeholder with
 * its own position, stretched like its layout), `follow` (a placeholder inheriting its layout's
 * new position: nothing written), `fit` (a picture placeholder fitted inside its stretched box at
 * its own proportions), `shift` (re-centred at its size); `kept`: position unknown.
 */
export interface SizeMove {
  shapeId: string;
  slide: number;
  name: string;
  how: 'stretch' | 'scale' | 'follow' | 'fit' | 'shift' | 'kept';
  from: Bounds | null;
  to: Bounds | null;
  /** Inside the old slide but (partly) outside the new one. */
  offSlide: boolean;
}

export interface SlideSizeAnalysis {
  from: SlideSize;
  to: SlideSize;
  /** The deck already has the target size: nothing to do. */
  unchanged: boolean;
  moves: SizeMove[];
  /** Slides whose background is a picture (it stretches to the new shape). */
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
const inside = (b: Bounds, s: SlideSize): boolean =>
  b.x >= -TOL && b.y >= -TOL && b.x + b.cx <= s.cx + TOL && b.y + b.cy <= s.cy + TOL;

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

function planShape(deck: Deck, s: Shape, from: SlideSize, to: SlideSize): SizeMove {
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
  return move;
}

/** Plans the new slide size: where every top-level shape of every slide goes. */
export function analyseSlideSize(deck: Deck, options: SlideSizeOptions): SlideSizeAnalysis {
  if (!options || !(options.to in SLIDE_SIZES))
    throw new ToolError(ToolErrorCode.INVALID_OPTION, 'to must be "16:9" or "4:3"', {
      to: options?.to,
    });
  const from = deck.slideSize;
  const to = SLIDE_SIZES[options.to];
  const unchanged = from.cx === to.cx && from.cy === to.cy;
  const moves: SizeMove[] = [];
  const pictureBackgrounds: number[] = [];
  if (!unchanged)
    for (const slide of deck.slides) {
      for (const s of slide.shapes) moves.push(planShape(deck, s, from, to));
      if (deck.resolveBackground(slide.index).value?.type === 'picture')
        pictureBackgrounds.push(slide.index);
    }
  return { from, to, unchanged, moves, pictureBackgrounds };
}

export function planSlideSize(
  deck: Deck,
  analysis: SlideSizeAnalysis,
): { ops: Operation[]; expectedBounds: Map<string, Partial<Bounds>> } {
  const ops: Operation[] = [];
  const last: Operation[] = [];
  const expectedBounds = new Map<string, Partial<Bounds>>();
  if (analysis.unchanged) return { ops, expectedBounds };
  ops.push({ op: 'setSlideSize', cx: analysis.to.cx, cy: analysis.to.cy });
  for (const m of analysis.moves) {
    if (m.how === 'kept' || !m.to || !m.from) continue;
    expectedBounds.set(m.shapeId, { ...m.to });
    const shape = deck.getShape(m.shapeId);
    // children of a group move with it (groups are only ever shifted)
    const dx = m.to.x - m.from.x;
    const dy = m.to.y - m.from.y;
    for (const c of flatShapes(shape.children)) {
      const cb = deck.resolveShape(c.id).bounds.value;
      if (cb) expectedBounds.set(c.id, { x: cb.x + dx, y: cb.y + dy });
    }
    if (m.how === 'follow') continue;
    const op: Operation =
      m.how === 'fit'
        ? { op: 'setPictureFit', id: m.shapeId, bounds: { ...m.to } }
        : { op: 'setShapeBounds', id: m.shapeId, ...m.to };
    // connectors last, so that shapes they follow do not move them again
    (shape.kind === 'connector' ? last : ops).push(op);
  }
  return { ops: [...ops, ...last], expectedBounds };
}

const HOW: Record<string, string> = {
  stretch: 'stretched',
  scale: 'stretched with the layout',
  follow: 'stretched with the layout',
  fit: 'fitted at its proportions',
  shift: 're-centred',
};

/**
 * 4:3 → 16:9 (and back): changes the slide size; layouts and masters are fitted to it, slide
 * placeholders take the new layout positions, full-width bars stretch, everything else keeps
 * its size and is re-centred. Pictures are never distorted; shapes that would fall off the
 * slide and stretched background pictures are listed for review. Never mutates `input`.
 */
export function convertSlideSize(input: Uint8Array, options: SlideSizeOptions): FixResult {
  const deck = loadDeck(openPackage(input));
  const analysis = analyseSlideSize(deck, options);
  const plan = planSlideSize(deck, analysis);
  const edit = beginEdit(deck);
  if (plan.ops.length) edit.apply(plan.ops);
  const report = emptyReport();
  const size = (s: SlideSize) => `${inches(s.cx).replace(' in', '')} × ${inches(s.cy)}`;
  if (analysis.unchanged)
    report.notes.push(
      `The slides are already ${options.to} (${size(analysis.to)}); nothing changed.`,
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
    if (m.offSlide)
      report.unsure.push({
        ...base,
        reason: 'offSlide',
        detail: 'Now partly outside the slide; move or resize it by hand',
        signals: { x: m.to!.x, y: m.to!.y, cx: m.to!.cx, cy: m.to!.cy },
      });
  }
  for (const n of analysis.pictureBackgrounds)
    report.unsure.push({
      id: `slide:${n}`,
      slide: n,
      text: `Slide ${n}`,
      reason: 'backgroundStretched',
      detail: 'The background picture stretches to the new slide shape; check it still looks right',
    });
  const parts = [...deck.slides.map((s) => s.partName), ...deck.layoutParts, ...deck.masterParts];
  const listed = partSet(parts);
  const done = finish(input, edit, {
    // the slide size lives in the main part (presentation.xml)
    allowedParts: (p) => listed(p) || /\/presentation\.xml$/i.test(p),
    expectedBounds: plan.expectedBounds,
    ...(analysis.unchanged ? {} : { expectedSlideSize: analysis.to }),
  });
  return { ...done, report };
}
