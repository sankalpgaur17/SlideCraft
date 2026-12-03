import type { XmlDocument, XmlElement } from '../xml/tree.js';
import type { Deck } from './deck.js';
import { pathOf } from './font-origin.js';
import { NS, nsView } from './ns.js';
import type { NsView } from './ns.js';
import { REL_TYPE } from './presentation.js';

/** One run of a paragraph outside the slide model (notes, chart titles). */
export interface PartRun {
  readonly kind: 'text' | 'field' | 'break';
  readonly text: string;
}

/**
 * A text paragraph of a notes slide or chart title, addressed by part and element path (they
 * have no slide-model ids). Its `id` (`part#path`) is what `replaceInPartParagraph` and the
 * verifier's `expectedPartText` take.
 */
export interface PartParagraph {
  readonly id: string;
  readonly part: string;
  /** Child-index path from the part root to the `a:p` element. */
  readonly path: readonly number[];
  /** Runs joined; a line break counts as `\n`. */
  readonly text: string;
  readonly runs: readonly PartRun[];
}

export const NOTES_SLIDE_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml';
export const CHART_TYPE = 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml';

export const partParagraphId = (part: string, path: readonly number[]): string =>
  `${part}#${path.join('.')}`;

/** Runs (`a:r`, `a:fld`, `a:br`) of a DrawingML paragraph element, with their elements. */
export function paragraphRuns(
  v: NsView,
  p: XmlElement,
): Array<{ el: XmlElement; kind: PartRun['kind']; text: string }> {
  const out: Array<{ el: XmlElement; kind: PartRun['kind']; text: string }> = [];
  for (const c of v.children(p, NS.A)) {
    const l = v.local(c);
    if (l === 'br') out.push({ el: c, kind: 'break', text: '\n' });
    else if (l === 'r' || l === 'fld') {
      const t = v.child(c, NS.A, 't');
      out.push({ el: c, kind: l === 'r' ? 'text' : 'field', text: t ? v.text(t) : '' });
    }
  }
  return out;
}

function toParagraphs(part: string, doc: XmlDocument, v: NsView, ps: XmlElement[]) {
  return ps.map((p): PartParagraph => {
    const path = pathOf(doc, p)!;
    const runs = paragraphRuns(v, p).map(({ kind, text }) => ({ kind, text }));
    return {
      id: partParagraphId(part, path),
      part,
      path,
      text: runs.map((r) => r.text).join(''),
      runs,
    };
  });
}

function descendants(v: NsView, el: XmlElement, uri: string, local: string): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (e: XmlElement): void => {
    for (const c of v.children(e)) {
      if (v.is(c, uri, local)) out.push(c);
      else walk(c);
    }
  };
  walk(el);
  return out;
}

/** The notes slide part of a slide (1-based), or null when it has none. */
export function notesPartOf(deck: Deck, slideIndex: number): string | null {
  const slide = deck.slides[slideIndex - 1];
  if (!slide) return null;
  const pkg = deck.pkg;
  const rel = pkg.relationships(slide.partName).find((r) => r.type === REL_TYPE.notesSlide);
  const np = rel ? pkg.resolve(slide.partName, rel) : null;
  return np !== null && pkg.hasPart(np) ? np : null;
}

/** Paragraphs of the notes body placeholder(s) of a slide (1-based); [] without notes. */
export function notesParagraphsOf(deck: Deck, slideIndex: number): PartParagraph[] {
  const part = notesPartOf(deck, slideIndex);
  const doc = part && deck.softXml(part);
  if (!part || !doc) return [];
  const v = nsView(doc);
  const ps: XmlElement[] = [];
  for (const sp of descendants(v, doc.root, NS.P, 'sp')) {
    const nv = v.child(sp, NS.P, 'nvSpPr');
    const nvPr = nv && v.child(nv, NS.P, 'nvPr');
    const ph = nvPr && v.child(nvPr, NS.P, 'ph');
    if (!ph || v.attr(ph, 'type') !== 'body') continue;
    const tx = v.child(sp, NS.P, 'txBody');
    if (tx) ps.push(...v.children(tx, NS.A, 'p'));
  }
  return toParagraphs(part, doc, v, ps);
}

/**
 * Paragraphs of the rich-text titles (`c:title/c:tx/c:rich`) of a chart part: the chart title
 * and axis titles. Titles linked to cells (`c:strRef`) have no paragraphs.
 */
export function chartTitleParagraphsOf(deck: Deck, chartPart: string): PartParagraph[] {
  if (!deck.pkg.hasPart(chartPart)) return [];
  const doc = deck.softXml(chartPart);
  if (!doc) return [];
  const v = nsView(doc);
  const ps: XmlElement[] = [];
  for (const title of descendants(v, doc.root, NS.CHART, 'title')) {
    const tx = v.child(title, NS.CHART, 'tx');
    const rich = tx && v.child(tx, NS.CHART, 'rich');
    if (rich) ps.push(...v.children(rich, NS.A, 'p'));
  }
  return toParagraphs(chartPart, doc, v, ps);
}
