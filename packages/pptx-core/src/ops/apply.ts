import { ErrorCode, PptxError } from '../errors.js';
import { setPartXml } from '../internal.js';
import type { Deck } from '../model/deck.js';
import { elementAtPath } from '../model/font-origin.js';
import { parseId } from '../model/ids.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import type { XmlDocument, XmlElement, XmlNode } from '../xml/tree.js';
import type { FontCollection, FontSlot, FontTarget, Operation } from './types.js';

/**
 * How to undo one applied change, by element identity and touching nothing else: restore the
 * attributes of an edited element in place, or remove an inserted child from its parent.
 */
export type UndoStep =
  | { kind: 'attrs'; el: XmlElement; attrs: Array<[string, string]> }
  | { kind: 'insert'; parent: XmlElement; child: XmlElement; selfClosing: boolean };

/**
 * What an applier changed: the edited element (for the change record), a structural copy of it
 * from before, a summary, and the precise undo step.
 */
export interface Applied {
  part: string;
  doc: XmlDocument;
  el: XmlElement;
  before: XmlElement;
  summary: string;
  undo: UndoStep;
}

/** The element an undo step is about: the edited element or the inserted child. */
export const anchorOf = (u: UndoStep): XmlElement => (u.kind === 'attrs' ? u.el : u.child);

const attrsStep = (el: XmlElement): UndoStep => ({
  kind: 'attrs',
  el,
  attrs: el.attrs.map(([k, v]) => [k, v] as [string, string]),
});

const SLOT_LOCAL: Record<FontSlot, string> = {
  latin: 'latin',
  eastAsian: 'ea',
  complexScript: 'cs',
};
const THEME_REF = /^\+(mj|mn)-(lt|ea|cs)$/;

/** DrawingML child order inside `a:rPr` / `a:defRPr` (CT_TextCharacterProperties). */
const RPR_ORDER = new Map<string, number>(
  [
    ['ln'],
    ['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill'],
    ['effectLst', 'effectDag'],
    ['highlight'],
    ['uLnTx', 'uLn'],
    ['uFillTx', 'uFill'],
    ['latin'],
    ['ea'],
    ['cs'],
    ['sym'],
    ['hlinkClick'],
    ['hlinkMouseOver'],
    ['rtl'],
    ['extLst'],
  ].flatMap((names, rank) => names.map((n) => [n, rank] as [string, number])),
);
/** Child order inside a font collection (`a:majorFont`, `a:minorFont`, table style `a:font`). */
const COLLECTION_ORDER = new Map<string, number>([
  ['latin', 0],
  ['ea', 1],
  ['cs', 2],
  ['font', 3],
  ['extLst', 4],
]);

const fail = (code: ErrorCode, message: string, detail?: Record<string, unknown>): never => {
  throw new PptxError(code, message, detail);
};

/** Structural deep copy of an element. */
export function cloneElement(el: XmlElement): XmlElement {
  const copy = (n: XmlNode): XmlNode => (n.type === 'element' ? cloneElement(n) : { ...n });
  return {
    type: 'element',
    name: el.name,
    attrs: el.attrs.map(([k, v]) => [k, v] as [string, string]),
    children: el.children.map(copy),
    selfClosing: el.selfClosing,
  };
}

function contains(outer: XmlElement, inner: XmlElement): boolean {
  for (const c of outer.children)
    if (c.type === 'element' && (c === inner || contains(c, inner))) return true;
  return false;
}

/**
 * Undoes one step in place. The element (or the parent and inserted child) must still be in
 * `doc`; otherwise the deck was changed outside the session and `EDIT_UNDO_FAILED` is thrown.
 */
export function undoStep(doc: XmlDocument, u: UndoStep, detail: Record<string, unknown>): void {
  const holder = u.kind === 'attrs' ? u.el : u.parent;
  const inTree = holder === doc.root || contains(doc.root, holder);
  const at = u.kind === 'insert' ? u.parent.children.indexOf(u.child) : 0;
  if (!inTree || at < 0)
    fail(
      ErrorCode.EDIT_UNDO_FAILED,
      'Cannot undo: the changed element is no longer in its part',
      detail,
    );
  if (u.kind === 'attrs') {
    u.el.attrs = u.attrs.map(([k, v]) => [k, v] as [string, string]);
    return;
  }
  u.parent.children.splice(at, 1);
  if (u.parent.children.length === 0)
    u.parent.selfClosing = firstSelfClosing.get(u.parent) ?? u.selfClosing;
}

/**
 * `selfClosing` of a parent before its first recorded insertion, so that undoing insertions in
 * any order restores `<a:rPr/>` rather than the state at a later insertion.
 */
const firstSelfClosing = new WeakMap<XmlElement, boolean>();

const recordInsert = (parent: XmlElement, child: XmlElement): UndoStep => {
  if (!firstSelfClosing.has(parent)) firstSelfClosing.set(parent, parent.selfClosing);
  return { kind: 'insert', parent, child, selfClosing: parent.selfClosing };
};

/** A new empty element in the namespace of `parent`, using the prefix `parent` itself uses. */
function newChild(parent: XmlElement, local: string, attrs: Array<[string, string]>): XmlElement {
  const i = parent.name.indexOf(':');
  const name = i < 0 ? local : `${parent.name.slice(0, i)}:${local}`;
  return { type: 'element', name, attrs, children: [], selfClosing: true };
}

/** Inserts `child` before the first sibling that comes later in `order` (else appends). */
function insertOrdered(
  ns: NsView,
  parent: XmlElement,
  child: XmlElement,
  order: Map<string, number>,
): UndoStep {
  const step = recordInsert(parent, child);
  const rank = order.get(child.name.slice(child.name.indexOf(':') + 1))!;
  const at = parent.children.findIndex((c) => {
    if (c.type !== 'element') return false;
    const r = ns.uri(c) === NS.A ? order.get(ns.local(c)) : undefined;
    return (r ?? Infinity) > rank;
  });
  if (at < 0) parent.children.push(child);
  else parent.children.splice(at, 0, child);
  parent.selfClosing = false;
  return step;
}

function setAttr(el: XmlElement, name: string, value: string): void {
  const a = el.attrs.find(([k]) => k === name);
  if (a) a[1] = value;
  else el.attrs.push([name, value]);
}

/** Sets `<slot typeface>` inside a holder, inserting the slot element in order when missing. */
function setSlot(
  ns: NsView,
  holder: XmlElement,
  local: string,
  face: string,
  order: Map<string, number>,
): { from: string | undefined; undo: UndoStep } {
  const existing = holder.children.find(
    (c): c is XmlElement => c.type === 'element' && ns.uri(c) === NS.A && ns.local(c) === local,
  );
  if (existing) {
    const undo = attrsStep(existing);
    const from = ns.attr(existing, 'typeface');
    setAttr(existing, 'typeface', face);
    return { from, undo };
  }
  const undo = insertOrdered(ns, holder, newChild(holder, local, [['typeface', face]]), order);
  return { from: undefined, undo };
}

const describeFace = (face: string): string => {
  const m = THEME_REF.exec(face);
  if (!m) return face;
  return `${face} (${m[1] === 'mj' ? 'heading' : 'body'} theme font)`;
};
const SLOT_LABEL: Record<FontSlot, string> = {
  latin: 'Latin',
  eastAsian: 'East Asian',
  complexScript: 'complex script',
};
const OWNER_LABEL: Record<string, string> = {
  shapeListStyle: 'Shape list style',
  layout: 'Layout placeholder style',
  master: 'Master placeholder style',
  masterTextStyle: 'Master text style',
  presentationDefault: 'Presentation default text style',
  shapeStyle: 'Shape style font reference',
  tableStyle: 'Table style',
};
const change = (from: string | undefined, to: string): string =>
  `${from ? `${describeFace(from)} → ` : ''}${describeFace(to)}`;

function xmlOf(deck: Deck, part: string): XmlDocument {
  if (!deck.pkg.hasPart(part))
    fail(ErrorCode.OP_TARGET_NOT_FOUND, `Part not found: ${part}`, { part });
  try {
    return deck.pkg.getXml(part);
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    return fail(ErrorCode.OP_TARGET_NOT_FOUND, `Part is not readable XML: ${part}`, { part });
  }
}

function applyRunFont(
  deck: Deck,
  op: Extract<Operation, { op: 'setFontRef' }>,
  id: string,
): Applied {
  const parsed = parseId(id);
  let run;
  try {
    run = deck.getRun(id);
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    return fail(ErrorCode.OP_TARGET_NOT_FOUND, `No run with id "${id}"`, { id });
  }
  if (run.kind === 'break') fail(ErrorCode.OP_INVALID, `Run ${id} is a line break`, { id });
  const part = deck.slides[parsed!.slideIndex - 1]!.partName;
  const doc = deck.pkg.getXml(part);
  const ns = nsView(doc);
  const r = elementOf.get(run)!;
  const rPr = ns.child(r, NS.A, 'rPr');
  const el = rPr ?? r;
  const before = cloneElement(el);
  let from: string | undefined;
  let undo: UndoStep;
  if (rPr) ({ from, undo } = setSlot(ns, rPr, SLOT_LOCAL[op.slot], op.typeface, RPR_ORDER));
  else {
    const created = newChild(r, 'rPr', []);
    created.children.push(newChild(r, SLOT_LOCAL[op.slot], [['typeface', op.typeface]]));
    created.selfClosing = false;
    undo = recordInsert(r, created);
    r.children.unshift(created);
    r.selfClosing = false;
  }
  const summary = `Slide ${parsed!.slideIndex} run ${id}: ${SLOT_LABEL[op.slot]} font ${change(from, op.typeface)}`;
  return { part, doc, el, before, summary, undo };
}

const HOLDERS = new Set(['rPr', 'defRPr', 'font', 'fontRef']);

function applyLevelFont(deck: Deck, op: Extract<Operation, { op: 'setFontRef' }>): Applied {
  const t = op.target as Extract<FontTarget, { kind: 'level' }>;
  const doc = xmlOf(deck, t.part);
  const ns = nsView(doc);
  const el = elementAtPath(doc, t.path);
  if (!el || ns.uri(el) !== NS.A || !HOLDERS.has(ns.local(el)))
    fail(ErrorCode.OP_TARGET_NOT_FOUND, `No font holder at ${t.part} [${t.path.join(',')}]`, {
      part: t.part,
      path: t.path,
    });
  const holder = el!;
  const before = cloneElement(holder);
  const where = `${OWNER_LABEL[t.owner]}${t.level === null ? '' : ` level ${t.level + 1}`} (${t.part})`;
  if (ns.local(holder) === 'fontRef') {
    const m = THEME_REF.exec(op.typeface);
    if (!m)
      fail(
        ErrorCode.OP_INVALID,
        'A shape style font reference takes only theme references (+mj-*, +mn-*); target the run instead',
        { typeface: op.typeface },
      );
    const idx = m![1] === 'mj' ? 'major' : 'minor';
    const undo = attrsStep(holder);
    const from = ns.attr(holder, 'idx');
    setAttr(holder, 'idx', idx);
    const summary = `${where}: font ${from ?? 'none'} → ${idx} (${idx === 'major' ? 'heading' : 'body'} theme font)`;
    return { part: t.part, doc, el: holder, before, summary, undo };
  }
  const order = ns.local(holder) === 'font' ? COLLECTION_ORDER : RPR_ORDER;
  const { from, undo } = setSlot(ns, holder, SLOT_LOCAL[op.slot], op.typeface, order);
  const summary = `${where}: ${SLOT_LABEL[op.slot]} font ${change(from, op.typeface)}`;
  return { part: t.part, doc, el: holder, before, summary, undo };
}

function themeCollection(deck: Deck, part: string, collection: FontCollection) {
  const doc = xmlOf(deck, part);
  const ns = nsView(doc);
  const path = ['themeElements', 'fontScheme', collection === 'major' ? 'majorFont' : 'minorFont'];
  let el: XmlElement | undefined = ns.is(doc.root, NS.A, 'theme') ? doc.root : undefined;
  for (const local of path) el = el && ns.child(el, NS.A, local);
  if (!el)
    fail(ErrorCode.OP_TARGET_NOT_FOUND, `Theme ${part} has no ${collection} font collection`, {
      part,
    });
  return { doc, ns, coll: el! };
}

const COLL_LABEL = { major: 'heading', minor: 'body' } as const;

function applyThemeFont(deck: Deck, op: Extract<Operation, { op: 'setThemeFont' }>): Applied {
  const { doc, ns, coll } = themeCollection(deck, op.theme, op.collection);
  const local = SLOT_LOCAL[op.slot];
  const slotEl = ns.child(coll, NS.A, local);
  const el = slotEl ?? coll;
  const before = cloneElement(el);
  const { from, undo } = setSlot(ns, coll, local, op.typeface, COLLECTION_ORDER);
  const summary = `Theme ${COLL_LABEL[op.collection]} ${SLOT_LABEL[op.slot]} font ${change(from || '(empty)', op.typeface)}`;
  return { part: op.theme, doc, el, before, summary, undo };
}

function applyThemeScriptFont(
  deck: Deck,
  op: Extract<Operation, { op: 'setThemeScriptFont' }>,
): Applied {
  const { doc, ns, coll } = themeCollection(deck, op.theme, op.collection);
  const entry = ns.children(coll, NS.A, 'font').find((f) => ns.attr(f, 'script') === op.script);
  const el = entry ?? coll;
  const before = cloneElement(el);
  let from: string | undefined;
  let undo: UndoStep;
  if (entry) {
    undo = attrsStep(entry);
    from = ns.attr(entry, 'typeface');
    setAttr(entry, 'typeface', op.typeface);
  } else {
    const font = newChild(coll, 'font', [
      ['script', op.script],
      ['typeface', op.typeface],
    ]);
    undo = insertOrdered(ns, coll, font, COLLECTION_ORDER);
  }
  const summary = `Theme ${COLL_LABEL[op.collection]} font for ${op.script} script ${change(from, op.typeface)}`;
  return { part: op.theme, doc, el, before, summary, undo };
}

/**
 * Applies one validated operation to the deck's XML in place, marks the part dirty and
 * invalidates the deck's caches for it.
 */
export function applyOperation(deck: Deck, op: Operation): Applied {
  let a: Applied;
  if (op.op === 'setFontRef')
    a = op.target.kind === 'run' ? applyRunFont(deck, op, op.target.id) : applyLevelFont(deck, op);
  else if (op.op === 'setThemeFont') a = applyThemeFont(deck, op);
  else a = applyThemeScriptFont(deck, op);
  commit(deck, a.part, a.doc);
  return a;
}

/** Marks an edited part dirty and drops the deck's derived values for it. */
export function commit(deck: Deck, part: string, doc: XmlDocument): void {
  setPartXml(deck.pkg, part, doc);
  deck.invalidate([part]);
}
