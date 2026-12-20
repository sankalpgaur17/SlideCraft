import { analyseEmptyPlaceholders } from '../fixers/empty-placeholders.js';
import { beginEdit, PptxError, verifyEdit } from '@slidecraft/pptx-core';
import type {
  Bounds,
  ChartExpect,
  ChartSpec,
  ChartType,
  Deck,
  EditExpectations,
  Operation,
  Shape,
} from '@slidecraft/pptx-core';
import type { JsonSchema } from '../ai/provider.js';
import {
  animatedShapeIds,
  clip,
  EMU_PER_INCH,
  flatShapes,
  partSet,
  relsPartOf,
} from '../fixers/common.js';
import type { FixItem, FixResult, UnsureFixItem } from '../fixers/common.js';
import {
  checkTimeout,
  invalidOption,
  openDeck,
  paragraphText,
  slideFilter,
  SYSTEM_DATA_RULE,
  titleOf,
} from './common.js';
import { summaryOf } from './common.js';
import type { AiCommonOptions, AiToolInput } from './common.js';
import { askItems, newRunInfo, ProviderFailed } from './run.js';
import type { AiRunInfo, AskItem } from './run.js';
import type { Rejection } from './validate.js';

export interface DataToChartOptions extends AiCommonOptions {
  /**
   * Put the chart where the table is and remove the table (only when the user ticked it);
   * default false: the chart goes beside or below the table and the table stays.
   */
  replaceTable?: boolean;
}

/** A parsed table cell value: the number exactly as shown, and how it is shown. */
export interface ParsedNumber {
  value: number;
  /** Currency or other text before the number (`$`, `₹`, `Rs.`), as written. */
  prefix: string;
  /** Text after the number (`%`, `M`, `cr`), as written. */
  suffix: string;
  decimals: number;
  /** Digit grouping used: `western` 1,234,567; `indian` 12,34,567 (lakh/crore). */
  grouping: 'western' | 'indian' | null;
  /** Negative written in parentheses: (1,234). */
  parens: boolean;
}

const CURRENCY = /^(?:[$€£¥₹]|US\$|Rs\.?|INR|USD|EUR|GBP)\s?/i;
const SCALE = /^\s?(?:%|k|K|m|M|mn|bn|B|cr|Cr|crore|crores|lakh|lakhs|lac|L)$/;
/** Hyphen-minus, minus sign (U+2212) or en dash (U+2013) used as a minus. */
const MINUS = /^[-\u2212\u2013]/;

/**
 * Reads a number the way it is shown in a table cell: currency before it, `%` or a scale word
 * after it, thousands separators in western (1,234,567) or Indian (12,34,567) grouping, and
 * negatives with a minus sign or in parentheses. Returns null for anything else (words, dates,
 * ranges, several numbers, empty cells).
 */
export function parseCellNumber(raw: string): ParsedNumber | null {
  let t = raw.replace(/\u00a0/g, ' ').trim();
  if (t === '') return null;
  let parens = false;
  let negative = false;
  if (/^\(.*\)$/.test(t)) {
    parens = true;
    negative = true;
    t = t.slice(1, -1).trim();
  }
  if (MINUS.test(t)) {
    negative = !negative;
    t = t.slice(1).trim();
  } else if (t.startsWith('+')) t = t.slice(1).trim();
  const cur = CURRENCY.exec(t);
  const prefix = cur ? cur[0].trim() : '';
  if (cur) t = t.slice(cur[0].length);
  if (!parens && !negative && MINUS.test(t)) {
    // $-5
    negative = true;
    t = t.slice(1);
  }
  if (t.length > 64) return null;
  const m = /^(\d[\d,]*)(?:\.(\d+))?(.*)$/.exec(t) ?? /^()\.(\d+)(.*)$/.exec(t);
  if (!m) return null;
  const whole = m[1]!;
  const frac = m[2] ?? '';
  const rest = m[3]!;
  if (rest !== '' && !SCALE.test(rest)) return null;
  let grouping: ParsedNumber['grouping'] = null;
  if (whole.includes(',')) {
    if (/^\d{1,3}(?:,\d{3})+$/.test(whole)) grouping = 'western';
    else if (/^\d{1,2}(?:,\d{2})+,\d{3}$/.test(whole)) grouping = 'indian';
    else return null;
  }
  const digits = `${whole.replace(/,/g, '') || '0'}${frac ? `.${frac}` : ''}`;
  const value = Number(digits);
  if (!Number.isFinite(value)) return null;
  return {
    value: negative && value !== 0 ? -value : value,
    prefix,
    suffix: rest.trim(),
    decimals: frac.length,
    grouping,
    parens,
  };
}

const unitOf = (n: ParsedNumber): string => `${n.prefix.toLowerCase()}|${n.suffix.toLowerCase()}`;

const quote = (s: string): string => (s === '' ? '' : `"${s.replace(/"/g, '')}"`);

/**
 * Excel number format that shows the values the way the table did: same currency and suffix,
 * the most decimals used, thousands separators when the table used them, negatives in
 * parentheses when it did. Indian grouping becomes plain thousands grouping (Excel has no
 * format code for it).
 */
export function formatOf(values: readonly ParsedNumber[]): string {
  if (values.length === 0) return 'General';
  const first = values[0]!;
  const decimals = Math.min(10, Math.max(...values.map((v) => v.decimals)));
  const grouped = values.some((v) => v.grouping !== null);
  const parens = values.some((v) => v.parens);
  const body = `${grouped ? '#,##0' : '0'}${decimals ? `.${'0'.repeat(decimals)}` : ''}`;
  const pos = `${quote(first.prefix)}${body}${quote(first.suffix)}`;
  if (pos === '0' && !parens) return 'General';
  return parens ? `${pos};(${pos})` : pos;
}

/** Why a table is not turned into a chart (reason codes of `kept` items). */
export type TableKeptReason =
  | 'mergedCells'
  | 'tooSmall'
  | 'emptyCells'
  | 'notNumeric'
  | 'tooFewNumbers'
  | 'mixedUnits'
  | 'tooLarge'
  | 'notSuitable'
  | 'noSpace';

/** A table whose body is numbers, ready to send to the AI and to chart. */
export interface TableData {
  id: string;
  slide: number;
  /** Header row labels (column 0 included). */
  header: string[];
  /** First-column labels of the body rows. */
  rowLabels: string[];
  /** Body numbers, one array per body row. */
  values: number[][];
  numberFormat: string;
  unit: { prefix: string; suffix: string };
}

/** Limits of what is charted (beyond them a table is listed as too large). */
export const CHART_LIMITS = { maxSeries: 12, maxCategories: 60, maxValues: 400 } as const;

const cellText = (paragraphs: Shape['paragraphs']): string =>
  paragraphs.map(paragraphText).join(' ').replace(/\s+/g, ' ').trim();

/** Reads a table: a header row, a label column and a body of numbers in one unit, or why not. */
export function readTable(s: Shape): TableData | { reason: TableKeptReason; detail: string } {
  const t = s.table!;
  if (t.cells.some((c) => c.gridSpan > 1 || c.rowSpan > 1 || c.hMerge || c.vMerge))
    return { reason: 'mergedCells', detail: 'The table has merged cells' };
  if (t.rows < 2 || t.cols < 2)
    return {
      reason: 'tooSmall',
      detail: 'A chart needs a header row, a label column and numbers',
    };
  const grid: string[][] = Array.from({ length: t.rows }, () => Array<string>(t.cols).fill(''));
  for (const c of t.cells)
    if (
      Number.isInteger(c.row) &&
      Number.isInteger(c.col) &&
      c.row >= 0 &&
      c.col >= 0 &&
      c.row < t.rows &&
      c.col < t.cols
    )
      grid[c.row]!.splice(c.col, 1, cellText(c.paragraphs));
  const parsed: ParsedNumber[] = [];
  const values: number[][] = [];
  for (let r = 1; r < t.rows; r++) {
    const row: number[] = [];
    for (let c = 1; c < t.cols; c++) {
      const text = grid[r]![c]!;
      if (text === '') return { reason: 'emptyCells', detail: 'Some cells of the table are empty' };
      const n = parseCellNumber(text);
      if (!n)
        return {
          reason: 'notNumeric',
          detail: `Not every value is a number (for example "${clip(text, 30)}")`,
        };
      parsed.push(n);
      row.push(n.value);
    }
    values.push(row);
  }
  if (parsed.length < 2)
    return { reason: 'tooFewNumbers', detail: 'The table has only one number' };
  if (new Set(parsed.map(unitOf)).size > 1)
    return {
      reason: 'mixedUnits',
      detail: 'The values mix units (currency, percent or scale), so one axis cannot show them',
    };
  if (parsed.length > CHART_LIMITS.maxValues)
    return {
      reason: 'tooLarge',
      detail: `The table has more than ${CHART_LIMITS.maxValues} values`,
    };
  return {
    id: s.id,
    slide: s.slideIndex,
    header: grid[0]!,
    rowLabels: grid.slice(1).map((row) => row[0]!),
    values,
    numberFormat: formatOf(parsed),
    unit: { prefix: parsed[0]!.prefix, suffix: parsed[0]!.suffix },
  };
}

/** The AI's judgement on one table. */
export interface ChartAnswer {
  id: string;
  suitable: boolean;
  chartType: ChartType;
  grouping: 'clustered' | 'stacked';
  /** Short chart title ('' for none). */
  title: string;
  /** Where the categories (x axis or pie slices) are: the first column or the header row. */
  categoriesIn: 'firstColumn' | 'headerRow';
  reason: string;
}

export const CHART_ANSWER_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    suitable: { type: 'boolean' },
    chartType: { type: 'string', enum: ['bar', 'column', 'line', 'pie'] },
    grouping: { type: 'string', enum: ['clustered', 'stacked'] },
    title: { type: 'string', maxLength: 80 },
    categoriesIn: { type: 'string', enum: ['firstColumn', 'headerRow'] },
    reason: { type: 'string', maxLength: 200 },
  },
  required: ['id', 'suitable', 'chartType', 'grouping', 'title', 'categoriesIn', 'reason'],
  additionalProperties: false,
};

/** Tables per request. */
export const CHART_BATCH_ITEMS = 4;

export const DATA_TO_CHART_SYSTEM = [
  'You decide whether a table from a presentation slide reads better as a chart, and which chart.',
  SYSTEM_DATA_RULE,
  'Each item has the table: header (column labels), rowLabels (first column) and values (rows of numbers), plus the slide title.',
  'Set suitable to false when a chart would not help (a lookup list, unrelated numbers, IDs, phone numbers, years as values) and say why in reason.',
  'chartType: column for comparing categories, bar for long labels or many categories, line for a trend over time (years, months, quarters), pie only for parts of one whole (one series, no negative values, 6 slices or fewer).',
  'grouping: stacked only when the series add up to a meaningful total, else clustered.',
  'categoriesIn: firstColumn when each row is one category (x axis) and each column a series; headerRow when each column is one category and each row a series. Time periods are categories.',
  'title: a short title of at most 8 words that names what is shown, without any number that is not in the table or slide title; empty when the slide title already says it.',
  'Never change, round or invent numbers: you only choose the chart; the numbers are taken from the table.',
  'Answer with {"items": [...]}, one entry per item id.',
].join('\n');

/** One chart the tool made (or would make), for the review screen. */
export interface ChartPlan {
  tableId: string;
  slide: number;
  spec: ChartSpec;
  bounds: Bounds;
  /** The table was removed and the chart took its place. */
  replacedTable: boolean;
  /** Why the AI chose this chart. */
  reason: string;
}

export interface DataToChartResult extends FixResult {
  charts: ChartPlan[];
  ai: AiRunInfo;
  /** One or two plain sentences for the result screen. */
  summary: string;
}

const CHART_WORDS = {
  done: (n: number) =>
    `Added ${n} ${n === 1 ? 'chart' : 'charts'}, built from the numbers on the slides.`,
  none: 'No chart was added.',
};

const MARGIN = Math.round(0.3 * EMU_PER_INCH);
const GAP = Math.round(0.2 * EMU_PER_INCH);
const MIN_W = Math.round(2.5 * EMU_PER_INCH);
const MIN_H = Math.round(1.6 * EMU_PER_INCH);

const overlaps = (a: Bounds, b: Bounds): boolean =>
  a.x < b.x + b.cx && b.x < a.x + a.cx && a.y < b.y + b.cy && b.y < a.y + a.cy;

/**
 * Where a chart for the table goes: to the right of it, else below it, in free slide space
 * that no other shape covers (footers excepted); null when there is none.
 */
export function placeBeside(deck: Deck, table: Shape, taken: readonly Bounds[]): Bounds | null {
  const tb = deck.resolveShape(table.id).bounds.value;
  if (!tb) return null;
  const size = deck.slideSize;
  // empty placeholders only show "Click to add text" while editing: free space in the show
  const invisible = new Set(
    analyseEmptyPlaceholders(deck)
      .filter((e) => e.slide === table.slideIndex && e.status === 'remove')
      .map((e) => e.shapeId),
  );
  const others = [
    ...taken,
    ...deck.slides[table.slideIndex - 1]!.shapes.filter(
      (s) =>
        s.id !== table.id &&
        !invisible.has(s.id) &&
        !(s.placeholder && ['dt', 'ftr', 'sldNum'].includes(s.placeholder.type)),
    )
      .map((s) => deck.resolveShape(s.id).bounds.value)
      .filter((b): b is Bounds => !!b),
  ];
  const free = (b: Bounds): boolean => !others.some((o) => overlaps(o, b));
  const rightX = tb.x + tb.cx + GAP;
  const rightW = size.cx - MARGIN - rightX;
  if (rightW >= MIN_W) {
    const cy = Math.min(Math.max(tb.cy, Math.round(MIN_H * 1.5)), size.cy - MARGIN - tb.y);
    const b = { x: rightX, y: tb.y, cx: rightW, cy };
    if (cy >= MIN_H && free(b)) return b;
  }
  const belowY = tb.y + tb.cy + GAP;
  const belowH = size.cy - MARGIN - belowY;
  if (belowH >= MIN_H) {
    const cx = Math.max(tb.cx, Math.min(MIN_W * 2, size.cx - 2 * MARGIN));
    const x = Math.max(MARGIN, Math.min(tb.x, size.cx - MARGIN - cx));
    const b = { x, y: belowY, cx, cy: belowH };
    if (free(b)) return b;
  }
  return null;
}

/** The chart data built from the table's own numbers (never from AI text). */
export function chartSpecOf(t: TableData, a: ChartAnswer): ChartSpec {
  const byColumn = a.categoriesIn === 'firstColumn';
  const categories = byColumn ? t.rowLabels : t.header.slice(1);
  const series = byColumn
    ? t.header.slice(1).map((name, c) => ({ name, values: t.values.map((row) => row[c]!) }))
    : t.rowLabels.map((name, r) => ({ name, values: [...t.values[r]!] }));
  const label = { bar: 'Bar', column: 'Column', line: 'Line', pie: 'Pie' }[a.chartType];
  const title = a.title.trim();
  return {
    chartType: a.chartType,
    ...(a.chartType === 'bar' || a.chartType === 'column' ? { grouping: a.grouping } : {}),
    title: title === '' ? null : title,
    categories,
    series,
    numberFormat: t.numberFormat,
    altText: `${label} chart${title ? `: ${title}` : ''}, from the table data`,
  };
}

/** Rules every AI answer must pass (the chart must be drawable from the table as it is). */
export function checkAnswer(t: TableData, a: ChartAnswer, context: string): Rejection | null {
  if (!a.suitable) return null;
  const spec = chartSpecOf(t, a);
  if (a.chartType === 'pie') {
    const values = spec.series[0]?.values ?? [];
    if (spec.series.length !== 1)
      return {
        reason: 'notAllowed',
        detail: 'A pie chart needs exactly one series; choose another chart type or orientation',
      };
    if (values.some((v) => v < 0) || values.every((v) => v === 0))
      return {
        reason: 'notAllowed',
        detail: 'A pie chart cannot show negative or all-zero values',
      };
  }
  if (spec.series.length > CHART_LIMITS.maxSeries)
    return {
      reason: 'notAllowed',
      detail: `That orientation gives ${spec.series.length} series (at most ${CHART_LIMITS.maxSeries}); use the other one`,
    };
  if (/[\r\n]/.test(a.title)) return { reason: 'notAllowed', detail: 'The title must be one line' };
  if (/[*_#`]|^\s*["'“]/.test(a.title))
    return {
      reason: 'notAllowed',
      detail: 'The title must be plain text without quotes or markup',
    };
  const known = new Set(context.match(/\d+(?:[.,]\d+)*/g) ?? []);
  const invented = (a.title.match(/\d+(?:[.,]\d+)*/g) ?? []).filter((n) => !known.has(n));
  if (invented.length)
    return {
      reason: 'numbersChanged',
      detail: `The title has numbers that are not in the table (${invented.join(', ')})`,
    };
  return null;
}

/**
 * Data to chart: finds tables whose body is numbers, asks the AI whether a chart helps and
 * which one (it sees only the table as JSON), then adds a native, editable chart built from the
 * table's own cells (numbers never come from AI text), beside or below the table, or in its
 * place when `replaceTable` is set. Every change is verified against the input; tables that are
 * not data-like are listed as kept with the reason; a provider failure leaves the deck unchanged.
 */
export async function dataToChart(
  input: AiToolInput<DataToChartOptions>,
): Promise<DataToChartResult> {
  const options = input.options ?? {};
  if (options.replaceTable !== undefined && typeof options.replaceTable !== 'boolean')
    throw invalidOption('replaceTable', options.replaceTable, 'replaceTable must be true or false');
  const timeoutMs = checkTimeout(options.aiTimeoutMs);
  const deck = openDeck(input.deck);
  const inSlides = slideFilter(deck, options.slides);
  const replace = options.replaceTable === true;
  const info = newRunInfo();
  const kept: FixItem[] = [];
  const unsure: UnsureFixItem[] = [];
  const notes: string[] = [];
  const tables: Array<{ shape: Shape; data: TableData }> = [];
  const label = (s: Shape): string =>
    s.table ? cellText(s.table.cells[0]?.paragraphs ?? []) || s.name : s.name;

  for (const slide of deck.slides) {
    if (!inSlides(slide.index)) continue;
    for (const s of flatShapes(slide.shapes)) {
      if (s.kind !== 'table' || !s.table) continue;
      const r = readTable(s);
      if ('reason' in r) kept.push({ id: s.id, slide: s.slideIndex, text: clip(label(s)), ...r });
      else tables.push({ shape: s, data: r });
    }
  }

  const context = new Map<string, string>();
  const items: AskItem[] = tables.map(({ data }) => {
    const slideTitle = titleOf(deck, data.slide);
    context.set(
      data.id,
      [slideTitle, ...data.header, ...data.rowLabels, ...data.values.flat().map(String)].join(' '),
    );
    return {
      id: data.id,
      slide: data.slide,
      payload: {
        id: data.id,
        slideTitle,
        header: data.header,
        rowLabels: data.rowLabels,
        values: data.values,
        unit: data.unit,
      },
    };
  });
  const byId = new Map(tables.map((t) => [t.data.id, t]));
  const answers = new Map<string, ChartAnswer>();
  if (items.length) {
    let res: { answers: Map<string, ChartAnswer>; rejected: Map<string, Rejection> };
    let failed = false;
    try {
      res = await askItems<ChartAnswer>(
        input.provider,
        items,
        {
          task: 'dataToChart',
          tier: 'strong',
          system: DATA_TO_CHART_SYSTEM,
          itemSchema: CHART_ANSWER_SCHEMA,
          maxItems: CHART_BATCH_ITEMS,
          maxChars: 12000,
          outputTokens: (list) => 200 + 150 * list.length,
          check: (item, a) => checkAnswer(byId.get(item.id)!.data, a, context.get(item.id)!),
          timeoutMs,
          ...(options.onProgress ? { onProgress: options.onProgress } : {}),
        },
        info,
      );
    } catch (e) {
      if (!(e instanceof ProviderFailed)) throw e;
      // keep the tables already answered; the rest is listed as not reached
      res = e.partial as typeof res;
      failed = true;
    }
    for (const { shape, data } of tables) {
      const a = res.answers.get(data.id);
      if (a) {
        answers.set(data.id, a);
        continue;
      }
      const r =
        res.rejected.get(data.id) ??
        (failed
          ? { reason: 'aiUnavailable', detail: 'the AI could not be reached' }
          : { reason: 'missing', detail: 'The AI gave no answer for this table' });
      if (failed && r.reason === 'aiUnavailable') info.unanswered++;
      unsure.push({
        id: data.id,
        slide: data.slide,
        text: clip(label(shape)),
        reason: r.reason,
        detail: `Left unchanged: ${r.detail}`,
      });
    }
    if (failed && res.answers.size > 0) info.failed = false;
  }

  // plan the charts
  const plans: Array<ChartPlan & { label: string }> = [];
  const placed = new Map<number, Bounds[]>();
  for (const { shape, data } of tables) {
    const a = answers.get(data.id);
    if (!a) continue;
    if (!a.suitable) {
      kept.push({
        id: data.id,
        slide: data.slide,
        text: clip(label(shape)),
        reason: 'notSuitable',
        detail: `The AI judged that a chart would not help: ${clip(a.reason, 160)}`,
      });
      continue;
    }
    const spec = chartSpecOf(data, a);
    if (spec.categories.length > CHART_LIMITS.maxCategories) {
      kept.push({
        id: data.id,
        slide: data.slide,
        text: clip(label(shape)),
        reason: 'tooLarge',
        detail: `The chart would have ${spec.categories.length} categories (at most ${CHART_LIMITS.maxCategories})`,
      });
      continue;
    }
    const animated = animatedShapeIds(deck, deck.slides[data.slide - 1]!.partName).has(shape.nvId);
    const tableBounds = deck.resolveShape(shape.id).bounds.value;
    const replaceThis = replace && !animated && !!tableBounds && shape.parentId === null;
    const taken = placed.get(data.slide) ?? [];
    const bounds = replaceThis ? tableBounds : placeBeside(deck, shape, taken);
    if (!bounds) {
      kept.push({
        id: data.id,
        slide: data.slide,
        text: clip(label(shape)),
        reason: 'noSpace',
        detail: replace
          ? 'The table is animated or inside a group, and there is no free space beside or below it'
          : 'No free space beside or below the table; tick "Replace the table" to put the chart in its place',
      });
      continue;
    }
    taken.push(bounds);
    placed.set(data.slide, taken);
    if (replace && !replaceThis)
      notes.push(
        `Slide ${data.slide}: the table was kept (it is animated or inside a group); the chart was added beside it`,
      );
    plans.push({
      tableId: data.id,
      slide: data.slide,
      spec,
      bounds,
      replacedTable: replaceThis,
      reason: a.reason,
      label: label(shape),
    });
  }

  // apply each chart on its own, so one refusal does not stop the others
  const edit = beginEdit(deck);
  const done: typeof plans = [];
  for (const plan of plans) {
    const ops: Operation[] = [
      { op: 'createChart', slide: plan.slide, bounds: plan.bounds, ...plan.spec },
    ];
    if (plan.replacedTable) ops.push({ op: 'deleteShape', id: plan.tableId });
    try {
      edit.apply(ops);
      done.push(plan);
    } catch (e) {
      if (!(e instanceof PptxError)) throw e;
      unsure.push({
        id: plan.tableId,
        slide: plan.slide,
        text: clip(plan.label),
        reason: 'applyFailed',
        detail: `Left unchanged: the chart could not be added (${e.message})`,
      });
    }
  }

  const expectations = expectationsFor(deck, done);
  const ai = info;
  const fixedOf = (plan: (typeof plans)[number]): FixItem => {
    const n = plan.spec.series.length;
    const c = plan.spec.categories.length;
    const where = plan.replacedTable ? 'in place of the table' : 'next to the table';
    return {
      id: plan.tableId,
      slide: plan.slide,
      text: clip(plan.spec.title ?? plan.label),
      reason: 'dataToChart',
      detail: `${plan.spec.chartType[0]!.toUpperCase()}${plan.spec.chartType.slice(1)} chart added ${where} (${n} series, ${c} categories), numbers taken from the table`,
    };
  };
  if (done.length === 0)
    return {
      bytes: input.deck.slice(),
      changes: [],
      verify: verifyEdit(input.deck, input.deck, { allowedParts: () => false }),
      expectations,
      report: { fixed: [], kept, unsure, notes: [...ai.notes, ...notes] },
      charts: [],
      ai,
      summary:
        tables.length === 0 && !ai.failed
          ? 'No table of numbers was found to chart.'
          : summaryOf(CHART_WORDS, 0, unsure.length, ai),
    };
  const bytes = edit.write();
  const verify = verifyEdit(input.deck, bytes, expectations);
  if (!verify.ok) {
    const first = verify.differences[0]!;
    for (const plan of done)
      unsure.push({
        id: plan.tableId,
        slide: plan.slide,
        text: clip(plan.label),
        reason: 'verifyFailed',
        detail: `Left unchanged: the check after the change failed (${first.where}: ${first.detail})`,
      });
    return {
      bytes: input.deck.slice(),
      changes: [],
      verify,
      expectations,
      report: { fixed: [], kept, unsure, notes: [...ai.notes, ...notes] },
      charts: [],
      ai,
      summary:
        tables.length === 0 && !ai.failed
          ? 'No table of numbers was found to chart.'
          : summaryOf(CHART_WORDS, 0, unsure.length, ai),
    };
  }
  return {
    bytes,
    changes: [...edit.changes()],
    verify,
    expectations,
    report: { fixed: done.map(fixedOf), kept, unsure, notes: [...ai.notes, ...notes] },
    charts: done.map((p) => ({
      tableId: p.tableId,
      slide: p.slide,
      spec: p.spec,
      bounds: p.bounds,
      replacedTable: p.replacedTable,
      reason: p.reason,
    })),
    ai,
    summary: summaryOf(CHART_WORDS, done.length, unsure.length, ai),
  };
}

/** What the verifier allows: the charts as planned and, when replacing, the tables gone. */
function expectationsFor(deck: Deck, plans: readonly ChartPlan[]): EditExpectations {
  const charts = new Map<number, ChartExpect[]>();
  for (const p of plans)
    charts.set(p.slide, [...(charts.get(p.slide) ?? []), { ...p.spec, bounds: p.bounds }]);
  const slides = [...charts.keys()].map((n) => deck.slides[n - 1]!.partName);
  const deleted = new Set(plans.filter((p) => p.replacedTable).map((p) => p.tableId));
  return {
    allowedParts: partSet([...slides, ...slides.map(relsPartOf)]),
    expectedCharts: charts,
    ...(deleted.size ? { deletedShapes: deleted } : {}),
  };
}
