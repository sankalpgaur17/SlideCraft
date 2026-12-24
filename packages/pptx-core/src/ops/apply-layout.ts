import { ErrorCode, PptxError } from '../errors.js';
import type { Deck } from '../model/deck.js';
import { readXfrm, xfrmElementOf } from '../model/geometry.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import type { Bounds, Resolved, ResolvedColour, Shape, SlideSize } from '../model/types.js';
import { serializeElement } from '../xml/serialize.js';
import type { XmlElement } from '../xml/tree.js';
import { blipFillOf, removeShapes, shapeAt, writeCrop } from './apply-shape.js';
import { blipMode, rectOf } from '../model/fill.js';
import { aEl, cloneElement, fail, named, qname, Rec, RPR_ORDER } from './kit.js';
import type { Applied } from './kit.js';
import type { Operation, SrcRect } from './types.js';

/** A shape at least this share of the slide's width (height) is a full-width (-height) bar. */
export const FULL_EXTENT = 0.9;

export interface ResizeHow {
  /** Stretch along both axes with the slide (placeholder frames). */
  scale: boolean;
  /** May stretch along an axis it (nearly) spans (plain shapes and lines, not rotated). */
  stretchable: boolean;
  /**
   * Small objects near an edge keep their distance from it (masters and layouts: a logo at the
   * right stays at the right) instead of being re-centred with the rest of a slide's content.
   */
  anchor?: boolean;
}

/** An object at most this share of the slide's extent is "small": a logo, a number, a footer. */
export const SMALL_EXTENT = 0.4;
/** A small object nearer than this share of the slide's extent to an edge is anchored to it. */
export const ANCHOR_NEAR = 0.1;

/**
 * Where one axis of a box goes: a small box near one edge keeps its distance from that edge
 * (a logo at the right stays at the right), the rest of the free boxes are re-centred.
 * `anchored` tells when the first rule applied.
 */
export function anchoredAxis(
  pos: number,
  ext: number,
  f: number,
  t: number,
): { pos: number; anchored: boolean } {
  const lo = pos;
  const hi = f - pos - ext;
  if (ext <= SMALL_EXTENT * f && Math.min(lo, hi) < ANCHOR_NEAR * f)
    return { pos: lo <= hi ? pos : pos + (t - f), anchored: true };
  return { pos: pos + (t - f) / 2, anchored: false };
}

/**
 * Where a shape goes when the slide changes size: placeholders stretch with the slide;
 * full-width (full-height) bars stretch along that axis; with `anchor`, small objects near an
 * edge keep their distance from it; everything else keeps its size and is re-centred (moved by
 * half the change of the slide's width and height).
 */
export function resizedBounds(b: Bounds, from: SlideSize, to: SlideSize, how: ResizeHow): Bounds {
  const axis = (pos: number, ext: number, f: number, t: number): [number, number] => {
    const stretch = how.scale || (how.stretchable && ext >= FULL_EXTENT * f);
    return stretch
      ? [(pos * t) / f, (ext * t) / f]
      : [how.anchor ? anchoredAxis(pos, ext, f, t).pos : pos + (t - f) / 2, ext];
  };
  const [x, cx] = axis(b.x, b.cx, from.cx, to.cx);
  const [y, cy] = axis(b.y, b.cy, from.cy, to.cy);
  return { x: Math.round(x), y: Math.round(y), cx: Math.round(cx), cy: Math.round(cy) };
}

/** Whether two boxes share area. */
const meets = (a: Bounds, b: Bounds): boolean =>
  Math.min(a.x + a.cx, b.x + b.cx) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.cy, b.y + b.cy) > Math.max(a.y, b.y);

/**
 * Objects anchored to an edge can collide when the slide gets narrower (a logo at each side).
 * When boxes that were apart now overlap, all the boxes of the part that are anchored are
 * squeezed together: positions and sizes are scaled between the nearest edge distances (`k`,
 * both axes, around the box's centre on the other one, so pictures keep their aspect).
 * Returns the new boxes (`to` unchanged when nothing collides).
 */
export function squeezeAnchored(
  items: Array<{ b: Bounds; nb: Bounds; anchored: boolean }>,
  from: SlideSize,
  to: SlideSize,
): Bounds[] {
  const out = items.map((i) => i.nb);
  const group = items.map((i, n) => (i.anchored ? n : -1)).filter((n) => n >= 0);
  const collides = group.some((a) =>
    group.some((b) => b > a && !meets(items[a]!.b, items[b]!.b) && meets(out[a]!, out[b]!)),
  );
  if (!collides) return out;
  const lo = Math.min(...group.map((n) => items[n]!.b.x));
  const hi = Math.min(...group.map((n) => from.cx - items[n]!.b.x - items[n]!.b.cx));
  const room = to.cx - lo - hi;
  const had = from.cx - lo - hi;
  if (!(room > 0) || !(had > 0)) return out;
  const k = Math.min(1, room / had);
  for (const n of group) {
    const b = items[n]!.b;
    const nb = items[n]!.nb;
    const cy = b.cy * k;
    out[n] = {
      x: Math.round(lo + (b.x - lo) * k),
      y: Math.round(nb.y + (nb.cy - cy) / 2),
      cx: Math.round(b.cx * k),
      cy: Math.round(cy),
    };
  }
  return out;
}

/**
 * The crop (`a:srcRect`, 1/1000 %) that keeps a stretched picture looking the same when the
 * aspect ratio (width / height) of its box is multiplied by `k`: the extra is cut evenly from
 * top and bottom (`k` > 1) or left and right (`k` < 1), on top of the existing crop.
 */
export function cropForAspect(crop: SrcRect, k: number): SrcRect {
  if (!(k > 0) || Math.abs(k - 1) < 1e-6) return { ...crop };
  if (k > 1) {
    const h = 1 - (crop.t + crop.b) / 100000;
    const cut = ((h - h / k) / 2) * 100000;
    return { ...crop, t: Math.round(crop.t + cut), b: Math.round(crop.b + cut) };
  }
  const w = 1 - (crop.l + crop.r) / 100000;
  const cut = ((w - w * k) / 2) * 100000;
  return { ...crop, l: Math.round(crop.l + cut), r: Math.round(crop.r + cut) };
}

/** Aspect change (new width/height over old) of a box; 1 when unknown. */
export const aspectChange = (from: Bounds, to: Bounds): number =>
  from.cx > 0 && from.cy > 0 && to.cx > 0 && to.cy > 0 ? to.cx / to.cy / (from.cx / from.cy) : 1;

/** Crops a stretched (not tiled) picture fill for an aspect change `k` (recorded); false when nothing changed. */
function cropFill(rec: Rec, ns: NsView, bf: XmlElement | undefined, k: number): boolean {
  if (!bf || blipMode(ns, bf) === 'tile' || Math.abs(k - 1) < 1e-6) return false;
  writeCrop(rec, ns, bf, cropForAspect(rectOf(ns, ns.child(bf, NS.A, 'srcRect')), k));
  return true;
}

/** The picture fill of a part's own background (`p:cSld/p:bg/p:bgPr/a:blipFill`). */
function backgroundBlip(ns: NsView, root: XmlElement): XmlElement | undefined {
  const cSld = ns.child(root, NS.P, 'cSld');
  const bg = cSld && ns.child(cSld, NS.P, 'bg');
  const pr = bg && ns.child(bg, NS.P, 'bgPr');
  return pr && ns.child(pr, NS.A, 'blipFill');
}

/** `p:sldSz@type` of PowerPoint's preset sizes (widescreen 13.33 × 7.5 in has none). */
const SIZE_TYPES: Array<[number, number, string]> = [
  [9144000, 6858000, 'screen4x3'],
  [9144000, 5143500, 'screen16x9'],
  [9144000, 5715000, 'screen16x10'],
];

/** Writes slide-space bounds into an existing xfrm's `a:off`/`a:ext` (recorded). */
function writeXfrm(rec: Rec, ns: NsView, x: XmlElement, b: Bounds, ext: boolean): boolean {
  const off = ns.child(x, NS.A, 'off');
  const size = ns.child(x, NS.A, 'ext');
  if (!off || !size) return false;
  rec.attr(off, 'x', String(b.x));
  rec.attr(off, 'y', String(b.y));
  if (ext) {
    rec.attr(size, 'cx', String(b.cx));
    rec.attr(size, 'cy', String(b.cy));
  }
  return true;
}

/**
 * How a layout or master shape resizes (pictures and groups never stretch; a shape filled with
 * a stretched picture does, and its picture is cropped to keep its proportions).
 */
function howFor(s: Shape, rot: number): ResizeHow {
  const frame = s.kind === 'shape' || s.kind === 'connector';
  return {
    scale: !!s.placeholder && s.kind !== 'picture' && s.kind !== 'group',
    stretchable: frame && rot === 0,
    anchor: true,
  };
}

export function applySlideSize(
  deck: Deck,
  op: Extract<Operation, { op: 'setSlideSize' }>,
): Applied[] {
  const main = deck.pkg.mainPart;
  const doc = deck.pkg.getXml(main);
  const ns = nsView(doc);
  const sz = ns.child(doc.root, NS.P, 'sldSz');
  if (!sz) return fail(ErrorCode.OP_INVALID, 'The presentation has no slide size', { part: main });
  const from: SlideSize = {
    cx: Number(ns.attr(sz, 'cx')) || deck.slideSize.cx,
    cy: Number(ns.attr(sz, 'cy')) || deck.slideSize.cy,
  };
  const to: SlideSize = { cx: op.cx, cy: op.cy };
  const slideK = aspectChange({ x: 0, y: 0, ...from }, { x: 0, y: 0, ...to });
  const out: Applied[] = [];
  const before = cloneElement(sz);
  const rec = new Rec();
  rec.attr(sz, 'cx', String(op.cx));
  rec.attr(sz, 'cy', String(op.cy));
  rec.attr(sz, 'type', SIZE_TYPES.find(([cx, cy]) => cx === op.cx && cy === op.cy)?.[2]);
  const inch = (e: number): string => `${Math.round((e / 914400) * 100) / 100}`;
  out.push({
    part: main,
    doc,
    el: sz,
    before,
    summary: `Slide size ${inch(from.cx)} × ${inch(from.cy)} in → ${inch(to.cx)} × ${inch(to.cy)} in`,
    undo: rec.done(),
    targets: [],
  });
  for (const part of [...deck.masterParts, ...deck.layoutParts]) {
    const pdoc = deck.softXml(part);
    if (!pdoc) continue;
    const pv = nsView(pdoc);
    const prec = new Rec();
    let moved = 0;
    let cropped = 0;
    const planned: Array<{
      s: Shape;
      e: XmlElement;
      x: XmlElement;
      b: Bounds;
      nb: Bounds;
      anchored: boolean;
    }> = [];
    for (const s of deck.partShapes(part)) {
      const e = elementOf.get(s);
      const x = e && xfrmElementOf(pv, e);
      if (!x) {
        // a placeholder inheriting its position still stretches with the slide
        if (
          e &&
          s.placeholder &&
          s.kind === 'shape' &&
          cropFill(prec, pv, blipFillOf(pv, e), slideK)
        )
          cropped++;
        continue;
      }
      const info = readXfrm(pv, x);
      const b: Bounds = {
        x: info.local.off[0],
        y: info.local.off[1],
        cx: info.local.ext[0],
        cy: info.local.ext[1],
      };
      const how = howFor(s, info.rot);
      const nb = resizedBounds(b, from, to, how);
      const fixedFrame = !how.scale && nb.cx === b.cx && nb.cy === b.cy;
      const anchored =
        fixedFrame &&
        (anchoredAxis(b.x, b.cx, from.cx, to.cx).anchored ||
          anchoredAxis(b.y, b.cy, from.cy, to.cy).anchored);
      planned.push({ s, e, x, b, nb, anchored });
    }
    const squeezed = squeezeAnchored(planned, from, to);
    planned.forEach((p, n) => {
      let nb = squeezed[n]!;
      // never past the slide edge unless it was already: moved back inside when it fits
      const wasIn =
        p.b.x >= 0 && p.b.x + p.b.cx <= from.cx && p.b.y >= 0 && p.b.y + p.b.cy <= from.cy;
      if (wasIn && !p.s.placeholder && p.s.kind !== 'group') {
        // bigger than the new slide: scaled down at its proportions
        const f = Math.min(1, to.cx / Math.max(nb.cx, 1), to.cy / Math.max(nb.cy, 1));
        const cx = Math.floor(nb.cx * f);
        const cy = Math.floor(nb.cy * f);
        nb = {
          x: Math.min(Math.max(nb.x + Math.round((nb.cx - cx) / 2), 0), to.cx - cx),
          y: Math.min(Math.max(nb.y + Math.round((nb.cy - cy) / 2), 0), to.cy - cy),
          cx,
          cy,
        };
      }
      if (writeXfrm(prec, pv, p.x, nb, p.s.kind !== 'group')) moved++;
      // a stretched picture fill is cropped so that it is not distorted
      if (p.s.kind === 'shape' && cropFill(prec, pv, blipFillOf(pv, p.e), aspectChange(p.b, nb)))
        cropped++;
    });
    if (cropFill(prec, pv, backgroundBlip(pv, pdoc.root), slideK)) cropped++;
    if (prec.steps.length === 0) continue;
    const tree =
      pv.child(pv.child(pdoc.root, NS.P, 'cSld') ?? pdoc.root, NS.P, 'spTree') ?? pdoc.root;
    out.push({
      part,
      doc: pdoc,
      el: tree,
      // a snapshot, so the change record never reads the edited tree as its "before"
      before: cloneElement(tree),
      beforeXml: '',
      afterXml: '',
      summary: `${part}: ${moved} shape${moved === 1 ? '' : 's'} fitted to the new slide size${cropped ? `, ${cropped} picture fill${cropped === 1 ? '' : 's'} cropped` : ''}`,
      undo: prec.done(),
      targets: [],
    });
  }
  // slides' own background pictures (their shapes are moved by the tools)
  for (const slide of deck.slides) {
    const sdoc = deck.pkg.getXml(slide.partName);
    const sv = nsView(sdoc);
    const bf = backgroundBlip(sv, sdoc.root);
    if (!bf) continue;
    const before = cloneElement(bf);
    const srec = new Rec();
    if (!cropFill(srec, sv, bf, slideK)) continue;
    out.push({
      part: slide.partName,
      doc: sdoc,
      el: bf,
      before,
      summary: `Slide ${slide.index}: background picture cropped to the new slide shape`,
      undo: srec.done(),
      targets: [],
    });
  }
  return out;
}

/** Text-box defaults of `a:bodyPr` a placeholder would otherwise inherit from its layout. */
const BODY_DEFAULTS: Array<[string, string]> = [
  ['lIns', '91440'],
  ['tIns', '45720'],
  ['rIns', '91440'],
  ['bIns', '45720'],
  ['anchor', 't'],
  ['anchorCtr', '0'],
  ['wrap', 'square'],
  ['vert', 'horz'],
  ['rtlCol', '0'],
];
const AUTOFIT = new Set(['noAutofit', 'normAutofit', 'spAutoFit']);
const TITLES = new Set(['title', 'ctrTitle']);

/** A slide shape that is a plain text box (`p:sp`, not a placeholder, not grouped) with its parts. */
function textBox(deck: Deck, id: string) {
  const at = shapeAt(deck, id);
  const { ns, sEl, shape } = at;
  const why =
    shape.kind !== 'shape' || !ns.is(sEl, NS.P, 'sp')
      ? `is a ${shape.kind}, not a text box`
      : shape.placeholder
        ? 'is already a placeholder'
        : shape.parentId !== null
          ? 'is inside a group'
          : !ns.child(sEl, NS.P, 'txBody')
            ? 'has no text body'
            : null;
  if (why) fail(ErrorCode.OP_INVALID, `Shape ${id} ${why}`, { id });
  return { ...at, txBody: ns.child(sEl, NS.P, 'txBody')! };
}

/** Child order inside `a:pPr` (CT_TextParagraphProperties). */
export const PPR_ORDER = new Map<string, number>(
  [
    ['lnSpc'],
    ['spcBef'],
    ['spcAft'],
    ['buClrTx', 'buClr'],
    ['buSzTx', 'buSzPct', 'buSzPts'],
    ['buFontTx', 'buFont'],
    ['buNone', 'buAutoNum', 'buChar', 'buBlip'],
    ['tabLst'],
    ['defRPr'],
    ['extLst'],
  ].flatMap((names, rank) => names.map((n) => [n, rank] as [string, number])),
);
const BULLETS = new Set(['buNone', 'buAutoNum', 'buChar', 'buBlip']);
const FILLS = new Set(['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill']);

/** A colour element for a resolved colour, or null when it cannot be written as it was. */
function colourEl(ns: NsView, at: XmlElement, c: ResolvedColour): XmlElement | null {
  const ref = c.ref;
  const kids = c.transforms.map((t) =>
    aEl(ns, at, t.name, t.val === null ? [] : [['val', String(t.val)]]),
  );
  if (ref.kind === 'srgb') return aEl(ns, at, 'srgbClr', [['val', ref.value]], kids);
  if (ref.kind === 'scheme') return aEl(ns, at, 'schemeClr', [['val', ref.name]], kids);
  if (ref.kind === 'preset') return aEl(ns, at, 'prstClr', [['val', ref.name]], kids);
  if (ref.kind === 'system')
    return aEl(
      ns,
      at,
      'sysClr',
      [
        ['val', ref.name],
        ['lastClr', c.rgb],
      ],
      kids,
    );
  return null;
}

/**
 * Writes the paragraph and run properties a text box inherits (alignment, margins, spacing,
 * no bullet; size, bold, italic, underline, strike, caps, baseline, language, character
 * spacing, kerning, colour, fonts; the end mark's size)
 * onto its paragraphs and runs, so binding it to a placeholder does not change its look.
 */
function pinLook(deck: Deck, rec: Rec, ns: NsView, shape: Shape): void {
  const inherited = <T>(r: Resolved<T>, own: string): r is Resolved<T> & { value: T } =>
    r.source !== own && r.value !== undefined;
  for (const para of shape.paragraphs) {
    const rp = deck.resolveParagraph(para.id);
    const p = elementOf.get(para)!;
    let pPr = ns.child(p, NS.A, 'pPr');
    if (!pPr) {
      pPr = aEl(ns, p, 'pPr');
      rec.insert(p, pPr, 0);
    }
    const at = pPr;
    if (inherited(rp.alignment, 'paragraph')) rec.attr(at, 'algn', rp.alignment.value);
    if (inherited(rp.marginLeft, 'paragraph')) rec.attr(at, 'marL', String(rp.marginLeft.value));
    if (inherited(rp.indent, 'paragraph')) rec.attr(at, 'indent', String(rp.indent.value));
    if (inherited(rp.rtl, 'paragraph')) rec.attr(at, 'rtl', rp.rtl.value ? '1' : '0');
    for (const [local, r] of [
      ['lnSpc', rp.lineSpacing],
      ['spcBef', rp.spaceBefore],
      ['spcAft', rp.spaceAfter],
    ] as const) {
      if (!inherited(r, 'paragraph') || ns.child(at, NS.A, local)) continue;
      const v = r.value;
      const inner =
        v.unit === 'pct'
          ? aEl(ns, at, 'spcPct', [['val', String(Math.round(v.value * 100000))]])
          : aEl(ns, at, 'spcPts', [['val', String(Math.round(v.value * 100))]]);
      rec.insertOrdered(ns, at, aEl(ns, at, local, [], [inner]), PPR_ORDER);
    }
    const hasBullet = ns.children(at).some((c) => ns.uri(c) === NS.A && BULLETS.has(ns.local(c)));
    if (inherited(rp.bullet, 'paragraph') && rp.bullet.value.type === 'none' && !hasBullet)
      rec.insertOrdered(ns, at, aEl(ns, at, 'buNone'), PPR_ORDER);
    // the end mark sets the height of an empty paragraph (and can raise the last line)
    const endSize = deck.endParagraphSize(para.id);
    const end = ns.child(p, NS.A, 'endParaRPr');
    if (inherited(endSize, 'run')) {
      const sz = String(Math.round(endSize.value * 100));
      if (end) rec.attr(end, 'sz', sz);
      else rec.insert(p, aEl(ns, p, 'endParaRPr', [['sz', sz]]));
    }
    for (const run of para.runs) {
      if (run.kind === 'break') continue;
      const rr = deck.resolveRun(run.id);
      const r = elementOf.get(run)!;
      let rPr = ns.child(r, NS.A, 'rPr');
      if (!rPr) {
        rPr = aEl(ns, r, 'rPr');
        rec.insert(r, rPr, 0);
      }
      const e = rPr;
      if (inherited(rr.size, 'run')) rec.attr(e, 'sz', String(Math.round(rr.size.value * 100)));
      if (inherited(rr.bold, 'run')) rec.attr(e, 'b', rr.bold.value ? '1' : '0');
      if (inherited(rr.italic, 'run')) rec.attr(e, 'i', rr.italic.value ? '1' : '0');
      if (inherited(rr.underline, 'run')) rec.attr(e, 'u', rr.underline.value);
      if (inherited(rr.strike, 'run')) rec.attr(e, 'strike', rr.strike.value);
      if (inherited(rr.caps, 'run')) rec.attr(e, 'cap', rr.caps.value);
      if (inherited(rr.baseline, 'run'))
        rec.attr(e, 'baseline', String(Math.round(rr.baseline.value * 100000)));
      if (inherited(rr.lang, 'run')) rec.attr(e, 'lang', rr.lang.value);
      if (inherited(rr.charSpacing, 'run'))
        rec.attr(e, 'spc', String(Math.round(rr.charSpacing.value * 100)));
      if (inherited(rr.kern, 'run')) rec.attr(e, 'kern', String(Math.round(rr.kern.value * 100)));
      const hasFill = ns.children(e).some((c) => ns.uri(c) === NS.A && FILLS.has(ns.local(c)));
      if (inherited(rr.colour, 'run') && !hasFill) {
        const c = colourEl(ns, e, rr.colour.value);
        if (c) rec.insertOrdered(ns, e, aEl(ns, e, 'solidFill', [], [c]), RPR_ORDER);
      }
      for (const [local, f] of [
        ['latin', rr.fonts.latin],
        ['ea', rr.fonts.eastAsian],
        ['cs', rr.fonts.complexScript],
      ] as const)
        if (inherited(f, 'run') && f.value !== '' && !ns.child(e, NS.A, local))
          rec.insertOrdered(ns, e, aEl(ns, e, local, [['typeface', f.value]]), RPR_ORDER);
    }
  }
}

export function applySetPlaceholder(
  deck: Deck,
  op: Extract<Operation, { op: 'setPlaceholder' }>,
): Applied {
  const at = textBox(deck, op.id);
  const { ns, sEl, part, doc, slideIndex, txBody } = at;
  if (!deck.resolveShape(op.id).bounds.value || !xfrmElementOf(ns, sEl))
    fail(ErrorCode.OP_INVALID, `Shape ${op.id} has no position of its own`, { id: op.id });
  const slide = deck.slides[slideIndex - 1]!;
  const group = (t: string | undefined): string | undefined => (t && TITLES.has(t) ? 'title' : t);
  if (slide.shapes.some((s) => group(s.placeholder?.type) === group(op.type)))
    fail(ErrorCode.OP_INVALID, `Slide ${slideIndex} already has a ${op.type} placeholder`, {
      id: op.id,
      type: op.type,
    });
  const source =
    slide.layoutPart && deck.softXml(slide.layoutPart)
      ? deck.partShapes(slide.layoutPart).find((s) => s.placeholder?.type === op.type)
      : undefined;
  if (!source)
    fail(ErrorCode.OP_INVALID, `The layout of slide ${slideIndex} has no ${op.type} placeholder`, {
      id: op.id,
      type: op.type,
    });
  const before = cloneElement(sEl);
  const rec = new Rec();
  pinLook(deck, rec, ns, at.shape);
  const nvSpPr = ns.child(sEl, NS.P, 'nvSpPr');
  const nvPr = nvSpPr && ns.child(nvSpPr, NS.P, 'nvPr');
  if (!nvSpPr || !nvPr)
    return fail(ErrorCode.OP_INVALID, `Shape ${op.id} has no non-visual properties`, {
      id: op.id,
    });
  const attrs: Array<[string, string]> = [['type', op.type]];
  const idx = source!.placeholder!.idx;
  if (idx !== null) attrs.push(['idx', String(idx)]);
  rec.insert(nvPr, named(qname(ns, nvPr, NS.P, 'ph', 'p'), attrs), 0);
  const cNvSpPr = ns.child(nvSpPr, NS.P, 'cNvSpPr');
  if (cNvSpPr) rec.attr(cNvSpPr, 'txBox', undefined);
  let bodyPr = ns.child(txBody, NS.A, 'bodyPr');
  if (!bodyPr) {
    bodyPr = aEl(ns, txBody, 'bodyPr');
    rec.insert(txBody, bodyPr, 0);
  }
  for (const [k, v] of BODY_DEFAULTS) if (ns.attr(bodyPr, k) === undefined) rec.attr(bodyPr, k, v);
  const kids = bodyPr.children.filter((c): c is XmlElement => c.type === 'element');
  if (!kids.some((c) => ns.uri(c) === NS.A && AUTOFIT.has(ns.local(c)))) {
    const warp = kids.find((c) => ns.is(c, NS.A, 'prstTxWarp'));
    rec.insert(bodyPr, aEl(ns, bodyPr, 'noAutofit'), warp ? bodyPr.children.indexOf(warp) + 1 : 0);
  }
  return {
    part,
    doc,
    el: sEl,
    before,
    summary: `Slide ${slideIndex} shape ${op.id}${at.shape.name ? ` "${at.shape.name}"` : ''}: now the slide's ${op.type} placeholder`,
    undo: rec.done(),
    targets: [op.id],
  };
}

/** `cNvPr` ids an animation in the part's timing targets. */
function animatedIds(ns: NsView, root: XmlElement): Set<string> {
  const out = new Set<string>();
  const walk = (e: XmlElement, inTiming: boolean): void => {
    const timing = inTiming || ns.is(e, NS.P, 'timing');
    if (timing) {
      const id = ns.attr(e, 'spid');
      if (id !== undefined) out.add(id);
    }
    for (const c of ns.children(e)) walk(c, timing);
  };
  walk(root, false);
  return out;
}

/**
 * Why `mergeTextBoxes` would refuse these boxes (or would lose something), or null when they
 * can be merged: they must be plain text boxes on one slide with a position of their own, not
 * rotated, not animated, drawn alike (same `p:spPr` apart from the position, same `p:style`:
 * a fill or outline must not spread over the other lines or vanish), and the boxes that go
 * must have no alt text and no click or hover action of their own.
 */
export function mergeTextBoxesProblem(deck: Deck, ids: readonly string[]): string | null {
  try {
    mergeBoxes(deck, ids);
    return null;
  } catch (e) {
    if (e instanceof PptxError) return e.message;
    throw e;
  }
}

function mergeBoxes(deck: Deck, ids: readonly string[]) {
  if (ids.length < 2) fail(ErrorCode.OP_INVALID, 'At least two text boxes are needed', { ids });
  const boxes = ids.map((id) => textBox(deck, id));
  const first = boxes[0]!;
  const { ns, doc, slideIndex } = first;
  if (boxes.some((b) => b.slideIndex !== slideIndex))
    fail(ErrorCode.OP_INVALID, 'Text boxes to merge must be on one slide', { ids });
  const animated = animatedIds(ns, doc.root);
  const look = deck.shapeStyleKey(first.shape.id);
  const bounds: Bounds[] = [];
  for (const b of boxes) {
    const r = deck.resolveShape(b.shape.id);
    const nv = ns.child(b.sEl, NS.P, 'nvSpPr');
    const cNvPr = nv && ns.child(nv, NS.P, 'cNvPr');
    const later = b !== first;
    const why =
      !r.bounds.value || !xfrmElementOf(ns, b.sEl)
        ? 'has no position of its own'
        : r.rotation.value !== 0
          ? 'is rotated'
          : animated.has(String(b.shape.nvId))
            ? 'is animated'
            : deck.shapeStyleKey(b.shape.id) !== look
              ? 'is drawn differently (fill, outline, effects or shape style)'
              : later && b.shape.altText
                ? 'has alt text of its own'
                : later &&
                    cNvPr &&
                    (ns.child(cNvPr, NS.A, 'hlinkClick') || ns.child(cNvPr, NS.A, 'hlinkHover'))
                  ? 'has a click or hover action of its own'
                  : null;
    if (why) fail(ErrorCode.OP_INVALID, `Shape ${b.shape.id} ${why}`, { id: b.shape.id });
    bounds.push(r.bounds.value!);
  }
  return { boxes, first, bounds };
}

export function applyMergeTextBoxes(
  deck: Deck,
  op: Extract<Operation, { op: 'mergeTextBoxes' }>,
): Applied {
  const { boxes, first, bounds } = mergeBoxes(deck, op.ids);
  const { ns, doc, part, slideIndex } = first;
  const union = {
    x: Math.min(...bounds.map((b) => b.x)),
    y: Math.min(...bounds.map((b) => b.y)),
    r: Math.max(...bounds.map((b) => b.x + b.cx)),
    b: Math.max(...bounds.map((b) => b.y + b.cy)),
  };
  const beforeXml = boxes.map((b) => serializeElement(b.sEl)).join('');
  const before = cloneElement(first.sEl);
  const rec = new Rec();
  for (const b of boxes.slice(1))
    for (const p of ns.children(b.txBody, NS.A, 'p')) rec.insert(first.txBody, cloneElement(p));
  const removal = removeShapes(
    rec,
    ns,
    doc,
    boxes.slice(1).map((b) => b.shape),
  );
  writeXfrm(
    rec,
    ns,
    xfrmElementOf(ns, first.sEl)!,
    {
      x: union.x,
      y: union.y,
      cx: union.r - union.x,
      cy: union.b - union.y,
    },
    true,
  );
  return {
    part,
    doc,
    el: first.sEl,
    before,
    beforeXml,
    summary: `Slide ${slideIndex}: text boxes ${op.ids.slice(1).join(', ')} merged into ${first.shape.id}`,
    undo: rec.done(),
    targets: [...op.ids],
    notes: removal.notes,
    droppedRels: removal.rels,
  };
}
