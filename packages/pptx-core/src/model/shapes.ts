import type { PptxPackage } from '../package.js';
import type { XmlElement } from '../xml/tree.js';
import { cellOwnerId, paragraphId, runId, shapeId } from './ids.js';
import { NS, nsView } from './ns.js';
import type { NsView } from './ns.js';
import type {
  DeckWarning,
  Paragraph,
  Placeholder,
  PlaceholderType,
  Run,
  Shape,
  ShapeKind,
  SkippedItem,
  TableCell,
  TableModel,
} from './types.js';

/** @internal Maps model objects to their XML element (exported via internal.ts only). */
const ADEC = 'http://schemas.microsoft.com/office/drawing/2017/decorative';

export const elementOf = new WeakMap<object, XmlElement>();

export interface SlideModel {
  shapes: Shape[];
  skipped: SkippedItem[];
  shapeById: Map<string, Shape>;
  paragraphById: Map<string, Paragraph>;
  runById: Map<string, Run>;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const REASONS: Partial<Record<ShapeKind, string>> = {
  chart: 'chart internals not modelled',
  smartart: 'SmartArt not modelled',
  ole: 'embedded object not modelled',
  media: 'media not modelled',
};
const KNOWN_REQUIRES = new Set<string>([NS.P14, NS.P15, NS.A14, NS.A16]);
const MEDIA_NS_LOCALS = ['videoFile', 'audioFile', 'quickTimeFile'];
const PH_TYPES = new Set<string>([
  'title', 'ctrTitle', 'subTitle', 'body', 'obj', 'dt', 'ftr', 'sldNum',
  'hdr', 'pic', 'chart', 'tbl', 'clipArt', 'dgm', 'media', 'sldImg',
]); // prettier-ignore

function findDesc(v: NsView, el: XmlElement, pred: (c: XmlElement) => boolean): boolean {
  for (const c of el.children) {
    if (c.type !== 'element') continue;
    if (pred(c) || findDesc(v, c, pred)) return true;
  }
  return false;
}

/** The runs of paragraph element `p` (id `pid`), registered in `model`. */
function runsOf(v: NsView, model: SlideModel, p: XmlElement, pid: string): Run[] {
  const runs: Run[] = [];
  for (const c of p.children) {
    if (c.type !== 'element' || v.uri(c) !== NS.A) continue;
    const l = v.local(c);
    let run: Run | null = null;
    const id = runId(pid, runs.length);
    if (l === 'r') {
      const t = v.child(c, NS.A, 't');
      run = { id, kind: 'text', text: t ? v.text(t) : '', fieldType: null };
    } else if (l === 'fld') {
      const t = v.child(c, NS.A, 't');
      run = {
        id,
        kind: 'field',
        text: t ? v.text(t) : '',
        fieldType: v.attr(c, 'type') ?? null,
      };
    } else if (l === 'br') run = { id, kind: 'break', text: '\n', fieldType: null };
    if (run) {
      elementOf.set(run, c);
      model.runById.set(id, run);
      runs.push(run);
    }
  }
  return runs;
}

/**
 * Re-reads the runs of `para` (its element edited in place) into `model`; false when the
 * paragraph has no element.
 */
export function reparseRuns(model: SlideModel, v: NsView, para: Paragraph): boolean {
  const p = elementOf.get(para);
  if (!p) return false;
  for (const r of para.runs) model.runById.delete(r.id);
  (para as Mutable<Paragraph>).runs = runsOf(v, model, p, para.id);
  return true;
}

export function parseSlideModel(
  pkg: PptxPackage,
  slideIndex: number,
  partName: string,
  warn: (w: DeckWarning) => void = () => {},
): SlideModel {
  const doc = pkg.getXml(partName);
  const v = nsView(doc);
  const model: SlideModel = {
    shapes: [],
    skipped: [],
    shapeById: new Map(),
    paragraphById: new Map(),
    runById: new Map(),
  };
  const seen = new Map<number, number>();

  const parseRuns = (p: XmlElement, pid: string): Run[] => runsOf(v, model, p, pid);

  const parseParagraphs = (txBody: XmlElement | undefined, ownerId: string): Paragraph[] => {
    if (!txBody) return [];
    return v.children(txBody, NS.A, 'p').map((p, i) => {
      const id = paragraphId(ownerId, i);
      const pPr = v.child(p, NS.A, 'pPr');
      const lvl = pPr ? Number(v.attr(pPr, 'lvl')) : 0;
      const para: Paragraph = {
        id,
        level: Number.isFinite(lvl) && lvl > 0 ? lvl : 0,
        runs: parseRuns(p, id),
      };
      elementOf.set(para, p);
      model.paragraphById.set(id, para);
      return para;
    });
  };

  const parseTable = (tbl: XmlElement, ownerId: string): TableModel => {
    const trs = v.children(tbl, NS.A, 'tr');
    const grid = v.child(tbl, NS.A, 'tblGrid');
    const cells: TableCell[] = [];
    let maxCols = grid ? v.children(grid, NS.A, 'gridCol').length : 0;
    trs.forEach((tr, row) => {
      const tcs = v.children(tr, NS.A, 'tc');
      maxCols = Math.max(maxCols, tcs.length);
      tcs.forEach((tc, col) => {
        const id = cellOwnerId(ownerId, row, col);
        const flag = (n: string): boolean => {
          const a = v.attr(tc, n);
          return a === '1' || a === 'true';
        };
        const span = (n: string): number => {
          const x = Number(v.attr(tc, n));
          return Number.isFinite(x) && x >= 1 ? x : 1;
        };
        const cell: TableCell = {
          id,
          row,
          col,
          gridSpan: span('gridSpan'),
          rowSpan: span('rowSpan'),
          hMerge: flag('hMerge'),
          vMerge: flag('vMerge'),
          paragraphs: parseParagraphs(v.child(tc, NS.A, 'txBody'), id),
        };
        elementOf.set(cell, tc);
        cells.push(cell);
      });
    });
    return { rows: trs.length, cols: maxCols, cells };
  };

  const placeholderOf = (nvPr: XmlElement | undefined): Placeholder | null => {
    const ph = nvPr && v.child(nvPr, NS.P, 'ph');
    if (!ph) return null;
    const t = v.attr(ph, 'type');
    const idx = v.attr(ph, 'idx');
    const idxNum = idx === undefined ? NaN : Number(idx);
    return {
      type: t !== undefined && PH_TYPES.has(t) ? (t as PlaceholderType) : 'obj',
      idx: Number.isFinite(idxNum) ? idxNum : null,
      sz: v.attr(ph, 'sz') ?? null,
      orient: v.attr(ph, 'orient') ?? null,
    };
  };

  const kindOf = (
    el: XmlElement,
    nvPr: XmlElement | undefined,
    gd: XmlElement | undefined,
  ): ShapeKind => {
    const l = v.local(el);
    if (v.uri(el) !== NS.P) return 'unknown';
    switch (l) {
      case 'sp':
        return 'shape';
      case 'cxnSp':
        return 'connector';
      case 'grpSp':
        return 'group';
      case 'pic':
        return nvPr &&
          findDesc(
            v,
            nvPr,
            (c) =>
              (v.uri(c) === NS.A && MEDIA_NS_LOCALS.includes(v.local(c))) ||
              (v.uri(c) === NS.P14 && v.local(c) === 'media'),
          )
          ? 'media'
          : 'picture';
      case 'graphicFrame': {
        const uri = gd && v.attr(gd, 'uri');
        if (uri === NS.TABLE) return 'table';
        if (uri === NS.CHART) return 'chart';
        if (uri === NS.DGM) return 'smartart';
        if (uri === NS.OLE) return 'ole';
        return 'unknown';
      }
      default:
        return 'unknown';
    }
  };

  const chartPartOf = (gd: XmlElement | undefined): string | null => {
    const chart = gd && v.child(gd, NS.CHART, 'chart');
    const rId = chart && v.attr(chart, 'id', NS.R);
    const rel = rId ? pkg.relationships(partName).find((r) => r.id === rId) : undefined;
    const target = rel ? pkg.resolve(partName, rel) : null;
    if (target !== null && pkg.hasPart(target)) return target;
    warn({
      code: 'BAD_REFERENCE',
      part: partName,
      detail: rId
        ? `Chart reference ${rId} does not point to an existing part`
        : 'Chart frame has no relationship id',
    });
    return null;
  };

  const parseShape = (el: XmlElement, parentId: string | null, alt: boolean): Shape => {
    const nv = el.children.find(
      (c): c is XmlElement =>
        c.type === 'element' && v.uri(c) === NS.P && v.local(c).startsWith('nv'),
    );
    const cNvPr = nv && v.child(nv, NS.P, 'cNvPr');
    const nvPr = nv && v.child(nv, NS.P, 'nvPr');
    const gd =
      v.local(el) === 'graphicFrame'
        ? (() => {
            const g = v.child(el, NS.A, 'graphic');
            return g && v.child(g, NS.A, 'graphicData');
          })()
        : undefined;
    const kind = kindOf(el, nvPr, gd);
    const nvIdRaw = Number(cNvPr && v.attr(cNvPr, 'id'));
    const nvId = Number.isFinite(nvIdRaw) ? nvIdRaw : 0;
    const ord = (seen.get(nvId) ?? 0) + 1;
    seen.set(nvId, ord);
    const id = shapeId(slideIndex, nvId, ord);
    const hid = cNvPr && v.attr(cNvPr, 'hidden');
    const decorative = (() => {
      const ext = cNvPr && v.child(cNvPr, NS.A, 'extLst');
      for (const e of ext ? v.children(ext, NS.A, 'ext') : []) {
        const d = v.child(e, ADEC, 'decorative');
        const val = d && v.attr(d, 'val');
        if (val === '1' || val === 'true') return true;
      }
      return false;
    })();
    const lockFlag = (name: string): boolean => {
      const cNv = nv && v.children(nv, NS.P).find((c) => /^cNv.+Pr$/.test(v.local(c)));
      const locks = cNv && v.children(cNv, NS.A).find((c) => v.local(c).endsWith('Locks'));
      const val = locks && v.attr(locks, name);
      return val === '1' || val === 'true';
    };
    const shape: Mutable<Shape> = {
      id,
      nvId,
      slideIndex,
      kind,
      name: (cNvPr && v.attr(cNvPr, 'name')) ?? '',
      altText: (cNvPr && v.attr(cNvPr, 'descr')) ?? null,
      altTitle: (cNvPr && v.attr(cNvPr, 'title')) ?? null,
      hidden: hid === '1' || hid === 'true',
      decorative,
      noMove: lockFlag('noMove'),
      noResize: lockFlag('noResize'),
      placeholder: placeholderOf(nvPr),
      parentId,
      children: [],
      paragraphs: [],
      table: null,
      chartPart: null,
      alternateContent: alt,
    };
    elementOf.set(shape, el);
    model.shapeById.set(id, shape);
    if (kind === 'group') shape.children = collect(el, id);
    else if (kind === 'shape') shape.paragraphs = parseParagraphs(v.child(el, NS.P, 'txBody'), id);
    else if (kind === 'table') {
      const tbl = gd && v.child(gd, NS.A, 'tbl');
      if (tbl) shape.table = parseTable(tbl, id);
    } else if (kind === 'chart') shape.chartPart = chartPartOf(gd);
    const reason = kind === 'unknown' ? `unknown element ${v.local(el)}` : REASONS[kind];
    if (reason !== undefined) model.skipped.push({ slide: slideIndex, shapeId: id, kind, reason });
    return shape;
  };

  const chooseAlternate = (ac: XmlElement): XmlElement[] => {
    for (const choice of v.children(ac, NS.MC, 'Choice')) {
      const req = (v.attr(choice, 'Requires') ?? '').split(/\s+/).filter(Boolean);
      const ok =
        req.length > 0 &&
        req.every((pfx) => {
          const uri = v.prefixUri(choice, pfx);
          return uri !== null && KNOWN_REQUIRES.has(uri);
        });
      if (ok) return v.children(choice);
    }
    const fb = v.child(ac, NS.MC, 'Fallback');
    return fb ? v.children(fb) : [];
  };

  const SKIP_LOCALS = new Set(['nvGrpSpPr', 'grpSpPr', 'extLst']);
  const collect = (container: XmlElement, parentId: string | null): Shape[] => {
    const out: Shape[] = [];
    for (const c of container.children) {
      if (c.type !== 'element') continue;
      if (v.uri(c) === NS.MC && v.local(c) === 'AlternateContent') {
        for (const inner of chooseAlternate(c)) out.push(parseShape(inner, parentId, true));
      } else if (v.uri(c) === NS.P && SKIP_LOCALS.has(v.local(c))) continue;
      else out.push(parseShape(c, parentId, false));
    }
    return out;
  };

  const cSld = v.child(doc.root, NS.P, 'cSld');
  const spTree = cSld && v.child(cSld, NS.P, 'spTree');
  if (spTree) model.shapes = collect(spTree, null);
  return model;
}
