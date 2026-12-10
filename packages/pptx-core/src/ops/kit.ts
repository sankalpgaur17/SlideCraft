import { ErrorCode, PptxError } from '../errors.js';
import { setPartXml } from '../internal.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import type { XmlDocument, XmlElement, XmlNode } from '../xml/tree.js';

/**
 * How to undo one applied change, by element identity and touching nothing else: restore the
 * attributes of an edited element in place, or remove an inserted child from its parent.
 */
export type UndoStep =
  | { kind: 'attrs'; el: XmlElement; attrs: Array<[string, string]> }
  | { kind: 'insert'; parent: XmlElement; child: XmlElement; selfClosing: boolean }
  /** Attributes and the (shallow) child list of an element, restored in place. */
  | {
      kind: 'snapshot';
      el: XmlElement;
      attrs: Array<[string, string]>;
      children: XmlNode[];
      selfClosing: boolean;
    }
  /** A removed child: put back after `prev` (else before `next`, else at `index`). */
  | {
      kind: 'remove';
      parent: XmlElement;
      child: XmlElement;
      prev: XmlNode | null;
      next: XmlNode | null;
      index: number;
      selfClosing: boolean;
    }
  /** Several steps of one change, undone latest first. */
  | { kind: 'multi'; steps: UndoStep[] }
  /**
   * Package-level work (parts and relationships added by a change), undone by `run`.
   * `anchors` are the elements later changes may depend on (e.g. a created part's root).
   */
  | { kind: 'package'; anchors: XmlElement[]; run: () => void };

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
  /** Serialised XML for the record when `el`/`before` do not show the change (e.g. a removal). */
  beforeXml?: string;
  afterXml?: string;
  /** Path of `el` when it is no longer in the part (a removed element). */
  path?: number[];
  /** Model ids the change affects (computed by the applier, before the change). */
  targets?: string[];
  /**
   * The change edited only properties inside this element (no shape, paragraph or run added,
   * removed or reordered; no id, name, placeholder, visibility, lock or alt text change), so
   * the deck keeps its shape trees and drops only resolved values.
   */
  local?: XmlElement;
  /** With `local` (the paragraph): the paragraph whose runs were replaced (ids re-numbered). */
  runsOf?: string;
  /** Things the change could not do or did on the side (e.g. a connector left in place). */
  notes?: string[];
  /** Relationship ids of `part` the change stopped referencing (pruned at write when unused). */
  droppedRels?: string[];
}

/** The elements an undo step is about: edited elements, inserted or removed children. */
export function anchorsOf(u: UndoStep): XmlElement[] {
  switch (u.kind) {
    case 'attrs':
    case 'snapshot':
      return [u.el];
    case 'insert':
    case 'remove':
      return [u.child];
    case 'package':
      return [...u.anchors];
    default:
      return u.steps.flatMap(anchorsOf);
  }
}

export const attrsStep = (el: XmlElement): UndoStep => ({
  kind: 'attrs',
  el,
  attrs: el.attrs.map(([k, v]) => [k, v] as [string, string]),
});

/** DrawingML child order inside `a:rPr` / `a:defRPr` (CT_TextCharacterProperties). */
export const RPR_ORDER = new Map<string, number>(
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
export const fail = (code: ErrorCode, message: string, detail?: Record<string, unknown>): never => {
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

export function contains(outer: XmlElement, inner: XmlElement): boolean {
  for (const c of outer.children)
    if (c.type === 'element' && (c === inner || contains(c, inner))) return true;
  return false;
}

/**
 * Undoes one step in place. The element (or the parent and inserted child) must still be in
 * `doc`; otherwise the deck was changed outside the session and `EDIT_UNDO_FAILED` is thrown.
 */
export function undoStep(doc: XmlDocument, u: UndoStep, detail: Record<string, unknown>): void {
  if (u.kind === 'multi') {
    for (const s of [...u.steps].reverse()) undoStep(doc, s, detail);
    return;
  }
  if (u.kind === 'package') {
    u.run();
    return;
  }
  const holder = u.kind === 'attrs' || u.kind === 'snapshot' ? u.el : u.parent;
  const inTree =
    holder === doc.root || !!nsView(doc).pathTo(doc.root, holder) || contains(doc.root, holder);
  const at = u.kind === 'insert' ? u.parent.children.indexOf(u.child) : 0;
  if (!inTree || at < 0 || (u.kind === 'remove' && u.parent.children.includes(u.child)))
    fail(
      ErrorCode.EDIT_UNDO_FAILED,
      'Cannot undo: the changed element is no longer in its part',
      detail,
    );
  if (u.kind === 'attrs') {
    u.el.attrs = u.attrs.map(([k, v]) => [k, v] as [string, string]);
    return;
  }
  if (u.kind === 'snapshot') {
    u.el.attrs = u.attrs.map(([k, v]) => [k, v] as [string, string]);
    u.el.children = [...u.children];
    u.el.selfClosing = u.selfClosing;
    return;
  }
  if (u.kind === 'remove') {
    const list = u.parent.children;
    const p = u.prev ? list.indexOf(u.prev) : -1;
    const n = u.next ? list.indexOf(u.next) : -1;
    const i = p >= 0 ? p + 1 : n >= 0 ? n : Math.min(u.index, list.length);
    list.splice(i, 0, u.child);
    u.parent.selfClosing = false;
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

export const recordInsert = (parent: XmlElement, child: XmlElement): UndoStep => {
  if (!firstSelfClosing.has(parent)) firstSelfClosing.set(parent, parent.selfClosing);
  return { kind: 'insert', parent, child, selfClosing: parent.selfClosing };
};

/** A new empty element in the namespace of `parent`, using the prefix `parent` itself uses. */
export function newChild(
  parent: XmlElement,
  local: string,
  attrs: Array<[string, string]>,
): XmlElement {
  const i = parent.name.indexOf(':');
  const name = i < 0 ? local : `${parent.name.slice(0, i)}:${local}`;
  return { type: 'element', name, attrs, children: [], selfClosing: true };
}

/** Inserts `child` before the first sibling that comes later in `order` (else appends). */
export function insertOrdered(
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

export function setAttr(el: XmlElement, name: string, value: string): void {
  const a = el.attrs.find(([k]) => k === name);
  if (a) a[1] = value;
  else el.attrs.push([name, value]);
}

export const OWNER_LABEL: Record<string, string> = {
  shapeListStyle: 'Shape list style',
  layout: 'Layout placeholder style',
  master: 'Master placeholder style',
  masterTextStyle: 'Master text style',
  presentationDefault: 'Presentation default text style',
  shapeStyle: 'Shape style font reference',
  tableStyle: 'Table style',
};
export function xmlOf(deck: Deck, part: string): XmlDocument {
  if (!deck.pkg.hasPart(part))
    fail(ErrorCode.OP_TARGET_NOT_FOUND, `Part not found: ${part}`, { part });
  try {
    return deck.pkg.getXml(part);
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    return fail(ErrorCode.OP_TARGET_NOT_FOUND, `Part is not readable XML: ${part}`, { part });
  }
}

/**
 * Marks an edited part dirty and drops the deck's derived values for it. A part that is gone
 * (removed by undoing the change that created it) only drops the deck's derived values.
 */
export function commit(deck: Deck, part: string, doc: XmlDocument): void {
  if (!deck.pkg.hasPart(part)) {
    deck.invalidate();
    return;
  }
  setPartXml(deck.pkg, part, doc);
  deck.invalidate([part]);
}

/** `commit` of a change confined to properties inside `el` (see `Applied.local`). */
export function commitLocal(
  deck: Deck,
  part: string,
  doc: XmlDocument,
  el: XmlElement,
  runsOf?: string,
): void {
  if (!deck.pkg.hasPart(part)) {
    deck.invalidate();
    return;
  }
  setPartXml(deck.pkg, part, doc);
  deck.invalidateWithin(part, doc, el, runsOf);
}

/**
 * Records the undo steps of one change while it edits the tree. Small elements are snapshotted
 * (attributes and child list) before their first edit; insertions into and removals from large
 * containers are recorded as such, so the undo touches nothing else.
 */
export class Rec {
  readonly steps: UndoStep[] = [];
  private readonly snapped = new Set<XmlElement>();

  /** Snapshots `el` (once) before it is edited. Retained child nodes must not be mutated in place. */
  snap(el: XmlElement): void {
    if (this.snapped.has(el)) return;
    this.snapped.add(el);
    this.steps.push({
      kind: 'snapshot',
      el,
      attrs: el.attrs.map(([k, v]) => [k, v] as [string, string]),
      children: [...el.children],
      selfClosing: el.selfClosing,
    });
  }

  /** Sets (or with `undefined` removes) an attribute. */
  attr(el: XmlElement, name: string, value: string | undefined): void {
    const i = el.attrs.findIndex(([k]) => k === name);
    if (value === undefined ? i < 0 : i >= 0 && el.attrs[i]![1] === value) return;
    this.snap(el);
    if (value === undefined) el.attrs.splice(i, 1);
    else if (i >= 0) el.attrs[i]![1] = value;
    else el.attrs.push([name, value]);
  }

  /** Inserts `child` at `index` (end when omitted), recorded as an insertion. */
  insert(parent: XmlElement, child: XmlElement, index?: number): void {
    scopeOf.set(child, parent);
    this.steps.push(recordInsert(parent, child));
    if (index === undefined || index >= parent.children.length) parent.children.push(child);
    else parent.children.splice(index, 0, child);
    parent.selfClosing = false;
  }

  /** Inserts `child` in DrawingML order (see `insertOrdered`). */
  insertOrdered(
    ns: NsView,
    parent: XmlElement,
    child: XmlElement,
    order: Map<string, number>,
  ): void {
    scopeOf.set(child, parent);
    this.steps.push(insertOrdered(ns, parent, child, order));
  }

  /** Removes `child` from `parent`, recorded as a removal. */
  remove(parent: XmlElement, child: XmlElement): void {
    const list = parent.children;
    const index = list.indexOf(child);
    if (index < 0) return;
    const elementAt = (i: number): XmlNode | null => list[i] ?? null;
    this.steps.push({
      kind: 'remove',
      parent,
      child,
      prev: index > 0 ? elementAt(index - 1) : null,
      next: elementAt(index + 1),
      index,
      selfClosing: parent.selfClosing,
    });
    list.splice(index, 1);
  }

  /** Replaces the children of an element (snapshotted). */
  setChildren(el: XmlElement, children: XmlNode[]): void {
    this.snap(el);
    el.children = children;
    el.selfClosing = children.length === 0;
  }

  /** The recorded steps as one undo step. */
  done(): UndoStep {
    return this.steps.length === 1 ? this.steps[0]! : { kind: 'multi', steps: [...this.steps] };
  }
}

/** A new element named with `parent`'s prefix (see `newChild`), with optional children. */
export function el(
  parent: XmlElement,
  local: string,
  attrs: Array<[string, string]> = [],
  children: XmlNode[] = [],
): XmlElement {
  const e = newChild(parent, local, attrs);
  e.children = children;
  e.selfClosing = children.length === 0;
  return e;
}

/** A new element with an explicit qualified name. */
export function named(
  name: string,
  attrs: Array<[string, string]> = [],
  children: XmlNode[] = [],
): XmlElement {
  return { type: 'element', name, attrs, children, selfClosing: children.length === 0 };
}

/** Elements inserted by a change → the element they were inserted into (for prefix lookups). */
const scopeOf = new WeakMap<XmlElement, XmlElement>();

/** Qualified name for `local` in `uri` as bound in `ns` at `at` (the usual prefix when it is bound). */
export function qname(
  ns: NsView,
  at: XmlElement,
  uri: string,
  local: string,
  usual: string,
): string {
  for (let up = scopeOf.get(at); up; up = scopeOf.get(at)) at = up;
  const p = ns.prefixUri(at, usual) === uri ? usual : findPrefix(ns, at, uri);
  if (p === undefined)
    throw new PptxError(ErrorCode.OP_INVALID, `Namespace ${uri} is not declared in the part`, {
      uri,
    });
  return p === '' ? local : `${p}:${local}`;
}

/** A prefix declared on `at` or an ancestor that is bound to `uri` at `at` ('' = default). */
function findPrefix(ns: NsView, at: XmlElement, uri: string): string | undefined {
  for (let e: XmlElement | undefined = at; e; e = ns.parent(e))
    for (const [k, v] of e.attrs) {
      if (v !== uri || (k !== 'xmlns' && !k.startsWith('xmlns:'))) continue;
      const p = k === 'xmlns' ? '' : k.slice(6);
      if (ns.prefixUri(at, p) === uri) return p;
    }
  return undefined;
}

/** A new DrawingML (`a:`) element named with the prefix bound at `at`. */
export function aEl(
  ns: NsView,
  at: XmlElement,
  local: string,
  attrs: Array<[string, string]> = [],
  children: XmlNode[] = [],
): XmlElement {
  return named(qname(ns, at, NS.A, local, 'a'), attrs, children);
}
