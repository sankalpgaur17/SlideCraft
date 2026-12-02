import type { Deck } from './deck.js';
import { NS, nsView } from './ns.js';
import { REL_TYPE } from './presentation.js';

const DEFAULT_COLOUR_MAP: ReadonlyArray<[string, string]> = [
  ['bg1', 'lt1'],
  ['tx1', 'dk1'],
  ['bg2', 'lt2'],
  ['tx2', 'dk2'],
  ['accent1', 'accent1'],
  ['accent2', 'accent2'],
  ['accent3', 'accent3'],
  ['accent4', 'accent4'],
  ['accent5', 'accent5'],
  ['accent6', 'accent6'],
  ['hlink', 'hlink'],
  ['folHlink', 'folHlink'],
];

export type ColourMapTarget = { slide: number } | { layout: string } | { master: string };

const isMappingAttr = (k: string): boolean =>
  k !== 'xmlns' && !k.startsWith('xmlns:') && !k.includes(':');

/**
 * Colour map (e.g. tx1 to dk1) in effect for a slide, a layout or a master: the master's
 * p:clrMap, replaced by the layout's, then the slide's overrideClrMapping when present.
 */
export function buildColourMap(deck: Deck, target: ColourMapTarget): Map<string, string> {
  const pkg = deck.pkg;
  let master: string | null = null;
  let layout: string | null = null;
  let slidePart: string | null = null;
  if ('slide' in target) {
    const s = deck.slides[target.slide - 1];
    if (s) {
      slidePart = s.partName;
      layout = s.layoutPart;
      master = s.masterPart;
    }
  } else if ('layout' in target) {
    layout = target.layout;
    const rel = pkg.relationships(layout).find((r) => r.type === REL_TYPE.slideMaster);
    const mp = rel ? pkg.resolve(layout, rel) : null;
    master = mp !== null && pkg.hasPart(mp) ? mp : null;
  } else master = target.master;

  const map = new Map<string, string>(DEFAULT_COLOUR_MAP);
  const masterDoc = master === null ? null : deck.softXml(master);
  if (masterDoc) {
    const ns = nsView(masterDoc);
    const el = ns.child(masterDoc.root, NS.P, 'clrMap');
    if (el) for (const [k, v] of el.attrs) if (isMappingAttr(k)) map.set(k, v);
  }
  for (const part of [layout, slidePart]) {
    if (part === null || !pkg.hasPart(part)) continue;
    const doc = part === slidePart ? pkg.getXml(part) : deck.softXml(part);
    if (!doc) continue;
    const ns = nsView(doc);
    const ovr = ns.child(doc.root, NS.P, 'clrMapOvr');
    const over = ovr ? ns.child(ovr, NS.A, 'overrideClrMapping') : undefined;
    if (over) for (const [k, v] of over.attrs) if (isMappingAttr(k)) map.set(k, v);
  }
  return map;
}

export function colourMapKey(target: ColourMapTarget): string {
  return 'slide' in target
    ? `s${target.slide}`
    : 'layout' in target
      ? `l${target.layout}`
      : `m${target.master}`;
}
