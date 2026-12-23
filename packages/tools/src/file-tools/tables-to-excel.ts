import { loadDeck, openPackage, readChartData } from '@slidecraft/pptx-core';
import type { PptxPackage, Shape, Slide } from '@slidecraft/pptx-core';
import { baseName, flag } from './common.js';
import { orderedShapes, paraText } from './extract-text.js';
import { parseNumeric, sheetName, writeXlsx } from './xlsx.js';
import type { XlsxCell, XlsxMerge, XlsxSheet } from './xlsx.js';

export interface TablesToExcelOptions {
  fileName?: string;
  /** Also write the data behind charts, one sheet per chart (default false). */
  charts?: boolean;
}

export interface ExportedTable {
  /** Sheet name in the workbook. */
  sheet: string;
  slide: number;
  kind: 'table' | 'chart';
  rows: number;
  cols: number;
  /** Cells joined with another cell (merged ranges kept as merged cells). */
  merged: number;
  /** Cells stored as numbers. */
  numbers: number;
}

export interface TablesToExcelReport {
  slideCount: number;
  tables: ExportedTable[];
  /** Tables without any text, left out. */
  emptyTables: number;
  /** Slide numbers that hold at least one table. */
  slidesWithTables: number[];
  notes: string[];
}

export interface TablesToExcelResult {
  /** The workbook; absent when the deck has nothing to export. */
  xlsx?: Uint8Array;
  xlsxName?: string;
  report: TablesToExcelReport;
}

const cellText = (c: { paragraphs: readonly { runs: readonly { text: string }[] }[] }): string =>
  c.paragraphs
    .map((p) => paraText(p as never))
    .filter((t) => t !== '')
    .join('\n');

/** A cell as the workbook stores it: a number when clearly one, else text. */
function toCell(text: string, bold: boolean): XlsxCell | null {
  if (text === '') return null;
  const n = bold ? null : parseNumeric(text);
  if (n) return { value: n.value, format: n.format };
  return { value: text, ...(bold ? { bold: true } : {}) };
}

function tableSheet(
  shape: Shape,
  name: string,
): { sheet: XlsxSheet; merged: number; numbers: number; empty: boolean } {
  const t = shape.table!;
  const grid: Array<Array<XlsxCell | null>> = Array.from({ length: t.rows }, () =>
    Array.from({ length: t.cols }, () => null),
  );
  const merges: XlsxMerge[] = [];
  let numbers = 0;
  let any = false;
  for (const c of t.cells) {
    if (c.hMerge || c.vMerge || !grid[c.row]) continue;
    const text = cellText(c);
    const cell = toCell(text, c.row === 0);
    if (cell) {
      any = true;
      if (typeof cell.value === 'number') numbers++;
      grid[c.row]![c.col] = cell;
    }
    if (c.gridSpan > 1 || c.rowSpan > 1)
      merges.push({
        r1: c.row,
        c1: c.col,
        r2: Math.min(t.rows - 1, c.row + c.rowSpan - 1),
        c2: Math.min(t.cols - 1, c.col + c.gridSpan - 1),
      });
  }
  return {
    sheet: { name, rows: grid, merges, freezeHeader: t.rows > 1 },
    merged: merges.length,
    numbers,
    empty: !any,
  };
}

function chartSheet(pkg: PptxPackage, shape: Shape, name: string): XlsxSheet | null {
  if (!shape.chartPart) return null;
  let data;
  try {
    data = readChartData(pkg.getXml(shape.chartPart));
  } catch {
    return null;
  }
  if (!data || data.series.length === 0) return null;
  const head: Array<XlsxCell | null> = [
    null,
    ...data.series.map((s) => toCell(s.name, true) ?? { value: ' ', bold: true }),
  ];
  const rows: Array<Array<XlsxCell | null>> = [head];
  data.categories.forEach((cat, i) => {
    const row: Array<XlsxCell | null> = [cat === '' ? null : { value: cat }];
    for (const s of data.series) {
      const v = s.values[i];
      row.push(
        v === null || v === undefined
          ? null
          : { value: v, ...(data.numberFormat ? { format: data.numberFormat } : {}) },
      );
    }
    rows.push(row);
  });
  return { name, rows, freezeHeader: true };
}

/**
 * Writes every table of a deck as a sheet of a native Excel workbook ("Slide 3 Table 1"): the
 * first row in bold and kept in view, numbers (also percents, thousands separators and
 * currency symbols) stored as numbers, everything else as text, merged cells kept merged,
 * column widths from the content. Optionally the data behind charts too. The deck itself is
 * not changed. A deck without tables gives a result without a workbook.
 */
export function tablesToExcel(
  bytes: Uint8Array,
  options: TablesToExcelOptions = {},
): TablesToExcelResult {
  const withCharts = flag(options, 'charts', false);
  const pkg = openPackage(bytes);
  const deck = loadDeck(pkg);
  const base = baseName(options.fileName);
  const report: TablesToExcelReport = {
    slideCount: deck.slides.length,
    tables: [],
    emptyTables: 0,
    slidesWithTables: [],
    notes: [],
  };
  const sheets: XlsxSheet[] = [];
  const taken = new Set<string>();
  for (const slide of deck.slides as readonly Slide[]) {
    const shapes = orderedShapes(deck, slide, (s) => !!s.table || (withCharts && !!s.chartPart));
    let tables = 0;
    let charts = 0;
    for (const s of shapes) {
      if (s.table) {
        tables++;
        const name = sheetName(`Slide ${slide.index} Table ${tables}`, taken);
        const r = tableSheet(s, name);
        if (r.empty) {
          report.emptyTables++;
          continue;
        }
        taken.add(name);
        sheets.push(r.sheet);
        report.tables.push({
          sheet: name,
          slide: slide.index,
          kind: 'table',
          rows: s.table.rows,
          cols: s.table.cols,
          merged: r.merged,
          numbers: r.numbers,
        });
        if (!report.slidesWithTables.includes(slide.index))
          report.slidesWithTables.push(slide.index);
      } else {
        charts++;
        const name = sheetName(`Slide ${slide.index} Chart ${charts}`, taken);
        const sheet = chartSheet(pkg, s, name);
        if (!sheet) {
          report.notes.push(`Slide ${slide.index}: the data behind a chart could not be read`);
          continue;
        }
        taken.add(name);
        sheets.push(sheet);
        report.tables.push({
          sheet: name,
          slide: slide.index,
          kind: 'chart',
          rows: sheet.rows.length,
          cols: sheet.rows[0]?.length ?? 0,
          merged: 0,
          numbers: sheet.rows
            .slice(1)
            .reduce((n, r) => n + r.filter((c) => c && typeof c.value === 'number').length, 0),
        });
        if (!report.slidesWithTables.includes(slide.index))
          report.slidesWithTables.push(slide.index);
      }
    }
  }
  if (report.emptyTables)
    report.notes.push(
      `${report.emptyTables} empty table${report.emptyTables === 1 ? '' : 's'} left out`,
    );
  if (sheets.length === 0) return { report };
  return { xlsx: writeXlsx(sheets), xlsxName: `${base}-tables.xlsx`, report };
}
