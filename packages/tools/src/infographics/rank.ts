import type { Deck } from '@slidecraft/pptx-core';
import { styleFor } from './build.js';
import { frameFor, rankLayouts, rulesMapping } from './content.js';
import type { LayoutFit, SlideContent } from './content.js';
import { drawInfographic } from './layouts.js';
import { LAYOUTS } from './types.js';

/** Text size (pt) at which a style reads well; larger earns a bonus, smaller a penalty. */
const GOOD_SIZE = 12;

/**
 * `rankLayouts` made readability-aware: every fitting style is really drawn with the rules'
 * mapping into the slide's free area, and the size its text ends at moves it up or down (text
 * that would be tiny sinks, a style whose text cannot fit at all is marked as not fitting).
 * Falls back to the plain ranking when the slide has no free area.
 */
export function rankLayoutsFitted(
  deck: Deck,
  content: SlideContent,
  mode: 'add' | 'replace' = 'add',
): LayoutFit[] {
  const base = rankLayouts(content);
  const frame = frameFor(deck, content, mode);
  if (!frame || !content.paragraphs.length) return base;
  const style = styleFor(deck, content);
  const out = base.map((f): LayoutFit => {
    if (!f.fits) return f;
    const m = rulesMapping(content, f.layout);
    const drawn = drawInfographic({
      layout: f.layout,
      items: m.items,
      groupTitles: m.groupTitles,
      centre: m.centre,
      frame,
      style,
    });
    if (!drawn)
      return {
        layout: f.layout,
        fits: false,
        score: 0,
        why: `The text is too long for a ${LAYOUTS[f.layout].name.toLowerCase()} here`,
      };
    // the smallest text decides: every point of size is worth 0.5
    const sizes = drawn.shapes.flatMap((sh) =>
      (sh.text?.paragraphs ?? []).filter((p) => p.text.trim().length > 3).map((p) => p.size),
    );
    const smallest = sizes.length ? Math.min(...sizes) : drawn.level;
    const bonus = Math.max(-3, Math.min(1.5, (smallest - GOOD_SIZE) * 0.5));
    return { ...f, score: f.score + bonus, level: drawn.level, smallest };
  });
  return out.sort((a, b) => Number(b.fits) - Number(a.fits) || b.score - a.score);
}
