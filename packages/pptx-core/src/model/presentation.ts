import type { PptxPackage } from '../package.js';
import type { XmlElement } from '../xml/tree.js';
import { NS, nsView } from './ns.js';
import type { Section, SlideSize } from './types.js';

export const R_BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const REL_TYPE = {
  slide: `${R_BASE}/slide`,
  slideLayout: `${R_BASE}/slideLayout`,
  slideMaster: `${R_BASE}/slideMaster`,
  theme: `${R_BASE}/theme`,
  notesSlide: `${R_BASE}/notesSlide`,
  notesMaster: `${R_BASE}/notesMaster`,
  tableStyles: `${R_BASE}/tableStyles`,
} as const;

export const DEFAULT_SLIDE_SIZE: SlideSize = { cx: 9144000, cy: 6858000 };

export interface SldIdEntry {
  sldId: number;
  rId: string;
}

export interface PresentationInfo {
  slideSize: SlideSize;
  sldIds: SldIdEntry[];
  masterRIds: string[];
  sectionDefs: Array<{ name: string; sldIds: number[] }>;
}

function findAll(
  view: ReturnType<typeof nsView>,
  el: XmlElement,
  ns: string,
  local: string,
  out: XmlElement[] = [],
): XmlElement[] {
  for (const c of el.children) {
    if (c.type !== 'element') continue;
    if (view.is(c, ns, local)) out.push(c);
    else findAll(view, c, ns, local, out);
  }
  return out;
}

export function readPresentation(pkg: PptxPackage): PresentationInfo {
  const doc = pkg.getXml(pkg.mainPart);
  const v = nsView(doc);
  const root = doc.root;

  let slideSize = { ...DEFAULT_SLIDE_SIZE };
  const sz = v.child(root, NS.P, 'sldSz');
  if (sz) {
    const cx = Number(v.attr(sz, 'cx'));
    const cy = Number(v.attr(sz, 'cy'));
    if (Number.isFinite(cx) && Number.isFinite(cy) && cx > 0 && cy > 0) slideSize = { cx, cy };
  }

  const sldIds: SldIdEntry[] = [];
  const lst = v.child(root, NS.P, 'sldIdLst');
  for (const e of lst ? v.children(lst, NS.P, 'sldId') : []) {
    sldIds.push({ sldId: Number(v.attr(e, 'id')), rId: v.attr(e, 'id', NS.R) ?? '' });
  }

  const masterRIds: string[] = [];
  const mlst = v.child(root, NS.P, 'sldMasterIdLst');
  for (const e of mlst ? v.children(mlst, NS.P, 'sldMasterId') : []) {
    const r = v.attr(e, 'id', NS.R);
    if (r) masterRIds.push(r);
  }

  const sectionDefs: PresentationInfo['sectionDefs'] = [];
  for (const lstEl of findAll(v, root, NS.P14, 'sectionLst')) {
    for (const sec of v.children(lstEl, NS.P14, 'section')) {
      const ids: number[] = [];
      const il = v.child(sec, NS.P14, 'sldIdLst');
      for (const s of il ? v.children(il, NS.P14, 'sldId') : []) ids.push(Number(v.attr(s, 'id')));
      sectionDefs.push({ name: v.attr(sec, 'name') ?? '', sldIds: ids });
    }
  }

  return { slideSize, sldIds, masterRIds, sectionDefs };
}

export function buildSections(
  defs: PresentationInfo['sectionDefs'],
  indexBySldId: Map<number, number>,
): Section[] {
  return defs.map((d) => ({
    name: d.name,
    slideIndexes: d.sldIds.flatMap((id) => {
      const i = indexBySldId.get(id);
      return i === undefined ? [] : [i];
    }),
  }));
}

/** Text of notes-slide body placeholders, paragraphs joined by `\n`. */
export function notesBodyText(pkg: PptxPackage, notesPart: string): string {
  const doc = pkg.getXml(notesPart);
  const v = nsView(doc);
  const paras: string[] = [];
  for (const sp of findAll(v, doc.root, NS.P, 'sp')) {
    const nv = v.child(sp, NS.P, 'nvSpPr');
    const nvPr = nv && v.child(nv, NS.P, 'nvPr');
    const ph = nvPr && v.child(nvPr, NS.P, 'ph');
    if (!ph || v.attr(ph, 'type') !== 'body') continue;
    const tx = v.child(sp, NS.P, 'txBody');
    if (!tx) continue;
    for (const p of v.children(tx, NS.A, 'p')) {
      paras.push(
        findAll(v, p, NS.A, 't')
          .map((t) => v.text(t))
          .join(''),
      );
    }
  }
  return paras.join('\n');
}
