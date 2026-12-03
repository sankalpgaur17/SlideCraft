import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Bounds, Deck, Operation, Shape } from '@slidecraft/pptx-core';
import {
  animatedShapeIds,
  clip,
  emptyReport,
  finish,
  inches,
  partSet,
  shapeLabel,
} from './common.js';
import type { FixReport, FixResult } from './common.js';

export interface OffSlideMove {
  shapeId: string;
  slide: number;
  name: string;
  from: Bounds;
  to: Bounds;
}

export interface OffSlideAnalysis {
  moves: OffSlideMove[];
  /** Off-slide shapes left where they are: `connector`, `rotated`, `locked`, `animated`. */
  kept: Array<{ shapeId: string; slide: number; name: string; reason: string }>;
  /** Pairs of text shapes that overlap after the moves (reported, never moved). */
  overlaps: Array<{ a: string; b: string; slide: number; names: [string, string]; share: number }>;
}

/** Share of the smaller box two text shapes must overlap by to be reported. */
export const OVERLAP_SHARE = 0.1;
const FOOTERS = new Set(['dt', 'ftr', 'sldNum', 'hdr']);

const fullyOutside = (b: Bounds, W: number, H: number): boolean =>
  b.x >= W || b.y >= H || b.x + b.cx <= 0 || b.y + b.cy <= 0;

/** The nearest position that puts the box inside the slide (top-left aligned when it is bigger). */
const inside = (b: Bounds, W: number, H: number): Bounds => ({
  ...b,
  x: Math.max(0, Math.min(b.x, W - b.cx)),
  y: Math.max(0, Math.min(b.y, H - b.cy)),
});

const hasText = (s: Shape): boolean =>
  s.paragraphs.some((p) => p.runs.some((r) => r.text.trim() !== ''));

/**
 * Top-level shapes that lie fully outside the slide (moved back inside, keeping their size)
 * and text shapes that overlap (reported only). Hidden shapes are ignored; connectors, rotated,
 * locked and animated shapes (often parked off the slide on purpose) are kept.
 */
export function analyseOffSlide(deck: Deck): OffSlideAnalysis {
  const { cx: W, cy: H } = deck.slideSize;
  const out: OffSlideAnalysis = { moves: [], kept: [], overlaps: [] };
  for (const slide of deck.slides) {
    let animated: Set<number> | null = null;
    const texty: Array<{ s: Shape; b: Bounds }> = [];
    for (const s of slide.shapes) {
      if (s.hidden) continue;
      const r = deck.resolveShape(s.id);
      const b = r.bounds.value;
      if (!b) continue;
      const isText =
        s.kind === 'shape' && hasText(s) && !(s.placeholder && FOOTERS.has(s.placeholder.type));
      // overlaps only matter on the slide: compared at the shapes' final positions
      if (!fullyOutside(b, W, H)) {
        if (isText) texty.push({ s, b });
        continue;
      }
      const base = { shapeId: s.id, slide: slide.index, name: shapeLabel(s) };
      animated ??= animatedShapeIds(deck, slide.partName);
      const keep =
        s.kind === 'connector'
          ? 'connector'
          : (r.rotation.value ?? 0) % 360 !== 0
            ? 'rotated'
            : s.noMove
              ? 'locked'
              : animated.has(s.nvId)
                ? 'animated'
                : null;
      if (keep) out.kept.push({ ...base, reason: keep });
      else {
        const to = inside(b, W, H);
        out.moves.push({ ...base, from: b, to });
        if (isText) texty.push({ s, b: to });
      }
    }
    for (let i = 0; i < texty.length; i++)
      for (let j = i + 1; j < texty.length; j++) {
        const a = texty[i]!.b;
        const b = texty[j]!.b;
        const ix = Math.min(a.x + a.cx, b.x + b.cx) - Math.max(a.x, b.x);
        const iy = Math.min(a.y + a.cy, b.y + b.cy) - Math.max(a.y, b.y);
        if (ix <= 0 || iy <= 0) continue;
        const share = (ix * iy) / Math.max(1, Math.min(a.cx * a.cy, b.cx * b.cy));
        if (share >= OVERLAP_SHARE)
          out.overlaps.push({
            a: texty[i]!.s.id,
            b: texty[j]!.s.id,
            slide: slide.index,
            names: [shapeLabel(texty[i]!.s), shapeLabel(texty[j]!.s)],
            share,
          });
      }
  }
  return out;
}

const KEPT: Record<string, string> = {
  connector: 'A connector off the slide; moving it would detach it',
  rotated: 'A rotated shape off the slide',
  locked: 'Locked against moving',
  animated: 'It has an animation, so it may be parked off the slide on purpose',
};

function reportOf(a: OffSlideAnalysis): FixReport {
  const report = emptyReport();
  for (const m of a.moves)
    report.fixed.push({
      id: m.shapeId,
      slide: m.slide,
      text: m.name,
      reason: 'movedInside',
      detail: `Was fully outside the slide; moved back inside (${inches(m.to.x)}, ${inches(m.to.y)})`,
    });
  for (const k of a.kept)
    report.kept.push({
      id: k.shapeId,
      slide: k.slide,
      text: k.name,
      reason: k.reason,
      detail: KEPT[k.reason]!,
    });
  for (const o of a.overlaps)
    report.unsure.push({
      id: o.a,
      slide: o.slide,
      text: clip(`${o.names[0]} / ${o.names[1]}`),
      reason: 'overlap',
      detail: 'These text boxes overlap; check that no text is hidden',
      signals: { other: o.b, share: Math.round(o.share * 100) / 100 },
    });
  return report;
}

/**
 * Off-slide nudges: moves shapes that lie fully outside the slide back inside (same size) and
 * reports overlapping text boxes for review. Never mutates `input`; verified (only the moved
 * shapes' positions change).
 */
export function fixOffSlide(input: Uint8Array): FixResult {
  const deck = loadDeck(openPackage(input));
  const analysis = analyseOffSlide(deck);
  const ops: Operation[] = analysis.moves.map((m) => ({
    op: 'setShapeBounds',
    id: m.shapeId,
    x: m.to.x,
    y: m.to.y,
  }));
  const expectedBounds = new Map(analysis.moves.map((m) => [m.shapeId, { x: m.to.x, y: m.to.y }]));
  const edit = beginEdit(deck);
  const report = reportOf(analysis);
  if (ops.length) for (const r of edit.apply(ops)) report.notes.push(...r.notes);
  const done = finish(input, edit, {
    allowedParts: partSet(deck.slides.map((s) => s.partName)),
    expectedBounds,
  });
  return { ...done, report };
}
