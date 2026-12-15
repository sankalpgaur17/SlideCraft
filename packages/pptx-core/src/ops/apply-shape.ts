import { ErrorCode } from '../errors.js';
import type { Deck } from '../model/deck.js';
import { readXfrm, xfrmElementOf } from '../model/geometry.js';
import { NS, nsView as nsViewOf } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import type { Bounds, LocalXfrm, Shape } from '../model/types.js';
import { relAttrs } from '../structure/common.js';
import { serializeElement } from '../xml/serialize.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import { applyRunColour, describeColour, lookup, replaceFill, slideOf } from './apply-text.js';
import type { SlideEl } from './apply-text.js';
import { aEl, cloneElement, fail, named, qname, Rec } from './kit.js';
import type { Applied } from './kit.js';
import { pathOf } from '../model/font-origin.js';
import { retireShapeIds } from './apply-chart.js';
import type { Operation, SrcRect } from './types.js';

/** Child order inside `p:spPr` (CT_ShapeProperties). */
const SPPR_ORDER = new Map<string, number>(
  [
    ['xfrm'],
    ['custGeom', 'prstGeom'],
    ['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill'],
    ['ln'],
    ['effectLst', 'effectDag'],
    ['scene3d'],
    ['sp3d'],
    ['extLst'],
  ].flatMap((names, rank) => names.map((n) => [n, rank] as [string, number])),
);

type ShapeAt = SlideEl & { shape: Shape; sEl: XmlElement };

export function shapeAt(deck: Deck, id: string): ShapeAt {
  const shape = lookup(() => deck.getShape(id), id, 'shape');
  return { ...slideOf(deck, id), shape, sEl: elementOf.get(shape)! };
}

/** `p:spPr`, or `p:grpSpPr` for a group. */
function spPrOf(at: ShapeAt): XmlElement {
  const spPr =
    at.ns.child(at.sEl, NS.P, 'spPr') ??
    (at.shape.kind === 'group' ? at.ns.child(at.sEl, NS.P, 'grpSpPr') : undefined);
  if (!spPr)
    return fail(ErrorCode.OP_INVALID, `Shape ${at.shape.id} has no shape properties`, {
      id: at.shape.id,
    });
  return spPr;
}

const fmtFill = (rgb: string | undefined): string => (rgb ? `#${rgb}` : 'none or unknown');

export function applyColour(deck: Deck, op: Extract<Operation, { op: 'setColour' }>): Applied {
  const t = op.target;
  if (t.kind === 'runText') return applyRunColour(deck, op, t.id);
  const at = shapeAt(deck, t.id);
  const { shape, ns, part, doc } = at;
  const allowed = t.kind === 'shapeFill' ? ['shape'] : ['shape', 'connector', 'picture'];
  if (!allowed.includes(shape.kind))
    fail(
      ErrorCode.OP_INVALID,
      `Cannot set the ${t.kind === 'shapeFill' ? 'fill' : 'outline'} of a ${shape.kind}`,
      {
        id: t.id,
        kind: shape.kind,
      },
    );
  const spPr = spPrOf(at);
  const before = cloneElement(spPr);
  const rec = new Rec();
  const r = deck.resolveShape(t.id);
  const keep = op.keepTransforms ?? false;
  let from: string | undefined;
  if (t.kind === 'shapeFill') {
    const f = r.fill.value;
    from = f?.type === 'solid' ? f.colour.rgb : undefined;
    replaceFill(rec, ns, spPr, op.colour, keep, (fill) =>
      rec.insertOrdered(ns, spPr, fill, SPPR_ORDER),
    );
  } else {
    const f = r.outline.value?.fill;
    from = f?.type === 'solid' ? f.colour.rgb : undefined;
    let ln = ns.child(spPr, NS.A, 'ln');
    if (!ln) {
      ln = aEl(ns, spPr, 'ln');
      rec.insertOrdered(ns, spPr, ln, SPPR_ORDER);
    }
    const line = ln;
    replaceFill(rec, ns, line, op.colour, keep, (fill) => rec.insert(line, fill, 0));
  }
  const what = t.kind === 'shapeFill' ? 'fill' : 'outline';
  return {
    part,
    doc,
    el: spPr,
    before,
    summary: `Slide ${at.slideIndex} shape ${t.id}: ${what} ${fmtFill(from)} → ${describeColour(op.colour)}`,
    undo: rec.done(),
    targets: [t.id],
    local: at.sEl,
  };
}

/** Maps slide-space bounds into a group's child space (inverse of `mapThroughGroup`). */
function unmapThroughGroup(b: Bounds, g: LocalXfrm): Bounds {
  if (!g.chOff || !g.chExt) return b;
  const sx = g.chExt[0] === 0 ? 1 : g.ext[0] / g.chExt[0];
  const sy = g.chExt[1] === 0 ? 1 : g.ext[1] / g.chExt[1];
  return {
    x: g.chOff[0] + (b.x - g.off[0]) / (sx || 1),
    y: g.chOff[1] + (b.y - g.off[1]) / (sy || 1),
    cx: b.cx / (sx || 1),
    cy: b.cy / (sy || 1),
  };
}

const round = (b: Bounds): Bounds => ({
  x: Math.round(b.x),
  y: Math.round(b.y),
  cx: Math.max(0, Math.round(b.cx)),
  cy: Math.max(0, Math.round(b.cy)),
});

/** The `a:off`/`a:ext` child of an xfrm, created (recorded) in order when missing. */
function xfrmChild(rec: Rec, ns: NsView, xfrm: XmlElement, local: 'off' | 'ext'): XmlElement {
  const found = ns.child(xfrm, NS.A, local);
  if (found) return found;
  const name = qname(ns, xfrm, NS.A, local, 'a');
  const created = named(name);
  if (local === 'off') rec.insert(xfrm, created, 0);
  else {
    const off = ns.child(xfrm, NS.A, 'off');
    rec.insert(xfrm, created, off ? xfrm.children.indexOf(off) + 1 : 0);
  }
  return created;
}

/** Writes local bounds into a shape's own xfrm, creating it when the position is inherited. */
function writeLocal(
  rec: Rec,
  at: ShapeAt,
  local: Bounds,
  inherited: XmlElement | null,
  inheritedNs: NsView | null,
  flips?: { flipH: boolean; flipV: boolean },
): void {
  const { ns, sEl } = at;
  let xfrm = xfrmElementOf(ns, sEl);
  let fresh = false;
  if (!xfrm) {
    const isFrame = ns.local(sEl) === 'graphicFrame';
    const attrs: Array<[string, string]> = [];
    // keep rotation and flips the shape inherited
    if (inherited && inheritedNs)
      for (const k of ['rot', 'flipH', 'flipV']) {
        const v = inheritedNs.attr(inherited, k);
        if (v !== undefined) attrs.push([k, v]);
      }
    const name = isFrame ? qname(ns, sEl, NS.P, 'xfrm', 'p') : qname(ns, sEl, NS.A, 'xfrm', 'a');
    const offName = qname(ns, sEl, NS.A, 'off', 'a');
    const extName = qname(ns, sEl, NS.A, 'ext', 'a');
    xfrm = named(name, attrs, [named(offName), named(extName)]);
    fresh = true;
    if (isFrame) {
      const nv = ns.child(sEl, NS.P, 'nvGraphicFramePr');
      rec.insert(sEl, xfrm, nv ? sEl.children.indexOf(nv) + 1 : 0);
    } else rec.insert(spPrOf(at), xfrm, 0);
  }
  const children = xfrm.children.filter((c): c is XmlElement => c.type === 'element');
  const off = fresh ? children[0]! : xfrmChild(rec, ns, xfrm, 'off');
  const ext = fresh ? children[1]! : xfrmChild(rec, ns, xfrm, 'ext');
  rec.attr(off, 'x', String(local.x));
  rec.attr(off, 'y', String(local.y));
  rec.attr(ext, 'cx', String(local.cx));
  rec.attr(ext, 'cy', String(local.cy));
  if (flips) {
    rec.attr(xfrm, 'flipH', flips.flipH ? '1' : undefined);
    rec.attr(xfrm, 'flipV', flips.flipV ? '1' : undefined);
  }
}

/** The xfrm (and its part's view) a shape inherits its position from, for a placeholder. */
function inheritedXfrm(deck: Deck, shape: Shape): { x: XmlElement | null; ns: NsView | null } {
  if (!shape.placeholder) return { x: null, ns: null };
  const slide = deck.slides[shape.slideIndex - 1]!;
  const { layout, master } = deck.placeholderChain(shape);
  for (const [s, part] of [
    [layout, slide.layoutPart],
    [master, slide.masterPart],
  ] as const) {
    const e = s && elementOf.get(s);
    if (!e || !part) continue;
    const doc = deck.pkg.getXml(part);
    const v = nsViewOf(doc);
    const x = xfrmElementOf(v, e);
    if (x) return { x, ns: v };
  }
  return { x: null, ns: null };
}

/** Ancestor groups of a shape, innermost first, with their local xfrm. */
function groupChain(deck: Deck, at: ShapeAt): LocalXfrm[] {
  const out: LocalXfrm[] = [];
  for (let pid = at.shape.parentId; pid !== null;) {
    const g = deck.getShape(pid);
    const gx = xfrmElementOf(at.ns, elementOf.get(g)!);
    if (gx) out.push(readXfrm(at.ns, gx).local);
    pid = g.parentId;
  }
  return out;
}

const STRAIGHT = new Set(['line', 'straightConnector1']);

function* flat(shapes: readonly Shape[]): Generator<Shape> {
  for (const s of shapes) {
    yield s;
    yield* flat(s.children);
  }
}

/** nvIds of a shape and all its descendants. */
const nvIdsOf = (s: Shape): Set<string> => new Set([...flat([s])].map((x) => String(x.nvId)));

/** Moves the attached ends of straight connectors along with a moved/resized shape. */
function followConnectors(
  deck: Deck,
  rec: Rec,
  at: ShapeAt,
  from: Bounds,
  to: Bounds,
  notes: string[],
  touched: string[],
): void {
  const ids = nvIdsOf(at.shape);
  const map = (px: number, py: number): [number, number] => [
    to.x + (from.cx === 0 ? px - from.x : ((px - from.x) * to.cx) / from.cx),
    to.y + (from.cy === 0 ? py - from.y : ((py - from.y) * to.cy) / from.cy),
  ];
  const slide = deck.slides[at.slideIndex - 1]!;
  for (const c of flat(slide.shapes)) {
    if (c.kind !== 'connector' || c === at.shape) continue;
    const cEl = elementOf.get(c)!;
    const nv = at.ns.child(cEl, NS.P, 'nvCxnSpPr');
    const cnv = nv && at.ns.child(nv, NS.P, 'cNvCxnSpPr');
    if (!cnv) continue;
    const st = at.ns.child(cnv, NS.A, 'stCxn');
    const en = at.ns.child(cnv, NS.A, 'endCxn');
    const atStart = !!st && ids.has(at.ns.attr(st, 'id') ?? '');
    const atEnd = !!en && ids.has(at.ns.attr(en, 'id') ?? '');
    if (!atStart && !atEnd) continue;
    const spPr = at.ns.child(cEl, NS.P, 'spPr');
    const geom = spPr && at.ns.child(spPr, NS.A, 'prstGeom');
    const r = deck.resolveShape(c.id);
    const b = r.bounds.value;
    const why =
      c.parentId !== null
        ? 'it is inside a group'
        : !geom || !STRAIGHT.has(at.ns.attr(geom, 'prst') ?? '')
          ? 'it is not a straight connector'
          : !b
            ? 'its position is unknown'
            : r.rotation.value !== 0
              ? 'it is rotated'
              : null;
    if (why) {
      notes.push(`Connector ${c.id} attached to ${at.shape.id} was not moved: ${why}`);
      continue;
    }
    const start: [number, number] = [r.flipH ? b!.x + b!.cx : b!.x, r.flipV ? b!.y + b!.cy : b!.y];
    const end: [number, number] = [r.flipH ? b!.x : b!.x + b!.cx, r.flipV ? b!.y : b!.y + b!.cy];
    const s2 = atStart ? map(...start) : start;
    const e2 = atEnd ? map(...end) : end;
    const nb = round({
      x: Math.min(s2[0], e2[0]),
      y: Math.min(s2[1], e2[1]),
      cx: Math.abs(e2[0] - s2[0]),
      cy: Math.abs(e2[1] - s2[1]),
    });
    writeLocal(rec, { ...at, shape: c, sEl: cEl }, nb, null, null, {
      flipH: e2[0] < s2[0],
      flipV: e2[1] < s2[1],
    });
    touched.push(c.id);
  }
}

/** Moves/resizes a shape to slide-space bounds; returns the old bounds. */
function moveShape(
  deck: Deck,
  rec: Rec,
  at: ShapeAt,
  want: Partial<Bounds>,
  notes: string[],
  touched: string[],
): { from: Bounds; to: Bounds } {
  const id = at.shape.id;
  const r = deck.resolveShape(id);
  const from = r.bounds.value;
  if (!from) return fail(ErrorCode.OP_INVALID, `Shape ${id} has no known position`, { id });
  if (r.groupTransformed)
    fail(ErrorCode.OP_INVALID, `Shape ${id} is inside a rotated or flipped group`, { id });
  const to: Bounds = {
    x: want.x ?? from.x,
    y: want.y ?? from.y,
    cx: want.cx ?? from.cx,
    cy: want.cy ?? from.cy,
  };
  let local = to;
  for (const g of groupChain(deck, at).reverse()) local = unmapThroughGroup(local, g);
  const inh = xfrmElementOf(at.ns, at.sEl) ? { x: null, ns: null } : inheritedXfrm(deck, at.shape);
  writeLocal(rec, at, round(local), inh.x, inh.ns);
  followConnectors(deck, rec, at, from, to, notes, touched);
  return { from, to };
}

const fmtB = (b: Bounds): string =>
  `(${Math.round(b.x)}, ${Math.round(b.y)}) ${Math.round(b.cx)}×${Math.round(b.cy)}`;

export function applyShapeBounds(
  deck: Deck,
  op: Extract<Operation, { op: 'setShapeBounds' }>,
): Applied {
  const at = shapeAt(deck, op.id);
  const before = cloneElement(at.sEl);
  const rec = new Rec();
  const notes: string[] = [];
  const touched: string[] = [op.id];
  const want: Partial<Bounds> = {};
  for (const k of ['x', 'y', 'cx', 'cy'] as const) if (op[k] !== undefined) want[k] = op[k];
  const { from, to } = moveShape(deck, rec, at, want, notes, touched);
  return {
    part: at.part,
    doc: at.doc,
    el: at.sEl,
    before,
    summary: `Slide ${at.slideIndex} shape ${op.id}: ${fmtB(from)} → ${fmtB(to)}${touched.length > 1 ? ` (connectors ${touched.slice(1).join(', ')} follow)` : ''}`,
    undo: rec.done(),
    targets: touched,
    notes,
    ...(touched.length === 1 ? { local: at.sEl } : {}),
  };
}

const CROP_KEYS = ['l', 't', 'r', 'b'] as const;

/** Sets (or with `null` removes) the `a:srcRect` crop of a blip fill (recorded). */
export function writeCrop(rec: Rec, ns: NsView, bf: XmlElement, rect: SrcRect | null): void {
  const existing = ns.child(bf, NS.A, 'srcRect');
  if (rect === null) {
    if (existing) rec.remove(bf, existing);
    return;
  }
  let target = existing;
  if (!target) {
    target = named(qname(ns, bf, NS.A, 'srcRect', 'a'));
    const blip = ns.child(bf, NS.A, 'blip');
    rec.insert(bf, target, blip ? bf.children.indexOf(blip) + 1 : 0);
  }
  for (const k of CROP_KEYS) rec.attr(target, k, rect[k] === 0 ? undefined : String(rect[k]));
}

/** The blip fill of a picture (`p:blipFill`) or of a shape's own picture fill (`p:spPr/a:blipFill`). */
export function blipFillOf(ns: NsView, el: XmlElement): XmlElement | undefined {
  const own = ns.child(el, NS.P, 'blipFill');
  if (own) return own;
  const spPr = ns.child(el, NS.P, 'spPr');
  return spPr && ns.child(spPr, NS.A, 'blipFill');
}

export function applyPictureFit(
  deck: Deck,
  op: Extract<Operation, { op: 'setPictureFit' }>,
): Applied {
  const at = shapeAt(deck, op.id);
  const bf =
    at.shape.kind === 'picture' || at.shape.kind === 'shape'
      ? blipFillOf(at.ns, at.sEl)
      : undefined;
  if (at.shape.kind !== 'picture' && !(at.shape.kind === 'shape' && bf))
    fail(
      ErrorCode.OP_INVALID,
      `Shape ${op.id} is a ${at.shape.kind}, not a picture or a shape filled with one`,
      { id: op.id },
    );
  const before = cloneElement(at.sEl);
  const rec = new Rec();
  const notes: string[] = [];
  const touched: string[] = [op.id];
  const { from, to } = moveShape(deck, rec, at, op.bounds, notes, touched);
  let crop = '';
  if (op.srcRect !== undefined) {
    if (!bf) fail(ErrorCode.OP_INVALID, `Picture ${op.id} has no image fill`, { id: op.id });
    writeCrop(rec, at.ns, bf!, op.srcRect);
    const rect = op.srcRect;
    crop = rect ? `; crop l=${rect.l} t=${rect.t} r=${rect.r} b=${rect.b}` : '; crop removed';
  }
  return {
    part: at.part,
    doc: at.doc,
    el: at.sEl,
    before,
    summary: `Slide ${at.slideIndex} ${at.shape.kind === 'picture' ? 'picture' : 'shape'} ${op.id}: ${fmtB(from)} → ${fmtB(to)}${crop}`,
    undo: rec.done(),
    targets: touched,
    notes,
    ...(touched.length === 1 ? { local: at.sEl } : {}),
  };
}

/** Collects every element (depth first) matching `pred`. */
function collect(e: XmlElement, pred: (x: XmlElement) => boolean, out: XmlElement[] = []) {
  for (const c of e.children)
    if (c.type === 'element') {
      if (pred(c)) out.push(c);
      collect(c, pred, out);
    }
  return out;
}

export interface Removal {
  /** Relationship ids referenced from the removed elements. */
  rels: string[];
  notes: string[];
  removedXml: string;
}

/**
 * Removes shape elements from a slide (recorded): their `mc:AlternateContent` wrapper goes with
 * them, connector links to them are dropped and animation timing that targets them is removed.
 */
export function removeShapes(
  rec: Rec,
  ns: NsView,
  doc: XmlDocument,
  shapes: readonly Shape[],
): Removal {
  const gone = new Set<string>();
  const rels = new Set<string>();
  let removedXml = '';
  for (const s of shapes) {
    let target = elementOf.get(s)!;
    if (s.alternateContent)
      for (let p = ns.parent(target); p; p = ns.parent(p))
        if (ns.is(p, NS.MC, 'AlternateContent')) {
          target = p;
          break;
        }
    const parent = ns.parent(target);
    if (!parent || !parent.children.includes(target)) continue;
    for (const c of [target, ...collect(target, () => true)]) {
      if (ns.local(c) === 'cNvPr') {
        const id = ns.attr(c, 'id');
        if (id !== undefined) gone.add(id);
      }
      for (const id of relAttrs(ns, c)) if (id !== '') rels.add(id);
    }
    removedXml += serializeElement(target);
    rec.remove(parent, target);
  }
  const notes: string[] = [];
  // connector links to removed shapes
  for (const link of collect(
    doc.root,
    (e) => ns.uri(e) === NS.A && (ns.local(e) === 'stCxn' || ns.local(e) === 'endCxn'),
  )) {
    const parent = ns.parent(link);
    if (parent && gone.has(ns.attr(link, 'id') ?? '') && inTree(doc.root, parent))
      rec.remove(parent, link);
  }
  // animation timing that targets removed shapes (as PowerPoint repairs such files)
  for (const t of collect(doc.root, (e) => ns.is(e, NS.P, 'timing'))) {
    const targets = collect(
      t,
      (e) =>
        (ns.is(e, NS.P, 'spTgt') || ns.is(e, NS.P, 'bldP') || ns.local(e) === 'bldGraphic') &&
        gone.has(ns.attr(e, 'spid') ?? ''),
    );
    const parent = ns.parent(t);
    if (targets.length && parent && inTree(doc.root, t)) {
      rec.remove(parent, t);
      notes.push('Slide animations removed: they targeted a removed shape');
    }
  }
  return { rels: [...rels], notes, removedXml };
}

function inTree(root: XmlElement, e: XmlElement): boolean {
  if (root === e) return true;
  for (const c of root.children) if (c.type === 'element' && inTree(c, e)) return true;
  return false;
}

export function applyDeleteShape(
  deck: Deck,
  op: Extract<Operation, { op: 'deleteShape' }>,
): Applied {
  const at = shapeAt(deck, op.id);
  const path = pathOf(at.doc, at.sEl)!;
  const parent = at.ns.parent(at.sEl)!;
  let tree: XmlElement | undefined = parent;
  while (tree && at.ns.local(tree) !== 'spTree') tree = at.ns.parent(tree);
  if (tree) retireShapeIds(at.ns, tree);
  const rec = new Rec();
  const removal = removeShapes(rec, at.ns, at.doc, [at.shape]);
  return {
    part: at.part,
    doc: at.doc,
    el: parent,
    path,
    before: at.sEl,
    beforeXml: removal.removedXml,
    afterXml: '',
    summary: `Slide ${at.slideIndex}: removed ${at.shape.kind} ${op.id}${at.shape.name ? ` "${at.shape.name}"` : ''}`,
    undo: rec.done(),
    targets: [...flat([at.shape])].map((s) => s.id),
    notes: removal.notes,
    droppedRels: removal.rels,
  };
}
