import type { XmlElement } from '../xml/tree.js';
import { isColourElement, resolveColour } from './colour.js';
import { NS } from './ns.js';
import type { SrcRect } from '../ops/types.js';
import type { NsView } from './ns.js';
import { ok, unknown } from './text.js';
import type {
  ColourMap,
  DeckWarning,
  Fill,
  Outline,
  Resolved,
  ResolvedColour,
  Source,
  Theme,
} from './types.js';

/** One step of a shape-level inheritance chain (the shape, its layout or master placeholder). */
export interface ShapeLevel {
  source: 'shape' | 'layout' | 'master';
  part: string;
  ns: NsView;
  el: XmlElement;
}

export interface FillEnv {
  theme: Theme | null;
  /** Namespace view of the theme part. */
  themeNs: NsView | null;
  map: ColourMap;
  warn: (w: DeckWarning) => void;
}

const FILLS = new Set(['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill']);

function colourIn(
  ns: NsView,
  holder: XmlElement | undefined,
  env: FillEnv,
  phClr: ResolvedColour | undefined,
): ResolvedColour | undefined {
  const c = holder && ns.children(holder).find((x) => isColourElement(ns, x));
  if (!c) return undefined;
  return resolveColour(
    c,
    { ns, theme: env.theme, map: env.map, ...(phClr ? { phClr } : {}) },
    env.warn,
  );
}

export const fillChild = (ns: NsView, parent: XmlElement | undefined): XmlElement | undefined =>
  parent && ns.children(parent).find((c) => FILLS.has(ns.local(c)));

/** `stretch` (the image fills the box), `tile` (texture) or `none` (neither given) of a blip fill. */
export function blipMode(ns: NsView, bf: XmlElement): 'stretch' | 'tile' | 'none' {
  return ns.child(bf, NS.A, 'stretch') ? 'stretch' : ns.child(bf, NS.A, 'tile') ? 'tile' : 'none';
}

/** An `a:srcRect`/`a:fillRect` as numbers (1/1000 %, zeros when absent). */
export function rectOf(ns: NsView, el: XmlElement | undefined): SrcRect {
  const n = (k: string): number => {
    const x = Number(el && ns.attr(el, k));
    return Number.isFinite(x) ? x : 0;
  };
  return { l: n('l'), t: n('t'), r: n('r'), b: n('b') };
}

/** Reads one fill element; undefined when its colour cannot be resolved. */
export function readFill(
  ns: NsView,
  el: XmlElement,
  env: FillEnv,
  phClr?: ResolvedColour,
): Fill | undefined {
  switch (ns.local(el)) {
    case 'noFill':
      return { type: 'none' };
    case 'grpFill':
      return { type: 'group' };
    case 'solidFill': {
      const colour = colourIn(ns, el, env, phClr);
      return colour && { type: 'solid', colour };
    }
    case 'gradFill': {
      const lst = ns.child(el, NS.A, 'gsLst');
      const stops: { pos: number; colour: ResolvedColour }[] = [];
      for (const gs of lst ? ns.children(lst, NS.A, 'gs') : []) {
        const colour = colourIn(ns, gs, env, phClr);
        const pos = Number(ns.attr(gs, 'pos'));
        if (colour) stops.push({ pos: Number.isFinite(pos) ? pos / 100000 : 0, colour });
      }
      if (stops.length === 0) return undefined;
      const lin = ns.child(el, NS.A, 'lin');
      const ang = Number(lin && ns.attr(lin, 'ang'));
      return { type: 'gradient', stops, angle: lin && Number.isFinite(ang) ? ang / 60000 : null };
    }
    case 'blipFill': {
      const blip = ns.child(el, NS.A, 'blip');
      return {
        type: 'picture',
        relId: (blip && ns.attr(blip, 'embed', NS.R)) ?? null,
        mode: blipMode(ns, el),
        crop: rectOf(ns, ns.child(el, NS.A, 'srcRect')),
      };
    }
    default: {
      // pattFill
      const fg = colourIn(ns, ns.child(el, NS.A, 'fgClr'), env, phClr);
      const bg = colourIn(ns, ns.child(el, NS.A, 'bgClr'), env, phClr);
      return { type: 'pattern', preset: ns.attr(el, 'prst') ?? '', fg: fg ?? null, bg: bg ?? null };
    }
  }
}

/** `a:fillRef`, `a:lnRef` of `p:style`, or `p:bgRef`: its index and phClr colour. */
interface StyleRef {
  idx: number;
  phClr: ResolvedColour | undefined;
}

function readRef(ns: NsView, ref: XmlElement, env: FillEnv): StyleRef {
  const idx = Number(ns.attr(ref, 'idx'));
  return { idx: Number.isFinite(idx) ? idx : 0, phClr: colourIn(ns, ref, env, undefined) };
}

/** Theme style element for a 1-based `idx` (fill lists: 1001 and up index the background list). */
function themeStyle(
  env: FillEnv,
  list: 'fill' | 'ln',
  idx: number,
): XmlElement | undefined | 'none' {
  if (idx === 0) return 'none';
  const theme = env.theme;
  if (!theme) return undefined;
  const src =
    list === 'ln' ? theme.lineStyles : idx >= 1001 ? theme.bgFillStyles : theme.fillStyles;
  return src[list === 'fill' && idx >= 1001 ? idx - 1001 : idx - 1];
}

function badRef(env: FillEnv, what: string, idx: number): void {
  env.warn({
    code: 'BAD_REFERENCE',
    ...(env.theme ? { part: env.theme.part } : {}),
    detail: `${what} idx=${idx} has no matching theme style`,
  });
}

function styleFill(env: FillEnv, ref: StyleRef, part: string, what: string): Resolved<Fill> {
  const el = themeStyle(env, 'fill', ref.idx);
  if (el === 'none') return ok<Fill>({ type: 'none' }, 'shapeStyle', part);
  if (!el || !env.themeNs) {
    if (env.theme) badRef(env, what, ref.idx);
    return unknown(`${what} idx=${ref.idx} is not defined by the theme`, part);
  }
  const f = readFill(env.themeNs, el, env, ref.phClr);
  return f ? ok(f, 'shapeStyle', part) : unknown(`${what} colour could not be resolved`, part);
}

/** Resolves an `a:fillRef` (theme fill style plus phClr colour) for a non-shape owner. */
export function resolveFillRef(
  ns: NsView,
  ref: XmlElement,
  env: FillEnv,
  part: string,
): Resolved<Fill> {
  return styleFill(env, readRef(ns, ref, env), part, 'fillRef');
}

/** Fill element of a shape element (`p:pic` keeps its fill in `p:blipFill`). */
function shapeFillEl(ns: NsView, el: XmlElement): XmlElement | undefined {
  if (ns.local(el) === 'pic') {
    const b = ns.child(el, NS.P, 'blipFill');
    if (b) return b;
  }
  return fillChild(ns, ns.child(el, NS.P, 'spPr'));
}

const styleRefOf = (ns: NsView, el: XmlElement, name: string): XmlElement | undefined => {
  const st = ns.child(el, NS.P, 'style');
  return st && ns.child(st, NS.A, name);
};

/** Fill chain: shape, layout placeholder, master placeholder, `p:style/a:fillRef`, built-in none. */
export function resolveShapeFill(levels: readonly ShapeLevel[], env: FillEnv): Resolved<Fill> {
  for (const lv of levels) {
    const f = shapeFillEl(lv.ns, lv.el);
    if (!f) continue;
    const fill = readFill(lv.ns, f, env);
    return fill
      ? ok(fill, lv.source, lv.part)
      : unknown('fill colour could not be resolved', lv.part);
  }
  for (const lv of levels) {
    const ref = styleRefOf(lv.ns, lv.el, 'fillRef');
    if (ref) return styleFill(env, readRef(lv.ns, ref, env), lv.part, 'fillRef');
  }
  return ok<Fill>({ type: 'none' }, 'builtInDefault');
}

interface LnParts {
  fill?: Fill;
  width?: number;
  dash?: string;
}

function readLn(ns: NsView, ln: XmlElement, env: FillEnv, phClr?: ResolvedColour): LnParts {
  const out: LnParts = {};
  const fe = fillChild(ns, ln);
  const fill = fe && readFill(ns, fe, env, phClr);
  if (fill) out.fill = fill;
  const w = Number(ns.attr(ln, 'w'));
  if (ns.attr(ln, 'w') !== undefined && Number.isFinite(w)) out.width = w;
  const dash = ns.child(ln, NS.A, 'prstDash');
  const val = dash && ns.attr(dash, 'val');
  if (val) out.dash = val;
  return out;
}

/** Outline chain: `a:ln` of shape, layout and master placeholders, `p:style/a:lnRef`, built-in none. */
export function resolveShapeOutline(
  levels: readonly ShapeLevel[],
  env: FillEnv,
): Resolved<Outline> {
  const parts: Array<{ p: LnParts; source: Source; part: string }> = [];
  for (const lv of levels) {
    const spPr = lv.ns.child(lv.el, NS.P, 'spPr');
    const ln = spPr && lv.ns.child(spPr, NS.A, 'ln');
    if (ln) parts.push({ p: readLn(lv.ns, ln, env), source: lv.source, part: lv.part });
  }
  for (const lv of levels) {
    const ref = styleRefOf(lv.ns, lv.el, 'lnRef');
    if (!ref) continue;
    const r = readRef(lv.ns, ref, env);
    const el = themeStyle(env, 'ln', r.idx);
    if (el === 'none')
      parts.push({ p: { fill: { type: 'none' } }, source: 'shapeStyle', part: lv.part });
    else if (el && env.themeNs)
      parts.push({ p: readLn(env.themeNs, el, env, r.phClr), source: 'shapeStyle', part: lv.part });
    else {
      if (env.theme) badRef(env, 'lnRef', r.idx);
      if (parts.length === 0)
        return unknown(`lnRef idx=${r.idx} is not defined by the theme`, lv.part);
    }
    break;
  }
  const head = parts.find((x) => Object.keys(x.p).length > 0);
  if (!head) return ok({ fill: { type: 'none' }, width: null, dash: null }, 'builtInDefault');
  const fill = parts.find((x) => x.p.fill !== undefined)?.p.fill;
  const width = parts.find((x) => x.p.width !== undefined)?.p.width;
  const dash = parts.find((x) => x.p.dash !== undefined)?.p.dash;
  return ok(
    {
      fill: fill ?? { type: 'none' },
      width: width ?? null,
      dash: dash ?? null,
    },
    head.source,
    head.part,
  );
}

/** Background chain over the roots of slide, layout and master. */
export function resolveBackgroundFill(levels: readonly ShapeLevel[], env: FillEnv): Resolved<Fill> {
  for (const lv of levels) {
    const cSld = lv.ns.child(lv.el, NS.P, 'cSld');
    const bg = cSld && lv.ns.child(cSld, NS.P, 'bg');
    if (!bg) continue;
    const pr = lv.ns.child(bg, NS.P, 'bgPr');
    if (pr) {
      const fe = fillChild(lv.ns, pr);
      const f = fe && readFill(lv.ns, fe, env);
      return f
        ? ok(f, lv.source, lv.part)
        : unknown('background fill could not be resolved', lv.part);
    }
    const ref = lv.ns.child(bg, NS.P, 'bgRef');
    if (ref) {
      const r = styleFill(env, readRef(lv.ns, ref, env), lv.part, 'bgRef');
      return r.value === undefined ? r : ok(r.value, lv.source, lv.part);
    }
  }
  return unknown('no background defined on the slide, layout or master');
}
