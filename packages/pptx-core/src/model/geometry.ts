import type { XmlElement } from '../xml/tree.js';
import { NS } from './ns.js';
import type { NsView } from './ns.js';
import type { Bounds, LocalXfrm } from './types.js';

export interface XfrmInfo {
  local: LocalXfrm;
  /** Degrees (raw, not normalised). */
  rot: number;
  flipH: boolean;
  flipV: boolean;
}

const int = (ns: NsView, el: XmlElement | undefined, name: string): number => {
  const n = Number(el && ns.attr(el, name));
  return Number.isFinite(n) ? n : 0;
};
const pair = (
  ns: NsView,
  el: XmlElement | undefined,
  a: string,
  b: string,
): [number, number] | null => (el ? [int(ns, el, a), int(ns, el, b)] : null);
const flag = (ns: NsView, el: XmlElement, name: string): boolean => {
  const v = ns.attr(el, name);
  return v === '1' || v === 'true';
};

/** The `a:xfrm` of `p:spPr`/`p:grpSpPr`, or the `p:xfrm` of a graphic frame. */
export function xfrmElementOf(ns: NsView, shapeEl: XmlElement): XmlElement | undefined {
  for (const holder of ['spPr', 'grpSpPr']) {
    const h = ns.child(shapeEl, NS.P, holder);
    const x = h && ns.child(h, NS.A, 'xfrm');
    if (x) return x;
  }
  return ns.child(shapeEl, NS.P, 'xfrm');
}

export function readXfrm(ns: NsView, x: XmlElement): XfrmInfo {
  return {
    local: {
      off: pair(ns, ns.child(x, NS.A, 'off'), 'x', 'y') ?? [0, 0],
      ext: pair(ns, ns.child(x, NS.A, 'ext'), 'cx', 'cy') ?? [0, 0],
      chOff: pair(ns, ns.child(x, NS.A, 'chOff'), 'x', 'y'),
      chExt: pair(ns, ns.child(x, NS.A, 'chExt'), 'cx', 'cy'),
    },
    rot: int(ns, x, 'rot') / 60000,
    flipH: flag(ns, x, 'flipH'),
    flipV: flag(ns, x, 'flipV'),
  };
}

/** Maps bounds from a group's child coordinate space into its parent's. */
export function mapThroughGroup(b: Bounds, g: LocalXfrm): Bounds {
  if (!g.chOff || !g.chExt) return b;
  const sx = g.chExt[0] === 0 ? 1 : g.ext[0] / g.chExt[0];
  const sy = g.chExt[1] === 0 ? 1 : g.ext[1] / g.chExt[1];
  return {
    x: g.off[0] + (b.x - g.chOff[0]) * sx,
    y: g.off[1] + (b.y - g.chOff[1]) * sy,
    cx: b.cx * sx,
    cy: b.cy * sy,
  };
}

export const normaliseDegrees = (d: number): number => ((d % 360) + 360) % 360;
