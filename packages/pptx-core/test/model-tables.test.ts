import { describe, expect, it } from 'vitest';
import { ErrorCode, openPackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import type { Deck } from '../src/model/deck.js';
import { detectScript } from '../src/model/script.js';
import { buildDeck } from './helpers/deck-builder.js';
import { generateCorpus } from './helpers/corpus.js';

const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const GP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
const GUID = '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}';

const TABLE_STYLES =
  `<?xml version="1.0"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="${GUID}">` +
  `<a:tblStyle styleId="${GUID}" styleName="Medium Style 2 - Accent 1">` +
  '<a:wholeTbl><a:tcTxStyle><a:fontRef idx="minor"><a:prstClr val="black"/></a:fontRef><a:schemeClr val="dk1"/></a:tcTxStyle>' +
  '<a:tcStyle><a:fill><a:solidFill><a:schemeClr val="lt1"/></a:solidFill></a:fill></a:tcStyle></a:wholeTbl>' +
  '<a:band1H><a:tcStyle><a:fill><a:solidFill><a:schemeClr val="accent1"><a:lumMod val="20000"/><a:lumOff val="80000"/></a:schemeClr></a:solidFill></a:fill></a:tcStyle></a:band1H>' +
  '<a:lastRow><a:tcStyle><a:fillRef idx="1"><a:schemeClr val="accent2"/></a:fillRef></a:tcStyle></a:lastRow>' +
  '<a:firstRow><a:tcTxStyle b="on"><a:fontRef idx="minor"><a:prstClr val="black"/></a:fontRef><a:schemeClr val="lt1"/></a:tcTxStyle>' +
  '<a:tcStyle><a:fill><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:fill></a:tcStyle></a:firstRow>' +
  '</a:tblStyle></a:tblStyleLst>';

const cell = (text: string, tcPr = ''): string =>
  `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p></a:txBody>${tcPr}</a:tc>`;

function tableSlide(rows: string[][], tblPr: string, tcPr: Record<string, string> = {}): string {
  const trs = rows
    .map(
      (r, ri) =>
        `<a:tr h="370840">${r.map((t, ci) => cell(t, tcPr[`${ri},${ci}`] ?? '')).join('')}</a:tr>`,
    )
    .join('');
  const grid = rows[0]!.map(() => '<a:gridCol w="1000000"/>').join('');
  return (
    `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}` +
    '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="2" name="Table 1"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' +
    '<p:xfrm><a:off x="0" y="0"/><a:ext cx="3000000" cy="1500000"/></p:xfrm>' +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>' +
    `<a:tblPr ${tblPr}/>`.replace('/>', '>') +
    '</a:tblPr>' +
    `<a:tblGrid>${grid}</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>` +
    '</p:spTree></p:cSld></p:sld>'
  );
}

const rows4 = [
  ['H1', 'H2'],
  ['a', 'b'],
  ['c', 'd'],
  ['e', 'f'],
];
const styled = (flags: string, id = GUID): string =>
  `${flags}><a:tableStyleId>${id}</a:tableStyleId`;
const deckFor = (tblPr: string, tcPr: Record<string, string> = {}): Deck =>
  loadDeck(
    openPackage(
      buildDeck({
        slides: [{ xml: tableSlide(rows4, tblPr, tcPr) }],
        tableStyles: TABLE_STYLES,
      }),
    ),
  );

describe('table style resolution', () => {
  it('applies wholeTbl, banding and firstRow with the right sources', () => {
    const deck = deckFor(styled('firstRow="1" bandRow="1"'));
    const f = (r: number) => deck.resolveCellFill(`s1-2/c${r},0`);
    const hdr = f(0);
    expect(hdr.source).toBe('tableStyle');
    expect(hdr.value).toMatchObject({ type: 'solid', colour: { rgb: '4472C4' } });
    expect(f(1).value).toMatchObject({ type: 'solid', colour: { rgb: 'DAE3F3' } });
    expect(f(2).value).toMatchObject({ type: 'solid', colour: { rgb: 'FFFFFF' } });
    expect(f(3).value).toMatchObject({ type: 'solid', colour: { rgb: 'DAE3F3' } });
    expect(deck.resolveCellFill('s1-2/c0,0')).toBe(hdr);
    const run = deck.resolveRun('s1-2/c0,0/p0/r0');
    expect(run.bold).toMatchObject({ value: true, source: 'tableStyle' });
    expect(run.colour.value?.rgb).toBe('FFFFFF');
    expect(run.colour.source).toBe('tableStyle');
    expect(run.fonts.latin).toMatchObject({ value: 'Calibri', source: 'tableStyle' });
    const body = deck.resolveRun('s1-2/c1,0/p0/r0');
    expect(body.bold.source).toBe('builtInDefault');
    expect(body.colour.value?.rgb).toBe('000000');
    expect(deck.warnings).toEqual([]);
  });

  it('uses fillRef and lastRow, and ignores banding without the flag', () => {
    const deck = deckFor(styled('lastRow="1" firstRow="on"'));
    expect(deck.resolveCellFill('s1-2/c3,1').value).toMatchObject({
      type: 'solid',
      colour: { rgb: 'ED7D31' },
    });
    expect(deck.resolveCellFill('s1-2/c3,1').source).toBe('tableStyle');
    expect(deck.resolveCellFill('s1-2/c1,0').value).toMatchObject({ colour: { rgb: 'FFFFFF' } });
  });

  it('prefers the cell own fill', () => {
    const deck = deckFor(styled('firstRow="1"'), {
      '0,0': '<a:tcPr><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:tcPr>',
    });
    const fill = deck.resolveCellFill('s1-2/c0,0');
    expect(fill.value).toMatchObject({ type: 'solid', colour: { rgb: 'FF0000' } });
    expect(fill.source).toBe('shape');
  });

  it('reports an unresolvable own fill as unknown', () => {
    const deck = deckFor(styled('firstRow="1"'), {
      '0,0': '<a:tcPr><a:solidFill><a:srgbClr val="nope"/></a:solidFill></a:tcPr>',
    });
    expect(deck.resolveCellFill('s1-2/c0,0').source).toBe('unknown');
  });

  it('warns for an unknown table style and yields no fill', () => {
    const deck = deckFor(styled('firstRow="1"', '{00000000-0000-0000-0000-000000000000}'));
    const reason =
      'table style {00000000-0000-0000-0000-000000000000} not defined in deck (possibly built-in)';
    expect(deck.resolveCellFill('s1-2/c0,0')).toEqual({
      value: undefined,
      source: 'unknown',
      reason,
    });
    const run = deck.resolveRun('s1-2/c0,0/p0/r0');
    for (const leaf of [run.bold, run.italic, run.colour, run.fonts.latin])
      expect(leaf).toMatchObject({ value: undefined, source: 'unknown', reason });
    expect(deck.warnings.some((w) => w.code === 'TABLE_STYLE_MISSING')).toBe(true);
  });

  it('lets explicit cell and run properties win over a missing table style', () => {
    const deck = deckFor(styled('firstRow="1"', '{00000000-0000-0000-0000-000000000000}'), {
      '0,0': '<a:tcPr><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:tcPr>',
    });
    expect(deck.resolveCellFill('s1-2/c0,0')).toMatchObject({ source: 'shape' });
    const loaded = loadDeck(
      openPackage(
        buildDeck({
          slides: [
            {
              xml: tableSlide(rows4, styled('firstRow="1"', '{AB}')).replace(
                '<a:rPr lang="en-US"/>',
                '<a:rPr lang="en-US" b="1"><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill><a:latin typeface="Arial"/></a:rPr>',
              ),
            },
          ],
          tableStyles: TABLE_STYLES,
        }),
      ),
    );
    const run = loaded.resolveRun('s1-2/c0,0/p0/r0');
    expect(run.bold).toMatchObject({ value: true, source: 'run' });
    expect(run.colour.value?.rgb).toBe('00FF00');
    expect(run.fonts.latin).toMatchObject({ value: 'Arial', source: 'run' });
    expect(run.italic.source).toBe('unknown');
  });

  it('reads explicit typefaces from tcTxStyle/a:font', () => {
    const styles = TABLE_STYLES.replace(
      '<a:firstRow><a:tcTxStyle b="on"><a:fontRef idx="minor"><a:prstClr val="black"/></a:fontRef>',
      '<a:firstRow><a:tcTxStyle b="on"><a:font><a:latin typeface="Verdana"/><a:ea typeface="MS Gothic"/></a:font>',
    );
    expect(styles).not.toBe(TABLE_STYLES);
    const deck = loadDeck(
      openPackage(
        buildDeck({
          slides: [{ xml: tableSlide(rows4, styled('firstRow="1"')) }],
          tableStyles: styles,
        }),
      ),
    );
    const run = deck.resolveRun('s1-2/c0,0/p0/r0');
    expect(run.fonts.latin).toMatchObject({ value: 'Verdana', source: 'tableStyle' });
    expect(run.fonts.eastAsian).toMatchObject({ value: 'MS Gothic', source: 'tableStyle' });
  });

  it('survives a corrupt tableStyles part with a warning', () => {
    const deck = loadDeck(
      openPackage(
        buildDeck({
          slides: [{ xml: tableSlide(rows4, styled('firstRow="1"')) }],
          tableStyles: '<a:tblStyleLst><unclosed>',
        }),
      ),
    );
    expect(() => deck.resolveCellFill('s1-2/c0,0')).not.toThrow();
    expect(() => deck.resolveRun('s1-2/c0,0/p0/r0')).not.toThrow();
    expect(
      deck.warnings.some((w) => w.code === 'BAD_REFERENCE' && /XML_MALFORMED/.test(w.detail)),
    ).toBe(true);
  });

  it('warns when the deck has no tableStyles part', () => {
    const deck = loadDeck(
      openPackage(buildDeck({ slides: [{ xml: tableSlide(rows4, styled('firstRow="1"')) }] })),
    );
    expect(deck.resolveCellFill('s1-2/c0,0').source).toBe('unknown');
    expect(deck.warnings.map((w) => w.code)).toContain('TABLE_STYLE_MISSING');
  });

  it('has no style layer without a tableStyleId', () => {
    const deck = deckFor('firstRow="1"');
    expect(deck.resolveCellFill('s1-2/c0,0')).toMatchObject({
      value: { type: 'none' },
      source: 'builtInDefault',
    });
    expect(deck.warnings).toEqual([]);
  });

  it('throws MODEL_ID_NOT_FOUND for ids that are not cells', () => {
    const deck = deckFor(styled('firstRow="1"'));
    for (const id of ['s1-2', 's1-2/c9,9', 's1-2/c0,0/p0', 'bogus'])
      expect(() => deck.resolveCellFill(id)).toThrowError(
        expect.objectContaining({ code: ErrorCode.MODEL_ID_NOT_FOUND }),
      );
  });

  it('resolves every run of the corpus table deck', async () => {
    const corpus = await generateCorpus();
    const bytes = corpus.find((d) => d.name === 'table')!.bytes;
    const deck = loadDeck(openPackage(bytes));
    let runs = 0;
    for (const slide of deck.slides)
      for (const shape of slide.shapes)
        for (const c of shape.table?.cells ?? []) {
          deck.resolveCellFill(c.id);
          for (const p of c.paragraphs)
            for (const r of p.runs) {
              expect(() => deck.resolveRun(r.id)).not.toThrow();
              runs++;
            }
        }
    expect(runs).toBeGreaterThan(0);
  });
});

describe('column banding and corners', () => {
  it('bands columns and applies corner cells', () => {
    const styles =
      `<?xml version="1.0"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
      `<a:tblStyle styleId="${GUID}">` +
      '<a:band1V><a:tcStyle><a:fill><a:solidFill><a:srgbClr val="111111"/></a:solidFill></a:fill></a:tcStyle></a:band1V>' +
      '<a:band2V><a:tcStyle><a:fill><a:solidFill><a:srgbClr val="222222"/></a:solidFill></a:fill></a:tcStyle></a:band2V>' +
      '<a:nwCell><a:tcStyle><a:fill><a:solidFill><a:srgbClr val="AA0000"/></a:solidFill></a:fill></a:tcStyle></a:nwCell>' +
      '<a:neCell><a:tcStyle><a:fill><a:solidFill><a:srgbClr val="00AA00"/></a:solidFill></a:fill></a:tcStyle></a:neCell>' +
      '<a:swCell><a:tcStyle><a:fill><a:solidFill><a:srgbClr val="0000AA"/></a:solidFill></a:fill></a:tcStyle></a:swCell>' +
      '<a:seCell><a:tcStyle><a:fill><a:solidFill><a:srgbClr val="AAAA00"/></a:solidFill></a:fill></a:tcStyle></a:seCell>' +
      '</a:tblStyle></a:tblStyleLst>';
    const three = [
      ['a', 'b', 'c', 'd'],
      ['e', 'f', 'g', 'h'],
      ['i', 'j', 'k', 'l'],
    ];
    const deck = loadDeck(
      openPackage(
        buildDeck({
          slides: [
            {
              xml: tableSlide(
                three,
                styled('firstRow="1" lastRow="1" firstCol="1" lastCol="1" bandCol="1" bandRow="0"'),
              ),
            },
          ],
          tableStyles: styles,
        }),
      ),
    );
    const rgb = (id: string) => {
      const v = deck.resolveCellFill(id).value;
      return v?.type === 'solid' ? v.colour.rgb : v?.type;
    };
    expect(rgb('s1-2/c0,0')).toBe('AA0000');
    expect(rgb('s1-2/c0,3')).toBe('00AA00');
    expect(rgb('s1-2/c2,0')).toBe('0000AA');
    expect(rgb('s1-2/c2,3')).toBe('AAAA00');
    expect(rgb('s1-2/c1,1')).toBe('111111');
    expect(rgb('s1-2/c1,2')).toBe('222222');
    expect(rgb('s1-2/c1,0')).toBe('none');
  });
});

describe('hyperlink colour', () => {
  const link = (rPr: string, tail = ''): Deck =>
    loadDeck(
      openPackage(
        buildDeck({
          slides: [
            {
              xml:
                `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}` +
                '<p:sp><p:nvSpPr><p:cNvPr id="4" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>' +
                `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r>${rPr}<a:t>x</a:t></a:r>${tail}</a:p></p:txBody></p:sp>` +
                '</p:spTree></p:cSld></p:sld>',
            },
          ],
        }),
      ),
    );

  it('uses the theme hlink colour without an explicit run colour', () => {
    const run = link('<a:rPr><a:hlinkClick r:id="rId9"/></a:rPr>').resolveRun('s1-4/p0/r0');
    expect(run.colour.value?.rgb).toBe('0563C1');
    expect(run.colour.source).toBe('theme');
    expect(run.colour.value?.ref).toEqual({ kind: 'scheme', name: 'hlink' });
  });

  it('keeps an explicit run colour', () => {
    const run = link(
      '<a:rPr><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill><a:hlinkClick r:id="rId9"/></a:rPr>',
    ).resolveRun('s1-4/p0/r0');
    expect(run.colour.value?.rgb).toBe('00FF00');
    expect(run.colour.source).toBe('run');
  });
});

describe('CJK script detection', () => {
  it('counts Han as Jpan when the run holds kana, whatever the language', () => {
    expect(detectScript('日本語のテキスト', undefined).script).toBe('Jpan');
    expect(detectScript('日本語', 'zh-CN').script).toBe('Hans');
    expect(detectScript('日本語ひら', 'zh-CN').script).toBe('Jpan');
  });
  it('treats zh-Hant and zh-MO as Hant, case-insensitively', () => {
    for (const l of ['zh-Hant', 'ZH-MO', 'zh-TW', 'zh-HK', 'zh-hant-tw'])
      expect(detectScript('漢字', l).script).toBe('Hant');
  });
});
