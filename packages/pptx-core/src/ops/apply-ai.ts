import { PPR_ORDER } from './apply-layout.js';
import { ErrorCode } from '../errors.js';
import type { Deck } from '../model/deck.js';
import { NS } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import type { Autofit } from '../model/types.js';
import type { XmlElement, XmlNode } from '../xml/tree.js';
import { aEl, cloneElement, el, fail, named, qname, Rec } from './kit.js';
import type { Applied } from './kit.js';
import { lookup, paragraphAt, slideOf } from './apply-text.js';
import type { Operation, TextFit } from './types.js';

/** Office 2017 decorative-mark namespace and its `a:ext` uri. */
export const ADEC = 'http://schemas.microsoft.com/office/drawing/2017/decorative';
export const DECORATIVE_EXT_URI = '{C183D7F6-B498-43B3-948B-1728B52AA6E4}';

/** Sets or clears the decorative mark inside a `p:cNvPr` (recorded in `rec`). */
export function setDecorative(rec: Rec, ns: NsView, cNvPr: XmlElement, on: boolean): void {
  const extLst = ns.child(cNvPr, NS.A, 'extLst');
  const exts = extLst ? ns.children(extLst, NS.A, 'ext') : [];
  const holder = exts.find((e) => ns.child(e, ADEC, 'decorative'));
  if (on) {
    if (holder) {
      rec.attr(ns.child(holder, ADEC, 'decorative')!, 'val', '1');
      return;
    }
    const mark = named('adec:decorative', [
      ['xmlns:adec', ADEC],
      ['val', '1'],
    ]);
    const ext = named(qname(ns, cNvPr, NS.A, 'ext', 'a'), [['uri', DECORATIVE_EXT_URI]], [mark]);
    if (extLst) rec.insert(extLst, ext);
    else rec.insert(cNvPr, aEl(ns, cNvPr, 'extLst', [], [ext]));
    return;
  }
  if (!holder || !extLst) return;
  rec.remove(extLst, holder);
  if (!extLst.children.some((c) => c.type === 'element')) {
    rec.remove(cNvPr, extLst);
    if (cNvPr.children.length === 0) cNvPr.selfClosing = true;
  }
}

const isRunEl = (ns: NsView, c: XmlNode): boolean =>
  c.type === 'element' && ns.uri(c) === NS.A && ['r', 'br', 'fld'].includes(ns.local(c));

/** A run that carries a click or hover hyperlink. */
function isLinkRun(ns: NsView, r: XmlElement): boolean {
  const rPr = ns.child(r, NS.A, 'rPr');
  return !!rPr && !!(ns.child(rPr, NS.A, 'hlinkClick') || ns.child(rPr, NS.A, 'hlinkMouseOver'));
}

/** A copy of run properties for new text: the stale spelling and dirty flags are dropped. */
function freshRPr(rPr: XmlElement | undefined): XmlElement | undefined {
  if (!rPr) return undefined;
  const copy = cloneElement(rPr);
  copy.attrs = copy.attrs.filter(([k]) => k !== 'err' && k !== 'dirty');
  return copy;
}

/** Replaces the run elements of `p` with `runs`, keeping `a:pPr`, `a:endParaRPr` and the rest. */
function setRuns(rec: Rec, ns: NsView, p: XmlElement, runs: XmlNode[]): void {
  const first = p.children.findIndex((c) => isRunEl(ns, c));
  const kept = p.children.filter((c) => !isRunEl(ns, c));
  let at: number;
  if (first >= 0) at = p.children.slice(0, first).filter((c) => !isRunEl(ns, c)).length;
  else {
    const end = kept.findIndex(
      (c) =>
        c.type === 'element' &&
        ns.uri(c) === NS.A &&
        (ns.local(c) === 'endParaRPr' || ns.local(c) === 'extLst'),
    );
    at = end >= 0 ? end : kept.length;
  }
  rec.setChildren(p, [...kept.slice(0, at), ...runs, ...kept.slice(at)]);
}

export function applyReplaceParagraphText(
  deck: Deck,
  op: Extract<Operation, { op: 'replaceParagraphText' }>,
): Applied {
  const { part, doc, ns, p, para, slideIndex } = paragraphAt(deck, op.paragraphId);
  const runs = para.runs.map((run) => ({ run, el: elementOf.get(run)! }));
  const old = para.runs.map((r) => r.text).join('');
  // links and fields stay as they are, found in the new text verbatim and in order
  const anchors = runs.filter(
    (x) => x.run.kind === 'field' || (x.run.kind === 'text' && isLinkRun(ns, x.el)),
  );
  const pieces: Array<string | XmlElement> = [];
  let pos = 0;
  for (const a of anchors) {
    const what = a.run.kind === 'field' ? 'field' : 'link';
    if (a.run.text === '') {
      if (what === 'field')
        fail(ErrorCode.OP_INVALID, `Paragraph ${op.paragraphId} has an empty field`, {
          id: op.paragraphId,
        });
      continue; // an empty link run shows nothing: dropped
    }
    const at = op.text.indexOf(a.run.text, pos);
    if (at < 0)
      fail(
        ErrorCode.OP_INVALID,
        `New text of ${op.paragraphId} must keep the ${what} "${a.run.text}" (in order)`,
        { id: op.paragraphId, missing: a.run.text },
      );
    if (at > pos) pieces.push(op.text.slice(pos, at));
    pieces.push(a.el);
    pos = at + a.run.text.length;
  }
  if (pos < op.text.length) pieces.push(op.text.slice(pos));

  const base = runs.find((x) => x.run.kind === 'text' && !isLinkRun(ns, x.el));
  if (!base && pieces.some((x) => typeof x === 'string' && x.replace(/\n/g, '') !== ''))
    fail(
      ErrorCode.OP_INVALID,
      `Paragraph ${op.paragraphId} has no plain text run to take formatting from`,
      { id: op.paragraphId },
    );
  const rPr = freshRPr(base && ns.child(base.el, NS.A, 'rPr'));
  const oldBreak = runs.find((x) => x.run.kind === 'break');
  const newBreak = (): XmlElement => {
    if (oldBreak) return cloneElement(oldBreak.el);
    const r = rPr ? cloneElement(rPr) : undefined;
    return el(p, 'br', [], r ? [r] : []);
  };
  const out: XmlNode[] = [];
  for (const piece of pieces) {
    if (typeof piece !== 'string') {
      out.push(piece);
      continue;
    }
    piece.split('\n').forEach((line, i) => {
      if (i > 0) out.push(newBreak());
      if (line === '') return;
      const t = el(p, 't', [], [{ type: 'text', value: line }]);
      out.push(el(p, 'r', [], rPr ? [cloneElement(rPr), t] : [t]));
    });
  }
  const before = cloneElement(p);
  const rec = new Rec();
  setRuns(rec, ns, p, out);
  return {
    part,
    doc,
    el: p,
    before,
    summary: `Slide ${slideIndex} paragraph ${op.paragraphId}: "${old}" → "${op.text}"`,
    undo: rec.done(),
    targets: para.runs.map((r) => r.id),
    local: p,
    runsOf: op.paragraphId,
  };
}

const AUTOFIT = new Set(['noAutofit', 'normAutofit', 'spAutoFit']);
const pct = (fraction: number): string => `${Math.round(fraction * 100000) / 1000}%`;

/** A fit in words, e.g. `shrink 70%, line spacing -10%`. */
export function describeFit(f: Autofit | null | undefined): string {
  if (!f || f.type === 'none') return 'none';
  if (f.type === 'shape') return 'resize shape';
  return `shrink ${pct(f.fontScale)}${f.lineSpacingReduction > 0 ? `, line spacing -${pct(f.lineSpacingReduction)}` : ''}`;
}

export const fitOf = (f: TextFit): Autofit => ({
  type: 'normal',
  fontScale: Math.round(f.fontScale * 1000) / 100000,
  lineSpacingReduction: Math.round((f.lnSpcReduction ?? 0) * 1000) / 100000,
});

export function applyTextFit(deck: Deck, op: Extract<Operation, { op: 'setTextFit' }>): Applied {
  const shape = lookup(() => deck.getShape(op.id), op.id, 'shape');
  const { part, doc, ns, slideIndex } = slideOf(deck, op.id);
  const sEl = elementOf.get(shape)!;
  const txBody = ns.is(sEl, NS.P, 'sp') ? ns.child(sEl, NS.P, 'txBody') : undefined;
  if (!txBody) return fail(ErrorCode.OP_INVALID, `Shape ${op.id} has no text body`, { id: op.id });
  const from = describeFit(deck.resolveShape(op.id).autofit.value);
  const rec = new Rec();
  let bodyPr = ns.child(txBody, NS.A, 'bodyPr');
  const created = !bodyPr;
  const before = bodyPr ? cloneElement(bodyPr) : undefined;
  if (!bodyPr) {
    bodyPr = aEl(ns, txBody, 'bodyPr');
    rec.insert(txBody, bodyPr, 0);
  }
  const own = created ? undefined : ns.children(bodyPr, NS.A).find((c) => AUTOFIT.has(ns.local(c)));
  const notes: string[] = [];
  let to: string;
  if (op.fit === null) {
    if (own && ns.local(own) === 'normAutofit') {
      rec.remove(bodyPr, own);
      if (bodyPr.children.length === 0) bodyPr.selfClosing = true;
    } else notes.push('The shape had no shrink-on-overflow fit; nothing changed');
    to = 'no own shrink fit';
  } else {
    const attrs: Array<[string, string]> = [
      ['fontScale', String(Math.round(op.fit.fontScale * 1000))],
    ];
    const lnSpc = Math.round((op.fit.lnSpcReduction ?? 0) * 1000);
    if (lnSpc > 0) attrs.push(['lnSpcReduction', String(lnSpc)]);
    const fit = created ? el(bodyPr, 'normAutofit', attrs) : aEl(ns, bodyPr, 'normAutofit', attrs);
    if (own) {
      const children = [...bodyPr.children];
      children[children.indexOf(own)] = fit;
      rec.setChildren(bodyPr, children);
    } else if (created) rec.setChildren(bodyPr, [fit]);
    else {
      const warp = ns.child(bodyPr, NS.A, 'prstTxWarp');
      rec.insert(bodyPr, fit, warp ? bodyPr.children.indexOf(warp) + 1 : 0);
    }
    to = describeFit(fitOf(op.fit));
  }
  return {
    part,
    doc,
    el: bodyPr,
    before: before ?? bodyPr,
    ...(created ? { beforeXml: '' } : {}),
    summary: `Slide ${slideIndex} shape ${op.id}: text fit ${from} → ${to}`,
    undo: rec.done(),
    targets: [op.id],
    notes,
    local: sEl,
  };
}

export function applyParagraphRtl(
  deck: Deck,
  op: Extract<Operation, { op: 'setParagraphRtl' }>,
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
  rec.attr(pPr, 'rtl', op.rtl ? '1' : '0');
  return {
    part,
    doc,
    el: pPr,
    before: before ?? pPr,
    ...(created ? { beforeXml: '' } : {}),
    summary: `Slide ${slideIndex} paragraph ${op.paragraphId}: right-to-left ${op.rtl ? 'on' : 'off'}`,
    undo: rec.done(),
    local: p,
  };
}

/** `setParagraphProps`: alignment, margin, indent and spacing on the paragraph's own `a:pPr`. */
export function applyParagraphProps(
  deck: Deck,
  op: Extract<Operation, { op: 'setParagraphProps' }>,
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
  const at = pPr;
  if (op.alignment !== undefined) rec.attr(at, 'algn', op.alignment);
  if (op.marginLeft !== undefined) rec.attr(at, 'marL', String(Math.round(op.marginLeft)));
  if (op.indent !== undefined) rec.attr(at, 'indent', String(Math.round(op.indent)));
  for (const [local, pt] of [
    ['spcBef', op.spaceBeforePt],
    ['spcAft', op.spaceAfterPt],
  ] as const) {
    if (pt === undefined) continue;
    const old = ns.child(at, NS.A, local);
    if (old) rec.remove(at, old);
    const inner = aEl(ns, at, 'spcPts', [['val', String(Math.round(pt * 100))]]);
    rec.insertOrdered(ns, at, aEl(ns, at, local, [], [inner]), PPR_ORDER);
  }
  const what = [
    op.alignment !== undefined ? `alignment ${op.alignment}` : '',
    op.marginLeft !== undefined ? `margin ${op.marginLeft}` : '',
    op.indent !== undefined ? `indent ${op.indent}` : '',
    op.spaceBeforePt !== undefined ? `space before ${op.spaceBeforePt} pt` : '',
    op.spaceAfterPt !== undefined ? `space after ${op.spaceAfterPt} pt` : '',
  ].filter(Boolean);
  return {
    part,
    doc,
    el: pPr,
    before: before ?? pPr,
    ...(created ? { beforeXml: '' } : {}),
    summary: `Slide ${slideIndex} paragraph ${op.paragraphId}: ${what.join(', ')}`,
    undo: rec.done(),
    local: p,
  };
}
