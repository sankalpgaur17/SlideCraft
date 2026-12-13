import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck, Operation, Shape } from '@slidecraft/pptx-core';
import {
  animatedShapeIds,
  emptyReport,
  finish,
  partSet,
  relsPartOf,
  shapeLabel,
} from './common.js';
import type { FixResult } from './common.js';

export interface EmptyPlaceholderInfo {
  shapeId: string;
  slide: number;
  name: string;
  /** `remove`, or kept: `title`, `hasFill`, `hasOutline`, `animated`. */
  status: 'remove' | 'kept';
  reason: string | null;
}

const FOOTERS = new Set(['dt', 'ftr', 'sldNum', 'hdr']);
const TITLES = new Set(['title', 'ctrTitle']);

const isEmptyText = (s: Shape): boolean =>
  s.paragraphs.every((p) => p.runs.every((r) => r.kind !== 'field' && r.text.trim() === ''));

const visibleFill = (fill: { type: string } | undefined): boolean =>
  fill !== undefined && fill.type !== 'none';

/**
 * Empty placeholders on slides: text placeholders with no text, no field, no fill and no
 * outline (picture placeholders holding a picture are pictures, not shapes, so they never
 * count). Title placeholders, footer placeholders and animated ones are kept.
 */
export function analyseEmptyPlaceholders(deck: Deck): EmptyPlaceholderInfo[] {
  const out: EmptyPlaceholderInfo[] = [];
  for (const slide of deck.slides) {
    let animated: Set<number> | null = null;
    for (const s of slide.shapes) {
      if (!s.placeholder || s.kind !== 'shape' || FOOTERS.has(s.placeholder.type)) continue;
      if (!isEmptyText(s)) continue;
      const info: EmptyPlaceholderInfo = {
        shapeId: s.id,
        slide: slide.index,
        name: shapeLabel(s),
        status: 'remove',
        reason: null,
      };
      out.push(info);
      const r = deck.resolveShape(s.id);
      animated ??= animatedShapeIds(deck, slide.partName);
      const keep = TITLES.has(s.placeholder.type)
        ? 'title'
        : visibleFill(r.fill.value)
          ? 'hasFill'
          : visibleFill(r.outline.value?.fill)
            ? 'hasOutline'
            : animated.has(s.nvId)
              ? 'animated'
              : null;
      if (keep) Object.assign(info, { status: 'kept', reason: keep });
    }
  }
  return out;
}

const KEPT: Record<string, string> = {
  title: 'Empty slide title kept: add a title so outlines and screen readers can name the slide',
  hasFill: 'It has a fill, so it shows on the slide',
  hasOutline: 'It has an outline, so it shows on the slide',
  animated: 'It has an animation',
};

/**
 * Removes empty placeholders from slides (they only show "Click to add text" while editing).
 * Titles, footers, animated placeholders and ones with a visible fill or outline are kept.
 * Never mutates `input`; verified (only the listed shapes are gone).
 */
export function fixEmptyPlaceholders(input: Uint8Array): FixResult {
  const deck = loadDeck(openPackage(input));
  const found = analyseEmptyPlaceholders(deck);
  const report = emptyReport();
  const ops: Operation[] = [];
  for (const p of found) {
    const base = { id: p.shapeId, slide: p.slide, text: p.name };
    if (p.status === 'kept')
      report.kept.push({ ...base, reason: p.reason!, detail: KEPT[p.reason!]! });
    else ops.push({ op: 'deleteShape', id: p.shapeId });
  }
  const edit = beginEdit(deck);
  if (ops.length) {
    // a deletion that took the slide's animations with it (a target the quick scan missed) is
    // undone: this tool never removes animations
    for (const r of edit.apply(ops))
      if (r.notes.some((n) => /animations removed/i.test(n)) && edit.changes().includes(r))
        edit.undo(r.id);
  }
  const deleted = new Set<string>();
  const touched = new Set<string>();
  for (const c of edit.changes()) {
    if (c.op.op !== 'deleteShape') continue;
    deleted.add(c.op.id);
    touched.add(c.part);
    for (const x of c.notes) report.notes.push(x);
  }
  for (const p of found) {
    if (p.status === 'kept') continue;
    const base = { id: p.shapeId, slide: p.slide, text: p.name };
    if (deleted.has(p.shapeId))
      report.fixed.push({ ...base, reason: 'removed', detail: 'Empty placeholder removed' });
    else report.kept.push({ ...base, reason: 'animated', detail: KEPT.animated! });
  }
  const done = finish(input, edit, {
    allowedParts: partSet([...touched].flatMap((p) => [p, relsPartOf(p)])),
    deletedShapes: deleted,
  });
  return { ...done, report };
}
