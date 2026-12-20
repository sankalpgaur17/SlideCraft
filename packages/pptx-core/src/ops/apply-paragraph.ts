import { NS } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import type { Deck } from '../model/deck.js';
import type { XmlElement } from '../xml/tree.js';
import { aEl, cloneElement, Rec } from './kit.js';
import type { Applied } from './kit.js';
import { paragraphAt } from './apply-text.js';
import type { Operation } from './types.js';

/** Child order inside `a:pPr` (spacing first, then bullets, tabs, defaults, extensions). */
const PPR_ORDER = new Map<string, number>(
  [
    'lnSpc',
    'spcBef',
    'spcAft',
    'buClrTx',
    'buClr',
    'buSzTx',
    'buSzPct',
    'buSzPts',
    'buFontTx',
    'buFont',
    'buNone',
    'buAutoNum',
    'buChar',
    'buBlip',
    'tabLst',
    'defRPr',
    'extLst',
  ].map((k, i) => [k, i]),
);

/** Replaces (or adds) one spacing child of `pPr`: `spcPct` for line spacing, `spcPts` otherwise. */
function setSpacing(
  rec: Rec,
  ns: NsView,
  pPr: XmlElement,
  local: 'lnSpc' | 'spcBef' | 'spcAft',
  inner: XmlElement,
): void {
  const old = ns.child(pPr, NS.A, local);
  if (old) rec.remove(pPr, old);
  // ranked by local name: elements added by this change are not yet known to the namespace view
  const rank = (name: string): number => PPR_ORDER.get(name.slice(name.indexOf(':') + 1)) ?? 99;
  const mine = rank(local);
  const at = pPr.children.findIndex((c) => c.type === 'element' && rank(c.name) > mine);
  rec.insert(pPr, aEl(ns, pPr, local, [], [inner]), at < 0 ? undefined : at);
}

const ALIGN_LABEL: Record<string, string> = {
  l: 'left',
  ctr: 'centred',
  r: 'right',
  just: 'justified',
};

/**
 * Sets a slide paragraph's own alignment, left margin, first-line indent, line spacing and
 * space before/after (`a:pPr`); omitted values stay. Runs, text and bullets are untouched.
 */
export function applyParagraphFormat(
  deck: Deck,
  op: Extract<Operation, { op: 'setParagraphFormat' }>,
): Applied {
  const { part, doc, ns, p, slideIndex } = paragraphAt(deck, op.paragraphId);
  const rec = new Rec();
  let pPr = ns.child(p, NS.A, 'pPr');
  const created = !pPr;
  const before = pPr ? cloneElement(pPr) : undefined;
  if (!pPr) {
    pPr = aEl(ns, p, 'pPr');
    rec.insert(p, pPr, 0);
  }
  const said: string[] = [];
  if (op.alignment !== undefined) {
    rec.attr(pPr, 'algn', op.alignment);
    said.push(`alignment ${ALIGN_LABEL[op.alignment]}`);
  }
  if (op.marginLeft !== undefined) {
    rec.attr(pPr, 'marL', String(op.marginLeft));
    said.push(`left margin ${op.marginLeft} EMU`);
  }
  if (op.indent !== undefined) {
    rec.attr(pPr, 'indent', String(op.indent));
    said.push(`first-line indent ${op.indent} EMU`);
  }
  if (op.lineSpacing !== undefined) {
    const val = String(Math.round(op.lineSpacing * 1000));
    setSpacing(rec, ns, pPr, 'lnSpc', aEl(ns, pPr, 'spcPct', [['val', val]]));
    said.push(`line spacing ${op.lineSpacing}%`);
  }
  for (const [key, local] of [
    ['spaceBefore', 'spcBef'],
    ['spaceAfter', 'spcAft'],
  ] as const) {
    const v = op[key];
    if (v === undefined) continue;
    const val = String(Math.round(v * 100));
    setSpacing(rec, ns, pPr, local, aEl(ns, pPr, 'spcPts', [['val', val]]));
    said.push(`${key === 'spaceBefore' ? 'space before' : 'space after'} ${v} pt`);
  }
  return {
    part,
    doc,
    el: pPr,
    before: before ?? pPr,
    ...(created ? { beforeXml: '' } : {}),
    summary: `Slide ${slideIndex} paragraph ${op.paragraphId}: ${said.join(', ')}`,
    undo: rec.done(),
    local: p,
  };
}
