import { zipFiles } from '@slidecraft/pptx-core';

/** One cell of a sheet. A number is stored as a number, with an optional display format. */
export interface XlsxCell {
  value: string | number;
  bold?: boolean;
  /** Excel number format code (numbers only), e.g. `0.0%` or `#,##0`. */
  format?: string;
}

export interface XlsxMerge {
  /** 0-based first and last row and column. */
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface XlsxSheet {
  name: string;
  /** Rows of cells; `null` is an empty cell. */
  rows: Array<Array<XlsxCell | null>>;
  merges?: XlsxMerge[];
  /** Keep the first row in view while scrolling (default false). */
  freezeHeader?: boolean;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const SML = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

/** Escapes text for XML, dropping characters XML 1.0 cannot hold. */
export function xmlText(s: string): string {
  return s
    .replace(/[^\t\n\r -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Column letters of a 0-based column (0 → A, 26 → AA). */
export function columnName(i: number): string {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** A sheet name Excel accepts: no `[]:*?/\`, at most 31 characters, unique (case-insensitive). */
export function sheetName(wanted: string, taken: ReadonlySet<string>): string {
  const base =
    wanted
      .replace(/[[\]:*?/\\]/g, ' ')
      .replace(/^'+|'+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet';
  const lower = new Set([...taken].map((t) => t.toLowerCase()));
  if (!lower.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const name = base.slice(0, 31 - suffix.length) + suffix;
    if (!lower.has(name.toLowerCase())) return name;
  }
}

const widthOf = (text: string): number =>
  Math.max(
    0,
    ...text
      .split('\n')
      .map((l) => [...l].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0)),
  );

/**
 * A small, native .xlsx writer: sheets of text and number cells (inline strings), bold cells,
 * number formats, merged cells, column widths from the content and an optional frozen header
 * row. No formulas, no charts, no images.
 */
export function writeXlsx(sheets: readonly XlsxSheet[]): Uint8Array {
  if (sheets.length === 0) throw new Error('A workbook needs at least one sheet');
  // styles: 0 plain, 1 bold, 2 wrapped; then one per (number format, bold)
  const formats: string[] = [];
  const xfs: string[] = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>',
  ];
  const numberStyle = new Map<string, number>();
  const styleFor = (c: XlsxCell): number => {
    if (typeof c.value === 'string') {
      const wrap = c.value.includes('\n');
      return (c.bold ? 1 : 0) + (wrap ? 2 : 0);
    }
    const fmt = c.format ?? 'General';
    const key = `${fmt}|${c.bold ? 1 : 0}`;
    let id = numberStyle.get(key);
    if (id === undefined) {
      let numFmtId = 0;
      if (fmt !== 'General') {
        let at = formats.indexOf(fmt);
        if (at < 0) at = formats.push(fmt) - 1;
        numFmtId = 164 + at;
      }
      id = xfs.length;
      xfs.push(
        `<xf numFmtId="${numFmtId}" fontId="${c.bold ? 1 : 0}" fillId="0" borderId="0" xfId="0"${numFmtId ? ' applyNumberFormat="1"' : ''}${c.bold ? ' applyFont="1"' : ''}/>`,
      );
      numberStyle.set(key, id);
    }
    return id;
  };

  const names = new Set<string>();
  const sheetXml: string[] = [];
  for (const sheet of sheets) {
    if (names.has(sheet.name.toLowerCase())) throw new Error(`Duplicate sheet name: ${sheet.name}`);
    names.add(sheet.name.toLowerCase());
    const cols: number[] = [];
    const rows = sheet.rows.map((row, r) => {
      const cells = row
        .map((c, i) => {
          if (c === null || c.value === '') return '';
          const ref = `${columnName(i)}${r + 1}`;
          const s = styleFor(c);
          const style = s ? ` s="${s}"` : '';
          if (typeof c.value === 'number') {
            if (!Number.isFinite(c.value)) return '';
            cols[i] = Math.max(cols[i] ?? 0, String(c.value).length + 2);
            return `<c r="${ref}"${style}><v>${String(c.value)}</v></c>`;
          }
          cols[i] = Math.max(cols[i] ?? 0, widthOf(c.value) + 2);
          return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xmlText(c.value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    });
    const width = Math.max(1, ...sheet.rows.map((r) => r.length));
    const colXml = Array.from({ length: width }, (_, i) => {
      const w = Math.min(60, Math.max(8, cols[i] ?? 8));
      return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
    }).join('');
    const pane = sheet.freezeHeader
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews>'
      : '';
    const merges = sheet.merges?.length
      ? `<mergeCells count="${sheet.merges.length}">${sheet.merges
          .map(
            (m) =>
              `<mergeCell ref="${columnName(m.c1)}${m.r1 + 1}:${columnName(m.c2)}${m.r2 + 1}"/>`,
          )
          .join('')}</mergeCells>`
      : '';
    sheetXml.push(
      `${XML}<worksheet xmlns="${SML}" xmlns:r="${R_NS}"><dimension ref="A1:${columnName(width - 1)}${Math.max(1, sheet.rows.length)}"/>${pane}<sheetFormatPr defaultRowHeight="15"/><cols>${colXml}</cols><sheetData>${rows.join('')}</sheetData>${merges}</worksheet>`,
    );
  }

  const styles =
    `${XML}<styleSheet xmlns="${SML}">` +
    (formats.length
      ? `<numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xmlText(f)}"/>`).join('')}</numFmts>`
      : '') +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
  const rel = (id: string, type: string, target: string): string =>
    `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;
  const n = sheets.length;
  return zipFiles([
    {
      name: '[Content_Types].xml',
      bytes: enc(
        `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
          `<Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/>` +
          sheets
            .map(
              (_, i) =>
                `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`,
            )
            .join('') +
          `<Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/></Types>`,
      ),
    },
    {
      name: '_rels/.rels',
      bytes: enc(
        `${XML}<Relationships xmlns="${PKG_RELS}">${rel('rId1', `${R_NS}/officeDocument`, 'xl/workbook.xml')}</Relationships>`,
      ),
    },
    {
      name: 'xl/workbook.xml',
      bytes: enc(
        `${XML}<workbook xmlns="${SML}" xmlns:r="${R_NS}"><sheets>${sheets
          .map((s, i) => `<sheet name="${xmlText(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
          .join('')}</sheets></workbook>`,
      ),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      bytes: enc(
        `${XML}<Relationships xmlns="${PKG_RELS}">${sheets
          .map((_, i) => rel(`rId${i + 1}`, `${R_NS}/worksheet`, `worksheets/sheet${i + 1}.xml`))
          .join('')}${rel(`rId${n + 1}`, `${R_NS}/styles`, 'styles.xml')}</Relationships>`,
      ),
    },
    ...sheetXml.map((x, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, bytes: enc(x) })),
    { name: 'xl/styles.xml', bytes: enc(styles) },
  ]);
}

/** A cell read as a number when its whole text clearly is one (see `parseNumeric`). */
export interface Numeric {
  value: number;
  /** Excel format code that shows the number the way the text did. */
  format: string;
}

const CURRENCY: Record<string, string> = { $: '$', '€': '€', '£': '£', '₹': '₹', '¥': '¥' };
const NUMBER =
  /^(?<neg1>[-\u2212(])?\s*(?<cur>[$€£₹¥])?\s*(?<neg2>[-\u2212])?(?<int>\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3}|\d+)(?:\.(?<dec>\d+))?\s*(?<pct>%)?\s*(?<close>\))?$/u;

/**
 * Reads a table cell as a number when it clearly is one: digits with optional thousands
 * separators (1,234 and 12,34,567), a decimal point, a leading minus or brackets, a currency
 * symbol in front and a trailing percent sign. Text such as `007`, `+91 98765`, `1.234,5`,
 * `2.5M` or `Q3` stays text. A percent becomes a fraction (45% is 0.45, shown as 45%).
 */
export function parseNumeric(text: string): Numeric | null {
  const t = text.replace(/[\u00a0\u202f]/g, ' ').trim();
  const m = NUMBER.exec(t);
  const g = m?.groups;
  if (!g) return null;
  const int = g.int!.replace(/,/g, '');
  if (int.length > 15 || (g.dec?.length ?? 0) > 10) return null;
  // leading zeros mean an identifier (007), except a lone 0 before the decimal point
  if (int.length > 1 && int.startsWith('0')) return null;
  const open = g.neg1 === '(';
  if (open !== (g.close === ')')) return null;
  if (g.neg1 && g.neg2 && !open) return null;
  const negative = open || (!!g.neg1 && g.neg1 !== '(') || !!g.neg2;
  let value = Number(`${int}${g.dec ? `.${g.dec}` : ''}`);
  if (!Number.isFinite(value)) return null;
  if (negative) value = -value;
  const decimals = g.dec?.length ?? 0;
  const grouped = g.int!.includes(',');
  if (g.pct) {
    const frac = Number((value / 100).toFixed(decimals + 2));
    return { value: frac, format: decimals ? `0.${'0'.repeat(decimals)}%` : '0%' };
  }
  const number = `${grouped ? '#,##0' : '0'}${decimals ? `.${'0'.repeat(decimals)}` : ''}`;
  if (g.cur) return { value, format: `"${CURRENCY[g.cur]}"${number}` };
  if (!grouped && decimals === 0) return { value, format: 'General' };
  return { value, format: number };
}
