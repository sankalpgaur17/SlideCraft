import { ErrorCode } from '../errors.js';
import {
  addPart,
  addRelationship,
  dropPart,
  removeRelationship,
  setPartBytes,
} from '../internal.js';
import { esc } from '../create/picture-deck.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { relativeTarget } from '../structure/media.js';
import { zipFiles } from '../structure/zip.js';
import { parseXml } from '../xml/parse.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import { inflateEntry, readZip } from '../zip/read.js';
import { fail, qname, Rec, xmlOf } from './kit.js';
import type { Applied, UndoStep } from './kit.js';
import type { ChartSpec, ChartType, Operation } from './types.js';

type CreateChart = Extract<Operation, { op: 'createChart' }>;

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const C_NS = NS.CHART;
const A_NS = NS.A;
const R_NS = NS.R;
const R_BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const CHART_REL = `${R_BASE}/chart`;
export const PACKAGE_REL = `${R_BASE}/package`;
export const CHART_CT = 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml';
export const XLSX_CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SML = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const SML_CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const PKG_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** Fallback series colours, used only when the slide's theme has no accent colours. */
const FALLBACK = ['4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];

/** Excel column letters for a 0-based column index (0 → A, 26 → AA). */
export function columnLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** A number as written in chart and sheet XML: the shortest exact form JavaScript gives. */
const num = (n: number): string => (Object.is(n, -0) ? '0' : String(n));

/** Whether data labels are shown: always on pies, on other charts when there are few points. */
export function showsLabels(spec: Pick<ChartSpec, 'chartType' | 'categories' | 'series'>): boolean {
  return spec.chartType === 'pie' || spec.categories.length * spec.series.length <= 12;
}

/** The legend is shown for pies and for more than one series. */
export function showsLegend(spec: Pick<ChartSpec, 'chartType' | 'series'>): boolean {
  return spec.chartType === 'pie' || spec.series.length > 1;
}

/** Fill colour XML for series (or pie slice) `i`: theme accents, darker and lighter after six. */
function colour(i: number, themed: boolean): string {
  const round = Math.floor(i / 6) % 3;
  if (!themed) return `<a:srgbClr val="${FALLBACK[i % 6]}"/>`;
  const mod =
    round === 0
      ? ''
      : round === 1
        ? '<a:lumMod val="60000"/>'
        : '<a:lumMod val="60000"/><a:lumOff val="40000"/>';
  return mod
    ? `<a:schemeClr val="accent${(i % 6) + 1}">${mod}</a:schemeClr>`
    : `<a:schemeClr val="accent${(i % 6) + 1}"/>`;
}

const TEXT_FILL =
  '<a:solidFill><a:schemeClr val="tx1"><a:lumMod val="65000"/><a:lumOff val="35000"/></a:schemeClr></a:solidFill>';
const FONTS = '<a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/>';
/** Text properties at `sz` hundredths of a point, theme body font. */
const txPr = (sz: number, bold = false): string =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${bold ? 1 : 0}">${TEXT_FILL}${FONTS}</a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;

const strCache = (ref: string, items: readonly string[]): string =>
  `<c:strRef><c:f>${ref}</c:f><c:strCache><c:ptCount val="${items.length}"/>${items
    .map((t, i) => `<c:pt idx="${i}"><c:v>${esc(t)}</c:v></c:pt>`)
    .join('')}</c:strCache></c:strRef>`;

const numCache = (ref: string, values: readonly number[], format: string): string =>
  `<c:numRef><c:f>${ref}</c:f><c:numCache><c:formatCode>${esc(format)}</c:formatCode><c:ptCount val="${values.length}"/>${values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${num(v)}</c:v></c:pt>`)
    .join('')}</c:numCache></c:numRef>`;

function dLbls(spec: ChartSpec, format: string): string {
  if (!showsLabels(spec)) return '';
  const pos =
    spec.chartType === 'pie'
      ? 'bestFit'
      : spec.chartType === 'line'
        ? 't'
        : spec.grouping === 'stacked'
          ? 'ctr'
          : 'outEnd';
  return (
    `<c:dLbls><c:numFmt formatCode="${esc(format)}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(1200)}` +
    `<c:dLblPos val="${pos}"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>` +
    (spec.chartType === 'pie' ? '<c:showLeaderLines val="1"/>' : '') +
    '</c:dLbls>'
  );
}

/** The chart part's XML. Sheet layout: A2.. categories, row 1 series names, B2.. values. */
export function chartXml(spec: ChartSpec, themed: boolean, relId: string): string {
  const format = spec.numberFormat ?? 'General';
  const n = spec.categories.length;
  const last = n + 1;
  const cats = `Sheet1!$A$2:$A$${last}`;
  const series = spec.series
    .map((s, i) => {
      const col = columnLetters(i + 1);
      const head = `<c:idx val="${i}"/><c:order val="${i}"/><c:tx>${strCache(`Sheet1!$${col}$1`, [s.name])}</c:tx>`;
      const data = `<c:cat>${strCache(cats, spec.categories)}</c:cat><c:val>${numCache(`Sheet1!$${col}$2:$${col}$${last}`, s.values, format)}</c:val>`;
      if (spec.chartType === 'pie') {
        const pts = spec.categories
          .map(
            (_, j) =>
              `<c:dPt><c:idx val="${j}"/><c:bubble3D val="0"/><c:spPr><a:solidFill>${colour(j, themed)}</a:solidFill><a:ln w="19050"><a:solidFill><a:schemeClr val="bg1"/></a:solidFill></a:ln></c:spPr></c:dPt>`,
          )
          .join('');
        return `<c:ser>${head}${pts}${data}</c:ser>`;
      }
      if (spec.chartType === 'line')
        return (
          `<c:ser>${head}<c:spPr><a:ln w="28575" cap="rnd"><a:solidFill>${colour(i, themed)}</a:solidFill><a:round/></a:ln></c:spPr>` +
          `<c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr><a:solidFill>${colour(i, themed)}</a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:marker>` +
          `${data}<c:smooth val="0"/></c:ser>`
        );
      return `<c:ser>${head}<c:spPr><a:solidFill>${colour(i, themed)}</a:solidFill></c:spPr><c:invertIfNegative val="0"/>${data}</c:ser>`;
    })
    .join('');
  const axes = '<c:axId val="500000001"/><c:axId val="500000002"/>';
  let plot: string;
  if (spec.chartType === 'pie')
    plot = `<c:pieChart><c:varyColors val="1"/>${series}${dLbls(spec, format)}<c:firstSliceAng val="0"/></c:pieChart>`;
  else if (spec.chartType === 'line')
    plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}${dLbls(spec, format)}<c:marker val="1"/>${axes}</c:lineChart>`;
  else {
    const stacked = spec.grouping === 'stacked';
    plot =
      `<c:barChart><c:barDir val="${spec.chartType === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${stacked ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>` +
      `${series}${dLbls(spec, format)}<c:gapWidth val="${stacked ? 100 : 150}"/>${stacked ? '<c:overlap val="100"/>' : '<c:overlap val="-20"/>'}${axes}</c:barChart>`;
  }
  if (spec.chartType !== 'pie') {
    const horizontal = spec.chartType === 'bar';
    const axLine =
      '<c:spPr><a:noFill/><a:ln w="9525"><a:solidFill><a:schemeClr val="tx1"><a:lumMod val="25000"/><a:lumOff val="75000"/></a:schemeClr></a:solidFill></a:ln></c:spPr>';
    const grid =
      '<c:majorGridlines><c:spPr><a:ln w="9525"><a:solidFill><a:schemeClr val="tx1"><a:lumMod val="15000"/><a:lumOff val="85000"/></a:schemeClr></a:solidFill></a:ln></c:spPr></c:majorGridlines>';
    plot +=
      `<c:catAx><c:axId val="500000001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'l' : 'b'}"/>` +
      `<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${axLine}${txPr(1200)}` +
      '<c:crossAx val="500000002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>' +
      `<c:valAx><c:axId val="500000002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horizontal ? 'b' : 'l'}"/>${grid}` +
      `<c:numFmt formatCode="${esc(format)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(1200)}` +
      `<c:crossAx val="500000001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  }
  const title =
    spec.title != null && spec.title !== ''
      ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1600" b="0">${TEXT_FILL}${FONTS}</a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="1600" b="0"/><a:t>${esc(spec.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`
      : '<c:autoTitleDeleted val="1"/>';
  const legend = showsLegend(spec)
    ? `<c:legend><c:legendPos val="${spec.chartType === 'pie' ? 'r' : 'b'}"/><c:overlay val="0"/>${txPr(1200)}</c:legend>`
    : '';
  return (
    `${XML_DECL}<c:chartSpace xmlns:c="${C_NS}" xmlns:a="${A_NS}" xmlns:r="${R_NS}">` +
    '<c:date1904 val="0"/><c:lang val="en-US"/><c:roundedCorners val="0"/>' +
    `<c:chart>${title}<c:plotArea><c:layout/>${plot}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(1200)}` +
    `<c:externalData r:id="${relId}"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`
  );
}

/**
 * A minimal workbook holding the chart's data (so PowerPoint's "Edit data" opens it): one sheet,
 * categories in column A from row 2, series names in row 1 from column B, values below them
 * with the chart's number format.
 */
export function chartWorkbook(spec: ChartSpec): Uint8Array {
  const format = spec.numberFormat ?? 'General';
  const strings: string[] = [];
  const sIdx = (t: string): number => {
    const i = strings.indexOf(t);
    if (i >= 0) return i;
    strings.push(t);
    return strings.length - 1;
  };
  const styled = format !== 'General';
  const rows: string[] = [];
  const head = spec.series
    .map((s, i) => `<c r="${columnLetters(i + 1)}1" t="s"><v>${sIdx(s.name)}</v></c>`)
    .join('');
  rows.push(`<row r="1">${head}</row>`);
  spec.categories.forEach((cat, j) => {
    const r = j + 2;
    const cells = spec.series
      .map(
        (s, i) =>
          `<c r="${columnLetters(i + 1)}${r}"${styled ? ' s="1"' : ''}><v>${num(s.values[j]!)}</v></c>`,
      )
      .join('');
    rows.push(`<row r="${r}"><c r="A${r}" t="s"><v>${sIdx(cat)}</v></c>${cells}</row>`);
  });
  const lastCol = columnLetters(spec.series.length);
  const sheet =
    `${XML_DECL}<worksheet xmlns="${SML}" xmlns:r="${R_NS}"><dimension ref="A1:${lastCol}${spec.categories.length + 1}"/>` +
    `<sheetData>${rows.join('')}</sheetData></worksheet>`;
  const shared =
    `${XML_DECL}<sst xmlns="${SML}" count="${strings.length}" uniqueCount="${strings.length}">` +
    strings.map((t) => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join('') +
    '</sst>';
  const styles =
    `${XML_DECL}<styleSheet xmlns="${SML}">` +
    (styled
      ? `<numFmts count="1"><numFmt numFmtId="164" formatCode="${esc(format)}"/></numFmts>`
      : '') +
    '<fonts count="1"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${styled ? 2 : 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    (styled
      ? '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
      : '') +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
  const rel = (id: string, type: string, target: string): string =>
    `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;
  return zipFiles([
    {
      name: '[Content_Types].xml',
      bytes: enc(
        `${XML_DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
          `<Override PartName="/xl/workbook.xml" ContentType="${SML_CT}.sheet.main+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SML_CT}.worksheet+xml"/>` +
          `<Override PartName="/xl/styles.xml" ContentType="${SML_CT}.styles+xml"/>` +
          `<Override PartName="/xl/sharedStrings.xml" ContentType="${SML_CT}.sharedStrings+xml"/></Types>`,
      ),
    },
    {
      name: '_rels/.rels',
      bytes: enc(
        `${XML_DECL}<Relationships xmlns="${PKG_RELS}">${rel('rId1', `${R_BASE}/officeDocument`, 'xl/workbook.xml')}</Relationships>`,
      ),
    },
    {
      name: 'xl/workbook.xml',
      bytes: enc(
        `${XML_DECL}<workbook xmlns="${SML}" xmlns:r="${R_NS}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      bytes: enc(
        `${XML_DECL}<Relationships xmlns="${PKG_RELS}">` +
          rel('rId1', `${R_BASE}/worksheet`, 'worksheets/sheet1.xml') +
          rel('rId2', `${R_BASE}/styles`, 'styles.xml') +
          rel('rId3', `${R_BASE}/sharedStrings`, 'sharedStrings.xml') +
          '</Relationships>',
      ),
    },
    { name: 'xl/worksheets/sheet1.xml', bytes: enc(sheet) },
    { name: 'xl/styles.xml', bytes: enc(styles) },
    { name: 'xl/sharedStrings.xml', bytes: enc(shared) },
  ]);
}

/**
 * A part name `<prefix>N<ext>` that is neither a part nor the target of any relationship.
 */
export function freeName(deck: Deck, prefix: string, ext: string): string {
  const pkg = deck.pkg;
  const taken = new Set<string>();
  for (const source of ['/', ...pkg.listParts()]) {
    if (source.toLowerCase().endsWith('.rels')) continue;
    for (const r of pkg.relationships(source)) {
      const t = pkg.resolve(source, r);
      if (t !== null) taken.add(t.toLowerCase());
    }
  }
  let n = 1;
  for (;;) {
    const name = `${prefix}${n}${ext}`;
    if (!pkg.hasPart(name) && !taken.has(name.toLowerCase())) return name;
    n++;
  }
}

/** The largest `cNvPr` id in a slide's shape tree. */
/**
 * Highest shape id a shape tree has held: shapes deleted during an edit keep their ids retired,
 * so a shape added later never takes the id of one that was removed (animations, comments and
 * checks may still name it).
 */
const retired = new WeakMap<XmlElement, number>();

/** Remembers the ids of a shape tree before shapes are removed from it. */
export function retireShapeIds(v: NsView, tree: XmlElement): void {
  retired.set(tree, maxShapeId(v, tree));
}

export function maxShapeId(v: NsView, el: XmlElement): number {
  let max = retired.get(el) ?? 0;
  const walk = (e: XmlElement): void => {
    if (v.local(e) === 'cNvPr') max = Math.max(max, Number(v.attr(e, 'id')) || 0);
    for (const c of v.children(e)) walk(c);
  };
  walk(el);
  return max;
}

export const prefixed = (name: string): string =>
  name.slice(0, name.length - name.split(':').pop()!.length);

export function applyCreateChart(deck: Deck, op: CreateChart): Applied {
  const slide = deck.slides[op.slide - 1];
  if (!slide) return fail(ErrorCode.OP_INVALID, `No slide ${op.slide}`, { slide: op.slide });
  const part = slide.partName;
  const doc = xmlOf(deck, part);
  const v = nsView(doc);
  const cSld = v.child(doc.root, NS.P, 'cSld');
  const tree = cSld && v.child(cSld, NS.P, 'spTree');
  if (!tree) return fail(ErrorCode.OP_INVALID, `Slide ${op.slide} has no shape tree`, { part });
  const pkg = deck.pkg;
  const accents = deck.themeColours({ slide: op.slide });
  const themed = !!accents?.has('accent1');

  const id = maxShapeId(v, tree) + 1;
  const chartPart = freeName(deck, '/ppt/charts/chart', '.xml');
  const xlsx = freeName(deck, '/ppt/embeddings/Microsoft_Excel_Sheet', '.xlsx');
  // build the frame with the slide's own prefixes for p and a
  const p = prefixed(qname(v, tree, NS.P, 'x', 'p'));
  const a = prefixed(qname(v, tree, NS.A, 'x', 'a'));
  const relId = 'rIdChartPlaceholder';
  const name = `Chart ${id - 1}`;
  const descr = op.altText !== undefined ? ` descr="${esc(op.altText)}"` : '';
  const b = op.bounds;
  const decl = (pre: string, uri: string): string =>
    pre === '' ? `xmlns="${uri}"` : `xmlns:${pre.slice(0, -1)}="${uri}"`;
  const frameXml =
    `<w ${decl(p, NS.P)} ${decl(a, NS.A)}>` +
    `<${p}graphicFrame><${p}nvGraphicFramePr><${p}cNvPr id="${id}" name="${esc(name)}"${descr}/><${p}cNvGraphicFramePr><${a}graphicFrameLocks noGrp="1"/></${p}cNvGraphicFramePr><${p}nvPr/></${p}nvGraphicFramePr>` +
    `<${p}xfrm><${a}off x="${b.x}" y="${b.y}"/><${a}ext cx="${b.cx}" cy="${b.cy}"/></${p}xfrm>` +
    `<${a}graphic><${a}graphicData uri="${C_NS}"><c:chart xmlns:c="${C_NS}" xmlns:r="${R_NS}" r:id="${relId}"/></${a}graphicData></${a}graphic></${p}graphicFrame></w>`;
  const frame = parseXml(frameXml).root.children.find(
    (c): c is XmlElement => c.type === 'element',
  )!;

  // package work: the chart part, its workbook and the relationships between them
  const slideRel = addRelationship(pkg, part, CHART_REL, relativeTarget(part, chartPart));
  addPart(pkg, chartPart, new Uint8Array(0), CHART_CT);
  addPart(pkg, xlsx, chartWorkbook(op), XLSX_CT);
  const dataRel = addRelationship(pkg, chartPart, PACKAGE_REL, relativeTarget(chartPart, xlsx));
  setPartBytes(pkg, chartPart, new TextEncoder().encode(chartXml(op, themed, dataRel)));
  const chartEl = findDeep(frame, (e) => e.name === 'c:chart')!;
  chartEl.attrs = chartEl.attrs.map(([k, val]) => [k, k === 'r:id' ? slideRel : val]);

  const rec = new Rec();
  const ext = v.child(tree, NS.P, 'extLst');
  rec.insert(tree, frame, ext ? tree.children.indexOf(ext) : tree.children.length);
  const pkgStep: UndoStep = {
    kind: 'package',
    anchors: [frame],
    run: () => {
      removeRelationship(pkg, part, slideRel);
      dropPart(pkg, chartPart);
      dropPart(pkg, xlsx);
    },
  };
  const undo: UndoStep = { kind: 'multi', steps: [...rec.steps, pkgStep] };
  const counts = `${op.series.length} series × ${op.categories.length} categories`;
  return {
    part,
    doc,
    el: frame,
    before: frame,
    beforeXml: '',
    summary: `Slide ${op.slide}: ${op.chartType} chart added (${counts})${op.title ? `: ${op.title}` : ''}`,
    undo,
    targets: [],
    notes: [`Chart part ${chartPart} with workbook ${xlsx}`],
  };
}

function findDeep(el: XmlElement, pred: (e: XmlElement) => boolean): XmlElement | undefined {
  for (const c of el.children) {
    if (c.type !== 'element') continue;
    if (pred(c)) return c;
    const hit = findDeep(c, pred);
    if (hit) return hit;
  }
  return undefined;
}

/** What a chart part shows, as read back from its XML (first plot of the plot area). */
export interface ChartData {
  chartType: ChartType | 'other';
  grouping: 'clustered' | 'stacked' | 'percentStacked' | 'standard' | null;
  title: string | null;
  categories: string[];
  series: Array<{ name: string; values: Array<number | null> }>;
  /** Format code of the first series' values. */
  numberFormat: string | null;
  /** Relationship id of the embedded workbook (`c:externalData`), or null. */
  externalData: string | null;
}

const PLOTS: Record<string, ChartType> = { barChart: 'bar', lineChart: 'line', pieChart: 'pie' };

/** Reads a chart part's data (categories, series names and values from the caches). */
export function readChartData(doc: XmlDocument): ChartData | null {
  const v = nsView(doc);
  if (!v.is(doc.root, C_NS, 'chartSpace')) return null;
  const chart = v.child(doc.root, C_NS, 'chart');
  const plotArea = chart && v.child(chart, C_NS, 'plotArea');
  if (!plotArea) return null;
  const plot = v.children(plotArea, C_NS).find((c) => v.local(c).endsWith('Chart'));
  if (!plot) return null;
  const val = (el: XmlElement | undefined, local: string): string | undefined => {
    const c = el && v.child(el, C_NS, local);
    return c && v.attr(c, 'val');
  };
  let chartType: ChartData['chartType'] = PLOTS[v.local(plot)] ?? 'other';
  if (chartType === 'bar' && val(plot, 'barDir') === 'col') chartType = 'column';
  const grouping = (val(plot, 'grouping') ?? null) as ChartData['grouping'];
  const pts = (cache: XmlElement | undefined): Map<number, string> => {
    const out = new Map<number, string>();
    for (const pt of cache ? v.children(cache, C_NS, 'pt') : []) {
      const vEl = v.child(pt, C_NS, 'v');
      out.set(Number(v.attr(pt, 'idx')), vEl ? v.text(vEl) : '');
    }
    return out;
  };
  const cacheOf = (holder: XmlElement | undefined): XmlElement | undefined => {
    if (!holder) return undefined;
    for (const [ref, cache] of [
      ['strRef', 'strCache'],
      ['numRef', 'numCache'],
    ] as const) {
      const r = v.child(holder, C_NS, ref);
      const c = r && v.child(r, C_NS, cache);
      if (c) return c;
    }
    return v.child(holder, C_NS, 'strLit') ?? v.child(holder, C_NS, 'numLit');
  };
  const count = (cache: XmlElement | undefined): number => Number(val(cache, 'ptCount') ?? 0);
  let categories: string[] = [];
  let numberFormat: string | null = null;
  const series = v.children(plot, C_NS, 'ser').map((ser, i) => {
    const catCache = cacheOf(v.child(ser, C_NS, 'cat'));
    if (i === 0) {
      const m = pts(catCache);
      categories = Array.from({ length: count(catCache) }, (_, j) => m.get(j) ?? '');
    }
    const valCache = cacheOf(v.child(ser, C_NS, 'val'));
    if (i === 0) {
      const f = valCache && v.child(valCache, C_NS, 'formatCode');
      numberFormat = f ? v.text(f) : null;
    }
    const m = pts(valCache);
    const values = Array.from({ length: count(valCache) }, (_, j) =>
      m.has(j) && m.get(j)!.trim() !== '' && Number.isFinite(Number(m.get(j)))
        ? Number(m.get(j))
        : null,
    );
    const txCache = cacheOf(v.child(ser, C_NS, 'tx'));
    return { name: pts(txCache).get(0) ?? '', values };
  });
  const titleEl = chart && v.child(chart, C_NS, 'title');
  const rich = (() => {
    const tx = titleEl && v.child(titleEl, C_NS, 'tx');
    return tx && v.child(tx, C_NS, 'rich');
  })();
  const title = rich
    ? v
        .children(rich, A_NS, 'p')
        .map((pEl) =>
          v
            .children(pEl, A_NS, 'r')
            .map((r) => {
              const t = v.child(r, A_NS, 't');
              return t ? v.text(t) : '';
            })
            .join(''),
        )
        .join('\n')
    : null;
  const ext = v.child(doc.root, C_NS, 'externalData');
  return {
    chartType,
    grouping,
    title,
    categories,
    series,
    numberFormat,
    externalData: (ext && v.attr(ext, 'id', R_NS)) ?? null,
  };
}

/** Cell values of the first sheet of a workbook created by `chartWorkbook` (by cell reference). */
export function readWorkbookCells(bytes: Uint8Array): Map<string, string | number> | null {
  let entries;
  try {
    entries = readZip(bytes);
  } catch {
    return null;
  }
  const file = (name: string): XmlDocument | null => {
    const e = entries.find((x) => x.name === name);
    if (!e) return null;
    try {
      return parseXml(new TextDecoder().decode(inflateEntry(e)));
    } catch {
      return null;
    }
  };
  const sheet = file('xl/worksheets/sheet1.xml');
  if (!sheet || !file('xl/workbook.xml')) return null;
  const sst = file('xl/sharedStrings.xml');
  const strings = sst
    ? nsView(sst)
        .children(sst.root, SML, 'si')
        .map((si) => nsView(sst).text(si))
    : [];
  const v = nsView(sheet);
  const data = v.child(sheet.root, SML, 'sheetData');
  const out = new Map<string, string | number>();
  for (const row of data ? v.children(data, SML, 'row') : [])
    for (const c of v.children(row, SML, 'c')) {
      const ref = v.attr(c, 'r');
      const vEl = v.child(c, SML, 'v');
      if (!ref || !vEl) continue;
      const raw = v.text(vEl);
      out.set(ref, v.attr(c, 't') === 's' ? (strings[Number(raw)] ?? '') : Number(raw));
    }
  return out;
}
