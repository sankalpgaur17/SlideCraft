import { ErrorCode, PptxError } from '../errors.js';
import { addPart, addRelationship, setContentType, setPartXml } from '../internal.js';
import { forgetNsView, NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { readPresentation } from '../model/presentation.js';
import { relsPartFor } from '../opc/names.js';
import { parseRels, serializeRels, setRelTarget } from '../opc/rels.js';
import type { PptxPackage } from '../package.js';
import { parseXmlBytes } from '../xml/parse.js';
import { serializeElement, serializeXmlBytes } from '../xml/serialize.js';
import type { XmlDocument, XmlElement, XmlNode } from '../xml/tree.js';
import { slideRefs, STRUCT_REL, targetPart } from './common.js';
import { relativeTarget } from './media.js';
import { matchSharedDesigns } from './shared-design.js';

const PML = 'application/vnd.openxmlformats-officedocument.presentationml.';
const CT = {
  pptxMain: `${PML}presentation.main+xml`,
  slideMaster: `${PML}slideMaster+xml`,
  legacyComments: `${PML}comments+xml`,
  commentAuthors: `${PML}commentAuthors+xml`,
  tableStyles: `${PML}tableStyles+xml`,
  modernComments: 'application/vnd.ms-powerpoint.comments+xml',
  authors: 'application/vnd.ms-powerpoint.authors+xml',
  rels: 'application/vnd.openxmlformats-package.relationships+xml',
} as const;
const PPTM_MAIN = 'application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml';
const P188 = 'http://schemas.microsoft.com/office/powerpoint/2018/8/main';
const SECTIONS_URI = '{521415D9-36F7-43E2-AB2F-B90AF26B5E84}';
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Highest slide id PowerPoint accepts; master and layout ids start above it. */
const MAX_SLIDE_ID = 2147483647;
const MAX_MASTER_ID = 4294967295;

export type AppendNoteCode =
  | 'SLIDE_SIZE_DIFFERS'
  | 'CUSTOM_SHOWS_DROPPED'
  | 'EMBEDDED_FONTS_DROPPED'
  | 'TEXT_DEFAULTS_DIFFER'
  | 'DANGLING_RELATIONSHIP';

export interface AppendNote {
  code: AppendNoteCode;
  detail: string;
}

export interface AppendDeckResult {
  /** Slide ids given to the appended slides, in source order. */
  slideIds: number[];
  /** Part names of the appended slides in the target, in source order. */
  slideParts: string[];
  /** Source part name → part name in the target (every copied part). */
  partMap: Map<string, string>;
  masters: number;
  layouts: number;
  /** Table styles added to the target's table styles. */
  tableStyles: number;
  notes: AppendNote[];
  /**
   * Source masters and layouts identical to ones the target already has, used instead of a copy
   * (source part → target part; `shareDesigns` only).
   */
  shared: Map<string, string>;
  /** Masters shared that way. */
  sharedMasters: number;
}

export interface AppendDeckOptions {
  /**
   * Point slides whose master (with its theme and layouts) is identical to one already in the
   * target at that one, instead of copying a duplicate design (default false).
   */
  shareDesigns?: boolean;
}

// ---------------------------------------------------------------------------------------------
// small XML helpers

const elementsIn = (el: XmlElement): XmlElement[] =>
  el.children.filter((c): c is XmlElement => c.type === 'element');

const make = (name: string, attrs: Array<[string, string]>, children: XmlNode[] = []) => ({
  type: 'element' as const,
  name,
  attrs,
  children,
  selfClosing: children.length === 0,
});

const qn = (prefix: string, local: string): string => (prefix ? `${prefix}:${local}` : local);

/** Prefix the root element declares for `uri`; declares `preferred` (made unique) when none does. */
function rootPrefix(doc: XmlDocument, uri: string, preferred: string): string {
  for (const [k, val] of doc.root.attrs) {
    if (val !== uri) continue;
    if (k === 'xmlns') return '';
    if (k.startsWith('xmlns:')) return k.slice(6);
  }
  const bound = new Set(
    doc.root.attrs.filter(([k]) => k.startsWith('xmlns:')).map(([k]) => k.slice(6)),
  );
  let p = preferred;
  for (let i = 2; bound.has(p); i++) p = `${preferred}${i}`;
  doc.root.attrs.push([`xmlns:${p}`, uri]);
  forgetNsView(doc);
  return p;
}

function setAttr(el: XmlElement, name: string, value: string): void {
  const a = el.attrs.find(([k]) => k === name);
  if (a) a[1] = value;
  else el.attrs.push([name, value]);
}

function findAll(v: NsView, el: XmlElement, test: (e: XmlElement) => boolean): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (e: XmlElement): void => {
    for (const c of elementsIn(e)) {
      if (test(c)) out.push(c);
      walk(c);
    }
  };
  walk(el);
  return out;
}

/**
 * Deep copy of `el` for another document: every prefix used in the copy is declared on the copy
 * itself (with its URI in the source document), so it means the same wherever it lands.
 */
function cloneWithNs(v: NsView, el: XmlElement): XmlElement {
  const prefixes = new Set<string>();
  const copy = (e: XmlElement): XmlElement => {
    const i = e.name.indexOf(':');
    prefixes.add(i < 0 ? '' : e.name.slice(0, i));
    for (const [k] of e.attrs) {
      const j = k.indexOf(':');
      if (j > 0 && !k.startsWith('xmlns')) prefixes.add(k.slice(0, j));
    }
    return {
      ...e,
      attrs: e.attrs.map(([k, val]) => [k, val] as [string, string]),
      children: e.children.map((c) => (c.type === 'element' ? copy(c) : { ...c })),
    };
  };
  const out = copy(el);
  for (const p of prefixes) {
    if (p === 'xml') continue;
    const decl = p === '' ? 'xmlns' : `xmlns:${p}`;
    if (out.attrs.some(([k]) => k === decl)) continue;
    const uri = v.prefixUri(el, p);
    if (uri !== null) out.attrs.push([decl, uri]);
  }
  return out;
}

const PRES_ORDER = [
  'sldMasterIdLst',
  'notesMasterIdLst',
  'handoutMasterIdLst',
  'sldIdLst',
  'sldSz',
  'notesSz',
  'smartTags',
  'embeddedFontLst',
  'custShowLst',
  'photoAlbum',
  'custDataLst',
  'kinsoku',
  'defaultTextStyle',
  'modifyVerifier',
  'extLst',
];

/** The presentation's `p:<local>` child, created in schema order when missing. */
function presChild(doc: XmlDocument, local: string): XmlElement {
  const v = nsView(doc);
  const found = v.child(doc.root, NS.P, local);
  if (found) return found;
  const created = make(qn(rootPrefix(doc, NS.P, 'p'), local), []);
  const rank = PRES_ORDER.indexOf(local);
  const v2 = nsView(doc);
  const at = doc.root.children.findIndex(
    (c) => c.type === 'element' && v2.uri(c) === NS.P && PRES_ORDER.indexOf(v2.local(c)) > rank,
  );
  if (at < 0) doc.root.children.push(created);
  else doc.root.children.splice(at, 0, created);
  forgetNsView(doc);
  return created;
}

// ---------------------------------------------------------------------------------------------

/** Target of the main part's first relationship of `type` (as a part name), or null. */
function mainTarget(pkg: PptxPackage, type: string): string | null {
  for (const r of pkg.relationships(pkg.mainPart))
    if (r.type === type) {
      const t = targetPart(pkg, pkg.mainPart, r);
      if (t) return t;
    }
  return null;
}

/** Hands out part names that are free in `pkg`: `slide7.xml`, `image12.png` … */
function nameAllocator(pkg: PptxPackage): (sourceName: string) => string {
  const split = (n: string) => {
    const m = /^(.*\/)([^/]*?)(\d*)(\.[^./]*)?$/.exec(n)!;
    return { dir: m[1]!, stem: m[2]!, num: m[3] ? Number(m[3]) : 0, ext: m[4] ?? '' };
  };
  const keyOf = (s: { dir: string; stem: string; ext: string }) =>
    `${s.dir}${s.stem}\u0000${s.ext}`.toLowerCase();
  const next = new Map<string, number>();
  for (const p of pkg.listParts()) {
    const s = split(p);
    const k = keyOf(s);
    next.set(k, Math.max(next.get(k) ?? 1, s.num + 1));
  }
  return (sourceName) => {
    const s = split(sourceName);
    const k = keyOf(s);
    let n = next.get(k) ?? 1;
    let name = `${s.dir}${s.stem}${n}${s.ext}`;
    while (pkg.hasPart(name)) name = `${s.dir}${s.stem}${++n}${s.ext}`;
    next.set(k, n + 1);
    return name;
  };
}

const defaultTextStyleXml = (pkg: PptxPackage): string => {
  const doc = pkg.getXml(pkg.mainPart);
  const el = nsView(doc).child(doc.root, NS.P, 'defaultTextStyle');
  return el ? serializeElement(el) : '';
};

/** `p:defaultTextStyle` of the two decks differs (text boxes may then render differently). */
export function textDefaultsDiffer(a: PptxPackage, b: PptxPackage): boolean {
  return defaultTextStyleXml(a) !== defaultTextStyleXml(b);
}

function hasChildren(pkg: PptxPackage, local: string): boolean {
  const doc = pkg.getXml(pkg.mainPart);
  const v = nsView(doc);
  const el = v.child(doc.root, NS.P, local);
  return !!el && elementsIn(el).length > 0;
}

/** Creates an empty part from XML text and links it from the presentation. */
function createMainPart(
  pkg: PptxPackage,
  alloc: (n: string) => string,
  name: string,
  xml: string,
  contentType: string,
  relType: string,
): string {
  const part = pkg.hasPart(name) ? alloc(name) : name;
  addPart(pkg, part, new TextEncoder().encode(XML_DECL + xml), contentType);
  addRelationship(pkg, pkg.mainPart, relType, relativeTarget(pkg.mainPart, part));
  return part;
}

/** Adds the source's legacy comment authors to the target; returns old id → new id. */
function mergeLegacyAuthors(
  target: PptxPackage,
  source: PptxPackage,
  alloc: (n: string) => string,
): Map<string, string> {
  const map = new Map<string, string>();
  const sPart = mainTarget(source, STRUCT_REL.commentAuthors);
  if (!sPart) return map;
  const sDoc = source.getXml(sPart);
  const sv = nsView(sDoc);
  const authors = sv.children(sDoc.root, NS.P, 'cmAuthor');
  if (authors.length === 0) return map;
  const tPart =
    mainTarget(target, STRUCT_REL.commentAuthors) ??
    createMainPart(
      target,
      alloc,
      '/ppt/commentAuthors.xml',
      `<p:cmAuthorLst xmlns:p="${NS.P}"/>`,
      CT.commentAuthors,
      STRUCT_REL.commentAuthors,
    );
  const tDoc = parseXmlBytes(target.getBytes(tPart));
  const tv = nsView(tDoc);
  let next = 0;
  for (const a of tv.children(tDoc.root, NS.P, 'cmAuthor'))
    next = Math.max(next, Number(tv.attr(a, 'id') ?? -1) + 1);
  for (const a of authors) {
    const id = String(next++);
    map.set(sv.attr(a, 'id') ?? '', id);
    const copy = cloneWithNs(sv, a);
    setAttr(copy, 'id', id);
    tDoc.root.children.push(copy);
  }
  tDoc.root.selfClosing = false;
  forgetNsView(tDoc);
  setPartXml(target, tPart, tDoc);
  return map;
}

/** Adds the source's modern comment authors the target does not have yet (matched by id). */
function mergeModernAuthors(
  target: PptxPackage,
  source: PptxPackage,
  alloc: (n: string) => string,
): void {
  const sPart = mainTarget(source, STRUCT_REL.authors);
  if (!sPart) return;
  const sDoc = source.getXml(sPart);
  const sv = nsView(sDoc);
  const authors = sv.children(sDoc.root, P188, 'author');
  if (authors.length === 0) return;
  const tPart =
    mainTarget(target, STRUCT_REL.authors) ??
    createMainPart(
      target,
      alloc,
      '/ppt/authors.xml',
      `<p188:authorLst xmlns:p188="${P188}"/>`,
      CT.authors,
      STRUCT_REL.authors,
    );
  const tDoc = parseXmlBytes(target.getBytes(tPart));
  const tv = nsView(tDoc);
  const have = new Set(tv.children(tDoc.root, P188, 'author').map((a) => tv.attr(a, 'id')));
  let added = 0;
  for (const a of authors) {
    if (have.has(sv.attr(a, 'id'))) continue;
    tDoc.root.children.push(cloneWithNs(sv, a));
    added++;
  }
  if (added === 0) return;
  tDoc.root.selfClosing = false;
  forgetNsView(tDoc);
  setPartXml(target, tPart, tDoc);
}

/** Adds the source's table styles (by `styleId`) the target does not have; returns how many. */
function mergeTableStyles(
  target: PptxPackage,
  source: PptxPackage,
  alloc: (n: string) => string,
): number {
  const sPart = mainTarget(source, STRUCT_REL.tableStyles);
  if (!sPart) return 0;
  const sDoc = source.getXml(sPart);
  const sv = nsView(sDoc);
  const styles = sv.children(sDoc.root, NS.A, 'tblStyle');
  const tPart = mainTarget(target, STRUCT_REL.tableStyles);
  if (!tPart) {
    const part = target.hasPart('/ppt/tableStyles.xml')
      ? alloc('/ppt/tableStyles.xml')
      : '/ppt/tableStyles.xml';
    addPart(target, part, source.getBytes(sPart), CT.tableStyles);
    addRelationship(
      target,
      target.mainPart,
      STRUCT_REL.tableStyles,
      relativeTarget(target.mainPart, part),
    );
    return styles.length;
  }
  const tDoc = parseXmlBytes(target.getBytes(tPart));
  const tv = nsView(tDoc);
  const have = new Set(tv.children(tDoc.root, NS.A, 'tblStyle').map((s) => tv.attr(s, 'styleId')));
  let added = 0;
  for (const s of styles) {
    if (have.has(sv.attr(s, 'styleId'))) continue;
    tDoc.root.children.push(cloneWithNs(sv, s));
    added++;
  }
  if (added > 0) {
    tDoc.root.selfClosing = false;
    forgetNsView(tDoc);
    setPartXml(target, tPart, tDoc);
  }
  return added;
}

/** Ids already used by masters and layouts (one id space, above the slide ids). */
function usedMasterIds(pkg: PptxPackage): number[] {
  const ids: number[] = [];
  const doc = pkg.getXml(pkg.mainPart);
  const v = nsView(doc);
  const lst = v.child(doc.root, NS.P, 'sldMasterIdLst');
  for (const m of lst ? v.children(lst, NS.P, 'sldMasterId') : [])
    ids.push(Number(v.attr(m, 'id')));
  for (const r of pkg.relationships(pkg.mainPart)) {
    if (r.type !== STRUCT_REL.slideMaster) continue;
    const part = targetPart(pkg, pkg.mainPart, r);
    if (!part) continue;
    const mdoc = pkg.getXml(part);
    const mv = nsView(mdoc);
    const ll = mv.child(mdoc.root, NS.P, 'sldLayoutIdLst');
    for (const l of ll ? mv.children(ll, NS.P, 'sldLayoutId') : [])
      ids.push(Number(mv.attr(l, 'id')));
  }
  return ids.filter((n) => Number.isFinite(n));
}

/**
 * Appends every slide of `source` to `target`, keeping each slide's own design: its layout,
 * master, theme, media, charts (with embedded workbooks and chart styles), diagrams, notes and
 * comments are copied under new, unique part names, and every relationship is repointed. Masters
 * and layouts get new ids in the shared id space (≥ 2147483648), slides get new slide ids. Notes
 * slides use the target's notes master (the source's is copied only when the target has none).
 * Table styles and comment authors are merged. The source package is only read.
 */
export function appendDeck(
  target: PptxPackage,
  source: PptxPackage,
  options: AppendDeckOptions = {},
): AppendDeckResult {
  if (target === source)
    throw new PptxError(ErrorCode.OP_INVALID, 'Cannot append a deck to itself');
  const result: AppendDeckResult = {
    slideIds: [],
    slideParts: [],
    partMap: new Map(),
    masters: 0,
    layouts: 0,
    tableStyles: 0,
    notes: [],
    shared: new Map(),
    sharedMasters: 0,
  };
  const refs = slideRefs(source);
  if (refs.length === 0) return result;
  const tMain = target.mainPart;
  const sMain = source.mainPart;
  const tNotesMaster = mainTarget(target, STRUCT_REL.notesMaster);
  const sNotesMaster = mainTarget(source, STRUCT_REL.notesMaster);

  // parts to copy: everything reachable from the source slides, except the presentation itself
  // and the notes master (mapped to the target's)
  const fixed = new Map<string, string>([[sMain, tMain]]);
  if (sNotesMaster && tNotesMaster) fixed.set(sNotesMaster, tNotesMaster);
  if (options.shareDesigns)
    for (const [from, to] of matchSharedDesigns(target, source)) {
      fixed.set(from, to);
      result.shared.set(from, to);
      if (source.contentType(from) === CT.slideMaster) result.sharedMasters++;
    }
  const order: string[] = refs.map((r) => r.part);
  const inSet = new Set(order);
  let dangling = 0;
  for (let i = 0; i < order.length; i++) {
    const p = order[i]!;
    for (const r of source.relationships(p)) {
      if (r.targetMode === 'External') continue;
      const t = targetPart(source, p, r);
      if (t === null) {
        dangling++;
        continue;
      }
      if (fixed.has(t) || inSet.has(t)) continue;
      inSet.add(t);
      order.push(t);
    }
  }

  const alloc = nameAllocator(target);
  const partMap = result.partMap;
  for (const p of order) partMap.set(p, alloc(p));

  // ids
  const tInfo = readPresentation(target);
  let nextSlideId = Math.max(255, ...tInfo.sldIds.map((s) => s.sldId).filter(Number.isFinite)) + 1;
  const slideIdMap = new Map<string, string>();
  for (const r of refs) {
    if (nextSlideId > MAX_SLIDE_ID)
      throw new PptxError(ErrorCode.OP_INVALID, 'Too many slides: no free slide id left');
    slideIdMap.set(String(r.sldId), String(nextSlideId));
    result.slideIds.push(nextSlideId++);
    result.slideParts.push(partMap.get(r.part)!);
  }
  let nextMasterId = Math.max(MAX_SLIDE_ID, ...usedMasterIds(target)) + 1;
  const takeMasterId = (): number => {
    if (nextMasterId > MAX_MASTER_ID)
      throw new PptxError(ErrorCode.OP_INVALID, 'Too many masters and layouts: no free id left');
    return nextMasterId++;
  };

  const types = order.map((p) => source.contentType(p));
  const legacyAuthors = types.includes(CT.legacyComments)
    ? mergeLegacyAuthors(target, source, alloc)
    : new Map<string, string>();
  if (types.includes(CT.modernComments)) mergeModernAuthors(target, source, alloc);

  // copy parts with repointed relationships
  const masterIds = new Map<string, number>();
  order.forEach((p, i) => {
    const name = partMap.get(p)!;
    const ct = types[i];
    let bytes = source.getBytes(p);
    if (ct === CT.slideMaster) {
      const doc = parseXmlBytes(bytes);
      const v = nsView(doc);
      masterIds.set(name, takeMasterId());
      const ll = v.child(doc.root, NS.P, 'sldLayoutIdLst');
      for (const l of ll ? v.children(ll, NS.P, 'sldLayoutId') : []) {
        setAttr(l, 'id', String(takeMasterId()));
        result.layouts++;
      }
      bytes = serializeXmlBytes(doc);
    } else if (ct === CT.legacyComments && legacyAuthors.size > 0) {
      const doc = parseXmlBytes(bytes);
      const v = nsView(doc);
      for (const cm of v.children(doc.root, NS.P, 'cm')) {
        const id = legacyAuthors.get(v.attr(cm, 'authorId') ?? '');
        if (id !== undefined) setAttr(cm, 'authorId', id);
      }
      bytes = serializeXmlBytes(doc);
    } else if (ct === CT.modernComments) {
      const doc = parseXmlBytes(bytes);
      const v = nsView(doc);
      const marks = findAll(v, doc.root, (e) => v.local(e) === 'sldMk');
      for (const mk of marks) {
        const id = slideIdMap.get(v.attr(mk, 'sldId') ?? '');
        if (id !== undefined) setAttr(mk, 'sldId', id);
      }
      if (marks.length > 0) bytes = serializeXmlBytes(doc);
    }
    addPart(target, name, bytes, ct ?? 'application/octet-stream');

    const relsName = relsPartFor(p);
    if (!source.hasPart(relsName)) return;
    const rp = parseRels(source.getBytes(relsName));
    for (const r of rp.rels) {
      if (r.targetMode === 'External') continue;
      const t = targetPart(source, p, r);
      const dest = t === null ? undefined : (partMap.get(t) ?? fixed.get(t));
      if (dest === undefined) continue; // dangling in the source: left as it was
      const hash = r.target.indexOf('#');
      setRelTarget(rp, r.id, relativeTarget(name, dest) + (hash >= 0 ? r.target.slice(hash) : ''));
    }
    addPart(target, relsPartFor(name), serializeRels(rp), CT.rels);
  });

  // register masters, the notes master (if copied) and slides in the presentation
  const doc = target.getXml(tMain);
  const r = rootPrefix(doc, NS.R, 'r');
  const p = rootPrefix(doc, NS.P, 'p');
  const appendTo = (list: string, child: XmlElement): void => {
    const lst = presChild(doc, list);
    lst.children.push(child);
    lst.selfClosing = false;
  };
  for (const [name, id] of masterIds) {
    const rId = addRelationship(target, tMain, STRUCT_REL.slideMaster, relativeTarget(tMain, name));
    appendTo(
      'sldMasterIdLst',
      make(qn(p, 'sldMasterId'), [
        ['id', String(id)],
        [`${r}:id`, rId],
      ]),
    );
    result.masters++;
  }
  if (sNotesMaster && !tNotesMaster && partMap.has(sNotesMaster)) {
    const name = partMap.get(sNotesMaster)!;
    const rId = addRelationship(target, tMain, STRUCT_REL.notesMaster, relativeTarget(tMain, name));
    appendTo('notesMasterIdLst', make(qn(p, 'notesMasterId'), [[`${r}:id`, rId]]));
  }
  refs.forEach((ref, i) => {
    const name = partMap.get(ref.part)!;
    const rId = addRelationship(target, tMain, STRUCT_REL.slide, relativeTarget(tMain, name));
    appendTo(
      'sldIdLst',
      make(qn(p, 'sldId'), [
        ['id', String(result.slideIds[i])],
        [`${r}:id`, rId],
      ]),
    );
  });
  forgetNsView(doc);
  setPartXml(target, tMain, doc);

  result.tableStyles = mergeTableStyles(target, source, alloc);

  // what could not be carried over exactly
  const sInfo = readPresentation(source);
  if (sInfo.slideSize.cx !== tInfo.slideSize.cx || sInfo.slideSize.cy !== tInfo.slideSize.cy)
    result.notes.push({
      code: 'SLIDE_SIZE_DIFFERS',
      detail: `slide size ${sInfo.slideSize.cx}×${sInfo.slideSize.cy} EMU; the merged deck uses ${tInfo.slideSize.cx}×${tInfo.slideSize.cy}`,
    });
  if (hasChildren(source, 'custShowLst'))
    result.notes.push({ code: 'CUSTOM_SHOWS_DROPPED', detail: 'custom shows are not copied' });
  if (hasChildren(source, 'embeddedFontLst'))
    result.notes.push({ code: 'EMBEDDED_FONTS_DROPPED', detail: 'embedded fonts are not copied' });
  if (textDefaultsDiffer(target, source))
    result.notes.push({
      code: 'TEXT_DEFAULTS_DIFFER',
      detail: 'the deck’s default text style differs; text boxes take the merged deck’s defaults',
    });
  if (dangling > 0)
    result.notes.push({
      code: 'DANGLING_RELATIONSHIP',
      detail: `${dangling} relationship(s) pointed at missing parts and were kept as they were`,
    });
  return result;
}

/** Deterministic section GUID (`{8-4-4-4-12}`, upper case) from a name and position. */
function sectionGuid(name: string, i: number): string {
  let hex = '';
  for (let seed = 0; seed < 4; seed++) {
    let h = (0x811c9dc5 ^ (seed * 0x9e3779b1)) >>> 0;
    for (const ch of `${i}\u0000${name}`) {
      h ^= ch.codePointAt(0)!;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    hex += h.toString(16).padStart(8, '0');
  }
  const g = hex.toUpperCase();
  return `{${g.slice(0, 8)}-${g.slice(8, 12)}-${g.slice(12, 16)}-${g.slice(16, 20)}-${g.slice(20, 32)}}`;
}

/** Replaces the presentation's sections (`p14:sectionLst`); an empty list removes them. */
export function setSections(
  pkg: PptxPackage,
  sections: readonly { name: string; slideIds: readonly number[] }[],
): void {
  const doc = pkg.getXml(pkg.mainPart);
  let v = nsView(doc);
  const extLst = v.child(doc.root, NS.P, 'extLst');
  if (extLst) {
    extLst.children = extLst.children.filter(
      (c) =>
        !(
          c.type === 'element' &&
          v.local(c) === 'ext' &&
          v.children(c).some((x) => v.is(x, NS.P14, 'sectionLst'))
        ),
    );
    if (elementsIn(extLst).length === 0 && sections.length === 0)
      doc.root.children = doc.root.children.filter((c) => c !== extLst);
    forgetNsView(doc);
  }
  if (sections.length > 0) {
    const lst = presChild(doc, 'extLst');
    v = nsView(doc);
    const p = rootPrefix(doc, NS.P, 'p');
    const list = make(
      'p14:sectionLst',
      [['xmlns:p14', NS.P14]],
      sections.map((s, i) =>
        make(
          'p14:section',
          [
            ['name', s.name],
            ['id', sectionGuid(s.name, i)],
          ],
          [
            make(
              'p14:sldIdLst',
              [],
              s.slideIds.map((id) => make('p14:sldId', [['id', String(id)]])),
            ),
          ],
        ),
      ),
    );
    lst.children.push(make(qn(p, 'ext'), [['uri', SECTIONS_URI]], [list]));
    lst.selfClosing = false;
  }
  forgetNsView(doc);
  setPartXml(pkg, pkg.mainPart, doc);
}

/**
 * Turns a template (`.potx`) or show (`.ppsx`) into a plain presentation (`.pptx`) by changing
 * the main part's content type; returns whether anything changed. Macro-enabled decks must have
 * their macros removed first (`removeMacros`).
 */
export function convertToPresentation(pkg: PptxPackage): boolean {
  if (pkg.contentType(pkg.mainPart) === PPTM_MAIN)
    throw new PptxError(
      ErrorCode.OP_INVALID,
      'Remove the macros (removeMacros) before saving a macro-enabled deck as .pptx',
    );
  if (pkg.contentType(pkg.mainPart) === CT.pptxMain) return false;
  setContentType(pkg, pkg.mainPart, CT.pptxMain);
  return true;
}
