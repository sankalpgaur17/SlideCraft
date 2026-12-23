import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseNumeric, sheetName, columnName, writeXlsx } from '../src/file-tools/xlsx.js';
import { tablesToExcel } from '../src/file-tools/tables-to-excel.js';
import { buildConvertDeck, buildConvertDeckWithObjects } from './helpers/convert-deck.js';

const text = (b: Uint8Array): string => new TextDecoder().decode(b);

describe('parseNumeric', () => {
  it('reads clear numbers, percents and currency', () => {
    expect(parseNumeric('1,200')).toEqual({ value: 1200, format: '#,##0' });
    expect(parseNumeric('2,50,000')).toEqual({ value: 250000, format: '#,##0' });
    expect(parseNumeric('12.5%')).toEqual({ value: 0.125, format: '0.0%' });
    expect(parseNumeric('-3%')).toEqual({ value: -0.03, format: '0%' });
    expect(parseNumeric('(450)')).toEqual({ value: -450, format: 'General' });
    expect(parseNumeric('₹1,200')).toEqual({ value: 1200, format: '"₹"#,##0' });
    expect(parseNumeric('$ 9.50')).toEqual({ value: 9.5, format: '"$"0.00' });
    expect(parseNumeric('1.5')).toEqual({ value: 1.5, format: '0.0' });
    expect(parseNumeric('  42 ')).toEqual({ value: 42, format: 'General' });
    expect(parseNumeric('\u221212')).toEqual({ value: -12, format: 'General' });
    expect(parseNumeric('0')).toEqual({ value: 0, format: 'General' });
    expect(parseNumeric('0.75')).toEqual({ value: 0.75, format: '0.00' });
  });
  it('leaves identifiers, mixed text and odd formats as text', () => {
    for (const t of [
      '007',
      '+91 98765',
      'Q3',
      '2.5M',
      '1.234,5',
      '12,34',
      '1,2345',
      '',
      '-',
      '1e5',
      '12 000',
      '(5',
      '--5',
      '12345678901234567890',
      'N/A',
    ])
      expect(parseNumeric(t), t).toBeNull();
  });
});

describe('xlsx helpers', () => {
  it('names columns and keeps sheet names valid and unique', () => {
    expect([0, 25, 26, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA']);
    expect(sheetName('Slide 3: Table [1]?', new Set())).toBe('Slide 3 Table 1');
    expect(sheetName('x'.repeat(50), new Set())).toHaveLength(31);
    expect(sheetName('Data', new Set(['data']))).toBe('Data (2)');
    expect(sheetName('', new Set())).toBe('Sheet');
  });
  it('refuses an empty workbook and duplicate sheet names', () => {
    expect(() => writeXlsx([])).toThrow();
    expect(() =>
      writeXlsx([
        { name: 'A', rows: [] },
        { name: 'a', rows: [] },
      ]),
    ).toThrow(/Duplicate/);
  });
});

describe('tablesToExcel', () => {
  const input = buildConvertDeck();
  const copy = input.slice();
  const r = tablesToExcel(input, { fileName: 'plan.pptx' });

  it('writes one sheet per table and never changes the deck', () => {
    expect(input).toEqual(copy);
    expect(r.xlsxName).toBe('plan-tables.xlsx');
    expect(r.report.tables.map((t) => [t.sheet, t.slide, t.rows, t.cols, t.merged])).toEqual([
      ['Slide 2 Table 1', 2, 4, 4, 0],
      ['Slide 2 Table 2', 2, 3, 3, 2],
    ]);
    expect(r.report.slidesWithTables).toEqual([2]);
  });

  it('is a valid workbook: numbers as numbers, text as text, header bold, merges kept', () => {
    const files = unzipSync(r.xlsx!);
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
    const s1 = text(files['xl/worksheets/sheet1.xml']!);
    expect(s1).toContain('<c r="B2" s="');
    expect(s1).toMatch(/<c r="B2" s="\d+"><v>1200<\/v><\/c>/);
    expect(s1).toMatch(/<c r="C2" s="\d+"><v>0.125<\/v><\/c>/);
    expect(s1).toMatch(/<c r="D2"[^>]*t="inlineStr"><is><t xml:space="preserve">007</);
    expect(s1).toMatch(/<c r="B4" s="\d+"><v>-450<\/v>/);
    expect(s1).toMatch(/<c r="A1" s="1" t="inlineStr">/);
    expect(s1).toContain('<pane ySplit="1"');
    const s2 = text(files['xl/worksheets/sheet2.xml']!);
    expect(s2).toContain('<mergeCell ref="A1:B1"/>');
    expect(s2).toContain('<mergeCell ref="A2:A3"/>');
    const styles = text(files['xl/styles.xml']!);
    expect(styles).toContain('formatCode="#,##0"');
    expect(styles).toContain('formatCode="0.0%"');
    expect(styles).toContain('<b/>');
  });

  const soffice = (() => {
    try {
      execFileSync('soffice', ['--version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();
  it.skipIf(!soffice)(
    'opens in LibreOffice with the same cell contents',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'xlsx-'));
      const file = join(dir, 'plan-tables.xlsx');
      writeFileSync(file, r.xlsx!);
      execFileSync(
        'soffice',
        [
          '--headless',
          '--convert-to',
          'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1',
          '--outdir',
          dir,
          file,
        ],
        {
          stdio: 'ignore',
          timeout: 120000,
        },
      );
      const first = readFileSync(join(dir, 'plan-tables-Slide 2 Table 1.csv'), 'utf8');
      // numbers come back as numbers, identifiers and mixed text stay as typed
      expect(first.trim().split('\n')).toEqual([
        'Region,Sales,Growth,Code',
        'North,1200,12.5%,007',
        'South,250000,-3%,+91 98765',
        'West,-450,1.5,Q3',
      ]);
    },
    150000,
  );

  it('says plainly when there are no tables, and can add chart data', () => {
    const none = tablesToExcel(buildConvertDeckWithObjects());
    expect(none.xlsx).toBeUndefined();
    expect(none.report.tables).toEqual([]);
    const withCharts = tablesToExcel(buildConvertDeckWithObjects(), { charts: true });
    expect(withCharts.report.tables.map((t) => [t.sheet, t.kind, t.numbers])).toEqual([
      ['Slide 1 Chart 1', 'chart', 4],
    ]);
    const sheet = text(unzipSync(withCharts.xlsx!)['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('<v>14.5</v>');
  });
});
