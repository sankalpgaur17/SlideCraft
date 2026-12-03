import { ErrorCode, PptxError } from '../errors.js';
import type { Deck } from '../model/deck.js';
import { elementAtPath } from '../model/font-origin.js';
import { parseId } from '../model/ids.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import type { Paragraph, Run } from '../model/types.js';
import type { XmlDocument, XmlElement, XmlNode } from '../xml/tree.js';
import { aEl, cloneElement, el, fail, OWNER_LABEL, Rec, RPR_ORDER, xmlOf } from './kit.js';
import type { Applied } from './kit.js';
import type { ColourSpec, FontTarget, Operation } from './types.js';

/** Fill choices inside `a:rPr`, `a:spPr` and `a:ln`. */
export const FILL_LOCALS = new Set([
  'noFill',
  'solidFill',
  'gradFill',
  'blipFill',
  'pattFill',
  'grpFill',
]);
const COLOUR_LOCALS = new Set(['scrgbClr', 'srgbClr', 'hslClr', 'sysClr', 'schemeClr', 'prstClr']);

export interface SlideEl {
  part: string;
  doc: XmlDocument;
  ns: NsView;
  slideIndex: number;
}

function slideOf(deck: Deck, id: string): SlideEl {
  const parsed = parseId(id);
  const slide = parsed ? deck.slides[parsed.slideIndex - 1] : undefined;
  if (!slide) return fail(ErrorCode.OP_TARGET_NOT_FOUND, `No slide for id "${id}"`, { id });
  const doc = deck.pkg.getXml(slide.partName);
  return { part: slide.partName, doc, ns: nsView(doc), slideIndex: slide.index };
}

function lookup<T>(get: () => T, id: string, what: string): T {
  try {
    return get();
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    return fail(ErrorCode.OP_TARGET_NOT_FOUND, `No ${what} with id "${id}"`, { id });
  }
}

/** A run of a slide with its element. */
export function runAt(deck: Deck, id: string): SlideEl & { run: Run; r: XmlElement } {
  const run = lookup(() => deck.getRun(id), id, 'run');
  return { ...slideOf(deck, id), run, r: elementOf.get(run)! };
}

function paragraphAt(deck: Deck, id: string): SlideEl & { para: Paragraph; p: XmlElement } {
  const para = lookup(() => deck.getParagraph(id), id, 'paragraph');
  return { ...slideOf(deck, id), para, p: elementOf.get(para)! };
}

/** The run's `a:rPr`, created (recorded) as its first child when missing. */
function ensureRPr(rec: Rec, ns: NsView, r: XmlElement): XmlElement {
  const rPr = ns.child(r, NS.A, 'rPr');
  if (rPr) return rPr;
  const created = el(r, 'rPr');
  rec.insert(r, created, 0);
  return created;
}

const fmtPt = (v: number | undefined): string =>
  v === undefined ? 'unknown' : `${Math.round(v * 100) / 100} pt`;

const SIZE_HOLDERS = new Set(['rPr', 'defRPr']);

export function applyFontSize(deck: Deck, op: Extract<Operation, { op: 'setFontSize' }>): Applied {
  const sz = String(Math.round(op.size * 100));
  const rec = new Rec();
  if (op.target.kind === 'run') {
    const id = op.target.id;
    const { part, doc, ns, r, slideIndex } = runAt(deck, id);
    const from = deck.resolveRun(id).size.value;
    const before = cloneElement(r);
    rec.attr(ensureRPr(rec, ns, r), 'sz', sz);
    return {
      part,
      doc,
      el: r,
      before,
      summary: `Slide ${slideIndex} run ${id}: size ${fmtPt(from)} → ${fmtPt(op.size)}`,
      undo: rec.done(),
    };
  }
  const t = op.target as Extract<FontTarget, { kind: 'level' }>;
  const doc = xmlOf(deck, t.part);
  const ns = nsView(doc);
  const holder = elementAtPath(doc, t.path);
  if (!holder || ns.uri(holder) !== NS.A || !SIZE_HOLDERS.has(ns.local(holder)))
    fail(ErrorCode.OP_TARGET_NOT_FOUND, `No size holder at ${t.part} [${t.path.join(',')}]`, {
      part: t.part,
      path: t.path,
    });
  const before = cloneElement(holder!);
  const raw = ns.attr(holder!, 'sz');
  rec.attr(holder!, 'sz', sz);
  const where = `${OWNER_LABEL[t.owner]}${t.level === null ? '' : ` level ${t.level + 1}`} (${t.part})`;
  return {
    part: t.part,
    doc,
    el: holder!,
    before,
    summary: `${where}: size ${fmtPt(raw === undefined ? undefined : Number(raw) / 100)} → ${fmtPt(op.size)}`,
    undo: rec.done(),
  };
}

/**
 * A `a:solidFill` holding the colour, named with `parent`'s prefix; with `keepFrom`, the old
 * colour element's transforms are copied.
 */
export function solidFill(
  ns: NsView,
  parent: XmlElement,
  colour: ColourSpec,
  keepFrom: XmlElement | undefined,
): XmlElement {
  const fill = aEl(ns, parent, 'solidFill');
  const transforms: XmlNode[] = [];
  const old = keepFrom && ns.children(keepFrom).find((c) => COLOUR_LOCALS.has(ns.local(c)));
  if (old) for (const c of ns.children(old)) transforms.push(cloneElement(c));
  const c =
    'scheme' in colour
      ? el(fill, 'schemeClr', [['val', colour.scheme]], transforms)
      : el(fill, 'srgbClr', [['val', colour.srgb.toUpperCase()]], transforms);
  fill.children = [c];
  fill.selfClosing = false;
  return fill;
}

export const describeColour = (c: ColourSpec): string =>
  'scheme' in c ? `theme colour ${c.scheme}` : `#${c.srgb.toUpperCase()}`;

/** Replaces the fill choice of `holder` (snapshotted), or inserts one via `insert`. */
export function replaceFill(
  rec: Rec,
  ns: NsView,
  holder: XmlElement,
  colour: ColourSpec,
  keep: boolean,
  insert: (fill: XmlElement) => void,
): string {
  const old = ns.children(holder, NS.A).find((c) => FILL_LOCALS.has(ns.local(c)));
  const keepFrom = keep && old && ns.local(old) === 'solidFill' ? old : undefined;
  const fill = solidFill(ns, holder, colour, keepFrom);
  if (old) {
    const children = [...holder.children];
    children[children.indexOf(old)] = fill;
    rec.setChildren(holder, children);
    return ns.local(old);
  }
  insert(fill);
  return 'none';
}

export function applyRunColour(
  deck: Deck,
  op: Extract<Operation, { op: 'setColour' }>,
  id: string,
): Applied {
  const { part, doc, ns, r, run, slideIndex } = runAt(deck, id);
  if (run.kind === 'break') fail(ErrorCode.OP_INVALID, `Run ${id} is a line break`, { id });
  const from = deck.resolveRun(id).colour.value?.rgb;
  const before = cloneElement(r);
  const rec = new Rec();
  const rPr = ensureRPr(rec, ns, r);
  replaceFill(rec, ns, rPr, op.colour, op.keepTransforms ?? false, (fill) =>
    rec.insertOrdered(ns, rPr, fill, RPR_ORDER),
  );
  return {
    part,
    doc,
    el: r,
    before,
    summary: `Slide ${slideIndex} run ${id}: text colour ${from ? `#${from}` : 'unknown'} → ${describeColour(op.colour)}`,
    undo: rec.done(),
  };
}

const HIGH = /[\ud800-\udbff]/;
const LOW = /[\udc00-\udfff]/;
/** True when offset `i` falls between the two halves of a surrogate pair. */
const splitsPair = (s: string, i: number): boolean =>
  i > 0 && i < s.length && HIGH.test(s[i - 1]!) && LOW.test(s[i]!);

/** Sets the text of a run element's `a:t` (created when missing). */
function setRunText(rec: Rec, ns: NsView, r: XmlElement, text: string): void {
  let t = ns.child(r, NS.A, 't');
  if (!t) {
    t = el(r, 't');
    rec.insert(r, t);
  }
  rec.setChildren(t, text === '' ? [] : [{ type: 'text', value: text }]);
}

export function applyReplaceText(
  deck: Deck,
  op: Extract<Operation, { op: 'replaceText' }>,
): Applied {
  const { part, doc, ns, r, run, slideIndex } = runAt(deck, op.runId);
  if (run.kind !== 'text')
    fail(ErrorCode.OP_INVALID, `Run ${op.runId} is a ${run.kind}, not text`, { id: op.runId });
  const old = run.text;
  if (op.to > old.length || splitsPair(old, op.from) || splitsPair(old, op.to))
    fail(ErrorCode.OP_INVALID, `Range ${op.from}-${op.to} does not fit run ${op.runId}`, {
      id: op.runId,
      length: old.length,
    });
  const before = cloneElement(r);
  const rec = new Rec();
  setRunText(rec, ns, r, old.slice(0, op.from) + op.text + old.slice(op.to));
  return {
    part,
    doc,
    el: r,
    before,
    summary: `Slide ${slideIndex} run ${op.runId}: "${old.slice(op.from, op.to)}" → "${op.text}"`,
    undo: rec.done(),
    targets: [op.runId],
  };
}

export function applyReplaceInParagraph(
  deck: Deck,
  op: Extract<Operation, { op: 'replaceInParagraph' }>,
): Applied {
  const { part, doc, ns, p, para, slideIndex } = paragraphAt(deck, op.paragraphId);
  const full = para.runs.map((r) => r.text).join('');
  if (op.end > full.length || splitsPair(full, op.start) || splitsPair(full, op.end))
    fail(
      ErrorCode.OP_INVALID,
      `Range ${op.start}-${op.end} does not fit paragraph ${op.paragraphId}`,
      { id: op.paragraphId, length: full.length },
    );
  // segments of each run in the paragraph text
  let pos = 0;
  const segs = para.runs.map((run) => {
    const s = { run, start: pos, end: pos + run.text.length };
    pos = s.end;
    return s;
  });
  const empty = op.start === op.end;
  const affected = segs.filter((s) => (empty ? false : s.start < op.end && s.end > op.start));
  if (empty) {
    // insertion: the text run ending at the point, else the one starting there
    const host =
      segs.find((s) => s.run.kind === 'text' && s.start < op.start && s.end >= op.start) ??
      segs.find((s) => s.run.kind === 'text' && s.start === op.start) ??
      segs.find((s) => s.run.kind === 'text' && s.end === op.start);
    if (host) affected.push(host);
  }
  const first = affected.find((s) => s.run.kind === 'text');
  if (!first && (op.text !== '' || affected.length === 0))
    fail(ErrorCode.OP_INVALID, `No text run in range ${op.start}-${op.end} of ${op.paragraphId}`, {
      id: op.paragraphId,
    });
  for (const s of affected)
    if (s.run.kind !== 'text' && (s.start < op.start || s.end > op.end))
      fail(
        ErrorCode.OP_INVALID,
        `Range ${op.start}-${op.end} cuts through ${s.run.kind} ${s.run.id}`,
        { id: s.run.id },
      );
  const before = cloneElement(p);
  const rec = new Rec();
  for (const s of affected) {
    const r = elementOf.get(s.run)!;
    if (s.run.kind !== 'text') {
      rec.remove(p, r);
      continue;
    }
    const ls = Math.max(op.start, s.start) - s.start;
    const le = Math.min(op.end, s.end) - s.start;
    const t = s.run.text;
    if (s === first) setRunText(rec, ns, r, t.slice(0, ls) + op.text + t.slice(le));
    else if (ls === 0 && le === t.length) rec.remove(p, r);
    else setRunText(rec, ns, r, t.slice(0, ls) + t.slice(le));
  }
  return {
    part,
    doc,
    el: p,
    before,
    summary: `Slide ${slideIndex} paragraph ${op.paragraphId}: "${full.slice(op.start, op.end)}" → "${op.text}"`,
    undo: rec.done(),
    targets: para.runs.map((r) => r.id),
  };
}

export function applyAltText(deck: Deck, op: Extract<Operation, { op: 'setAltText' }>): Applied {
  const shape = lookup(() => deck.getShape(op.id), op.id, 'shape');
  const { part, doc, ns, slideIndex } = slideOf(deck, op.id);
  const sEl = elementOf.get(shape)!;
  const nv = ns
    .children(sEl, NS.P)
    .find((c) => ns.local(c).startsWith('nv') && ns.local(c).endsWith('Pr'));
  const cNvPr = nv && ns.child(nv, NS.P, 'cNvPr');
  if (!cNvPr)
    return fail(ErrorCode.OP_INVALID, `Shape ${op.id} has no non-visual properties`, {
      id: op.id,
    });
  const before = cloneElement(cNvPr);
  const rec = new Rec();
  rec.attr(cNvPr, 'descr', op.text ?? undefined);
  return {
    part,
    doc,
    el: cNvPr,
    before,
    summary: `Slide ${slideIndex} shape ${op.id}: alt text ${op.text === null ? 'removed' : `set to "${op.text}"`}`,
    undo: rec.done(),
    targets: [op.id],
  };
}

export { slideOf, lookup };
