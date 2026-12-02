import { ErrorCode, PptxError } from '../errors.js';
import { dropPart, removeRelationship, setPartXml } from '../internal.js';
import { forgetNsView, NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { readPresentation, REL_TYPE } from '../model/presentation.js';
import type { PptxPackage } from '../package.js';
import { reachableParts } from '../reachability.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PR = 'http://schemas.openxmlformats.org/package/2006/relationships';
const MS = 'http://schemas.microsoft.com/office/2006/relationships';
const MS18 = 'http://schemas.microsoft.com/office/2018/10/relationships';

/** Relationship types the structure operations work with. */
export const STRUCT_REL = {
  ...REL_TYPE,
  hyperlink: `${R}/hyperlink`,
  image: `${R}/image`,
  oleObject: `${R}/oleObject`,
  comments: `${R}/comments`,
  commentAuthors: `${R}/commentAuthors`,
  modernComments: `${MS18}/comments`,
  authors: `${MS18}/authors`,
  control: `${R}/control`,
  vmlDrawing: `${R}/vmlDrawing`,
  vbaProject: `${MS}/vbaProject`,
  attachedToolbars: `${MS}/attachedToolbars`,
  coreProps: `${PR}/metadata/core-properties`,
  appProps: `${R}/extended-properties`,
  customProps: `${R}/custom-properties`,
  thumbnail: `${PR}/metadata/thumbnail`,
} as const;

export interface SlideRef {
  /** 1-based position in the slide list. */
  index: number;
  sldId: number;
  rId: string;
  part: string;
}

/** Slides in presentation order (entries whose part is missing are skipped, as in the model). */
export function slideRefs(pkg: PptxPackage): SlideRef[] {
  const info = readPresentation(pkg);
  const rels = pkg.relationships(pkg.mainPart);
  const out: SlideRef[] = [];
  for (const e of info.sldIds) {
    const rel = rels.find((r) => r.id === e.rId && r.type === REL_TYPE.slide);
    const part = rel ? pkg.resolve(pkg.mainPart, rel) : null;
    if (part === null || !pkg.hasPart(part)) continue;
    out.push({
      index: out.length + 1,
      sldId: e.sldId,
      rId: e.rId,
      part: pkg.index.get(part.toLowerCase())!.partName,
    });
  }
  return out;
}

/** Validates 1-based slide indexes against a deck of `count` slides; returns them as a set. */
export function checkIndexes(indexes: readonly number[], count: number): Set<number> {
  for (const i of indexes)
    if (!Number.isInteger(i) || i < 1 || i > count)
      throw new PptxError(
        ErrorCode.OP_INVALID,
        `Slide ${String(i)} does not exist (the deck has ${count} slides)`,
        {
          index: i,
        },
      );
  return new Set(indexes);
}

/** Internal target of a relationship as the package's own part name, or null. */
export function targetPart(
  pkg: PptxPackage,
  source: string,
  rel: { targetMode: string; target: string; id: string; type: string },
): string | null {
  if (rel.targetMode === 'External') return null;
  const t = pkg.resolve(source, rel as Parameters<PptxPackage['resolve']>[1]);
  return t === null ? null : (pkg.index.get(t.toLowerCase())?.partName ?? null);
}

/** Values of attributes in the relationships namespace on one element. */
export function relAttrs(v: NsView, el: XmlElement): string[] {
  const out: string[] = [];
  for (const [k, val] of el.attrs) {
    const i = k.indexOf(':');
    if (i < 0 || k.startsWith('xmlns')) continue;
    if (v.prefixUri(el, k.slice(0, i)) === R) out.push(val);
  }
  return out;
}

/** Every relationship id referenced from the document (non-empty `r:*` attribute values). */
export function referencedIds(doc: XmlDocument): Set<string> {
  const v = nsView(doc);
  const ids = new Set<string>();
  const walk = (el: XmlElement): void => {
    for (const id of relAttrs(v, el)) if (id !== '') ids.add(id);
    for (const c of el.children) if (c.type === 'element') walk(c);
  };
  walk(doc.root);
  return ids;
}

const CONTAINERS: Array<[string, string]> = [
  [NS.P, 'extLst'],
  [NS.A, 'extLst'],
  [NS.P, 'controls'],
  [NS.MC, 'AlternateContent'],
  [NS.MC, 'Choice'],
  [NS.MC, 'Fallback'],
];
const isContainer = (v: NsView, el: XmlElement): boolean =>
  CONTAINERS.some(([ns, l]) => v.is(el, ns, l));
const hasElements = (el: XmlElement): boolean => el.children.some((c) => c.type === 'element');

export interface ElementRemoval {
  /** Elements removed by the match (containers emptied as a result are not counted). */
  removed: number;
  /** Relationship ids referenced only from the removed elements. */
  orphanIds: string[];
}

/**
 * Removes every element `match` selects from a part (an `ext` wrapper goes with its only
 * content; containers left empty go too) and saves the part when anything changed.
 */
export function removeElements(
  pkg: PptxPackage,
  part: string,
  match: (v: NsView, el: XmlElement) => boolean,
): ElementRemoval {
  const doc = pkg.getXml(part);
  const v = nsView(doc);
  const hits: XmlElement[] = [];
  const walk = (el: XmlElement): void => {
    for (const c of el.children) {
      if (c.type !== 'element') continue;
      if (match(v, c)) hits.push(c);
      else walk(c);
    }
  };
  walk(doc.root);
  if (hits.length === 0) return { removed: 0, orphanIds: [] };
  const inside = new Set<string>();
  const collect = (el: XmlElement): void => {
    for (const id of relAttrs(v, el)) if (id !== '') inside.add(id);
    for (const c of el.children) if (c.type === 'element') collect(c);
  };
  for (const hit of hits) {
    collect(hit);
    let target = hit;
    const parent = v.parent(hit);
    if (
      parent &&
      v.local(parent) === 'ext' &&
      parent.children.filter((c) => c.type === 'element').length === 1
    ) {
      const lst = v.parent(parent);
      if (lst && v.local(lst) === 'extLst') target = parent;
    }
    let p = v.parent(target);
    let child = target;
    while (p) {
      p.children = p.children.filter((c) => c !== child);
      if (hasElements(p) || !isContainer(v, p)) break;
      child = p;
      p = v.parent(p);
    }
  }
  forgetNsView(doc);
  const still = referencedIds(doc);
  setPartXml(pkg, part, doc);
  return { removed: hits.length, orphanIds: [...inside].filter((id) => !still.has(id)) };
}

/** Removes elements referencing any of `ids` (e.g. `p:sldId`, `a:hlinkClick`, `p188:commentRel`). */
export function dropRelRefs(
  pkg: PptxPackage,
  part: string,
  ids: ReadonlySet<string>,
): ElementRemoval {
  if (ids.size === 0) return { removed: 0, orphanIds: [] };
  return removeElements(pkg, part, (v, el) => relAttrs(v, el).some((id) => ids.has(id)));
}

/** Removes relationships of `source` by id (ignores ids that are not there). */
export function removeRels(pkg: PptxPackage, source: string, ids: Iterable<string>): void {
  for (const id of ids)
    if (pkg.relationships(source).some((r) => r.id === id)) removeRelationship(pkg, source, id);
}

/** Removes relationships and every XML reference to them, then any rels left orphaned. */
export function detachRels(
  pkg: PptxPackage,
  source: string,
  ids: ReadonlySet<string>,
): ElementRemoval {
  removeRels(pkg, source, ids);
  const r = source === '/' ? { removed: 0, orphanIds: [] } : dropRelRefs(pkg, source, ids);
  removeRels(pkg, source, r.orphanIds);
  return r;
}

/** Removes every part (and stray rels part) not reachable from the package root. */
export function pruneUnreachable(pkg: PptxPackage): string[] {
  const reach = reachableParts(pkg);
  const removed: string[] = [];
  const names = pkg.listParts();
  // non-rels parts first: dropping a part takes its rels part along
  for (const name of [...names.filter((n) => !isRels(n)), ...names.filter(isRels)]) {
    if (reach.has(name) || !pkg.hasPart(name)) continue;
    dropPart(pkg, name);
    if (!isRels(name)) removed.push(name);
  }
  return removed;
}

const isRels = (n: string): boolean => n.toLowerCase().endsWith('.rels');

/** Part names of every part (excluding rels parts) whose content type matches. */
export function partsOfType(pkg: PptxPackage, test: (contentType: string) => boolean): string[] {
  return pkg.listParts().filter((p) => {
    if (isRels(p)) return false;
    const ct = pkg.contentType(p);
    return ct !== undefined && test(ct);
  });
}

const PML = 'application/vnd.openxmlformats-officedocument.presentationml.';
/** Slides, layouts, masters and notes: the parts whose XML can carry links and controls. */
export const isSlideLike = (ct: string): boolean =>
  [
    'slide+xml',
    'slideLayout+xml',
    'slideMaster+xml',
    'notesSlide+xml',
    'notesMaster+xml',
    'handoutMaster+xml',
  ].some((s) => ct === PML + s);
