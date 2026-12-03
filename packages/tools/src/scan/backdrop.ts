import type { Deck, Fill, Shape, Slide } from '@slidecraft/pptx-core';

/** Colours behind a fill: [] when it is transparent, null when unknown (picture, pattern). */
export function fillColours(fill: Fill | undefined): string[] | null {
  if (!fill || fill.type === 'none' || fill.type === 'group') return [];
  if (fill.type === 'solid') return fill.colour.alpha > 0 ? [fill.colour.rgb] : [];
  if (fill.type === 'gradient') return fill.stops.map((s) => s.colour.rgb);
  return null;
}

/**
 * Colours of what lies under a shape (lower in z-order) where it overlaps: [] when nothing
 * does, the fill of a shape that covers it fully, null when a picture, chart or other object,
 * or a partly overlapping filled shape, makes the backdrop unknown. `all` is the slide's
 * shapes in document (z) order, groups before their children.
 */
function below(deck: Deck, all: readonly Shape[], shape: Shape): string[] | null {
  const box = deck.resolveShape(shape.id).bounds.value;
  if (!box) return null;
  const ancestors = new Set<string>();
  for (let s = shape.parentId; s; s = deck.getShape(s).parentId) ancestors.add(s);
  const at = all.indexOf(shape);
  for (let i = at - 1; i >= 0; i--) {
    const s = all[i]!;
    if (s.hidden || ancestors.has(s.id) || s.kind === 'group' || s.kind === 'connector') continue;
    const b = deck.resolveShape(s.id).bounds.value;
    if (!b) continue;
    const overlaps =
      b.x < box.x + box.cx && box.x < b.x + b.cx && b.y < box.y + box.cy && box.y < b.y + b.cy;
    if (!overlaps) continue;
    if (s.kind !== 'shape') return null;
    const c = fillColours(deck.resolveShape(s.id).fill.value);
    if (c !== null && c.length === 0) continue;
    const covers =
      b.x <= box.x && b.y <= box.y && b.x + b.cx >= box.x + box.cx && b.y + b.cy >= box.y + box.cy;
    return covers ? c : null;
  }
  return [];
}

/**
 * Colours a shape's (or table cell's) text is drawn on: the cell fill, the shape's own (or
 * group) fill, a shape below that covers it, or the slide background; null when unknown.
 */
export function backdropOf(
  deck: Deck,
  slide: Slide,
  all: readonly Shape[],
  shape: Shape,
  cellId: string | null,
): string[] | null {
  if (cellId !== null) {
    const c = fillColours(deck.resolveCellFill(cellId).value);
    if (c === null || c.length > 0) return c;
  }
  for (let s: Shape | null = shape; s; s = s.parentId ? deck.getShape(s.parentId) : null) {
    const fill = deck.resolveShape(s.id).fill.value;
    const c = fillColours(fill);
    if (c === null || c.length > 0) return c;
    if (fill?.type !== 'group') break;
  }
  const under = below(deck, all, shape);
  if (under === null || under.length > 0) return under;
  const bg = fillColours(deck.resolveBackground(slide.index).value);
  return bg === null || bg.length === 0 ? null : bg;
}
