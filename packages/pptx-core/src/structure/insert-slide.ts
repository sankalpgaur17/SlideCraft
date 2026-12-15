import { ErrorCode, PptxError } from '../errors.js';
import { addPart, addRelationship, setPartXml } from '../internal.js';
import { forgetNsView, NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { REL_TYPE } from '../model/presentation.js';
import { relsPartFor } from '../opc/names.js';
import { parseRels, removeRel, serializeRels, setRelTarget } from '../opc/rels.js';
import type { PptxPackage } from '../package.js';
import { parseXmlBytes } from '../xml/parse.js';
import { serializeXmlBytes } from '../xml/serialize.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import { referencedIds, slideRefs, STRUCT_REL } from './common.js';
import { relativeTarget } from './media.js';

const PML = 'application/vnd.openxmlformats-officedocument.presentationml.';
const SLIDE_CT = `${PML}slide+xml`;
const NOTES_CT = `${PML}notesSlide+xml`;
const RELS_CT = 'application/vnd.openxmlformats-package.relationships+xml';
const MAX_SLIDE_ID = 2147483647;

export interface InsertSlideResult {
  /** 1-based position of the new slide (the source's position plus one). */
  index: number;
  part: string;
  sldId: number;
  /** The new slide's notes page, when the source had one. */
  notesPart: string | null;
}

const elementsIn = (el: XmlElement): XmlElement[] =>
  el.children.filter((c): c is XmlElement => c.type === 'element');

function findDeep(v: NsView, el: XmlElement, test: (e: XmlElement) => boolean): XmlElement[] {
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

/** `cNvPr` id of a top-level shape-tree child (inside `mc:AlternateContent`: its first choice). */
function topId(v: NsView, el: XmlElement): number | null {
  const nv = findDeep(v, el, (e) => v.local(e) === 'cNvPr')[0];
  const id = nv ? Number(v.attr(nv, 'id')) : NaN;
  return Number.isFinite(id) ? id : null;
}

function freeName(pkg: PptxPackage, prefix: string, ext: string): string {
  for (let n = 1; ; n++) {
    const name = `${prefix}${n}${ext}`;
    if (!pkg.hasPart(name)) return name;
  }
}

/**
 * Inserts a new slide right after slide `index` (1-based) that copies it only in part: the same
 * layout, background, colour map override and transition, and of its shapes only the top-level
 * ones whose `cNvPr` id is in `keepIds` (title, footer placeholders), with the relationships
 * those use. Animations, comments and the slide's extension data are not copied. A notes page is
 * copied as the new slide's own. The new slide id follows the source in its section.
 */
export function insertSlideCopy(
  pkg: PptxPackage,
  index: number,
  keepIds: ReadonlySet<number>,
): InsertSlideResult {
  const refs = slideRefs(pkg);
  const src = refs[index - 1];
  if (!src) throw new PptxError(ErrorCode.OP_INVALID, `No slide ${index}`, { slide: index });
  const doc = parseXmlBytes(pkg.getBytes(src.part));
  const v = nsView(doc);
  const cSld = v.child(doc.root, NS.P, 'cSld');
  const tree = cSld && v.child(cSld, NS.P, 'spTree');
  if (!tree) throw new PptxError(ErrorCode.OP_INVALID, `Slide ${index} has no shape tree`);
  tree.children = tree.children.filter((c) => {
    if (c.type !== 'element') return true;
    if (v.is(c, NS.P, 'nvGrpSpPr') || v.is(c, NS.P, 'grpSpPr')) return true;
    if (v.is(c, NS.P, 'extLst')) return false;
    const id = topId(v, c);
    return id !== null && keepIds.has(id);
  });
  // root: drop animations, the slide's own extension data (creation id) and timing wrappers
  doc.root.children = doc.root.children.filter((c) => {
    if (c.type !== 'element') return true;
    if (v.is(c, NS.P, 'timing') || v.is(c, NS.P, 'extLst')) return false;
    if (v.is(c, NS.MC, 'AlternateContent'))
      return findDeep(v, c, (e) => v.local(e) === 'transition').length > 0;
    return true;
  });
  forgetNsView(doc);

  const part = freeName(pkg, '/ppt/slides/slide', '.xml');
  const used = referencedIds(doc);
  const srcRels = pkg.hasPart(relsPartFor(src.part))
    ? parseRels(pkg.getBytes(relsPartFor(src.part)))
    : null;
  const notesRel = srcRels?.rels.find((r) => r.type === REL_TYPE.notesSlide);
  for (const r of [...(srcRels?.rels ?? [])])
    if (r.type !== REL_TYPE.slideLayout && !used.has(r.id)) removeRel(srcRels!, r.id);
  // same folder: relative targets stay valid
  addPart(pkg, part, serializeXmlBytes(doc as XmlDocument), SLIDE_CT);
  if (srcRels) addPart(pkg, relsPartFor(part), serializeRels(srcRels), RELS_CT);

  let notesPart: string | null = null;
  const srcNotes = notesRel ? pkg.resolve(src.part, notesRel) : null;
  if (srcNotes && pkg.hasPart(srcNotes)) {
    notesPart = freeName(pkg, '/ppt/notesSlides/notesSlide', '.xml');
    const notesDoc = parseXmlBytes(pkg.getBytes(srcNotes));
    const nv = nsView(notesDoc);
    // an `extLst` may hold the source's ids; the notes text and look are copied as they are
    for (const x of elementsIn(notesDoc.root))
      if (nv.is(x, NS.P, 'extLst'))
        notesDoc.root.children.splice(notesDoc.root.children.indexOf(x), 1);
    addPart(pkg, notesPart, serializeXmlBytes(notesDoc), NOTES_CT);
    const nr = relsPartFor(srcNotes);
    if (pkg.hasPart(nr)) {
      const rels = parseRels(pkg.getBytes(nr));
      for (const r of rels.rels)
        if (r.type === REL_TYPE.slide) setRelTarget(rels, r.id, relativeTarget(notesPart, part));
        else if (r.targetMode !== 'External') {
          const t = pkg.resolve(srcNotes, r);
          if (t) setRelTarget(rels, r.id, relativeTarget(notesPart, t));
        }
      addPart(pkg, relsPartFor(notesPart), serializeRels(rels), RELS_CT);
    }
    addRelationship(pkg, part, REL_TYPE.notesSlide, relativeTarget(part, notesPart));
  }

  // presentation: relationship, slide id after the source, section membership
  const main = pkg.mainPart;
  const rId = addRelationship(pkg, main, STRUCT_REL.slide, relativeTarget(main, part));
  const pres = pkg.getXml(main);
  const pv = nsView(pres);
  const list = pv.child(pres.root, NS.P, 'sldIdLst')!;
  const ids = findDeep(pv, pres.root, (e) => pv.local(e) === 'sldId')
    .map((e) => Number(pv.attr(e, 'id')))
    .filter(Number.isFinite);
  const sldId = Math.max(255, ...ids) + 1;
  if (sldId > MAX_SLIDE_ID)
    throw new PptxError(ErrorCode.OP_INVALID, 'Too many slides: no free slide id left');
  const srcEl = pv
    .children(list, NS.P, 'sldId')
    .find((e) => Number(pv.attr(e, 'id')) === src.sldId)!;
  const rAttr = srcEl.attrs.find(([k, val]) => k.endsWith(':id') && val === src.rId)?.[0] ?? 'r:id';
  const el: XmlElement = {
    type: 'element',
    name: srcEl.name,
    attrs: [
      ['id', String(sldId)],
      [rAttr, rId],
    ],
    children: [],
    selfClosing: true,
  };
  list.children.splice(list.children.indexOf(srcEl) + 1, 0, el);
  for (const s of findDeep(
    pv,
    pres.root,
    (e) =>
      pv.uri(e) === NS.P14 && pv.local(e) === 'sldId' && Number(pv.attr(e, 'id')) === src.sldId,
  )) {
    const parent = pv.parent(s)!;
    parent.children.splice(parent.children.indexOf(s) + 1, 0, {
      type: 'element',
      name: s.name,
      attrs: [['id', String(sldId)]],
      children: [],
      selfClosing: true,
    });
  }
  forgetNsView(pres);
  setPartXml(pkg, main, pres);
  return { index: index + 1, part, sldId, notesPart };
}
