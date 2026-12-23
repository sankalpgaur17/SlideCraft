import type { Deck, Paragraph, Shape, Slide } from '@slidecraft/pptx-core';

export interface TextParagraph {
  level: number;
  text: string;
  /** Shown with a bullet or number. */
  bullet: boolean;
}

export interface TextBlock {
  /** Shape id, e.g. `s1-3`. */
  id: string;
  kind: 'title' | 'text' | 'table';
  paragraphs: TextParagraph[];
  /** Table cells by row (merged-over cells are empty). */
  rows?: string[][];
}

export interface SlideText {
  index: number;
  title: string | null;
  hidden: boolean;
  blocks: TextBlock[];
  /** Notes text (paragraphs joined by `\n`), null when the slide has no notes or they are empty. */
  notes: string | null;
}

export const paraText = (p: Paragraph): string =>
  p.runs
    .map((r) => r.text)
    .join('')
    .trim();
export const isTitle = (s: Shape): boolean =>
  s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle';
/** Rows of the same 0.1-inch band read left to right. */
const BAND = 91440;

/**
 * The leaf shapes of a slide that `accept` takes (groups are walked into), titles first, then
 * top to bottom in 0.1-inch bands and left to right inside a band.
 */
export function orderedShapes(deck: Deck, slide: Slide, accept: (s: Shape) => boolean): Shape[] {
  const leaves: Shape[] = [];
  const walk = (list: readonly Shape[]): void => {
    for (const s of list) {
      if (s.kind === 'group') walk(s.children);
      else if (accept(s)) leaves.push(s);
    }
  };
  walk(slide.shapes);
  const pos = (s: Shape): [number, number] => {
    try {
      const b = deck.resolveShape(s.id).bounds.value;
      return b ? [Math.round(b.y / BAND), b.x] : [Infinity, Infinity];
    } catch {
      return [Infinity, Infinity];
    }
  };
  const order = leaves.map((s, i) => ({ s, i, p: pos(s), t: isTitle(s) ? 0 : 1 }));
  order.sort((a, b) => a.t - b.t || a.p[0] - b.p[0] || a.p[1] - b.p[1] || a.i - b.i);
  return order.map((o) => o.s);
}

/** Text of every slide: titles first, then other text in reading order (top to bottom, left to right). */
export function slideTexts(deck: Deck): SlideText[] {
  return deck.slides.map((slide) => {
    const ordered = orderedShapes(deck, slide, (s) => s.paragraphs.length > 0 || !!s.table);
    const blocks: TextBlock[] = [];
    let title: string | null = null;
    for (const s of ordered) {
      if (s.table) {
        const t = s.table;
        const rows = Array.from({ length: t.rows }, () => Array.from({ length: t.cols }, () => ''));
        for (const c of t.cells)
          if (!c.hMerge && !c.vMerge && rows[c.row])
            rows[c.row]![c.col] = c.paragraphs
              .map(paraText)
              .filter((x) => x !== '')
              .join(' ');
        if (rows.some((r) => r.some((c) => c !== '')))
          blocks.push({ id: s.id, kind: 'table', paragraphs: [], rows });
        continue;
      }
      const paragraphs: TextParagraph[] = [];
      for (const p of s.paragraphs) {
        const text = paraText(p);
        if (text === '') continue;
        let bullet = false;
        if (!isTitle(s))
          try {
            bullet = deck.resolveParagraph(p.id).bullet.value?.type !== 'none';
          } catch {
            bullet = false;
          }
        paragraphs.push({ level: p.level, text, bullet });
      }
      if (paragraphs.length === 0) continue;
      const kind = isTitle(s) ? 'title' : 'text';
      if (kind === 'title' && title === null) title = paragraphs.map((p) => p.text).join(' ');
      blocks.push({ id: s.id, kind, paragraphs });
    }
    const notes = slide.notesText;
    return {
      index: slide.index,
      title,
      hidden: slide.hidden,
      blocks,
      notes: notes === null || notes.trim() === '' ? null : notes.trim(),
    };
  });
}
