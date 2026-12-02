import type { XmlElement } from '../xml/tree.js';
import type { Deck } from './deck.js';
import { parseId } from './ids.js';
import { NS, nsView } from './ns.js';
import { elementOf } from './shapes.js';
import type { ThemeFonts } from './types.js';

/** Fonts of the theme a slide master uses. */
export interface ThemeFontScheme {
  part: string;
  major: ThemeFonts;
  minor: ThemeFonts;
}

/** Why a run's text is styled (WordArt-like) rather than plain text. */
export type StyledTextReason = 'warp' | '3d' | 'outline' | 'fill';

const FANCY_FILLS = new Set(['gradFill', 'blipFill', 'pattFill']);

/** @internal See `Deck.themeFonts`. */
export function themeFontsOf(deck: Deck, masterPart: string): ThemeFontScheme | null {
  const t = deck.themeFor(masterPart);
  return t ? { part: t.part, major: t.major, minor: t.minor } : null;
}

/** @internal See `Deck.masterBodySize`. */
export function masterBodySizeOf(deck: Deck, masterPart: string): number | undefined {
  const doc = deck.softXml(masterPart);
  if (!doc) return undefined;
  const ns = nsView(doc);
  let el: XmlElement | undefined = doc.root;
  for (const local of ['txStyles', 'bodyStyle']) el = el && ns.child(el, NS.P, local);
  const lvl = el && ns.child(el, NS.A, 'lvl1pPr');
  const def = lvl && ns.child(lvl, NS.A, 'defRPr');
  const sz = def ? Number(ns.attr(def, 'sz')) : NaN;
  return Number.isFinite(sz) && sz > 0 ? sz / 100 : undefined;
}

/** @internal See `Deck.styledText`. */
export function styledTextOf(deck: Deck, runId: string): StyledTextReason | null {
  const run = deck.getRun(runId);
  const parsed = parseId(runId)!;
  const slide = deck.slides[parsed.slideIndex - 1]!;
  const ns = nsView(deck.pkg.getXml(slide.partName));
  const shape = deck.getShape(`s${parsed.slideIndex}-${parsed.shapeKey}`);
  let txBody: XmlElement | undefined;
  if (parsed.cell) {
    const [row, col] = parsed.cell;
    const cell = shape.table?.cells.find((c) => c.row === row && c.col === col);
    const tc = cell && elementOf.get(cell);
    txBody = tc && ns.child(tc, NS.A, 'txBody');
  } else {
    const el = elementOf.get(shape);
    txBody = el && ns.child(el, NS.P, 'txBody');
  }
  const bodyPr = txBody && ns.child(txBody, NS.A, 'bodyPr');
  if (bodyPr) {
    const warp = ns.child(bodyPr, NS.A, 'prstTxWarp');
    if (warp && ns.attr(warp, 'prst') !== 'textNoShape') return 'warp';
    if (ns.child(bodyPr, NS.A, 'scene3d') || ns.child(bodyPr, NS.A, 'sp3d')) return '3d';
  }
  const r = elementOf.get(run);
  const rPr = r && ns.child(r, NS.A, 'rPr');
  if (!rPr) return null;
  const ln = ns.child(rPr, NS.A, 'ln');
  if (
    ln &&
    ns.children(ln, NS.A).some((c) => /Fill$/.test(ns.local(c)) && ns.local(c) !== 'noFill')
  )
    return 'outline';
  if (ns.children(rPr, NS.A).some((c) => FANCY_FILLS.has(ns.local(c)))) return 'fill';
  return null;
}
