import type { XmlElement } from '../xml/tree.js';
import type { Deck } from './deck.js';
import { parseId } from './ids.js';
import { NS, nsView } from './ns.js';
import type { NsView } from './ns.js';
import { masterStyleFor } from './placeholders.js';
import { resolveAutofit } from './shape-resolve.js';
import { elementOf } from './shapes.js';
import { cellTextLevels } from './tables.js';
import { listStyleLevels } from './text.js';
import type { RunInput, TextEnv, TextLevel } from './text.js';
import type { Paragraph, Run, Shape, Slide } from './types.js';

/** Everything the resolvers need about one paragraph, shared by its runs. */
export interface ParagraphContext {
  slide: Slide;
  ns: NsView;
  /** Chain from the paragraph level (`a:pPr`) down to the presentation default. */
  levels: TextLevel[];
  env: TextEnv;
  fontScale: number;
}

const lstStyleOf = (ns: NsView, txBody: XmlElement | undefined): XmlElement | undefined =>
  txBody && ns.child(txBody, NS.A, 'lstStyle');

/** View of a non-slide part; null (with a warning) when it cannot be read. */
function partView(deck: Deck, part: string): { ns: NsView; root: XmlElement } | null {
  const doc = deck.softXml(part);
  return doc ? { ns: nsView(doc), root: doc.root } : null;
}

/** `p:txBody` of a shape from any part (slide, layout, master). */
function shapeTxBody(ns: NsView, shape: Shape): XmlElement | undefined {
  const el = elementOf.get(shape);
  return el && ns.child(el, NS.P, 'txBody');
}

/** Builds the text chain for a paragraph (spec §4.6, §4.9-3). */
export function paragraphContext(deck: Deck, para: Paragraph): ParagraphContext {
  const parsed = parseId(para.id)!; // the paragraph was found by id, so the id parses
  const slide = deck.slides[parsed.slideIndex - 1]!;
  const shape = deck.getShape(`s${parsed.slideIndex}-${parsed.shapeKey}`);
  const ns = nsView(deck.pkg.getXml(slide.partName));
  const slidePart = slide.partName;
  const shapeEl = elementOf.get(shape)!;

  let txBody: XmlElement | undefined;
  if (parsed.cell) {
    const [row, col] = parsed.cell;
    const cell = shape.table?.cells.find((c) => c.row === row && c.col === col);
    const tc = cell && elementOf.get(cell);
    txBody = tc && ns.child(tc, NS.A, 'txBody');
  } else txBody = ns.child(shapeEl, NS.P, 'txBody');

  const pEl = elementOf.get(para)!;
  const level = para.level;
  const levels: TextLevel[] = [
    { source: 'paragraph', part: slidePart, ns, pPr: ns.child(pEl, NS.A, 'pPr') },
    ...listStyleLevels(ns, lstStyleOf(ns, txBody), level, 'shapeListStyle', slidePart),
  ];

  const ph = parsed.cell ? null : shape.placeholder;
  if (ph) {
    const { layout, master } = deck.placeholderChain(shape);
    if (layout && slide.layoutPart) {
      const v = partView(deck, slide.layoutPart)?.ns;
      const lst = v && lstStyleOf(v, shapeTxBody(v, layout));
      if (v) levels.push(...listStyleLevels(v, lst, level, 'layout', slide.layoutPart));
    }
    if (master && slide.masterPart) {
      const v = partView(deck, slide.masterPart)?.ns;
      const lst = v && lstStyleOf(v, shapeTxBody(v, master));
      if (v) levels.push(...listStyleLevels(v, lst, level, 'master', slide.masterPart));
    }
    if (slide.masterPart) {
      const m = partView(deck, slide.masterPart);
      const tx = m && m.ns.child(m.root, NS.P, 'txStyles');
      const list = (m && tx && m.ns.child(tx, NS.P, masterStyleFor(ph.type))) || undefined;
      if (m)
        levels.push(...listStyleLevels(m.ns, list, level, 'masterTextStyle', slide.masterPart));
    }
  } else if (!parsed.cell) {
    // chain unverified against PowerPoint (spec §4.9-3)
    const style = ns.child(shapeEl, NS.P, 'style');
    const fontRef = style && ns.child(style, NS.A, 'fontRef');
    if (fontRef) {
      const idx = ns.attr(fontRef, 'idx');
      levels.push({
        source: 'shapeStyle',
        part: slidePart,
        ns,
        fontRef: { collection: idx === 'major' || idx === 'minor' ? idx : null, el: fontRef },
      });
    }
  }

  if (parsed.cell) {
    const [row, col] = parsed.cell;
    levels.push(...cellTextLevels(deck, shape, row, col));
  }

  const main = deck.pkg.mainPart;
  const pres = partView(deck, main);
  const def = (pres && pres.ns.child(pres.root, NS.P, 'defaultTextStyle')) || undefined;
  if (pres) levels.push(...listStyleLevels(pres.ns, def, level, 'presentationDefault', main));

  // effective autofit: the shape's own bodyPr, else the placeholder chain's (table cells: their own)
  let fontScale = 1;
  if (parsed.cell) {
    const bodyPr = txBody && ns.child(txBody, NS.A, 'bodyPr');
    const norm = bodyPr && ns.child(bodyPr, NS.A, 'normAutofit');
    const scale = norm ? Number(ns.attr(norm, 'fontScale')) : NaN;
    if (Number.isFinite(scale)) fontScale = scale / 100000;
  } else {
    const fit = resolveAutofit(deck, shape).value;
    if (fit?.type === 'normal') fontScale = fit.fontScale;
  }

  return {
    slide,
    ns,
    levels,
    env: {
      theme: slide.masterPart ? deck.themeFor(slide.masterPart) : null,
      map: deck.colourMapFor({ slide: slide.index }),
      warn: (w) => deck.warn(w),
    },
    fontScale,
  };
}

/** Run-level chain entry plus the paragraph's list levels, for resolveRunProps. */
export function runInput(deck: Deck, ctx: ParagraphContext, run: Run): RunInput {
  const rPr = ctx.ns.child(elementOf.get(run)!, NS.A, 'rPr');
  return {
    id: run.id,
    text: run.text,
    levels: [
      { source: 'run', part: ctx.slide.partName, ns: ctx.ns, rPr },
      ...ctx.levels.slice(1), // the paragraph's a:pPr carries no run properties
    ],
    fontScale: ctx.fontScale,
    hyperlink: hyperlinkOf(deck, ctx, rPr),
    hasHlinkClick: !!(rPr && ctx.ns.child(rPr, NS.A, 'hlinkClick')),
  };
}

/** `a:hlinkClick@r:id` of a run resolved through the slide relationships. */
function hyperlinkOf(
  deck: Deck,
  ctx: ParagraphContext,
  rPr: XmlElement | undefined,
): string | null {
  const { ns, slide } = ctx;
  const click = rPr && ns.child(rPr, NS.A, 'hlinkClick');
  const rId = click && ns.attr(click, 'id', NS.R);
  if (!rId) return null;
  const rel = deck.pkg.relationships(slide.partName).find((r) => r.id === rId);
  if (rel) {
    if (rel.targetMode === 'External') return rel.target;
    const t = deck.pkg.resolve(slide.partName, rel);
    if (t !== null) return t;
  }
  deck.warn({
    code: 'BAD_REFERENCE',
    part: slide.partName,
    detail: `Hyperlink ${rId} does not point to a relationship`,
  });
  return null;
}
