import { ErrorCode, PptxError } from '../errors.js';
import type { XmlElement } from '../xml/tree.js';
import type { Deck } from './deck.js';
import { fillChild, readFill, resolveFillRef } from './fill.js';
import { fillEnv } from './shape-resolve.js';
import { parseId } from './ids.js';
import { NS, nsView } from './ns.js';
import type { NsView } from './ns.js';
import { REL_TYPE } from './presentation.js';
import { elementOf } from './shapes.js';
import { deepFreeze, ok, unknown } from './text.js';
import type { TextLevel } from './text.js';
import type { Fill, Resolved, Shape, TableCell } from './types.js';

interface StyleDef {
  ns: NsView;
  part: string;
  /** Style parts by local name (`wholeTbl`, `firstRow`, ...). */
  parts: Map<string, XmlElement>;
}

export interface TableInfo {
  rows: number;
  cols: number;
  flags: { firstRow: boolean; firstCol: boolean; lastRow: boolean; lastCol: boolean };
  bandRow: boolean;
  bandCol: boolean;
  style: StyleDef | null;
  /** Set when the cell's table names a style id that tableStyles.xml does not define. */
  missingStyle: string | null;
}

const on = (v: string | undefined): boolean => v === '1' || v === 'true' || v === 'on';

/** `tableStyles.xml` of the deck: style id to its `a:tblStyle`, parsed once per deck. */
export interface StyleList {
  ns: NsView;
  part: string;
  byId: Map<string, XmlElement>;
}

function styleList(deck: Deck): StyleList | null {
  let hit = deck.cache.styleList;
  if (!hit) {
    const main = deck.pkg.mainPart;
    const rel = deck.pkg.relationships(main).find((r) => r.type === REL_TYPE.tableStyles);
    const part = rel ? deck.pkg.resolve(main, rel) : null;
    if (part === null || !deck.pkg.hasPart(part)) return null;
    const doc = deck.softXml(part);
    if (!doc) return null;
    const ns = nsView(doc);
    const byId = new Map<string, XmlElement>();
    for (const st of ns.children(doc.root, NS.A, 'tblStyle')) {
      const id = ns.attr(st, 'styleId');
      if (id !== undefined) byId.set(id.toLowerCase(), st);
    }
    hit = { ns, part, byId };
    deck.cache.styleList = hit;
  }
  return hit;
}

function tableOf(deck: Deck, shape: Shape): TableInfo | null {
  const cached = deck.cache.tables.get(shape);
  if (cached !== undefined) return cached;
  let info: TableInfo | null = null;
  const slide = deck.slides[shape.slideIndex - 1]!;
  const frame = elementOf.get(shape);
  const model = shape.table;
  if (frame && model) {
    const ns = nsView(deck.pkg.getXml(slide.partName));
    const first = model.cells[0];
    const tc = first && elementOf.get(first);
    const tr = tc && ns.parent(tc);
    const tbl = tr && ns.parent(tr);
    const pr = tbl && ns.child(tbl, NS.A, 'tblPr');
    const flag = (n: string): boolean => !!pr && on(ns.attr(pr, n));
    const idEl = pr && ns.child(pr, NS.A, 'tableStyleId');
    const id = idEl ? ns.text(idEl).trim() : '';
    let style: StyleDef | null = null;
    let missingStyle: string | null = null;
    if (id !== '') {
      const list = styleList(deck);
      const st = list?.byId.get(id.toLowerCase());
      if (list && st) {
        const parts = new Map<string, XmlElement>();
        for (const c of list.ns.children(st, NS.A)) parts.set(list.ns.local(c), c);
        style = { ns: list.ns, part: list.part, parts };
      } else {
        missingStyle = `table style ${id} not defined in deck (possibly built-in)`;
        deck.warn({
          code: 'TABLE_STYLE_MISSING',
          part: slide.partName,
          detail: `Table style ${id} is not defined in the deck's tableStyles part`,
        });
      }
    }
    info = {
      rows: model.rows,
      cols: model.cols,
      flags: {
        firstRow: flag('firstRow'),
        firstCol: flag('firstCol'),
        lastRow: flag('lastRow'),
        lastCol: flag('lastCol'),
      },
      bandRow: flag('bandRow'),
      bandCol: flag('bandCol'),
      style,
      missingStyle,
    };
  }
  deck.cache.tables.set(shape, info);
  return info;
}

/** Style part names that apply to a cell, lowest precedence first. */
function appliedParts(t: TableInfo, row: number, col: number): string[] {
  const { firstRow, firstCol, lastRow, lastCol } = t.flags;
  const isFirstRow = firstRow && row === 0;
  const isLastRow = lastRow && row === t.rows - 1;
  const isFirstCol = firstCol && col === 0;
  const isLastCol = lastCol && col === t.cols - 1;
  // precedence unverified against PowerPoint (pairs: bandV/bandH, firstCol/lastCol, firstRow/lastRow)
  const out = ['wholeTbl'];
  // banding counts data rows/columns only (not header or total)
  if (t.bandCol && !isFirstCol && !isLastCol)
    out.push((col - (firstCol ? 1 : 0)) % 2 === 0 ? 'band1V' : 'band2V');
  if (t.bandRow && !isFirstRow && !isLastRow)
    out.push((row - (firstRow ? 1 : 0)) % 2 === 0 ? 'band1H' : 'band2H');
  if (isFirstCol) out.push('firstCol');
  if (isLastCol) out.push('lastCol');
  if (isFirstRow) out.push('firstRow');
  if (isLastRow) out.push('lastRow');
  if (isFirstRow && isFirstCol) out.push('nwCell');
  if (isFirstRow && isLastCol) out.push('neCell');
  if (isLastRow && isFirstCol) out.push('swCell');
  if (isLastRow && isLastCol) out.push('seCell');
  return out;
}

/** Style parts of a cell, highest precedence first. */
function stylePartsFor(
  deck: Deck,
  shape: Shape,
  row: number,
  col: number,
): { style: StyleDef; parts: XmlElement[] } | null {
  const t = tableOf(deck, shape);
  if (!t?.style) return null;
  const style = t.style;
  const parts = appliedParts(t, row, col)
    .reverse()
    .flatMap((n) => style.parts.get(n) ?? []);
  return { style, parts };
}

/**
 * Text levels the table style contributes to a cell run: one `tcTxStyle` per applicable
 * style part, highest precedence first (`b`/`i` attributes, theme font, colour).
 */
/**
 * Whether the table style draws borders on header-row cells (`firstRow/tcStyle/tcBdr` with a
 * visible line, or a line reference): `none`, `visible`, or `unknown` when the table names a
 * style the deck does not define; null for other shapes.
 */
export function headerStyleBordersOf(
  deck: Deck,
  shape: Shape,
): 'none' | 'visible' | 'unknown' | null {
  const t = tableOf(deck, shape);
  if (!t) return null;
  if (t.missingStyle) return 'unknown';
  const part = t.style?.parts.get('firstRow');
  if (!t.style || !part) return 'none';
  const ns = t.style.ns;
  const tcStyle = ns.child(part, NS.A, 'tcStyle');
  const bdr = tcStyle && ns.child(tcStyle, NS.A, 'tcBdr');
  for (const side of bdr ? ns.children(bdr, NS.A) : []) {
    const ref = ns.child(side, NS.A, 'lnRef');
    if (ref && ns.attr(ref, 'idx') !== '0') return 'visible';
    const ln = ns.child(side, NS.A, 'ln');
    const fill = ln && fillChild(ns, ln);
    if (ln && (!fill || ns.local(fill) !== 'noFill')) return 'visible';
  }
  return 'none';
}

/** Header-row flag (`a:tblPr@firstRow`) of a table shape; null for other shapes. */
export function tableHeaderRowOf(deck: Deck, shape: Shape): boolean | null {
  return tableOf(deck, shape)?.flags.firstRow ?? null;
}

export function cellTextLevels(deck: Deck, shape: Shape, row: number, col: number): TextLevel[] {
  const t = tableOf(deck, shape);
  if (t?.missingStyle) {
    // the style is unavailable: hide the lower layers for the properties it would set
    const ns = nsView(deck.pkg.getXml(deck.slides[shape.slideIndex - 1]!.partName));
    return [
      {
        source: 'tableStyle',
        part: deck.slides[shape.slideIndex - 1]!.partName,
        ns,
        unknownReason: t.missingStyle,
      },
    ];
  }
  const sp = stylePartsFor(deck, shape, row, col);
  if (!sp) return [];
  const { style } = sp;
  const ns = style.ns;
  const out: TextLevel[] = [];
  for (const part of sp.parts) {
    const tx = ns.child(part, NS.A, 'tcTxStyle');
    if (!tx) continue;
    const base = { source: 'tableStyle', part: style.part, ns } as const;
    const fontEl = ns.child(tx, NS.A, 'font');
    out.push({ ...base, rPr: tx, ...(fontEl ? { fontHolder: fontEl } : {}) });
    const fontRef = ns.child(tx, NS.A, 'fontRef');
    const idx = fontRef && ns.attr(fontRef, 'idx');
    const direct = ns.children(tx, NS.A).some((c) => ns.local(c).endsWith('Clr'));
    if (fontRef || direct)
      out.push({
        ...base,
        fontRef: {
          collection: idx === 'major' || idx === 'minor' ? idx : null,
          el: direct ? tx : fontRef!,
        },
      });
  }
  return out;
}

/** Fill of a table cell: its own `a:tcPr` fill, then the table style, else none. */
export function resolveCellFillOf(deck: Deck, cellId: string): Resolved<Fill> {
  const parsed = parseId(cellId);
  let shape: Shape | undefined;
  let cell: TableCell | undefined;
  if (parsed?.cell && parsed.paragraph === undefined) {
    shape = deck.getShape(`s${parsed.slideIndex}-${parsed.shapeKey}`);
    const [row, col] = parsed.cell;
    cell = shape.table?.cells.find((c) => c.row === row && c.col === col);
  }
  if (!shape || !cell)
    throw new PptxError(ErrorCode.MODEL_ID_NOT_FOUND, `No table cell with id "${cellId}"`, {
      id: cellId,
    });
  const slide = deck.slides[shape.slideIndex - 1]!;
  const env = fillEnv(deck, slide);
  const ns = nsView(deck.pkg.getXml(slide.partName));
  const tc = elementOf.get(cell)!;
  const own = fillChild(ns, ns.child(tc, NS.A, 'tcPr'));
  if (own) {
    const f = readFill(ns, own, env);
    return deepFreeze(
      f
        ? ok(f, 'shape', slide.partName)
        : unknown<Fill>('cell fill colour could not be resolved', slide.partName),
    );
  }
  const sp = stylePartsFor(deck, shape, cell.row, cell.col);
  for (const part of sp?.parts ?? []) {
    const sns = sp!.style.ns;
    const tcStyle = sns.child(part, NS.A, 'tcStyle');
    const holder = tcStyle && sns.child(tcStyle, NS.A, 'fill');
    const fe = fillChild(sns, holder);
    const ref = tcStyle && sns.child(tcStyle, NS.A, 'fillRef');
    const partName = sp!.style.part;
    if (fe) {
      const f = readFill(sns, fe, env);
      return deepFreeze(
        f
          ? ok(f, 'tableStyle', partName)
          : unknown<Fill>('table style fill colour could not be resolved', partName),
      );
    }
    if (ref) {
      const r = resolveFillRef(sns, ref, env, partName);
      return deepFreeze(r.value === undefined ? r : ok(r.value, 'tableStyle', partName));
    }
  }
  const missing = tableOf(deck, shape)?.missingStyle;
  if (missing) return deepFreeze(unknown<Fill>(missing));
  return deepFreeze(ok<Fill>({ type: 'none' }, 'builtInDefault'));
}
