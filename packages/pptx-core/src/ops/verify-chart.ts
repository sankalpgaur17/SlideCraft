import type { Deck } from '../model/deck.js';
import type { Bounds, Shape } from '../model/types.js';
import { relsPartFor } from '../opc/names.js';
import type { PptxPackage } from '../package.js';
import { CHART_CT, PACKAGE_REL, readChartData, readWorkbookCells } from './apply-chart.js';
import { columnLetters } from './apply-chart.js';
import type { ChartSpec } from './types.js';

/** A chart an edit was expected to add (see `EditExpectations.expectedCharts`). */
export interface ChartExpect extends ChartSpec {
  bounds: Bounds;
}

/** What `checkAddedCharts` reports into. */
interface Diff {
  kind: 'shapes' | 'geometry' | 'part';
  where: string;
  detail: string;
}

const localId = (id: string): string => id.replace(/^s\d+-/, '');

/** Top-level chart frames of slide `slide` in `b` whose id the same slide of `a` does not have. */
export function newChartFrames(a: Deck, b: Deck, slide: number): Shape[] {
  const ids = new Set<string>();
  const walk = (list: readonly Shape[]): void => {
    for (const s of list) {
      ids.add(localId(s.id));
      walk(s.children);
    }
  };
  walk(a.slides[slide - 1]?.shapes ?? []);
  return (b.slides[slide - 1]?.shapes ?? []).filter(
    (s) => s.kind === 'chart' && !ids.has(localId(s.id)),
  );
}

const same = (x: unknown, y: unknown): boolean => JSON.stringify(x) === JSON.stringify(y);

/**
 * Checks the charts added to one slide against what was expected (in order): frame bounds, a
 * valid chart part of the expected type, categories, series names and values exactly equal
 * (numbers are compared as numbers, never rounded), and an embedded workbook holding the same
 * data. Returns the added part names (lower case) these charts account for.
 */
export function checkAddedCharts(
  diffs: { push(d: Diff): unknown },
  a: Deck,
  b: Deck,
  slide: number,
  expected: readonly ChartExpect[],
): Set<string> {
  const parts = new Set<string>();
  const where = `slide ${slide}`;
  const frames = newChartFrames(a, b, slide);
  if (frames.length !== expected.length) {
    diffs.push({
      kind: 'shapes',
      where,
      detail: `${frames.length} charts added (expected ${expected.length})`,
    });
    return parts;
  }
  frames.forEach((frame, i) => {
    const want = expected[i]!;
    const got = b.resolveShape(frame.id).bounds.value;
    if (!got || (['x', 'y', 'cx', 'cy'] as const).some((k) => got[k] !== want.bounds[k]))
      diffs.push({
        kind: 'geometry',
        where: frame.id,
        detail: `chart bounds ${JSON.stringify(got)} (expected ${JSON.stringify(want.bounds)})`,
      });
    const part = frame.chartPart;
    if (!part || b.pkg.contentType(part) !== CHART_CT) {
      diffs.push({ kind: 'part', where: frame.id, detail: 'chart frame has no chart part' });
      return;
    }
    parts.add(part.toLowerCase());
    parts.add(relsPartFor(part).toLowerCase());
    if (a.pkg.hasPart(part)) {
      diffs.push({ kind: 'part', where: part, detail: 'chart reuses an existing part' });
      return;
    }
    let data;
    try {
      data = readChartData(b.pkg.getXml(part));
    } catch {
      data = null;
    }
    if (!data) {
      diffs.push({ kind: 'part', where: part, detail: 'chart part is not a readable chart' });
      return;
    }
    const check = (label: string, x: unknown, y: unknown): void => {
      if (!same(x, y))
        diffs.push({
          kind: 'part',
          where: part,
          detail: `${label} ${JSON.stringify(x)} (expected ${JSON.stringify(y)})`,
        });
    };
    check('chart type', data.chartType, want.chartType);
    if (want.chartType === 'bar' || want.chartType === 'column')
      check('grouping', data.grouping, want.grouping ?? 'clustered');
    check('title', data.title, want.title ? want.title : null);
    check('categories', data.categories, want.categories);
    check(
      'series',
      data.series.map((s) => s.name),
      want.series.map((s) => s.name),
    );
    want.series.forEach((s, j) => {
      const values = data.series[j]?.values ?? [];
      // exact: every value must be the very same number
      if (values.length !== s.values.length || s.values.some((n, k) => values[k] !== n))
        diffs.push({
          kind: 'part',
          where: part,
          detail: `series ${JSON.stringify(s.name)} values ${JSON.stringify(values)} (expected ${JSON.stringify(s.values)})`,
        });
    });
    check('number format', data.numberFormat, want.numberFormat ?? 'General');
    const book = workbookOf(b.pkg, part, data.externalData);
    if (!book) {
      diffs.push({ kind: 'part', where: part, detail: 'embedded workbook missing or unreadable' });
      return;
    }
    parts.add(book.part.toLowerCase());
    const cells = book.cells;
    const bad: string[] = [];
    want.categories.forEach((c, k) => {
      if (cells.get(`A${k + 2}`) !== c) bad.push(`A${k + 2}`);
    });
    want.series.forEach((s, j) => {
      const col = columnLetters(j + 1);
      if (cells.get(`${col}1`) !== s.name) bad.push(`${col}1`);
      s.values.forEach((n, k) => {
        if (cells.get(`${col}${k + 2}`) !== n) bad.push(`${col}${k + 2}`);
      });
    });
    if (bad.length)
      diffs.push({
        kind: 'part',
        where: book.part,
        detail: `workbook cells differ from the chart data: ${bad.slice(0, 5).join(', ')}`,
      });
  });
  return parts;
}

function workbookOf(
  pkg: PptxPackage,
  chartPart: string,
  relId: string | null,
): { part: string; cells: Map<string, string | number> } | null {
  const rel = pkg.relationships(chartPart).find((r) => r.id === relId && r.type === PACKAGE_REL);
  const target = rel ? pkg.resolve(chartPart, rel) : null;
  if (target === null || !pkg.hasPart(target)) return null;
  const cells = readWorkbookCells(pkg.getBytes(target));
  return cells ? { part: target, cells } : null;
}
