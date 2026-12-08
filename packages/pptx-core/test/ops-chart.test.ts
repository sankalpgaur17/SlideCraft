import { describe, expect, it } from 'vitest';
import {
  beginEdit,
  columnLetters,
  ErrorCode,
  loadDeck,
  openPackage,
  PptxError,
  readChartData,
  readWorkbookCells,
  showsLabels,
  showsLegend,
  validateOperation,
  verifyEdit,
  verifyPackage,
} from '../src/index.js';
import type { ChartExpect, Deck, EditExpectations, Operation } from '../src/index.js';
import { serializeXml } from '../src/xml/serialize.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import { patch } from './helpers/opc-patch.js';
import { slideXml } from './helpers/shape-deck.js';

const SLIDE1 = '/ppt/slides/slide1.xml';
const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));

function snapshot(deck: Deck): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of deck.pkg.listParts())
    if (p.endsWith('.xml') || p.endsWith('.rels')) out.set(p, serializeXml(deck.pkg.getXml(p)));
  return out;
}

const cell = (t: string) =>
  `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${t}</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>`;
const TABLE =
  '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="Table 4"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>' +
  '<p:xfrm><a:off x="500000" y="1500000"/><a:ext cx="4000000" cy="1500000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>' +
  '<a:tblPr firstRow="1"/><a:tblGrid><a:gridCol w="2000000"/><a:gridCol w="2000000"/></a:tblGrid>' +
  `<a:tr h="370840">${cell('Quarter')}${cell('Sales')}</a:tr><a:tr h="370840">${cell('Q1')}${cell('10')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;

const TITLE = sp({
  id: 2,
  name: 'Title 1',
  ph: { type: 'title' },
  inner: txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Sales</a:t></a:r></a:p>'),
});

const deckBytes = (body = TITLE + TABLE, extra: Parameters<typeof buildDeck>[0] = { slides: [] }) =>
  buildDeck({ ...extra, slides: [{ xml: slideXml(body) }, { xml: slideXml(TITLE) }] });

const BOUNDS = { x: 5000000, y: 1500000, cx: 6000000, cy: 4000000 };
const chartOp = (o: Partial<Extract<Operation, { op: 'createChart' }>> = {}): Operation => ({
  op: 'createChart',
  slide: 1,
  bounds: BOUNDS,
  chartType: 'column',
  categories: ['Q1', 'Q2', 'Q3'],
  series: [
    { name: 'North', values: [10, 20.5, -3] },
    { name: 'South', values: [0.1 + 0.2, 1e21, 1234567.891] },
  ],
  ...o,
});

const expectOf = (op: Operation): ChartExpect => {
  const rest: Record<string, unknown> = { ...op };
  delete rest.op;
  delete rest.slide;
  return rest as unknown as ChartExpect;
};

const chartExpectations = (ops: Operation[], extra: Partial<EditExpectations> = {}) => {
  const bySlide = new Map<number, ChartExpect[]>();
  for (const o of ops) {
    const c = o as Extract<Operation, { op: 'createChart' }>;
    bySlide.set(c.slide, [...(bySlide.get(c.slide) ?? []), expectOf(o)]);
  }
  return { allowedParts: () => false, expectedCharts: bySlide, ...extra } as EditExpectations;
};

/** Applies ops, checks the output opens, undoes everything and compares every part. */
function roundTrip(bytes: Uint8Array, ops: Operation[]) {
  const deck = reopen(bytes);
  const before = snapshot(deck);
  const ctBefore = [...deck.pkg.contentTypes.overrides.keys()].sort();
  const edit = beginEdit(deck);
  const records = edit.apply(ops);
  const out = edit.write();
  expect(verifyPackage(out).problems).toEqual(verifyPackage(bytes).problems);
  edit.undoAll();
  expect(snapshot(deck)).toEqual(before);
  expect([...deck.pkg.contentTypes.overrides.keys()].sort()).toEqual(ctBefore);
  return { out, records, deck: reopen(out) };
}

const chartFrames = (deck: Deck, slide = 1) =>
  deck.slides[slide - 1]!.shapes.filter((s) => s.kind === 'chart');

const chartXmlOf = (deck: Deck, slide = 1, n = 0): string =>
  serializeXml(deck.pkg.getXml(chartFrames(deck, slide)[n]!.chartPart!));

function expectCode(fn: () => unknown, code: string, message?: RegExp): void {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PptxError);
    expect((e as PptxError).code).toBe(code);
    if (message) expect((e as PptxError).message).toMatch(message);
    return;
  }
  throw new Error('expected a PptxError');
}

describe('createChart validation', () => {
  const errs = (o: Record<string, unknown>) => {
    const r = validateOperation({ ...(chartOp() as object), ...o });
    return r.ok ? [] : r.errors.map((e) => `${e.path}: ${e.message}`);
  };
  it('accepts a valid chart and rejects broken data', () => {
    expect(errs({})).toEqual([]);
    expect(errs({ categories: [] })[0]).toMatch(/^categories: must be an array/);
    expect(errs({ series: [] })[0]).toMatch(/^series: must be an array/);
    expect(errs({ series: [{ name: 'A', values: [1, 2] }] })[0]).toMatch(
      /series\[0\]\.values: must have one value per category/,
    );
    expect(errs({ series: [{ name: 'A', values: [1, Number.NaN, 3] }] })[0]).toMatch(
      /values\[1\]: must be a finite number/,
    );
    expect(errs({ series: [{ name: 'A', values: [1, '2', 3] }] })[0]).toMatch(/finite number/);
    expect(errs({ series: [{ name: 'A', values: [] }] })[0]).toMatch(/non-empty array/);
    expect(errs({ series: ['x'] })[0]).toMatch(/series\[0\]: must be an object/);
    expect(errs({ chartType: 'radar' })[0]).toMatch(/chartType: must be one of/);
    expect(errs({ chartType: 'line', grouping: 'stacked' })[0]).toMatch(/bar and column/);
    expect(errs({ bounds: { ...BOUNDS, cx: 0 } })[0]).toMatch(/width and a height/);
    expect(errs({ categories: ['a'.repeat(256), 'b', 'c'] })[0]).toMatch(/at most 255/);
    expect(errs({ categories: ['a\u0001', 'b', 'c'] })[0]).toMatch(/control/);
    expect(errs({ numberFormat: '' })[0]).toMatch(/must not be empty/);
    expect(errs({ title: null })).toEqual([]);
    expect(errs({ extra: 1 })[0]).toMatch(/extra: is not allowed/);
    expect(errs({ categories: Array.from({ length: 1001 }, () => 'x') })[0]).toMatch(/1000/);
  });
  it('checks pie charts: one series, values of zero or more', () => {
    expect(errs({ chartType: 'pie' })[0]).toMatch(/exactly one series/);
    const one = (values: number[]) => errs({ chartType: 'pie', series: [{ name: 'A', values }] });
    expect(one([1, 2, 3])).toEqual([]);
    expect(one([1, -2, 3])[0]).toMatch(/zero or more/);
    expect(one([0, 0, 0])[0]).toMatch(/not all zero/);
  });
  it('checks the slide number against the deck', () => {
    const deck = reopen(deckBytes());
    const r = validateOperation(chartOp({ slide: 3 }), deck);
    expect(r.ok).toBe(false);
    expectCode(
      () => beginEdit(deck).apply([chartOp({ slide: 3 })]),
      ErrorCode.OP_INVALID,
      /from 1 to 2/,
    );
  });
});

describe('createChart', () => {
  it('adds a native column chart with its workbook, verified exactly and undoable', () => {
    const op = chartOp({ numberFormat: '#,##0.00', title: 'Sales by region', altText: 'Sales' });
    const { out, records, deck } = roundTrip(deckBytes(), [op]);
    expect(records[0]!.summary).toBe(
      'Slide 1: column chart added (2 series × 3 categories): Sales by region',
    );
    const [frame] = chartFrames(deck);
    expect(frame!.altText).toBe('Sales');
    expect(frame!.name).toBe('Chart 5');
    expect(frame!.nvId).toBe(6);
    expect(deck.resolveShape(frame!.id).bounds.value).toEqual(BOUNDS);
    expect(frame!.chartPart).toBe('/ppt/charts/chart1.xml');
    expect(deck.pkg.contentType('/ppt/charts/chart1.xml')).toBe(
      'application/vnd.openxmlformats-officedocument.drawingml.chart+xml',
    );
    const xlsx = '/ppt/embeddings/Microsoft_Excel_Sheet1.xlsx';
    expect(deck.pkg.contentType(xlsx)).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    const data = readChartData(deck.pkg.getXml(frame!.chartPart!))!;
    expect(data).toEqual({
      chartType: 'column',
      grouping: 'clustered',
      title: 'Sales by region',
      categories: ['Q1', 'Q2', 'Q3'],
      series: [
        { name: 'North', values: [10, 20.5, -3] },
        { name: 'South', values: [0.1 + 0.2, 1e21, 1234567.891] },
      ],
      numberFormat: '#,##0.00',
      externalData: 'rId1',
    });
    const cells = readWorkbookCells(deck.pkg.getBytes(xlsx))!;
    expect(cells.get('A2')).toBe('Q1');
    expect(cells.get('B1')).toBe('North');
    expect(cells.get('C3')).toBe(1e21);
    expect(cells.get('C2')).toBe(0.1 + 0.2);
    const xml = chartXmlOf(deck);
    // theme colours and the theme body font, never below 12 pt
    expect(xml).toContain('<a:schemeClr val="accent1"/>');
    expect(xml).toContain('<a:schemeClr val="accent2"/>');
    expect(xml).not.toContain('srgbClr');
    expect(xml).toContain('typeface="+mn-lt"');
    for (const m of xml.matchAll(/ sz="(\d+)"/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(1200);
    expect(xml).toContain('<c:showVal val="1"/>');
    expect(xml).toContain('<c:legendPos val="b"/>');
    expect(xml).toContain('formatCode="#,##0.00" sourceLinked="0"');
    const report = verifyEdit(deckBytes(), out, chartExpectations([op]));
    expect(report.differences).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('writes bar (stacked), line and pie charts', () => {
    const ops: Operation[] = [
      chartOp({ chartType: 'bar', grouping: 'stacked' }),
      chartOp({ chartType: 'line', bounds: { x: 0, y: 0, cx: 100, cy: 100 } }),
      chartOp({
        chartType: 'pie',
        series: [{ name: 'Share', values: [50, 30, 20] }],
        numberFormat: '0"%"',
      }),
    ];
    const { out, deck } = roundTrip(deckBytes(), ops);
    const frames = chartFrames(deck);
    expect(frames.map((f) => f.chartPart)).toEqual([
      '/ppt/charts/chart1.xml',
      '/ppt/charts/chart2.xml',
      '/ppt/charts/chart3.xml',
    ]);
    expect(new Set(frames.map((f) => f.nvId)).size).toBe(3);
    const types = frames.map((f) => readChartData(deck.pkg.getXml(f.chartPart!))!);
    expect(types.map((t) => [t.chartType, t.grouping])).toEqual([
      ['bar', 'stacked'],
      ['line', 'standard'],
      ['pie', null],
    ]);
    const bar = chartXmlOf(deck, 1, 0);
    expect(bar).toContain('<c:barDir val="bar"/>');
    expect(bar).toContain('<c:overlap val="100"/>');
    expect(bar).toContain('<c:dLblPos val="ctr"/>');
    expect(bar).toContain('<c:autoTitleDeleted val="1"/>');
    const line = chartXmlOf(deck, 1, 1);
    expect(line).toContain('<c:marker><c:symbol val="circle"/>');
    expect(line).toContain('<c:dLblPos val="t"/>');
    const pie = chartXmlOf(deck, 1, 2);
    expect(pie).toContain('<c:varyColors val="1"/>');
    expect(pie.match(/<c:dPt>/g)).toHaveLength(3);
    expect(pie).toContain('<c:legendPos val="r"/>');
    expect(pie).toContain('<c:showLeaderLines val="1"/>');
    expect(pie).not.toContain('<c:catAx>');
    expect(verifyEdit(deckBytes(), out, chartExpectations(ops)).differences).toEqual([]);
  });

  it('labels and legends follow the size of the data', () => {
    const big = { categories: Array.from({ length: 7 }, String), series: [1, 2] as unknown };
    expect(
      showsLabels({ chartType: 'column', categories: ['a'], series: [{ name: 'x', values: [1] }] }),
    ).toBe(true);
    expect(
      showsLabels({
        chartType: 'column',
        categories: big.categories,
        series: [
          { name: 'a', values: [] },
          { name: 'b', values: [] },
        ],
      }),
    ).toBe(false);
    expect(showsLegend({ chartType: 'column', series: [{ name: 'a', values: [] }] })).toBe(false);
    expect(showsLegend({ chartType: 'pie', series: [{ name: 'a', values: [] }] })).toBe(true);
    const op = chartOp({
      categories: big.categories,
      series: [
        { name: 'A', values: [1, 2, 3, 4, 5, 6, 7] },
        { name: 'B', values: [1, 2, 3, 4, 5, 6, 7] },
      ],
    });
    const { deck } = roundTrip(deckBytes(), [op]);
    expect(chartXmlOf(deck)).not.toContain('<c:dLbls>');
  });

  it('cycles theme accents with darker and lighter variants after six series', () => {
    const series = Array.from({ length: 14 }, (_, i) => ({ name: `S${i}`, values: [i, i + 1] }));
    const op = chartOp({ categories: ['a', 'b'], series });
    const { out, deck } = roundTrip(deckBytes(), [op]);
    const xml = chartXmlOf(deck);
    expect(xml).toContain('<a:schemeClr val="accent6"/>');
    expect(xml).toContain('<a:schemeClr val="accent1"><a:lumMod val="60000"/></a:schemeClr>');
    expect(xml).toContain(
      '<a:schemeClr val="accent2"><a:lumMod val="60000"/><a:lumOff val="40000"/></a:schemeClr>',
    );
    const cells = readWorkbookCells(
      deck.pkg.getBytes('/ppt/embeddings/Microsoft_Excel_Sheet1.xlsx'),
    )!;
    expect(cells.get('O1')).toBe('S13');
    expect(verifyEdit(deckBytes(), out, chartExpectations([op])).ok).toBe(true);
  });

  it('uses plain colours only when the deck has no theme colours', () => {
    const bytes = deckBytes(TITLE, { slides: [], omitTheme: true });
    const { deck } = roundTrip(bytes, [chartOp()]);
    const xml = chartXmlOf(deck);
    expect(xml).toContain('<a:srgbClr val="4472C4"/>');
    expect(xml).not.toContain('val="accent1"');
  });

  it('escapes labels and keeps them exact', () => {
    const op = chartOp({
      categories: ['R&D <x>', '"quoted"', ''],
      series: [{ name: 'A & B', values: [1, 2, 3] }],
      title: 'P&L',
    });
    const { out, deck } = roundTrip(deckBytes(), [op]);
    const data = readChartData(deck.pkg.getXml(chartFrames(deck)[0]!.chartPart!))!;
    expect(data.categories).toEqual(['R&D <x>', '"quoted"', '']);
    expect(data.title).toBe('P&L');
    expect(verifyEdit(deckBytes(), out, chartExpectations([op])).ok).toBe(true);
  });

  it('avoids part names in use or targeted by dangling relationships', () => {
    const bytes = patch(deckBytes())
      .add('ppt/charts/chart1.xml', '<x/>')
      .override('/ppt/charts/chart1.xml', 'application/xml')
      .rel(
        'ppt/slides/slide2.xml',
        'rIdGone',
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart',
        '../charts/chart2.xml',
      )
      .bytes();
    const deck = reopen(bytes);
    const edit = beginEdit(deck);
    edit.apply([chartOp()]);
    const out = reopen(edit.write());
    expect(chartFrames(out)[0]!.chartPart).toBe('/ppt/charts/chart3.xml');
  });

  it('places the frame before the shape tree extension list', () => {
    const ext =
      '<p:extLst><p:ext uri="{BB962C8B-B14F-4D97-AF65-F5344CB8AC3E}"><p14:creationId xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" val="1"/></p:ext></p:extLst>';
    const { deck } = roundTrip(deckBytes(TITLE + ext), [chartOp()]);
    const xml = serializeXml(deck.pkg.getXml(SLIDE1));
    expect(xml.indexOf('<p:graphicFrame>')).toBeLessThan(xml.indexOf('<p:extLst>'));
  });

  it('builds column letters past Z', () => {
    expect([0, 25, 26, 51, 701, 702].map(columnLetters)).toEqual([
      'A',
      'Z',
      'AA',
      'AZ',
      'ZZ',
      'AAA',
    ]);
  });

  it('reads back nothing from parts that are not charts', () => {
    const deck = reopen(deckBytes());
    expect(readChartData(deck.pkg.getXml(SLIDE1))).toBeNull();
    expect(readWorkbookCells(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe('verifyEdit with expectedCharts', () => {
  const op = chartOp();
  const make = (ops: Operation[] = [op], bytes = deckBytes()) => {
    const edit = beginEdit(reopen(bytes));
    edit.apply(ops);
    return edit.write();
  };
  const tamper = (out: Uint8Array, part: string, from: string, to: string): Uint8Array => {
    const deck = reopen(out);
    const xml = serializeXml(deck.pkg.getXml(part));
    expect(xml).toContain(from);
    return patch(out).add(part.slice(1), xml.replace(from, to)).bytes();
  };

  it('refuses an added chart when none was expected', () => {
    const r = verifyEdit(deckBytes(), make(), { allowedParts: () => true });
    expect(r.ok).toBe(false);
    expect(r.differences.map((d) => d.kind)).toContain('shapes');
  });

  it('refuses a missing chart, wrong count or wrong bounds', () => {
    const none = verifyEdit(deckBytes(), deckBytes(), chartExpectations([op]));
    expect(none.differences[0]!.detail).toBe('0 charts added (expected 1)');
    const moved = verifyEdit(
      deckBytes(),
      make(),
      chartExpectations([chartOp({ bounds: { ...BOUNDS, x: 1 } })]),
    );
    expect(moved.differences.map((d) => d.detail).join()).toMatch(/chart bounds/);
  });

  it('catches a changed value, category, series name, type or format', () => {
    const out = make();
    const part = '/ppt/charts/chart1.xml';
    const cases: Array<[string, string, RegExp]> = [
      ['<c:v>20.5</c:v>', '<c:v>20.6</c:v>', /series "North" values/],
      ['<c:v>Q2</c:v>', '<c:v>Q 2</c:v>', /categories/],
      ['<c:v>South</c:v>', '<c:v>Sud</c:v>', /series \["North","Sud"\]/],
      ['<c:barDir val="col"/>', '<c:barDir val="bar"/>', /chart type "bar"/],
      ['<c:grouping val="clustered"/>', '<c:grouping val="stacked"/>', /grouping/],
      ['<c:formatCode>General</c:formatCode>', '<c:formatCode>0%</c:formatCode>', /number format/],
      [
        '<c:autoTitleDeleted val="1"/>',
        '<c:title><c:tx><c:rich><a:p><a:r><a:t>X</a:t></a:r></a:p></c:rich></c:tx></c:title><c:autoTitleDeleted val="0"/>',
        /title "X"/,
      ],
      ['<c:externalData r:id="rId1">', '<c:externalData r:id="rId9">', /workbook missing/],
    ];
    for (const [from, to, msg] of cases) {
      const r = verifyEdit(deckBytes(), tamper(out, part, from, to), chartExpectations([op]));
      expect(r.ok, from).toBe(false);
      expect(r.differences.map((d) => d.detail).join('\n'), from).toMatch(msg);
    }
    const unreadable = patch(out).add('ppt/charts/chart1.xml', '<x/>').bytes();
    expect(
      verifyEdit(deckBytes(), unreadable, chartExpectations([op])).differences[0]!.detail,
    ).toMatch(/not a readable chart/);
  });

  it('catches a workbook that differs from the chart', () => {
    const out = make();
    const deck = reopen(out);
    const xlsx = 'ppt/embeddings/Microsoft_Excel_Sheet1.xlsx';
    const other = beginEdit(reopen(deckBytes()));
    other.apply([
      chartOp({
        series: [
          op.op === 'createChart' ? { name: 'North', values: [1, 2, 3] } : { name: '', values: [] },
          { name: 'South', values: [1, 2, 3] },
        ],
      }),
    ]);
    const wrongBook = reopen(other.write()).pkg.getBytes(`/${xlsx}`);
    const r = verifyEdit(
      deckBytes(),
      patch(out).add(xlsx, wrongBook).bytes(),
      chartExpectations([op]),
    );
    expect(r.differences.map((d) => d.detail).join()).toMatch(/workbook cells differ/);
    const broken = verifyEdit(
      deckBytes(),
      patch(out)
        .add(xlsx, new Uint8Array([0]))
        .bytes(),
      chartExpectations([op]),
    );
    expect(broken.differences.map((d) => d.detail).join()).toMatch(
      /workbook missing or unreadable/,
    );
    expect(deck.pkg.hasPart(`/${xlsx}`)).toBe(true);
  });

  it('still catches other changes on the slide', () => {
    const edit = beginEdit(reopen(deckBytes()));
    edit.apply([op, { op: 'replaceParagraphText', paragraphId: 's1-2/p0', text: 'Revenue' }]);
    const r = verifyEdit(deckBytes(), edit.write(), chartExpectations([op]));
    expect(r.ok).toBe(false);
    expect(r.differences.map((d) => d.where)).toContain('s1-2/p0/r0');
  });

  it('allows the source table to go when it is expected to be deleted', () => {
    const edit = beginEdit(reopen(deckBytes()));
    edit.apply([op, { op: 'deleteShape', id: 's1-5' }]);
    const out = edit.write();
    expect(verifyEdit(deckBytes(), out, chartExpectations([op])).ok).toBe(false);
    const r = verifyEdit(
      deckBytes(),
      out,
      chartExpectations([op], { deletedShapes: new Set(['s1-5']) }),
    );
    expect(r.differences).toEqual([]);
  });

  it('refuses a chart frame that points at an existing part', () => {
    const out = make();
    const xml = serializeXml(reopen(out).pkg.getXml(SLIDE1));
    // a second frame reusing the first chart's relationship
    const frame = /<p:graphicFrame>[\s\S]*<\/p:graphicFrame>/.exec(xml)![0];
    const twice = xml.replace(frame, frame + frame.replace('id="6"', 'id="7"'));
    const r = verifyEdit(
      out,
      patch(out).add('ppt/slides/slide1.xml', twice).bytes(),
      chartExpectations([op]),
    );
    expect(r.differences.map((d) => d.detail).join()).toMatch(/existing part/);
  });
});
