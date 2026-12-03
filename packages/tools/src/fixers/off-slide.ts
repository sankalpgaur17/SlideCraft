import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Bounds, Deck, Shape } from '@slidecraft/pptx-core';
import { animatedShapeIds, clip, emptyReport, finish, shapeLabel } from './common.js';
import type { FixReport, FixResult } from './common.js';

/** A shape lying fully outside the slide, left where it is for the user to decide. */
export interface OffSlideShape {
  shapeId: string;
  slide: number;
  name: string;
  bounds: Bounds;
}

export interface OffSlideAnalysis {
  /** Fully outside the slide: never moved (parking shapes off the slide is often deliberate). */
  outside: OffSlideShape[];
  /** Off-slide shapes with a clear reason to be there: `connector`, `rotated`, `locked`, `animated`. */
  kept: Array<{ shapeId: string; slide: number; name: string; reason: string }>;
  /** Pairs of text shapes on the slide that overlap (reported, never moved). */
  overlaps: Array<{ a: string; b: string; slide: number; names: [string, string]; share: number }>;
}

/** Share of the smaller box two text shapes must overlap by to be reported. */
export const OVERLAP_SHARE = 0.1;
const FOOTERS = new Set(['dt', 'ftr', 'sldNum', 'hdr']);

const fullyOutside = (b: Bounds, W: number, H: number): boolean =>
  b.x >= W || b.y >= H || b.x + b.cx <= 0 || b.y + b.cy <= 0;

const hasText = (s: Shape): boolean =>
  s.paragraphs.some((p) => p.runs.some((r) => r.text.trim() !== ''));

/**
 * Top-level shapes that lie fully outside the slide (listed for review, never moved) and text
 * shapes on the slide that overlap (reported only). Hidden shapes are ignored; connectors,
 * rotated, locked and animated shapes off the slide are listed as kept.
 */
export function analyseOffSlide(deck: Deck): OffSlideAnalysis {
  const { cx: W, cy: H } = deck.slideSize;
  const out: OffSlideAnalysis = { outside: [], kept: [], overlaps: [] };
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
      // overlaps only matter on the slide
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
      else out.outside.push({ ...base, bounds: b });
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
  for (const m of a.outside)
    report.unsure.push({
      id: m.shapeId,
      slide: m.slide,
      text: m.name,
      reason: 'offSlide',
      detail:
        'This shape lies outside the slide, so it doesn’t show in the slideshow. Move it back if it should be seen — it may be parked there on purpose.',
      signals: { xEmu: m.bounds.x, yEmu: m.bounds.y },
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
 * Shapes off the slide: lists shapes that lie fully outside the slide and overlapping text
 * boxes under "Left for review" and changes nothing (parking shapes off the slide is often
 * deliberate, so the user decides). Never mutates `input`; the output is verified unchanged.
 */
export function fixOffSlide(input: Uint8Array): FixResult {
  const deck = loadDeck(openPackage(input));
  const report = reportOf(analyseOffSlide(deck));
  const done = finish(input, beginEdit(deck), { allowedParts: () => false });
  return { ...done, report };
}
