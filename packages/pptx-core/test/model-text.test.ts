import { describe, expect, it } from 'vitest';
import { ErrorCode, openPackage } from '../src/index.js';
import { addRelationship } from '../src/internal.js';
import { loadDeck } from '../src/model/deck.js';
import type { Deck } from '../src/model/deck.js';
import type { DeckSpec } from './helpers/deck-builder.js';
import { buildDeck, DEFAULT_LAYOUT, DEFAULT_MASTER, sp, txBody } from './helpers/deck-builder.js';
import { generateCorpus } from './helpers/corpus.js';

const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const GP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
const slideXml = (body: string): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${body}</p:spTree></p:cSld></p:sld>`;
const deckOf = (body: string, spec: Partial<DeckSpec> = {}): Deck =>
  loadDeck(openPackage(buildDeck({ slides: [{ xml: slideXml(body) }], ...spec })));
const p = (runs: string, pPr = ''): string => `<a:p>${pPr}${runs}</a:p>`;
const r = (t: string, rPr = ''): string => `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;
const title = (inner: string, lstStyle = ''): string =>
  sp({ id: 2, name: 'Title 1', ph: { type: 'title' }, inner: txBody(inner, { lstStyle }) });
const body = (inner: string, opts: { lstStyle?: string } = {}): string =>
  sp({ id: 3, name: 'Content 2', ph: { idx: 1 }, inner: txBody(inner, opts) });
const textBox = (inner: string, extra = ''): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="4" name="TextBox 3"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>${extra}${txBody(inner)}</p:sp>`;

describe('resolveRun', () => {
  it('resolves a plain title run from the master title style and the theme', () => {
    const deck = deckOf(title(p(r('Hello'))));
    const run = deck.resolveRun('s1-2/p0/r0');
    expect(run.text).toBe('Hello');
    expect(run.size).toMatchObject({ value: 44, source: 'masterTextStyle' });
    expect(run.size.part).toBe('/ppt/slideMasters/slideMaster1.xml');
    expect(run.effectiveFont).toMatchObject({ value: 'Calibri Light', source: 'theme' });
    expect(run.fonts.latin).toMatchObject({ value: 'Calibri Light', source: 'theme' });
    expect(run.colour.value?.rgb).toBe('000000');
    expect(run.colour.source).toBe('masterTextStyle');
    expect(run.colour.value?.ref).toEqual({ kind: 'scheme', name: 'tx1' });
    expect(run.script).toBe('Latn');
    expect(run.mixedScript).toBe(false);
    expect(run.hyperlink).toBeNull();
    expect(run.highlight).toMatchObject({ value: null, source: 'builtInDefault' });
    expect(run.renderedSize).toBe(44);
    expect(Object.isFrozen(run)).toBe(true);
    expect(Object.isFrozen(run.size)).toBe(true);
    expect(deck.resolveRun('s1-2/p0/r0')).toBe(run);
    expect(deck.warnings).toEqual([]);
  });

  it('uses the level of a body paragraph', () => {
    const deck = deckOf(body(p(r('Sub'), '<a:pPr lvl="1"/>')));
    expect(deck.resolveRun('s1-3/p0/r0').size).toMatchObject({
      value: 24,
      source: 'masterTextStyle',
    });
    expect(deck.resolveRun('s1-3/p0/r0').effectiveFont.value).toBe('Calibri');
  });

  it('prefers run properties and falls back to built-in defaults', () => {
    const deck = deckOf(body(p(r('Big', '<a:rPr sz="3200" b="1"/>'))));
    const run = deck.resolveRun('s1-3/p0/r0');
    expect(run.size).toMatchObject({ value: 32, source: 'run', part: '/ppt/slides/slide1.xml' });
    expect(run.bold).toMatchObject({ value: true, source: 'run' });
    expect(run.italic).toEqual({ value: false, source: 'builtInDefault' });
    expect(run.underline).toEqual({ value: 'none', source: 'builtInDefault' });
    expect(run.strike).toEqual({ value: 'noStrike', source: 'builtInDefault' });
    expect(run.caps).toEqual({ value: 'none', source: 'builtInDefault' });
    expect(run.baseline).toEqual({ value: 0, source: 'builtInDefault' });
    expect(run.lang).toMatchObject({ value: 'en-US', source: 'presentationDefault' });
  });

  it('reads run attributes', () => {
    const deck = deckOf(
      body(
        p(
          r(
            'x',
            '<a:rPr lang="fr-FR" i="true" b="0" u="sng" strike="sngStrike" cap="small" baseline="30000"><a:highlight><a:srgbClr val="FFFF00"/></a:highlight><a:latin typeface="Georgia"/><a:sym typeface="Wingdings"/></a:rPr>',
          ),
        ),
      ),
    );
    const run = deck.resolveRun('s1-3/p0/r0');
    expect(run.lang).toMatchObject({ value: 'fr-FR', source: 'run' });
    expect(run.italic.value).toBe(true);
    expect(run.bold).toMatchObject({ value: false, source: 'run' });
    expect(run.underline.value).toBe('sng');
    expect(run.strike.value).toBe('sngStrike');
    expect(run.caps.value).toBe('small');
    expect(run.baseline.value).toBe(0.3);
    expect(run.highlight.value?.rgb).toBe('FFFF00');
    expect(run.highlight.source).toBe('run');
    expect(run.fonts.latin).toMatchObject({ value: 'Georgia', source: 'run' });
    expect(run.effectiveFont).toMatchObject({ value: 'Georgia', source: 'run' });
    expect(run.fonts.symbol).toMatchObject({ value: 'Wingdings', source: 'run' });
  });

  it('applies layout and shape list styles in order', () => {
    const layout = DEFAULT_LAYOUT.replace(
      '<p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>',
      '<p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle><a:lvl1pPr><a:defRPr sz="3600"/></a:lvl1pPr></a:lstStyle>',
    );
    expect(layout).not.toBe(DEFAULT_LAYOUT);
    const a = deckOf(body(p(r('L'))), { layouts: [layout] });
    expect(a.resolveRun('s1-3/p0/r0').size).toMatchObject({
      value: 36,
      source: 'layout',
      part: '/ppt/slideLayouts/slideLayout1.xml',
    });
    const b = deckOf(
      body(p(r('S')), { lstStyle: '<a:lvl1pPr><a:defRPr sz="2000"/></a:lvl1pPr>' }),
      { layouts: [layout] },
    );
    expect(b.resolveRun('s1-3/p0/r0').size).toMatchObject({ value: 20, source: 'shapeListStyle' });
    // defPPr is used after the level entry of the same list
    const c = deckOf(
      body(p(r('D')), { lstStyle: '<a:defPPr><a:defRPr sz="1000" i="1"/></a:defPPr>' }),
      { layouts: [layout] },
    );
    expect(c.resolveRun('s1-3/p0/r0').size).toMatchObject({ value: 10, source: 'shapeListStyle' });
  });

  it('uses the master placeholder list style', () => {
    const master = DEFAULT_MASTER.replace(
      '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Click to edit Master title style',
      '<p:txBody><a:bodyPr/><a:lstStyle><a:lvl1pPr><a:defRPr sz="5000"/></a:lvl1pPr></a:lstStyle><a:p><a:r><a:rPr lang="en-US"/><a:t>Click to edit Master title style',
    );
    expect(master).not.toBe(DEFAULT_MASTER);
    const deck = deckOf(title(p(r('T'))), { master });
    expect(deck.resolveRun('s1-2/p0/r0').size).toMatchObject({ value: 50, source: 'master' });
  });

  it('resolves text boxes through the presentation default and p:style', () => {
    const a = deckOf(textBox(p(r('Box'))));
    const run = a.resolveRun('s1-4/p0/r0');
    expect(run.size).toMatchObject({
      value: 18,
      source: 'presentationDefault',
      part: '/ppt/presentation.xml',
    });
    expect(run.effectiveFont).toMatchObject({ value: 'Calibri', source: 'theme' });
    const style =
      '<p:style><a:lnRef idx="0"><a:schemeClr val="accent1"/></a:lnRef><a:fillRef idx="0"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="major"><a:schemeClr val="accent2"/></a:fontRef></p:style>';
    const b = deckOf(textBox(p(r('Styled')), style));
    const s = b.resolveRun('s1-4/p0/r0');
    expect(s.effectiveFont).toMatchObject({ value: 'Calibri Light', source: 'shapeStyle' });
    expect(s.colour.source).toBe('shapeStyle');
    expect(s.colour.value?.rgb).toBe('ED7D31');
    expect(s.size.source).toBe('presentationDefault');
  });

  it('skips a fontRef without colour or with idx="none"', () => {
    const style = (idx: string, clr = '') =>
      `<p:style><a:lnRef idx="0"/><a:fillRef idx="0"/><a:effectRef idx="0"/><a:fontRef idx="${idx}">${clr}</a:fontRef></p:style>`;
    const minor = deckOf(textBox(p(r('m')), style('minor'))).resolveRun('s1-4/p0/r0');
    expect(minor.effectiveFont).toMatchObject({ value: 'Calibri', source: 'shapeStyle' });
    expect(minor.colour.source).toBe('presentationDefault');
    const none = deckOf(textBox(p(r('n')), style('none', '<a:srgbClr val="00FF00"/>'))).resolveRun(
      's1-4/p0/r0',
    );
    expect(none.effectiveFont).toMatchObject({ value: 'Calibri', source: 'theme' });
    expect(none.colour).toMatchObject({ source: 'shapeStyle', value: { rgb: '00FF00' } });
  });

  it('falls back to built-in size and theme minor font without any text style', () => {
    const deck = deckOf(textBox(p(r('Bare'))), {
      presentation: (l) =>
        `<p:presentation ${NSDECL}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>${l}</p:presentation>`,
    });
    const run = deck.resolveRun('s1-4/p0/r0');
    expect(run.size).toEqual({ value: 18, source: 'builtInDefault' });
    expect(run.fonts.latin).toMatchObject({ value: 'Calibri', source: 'theme' });
    expect(run.colour.source).toBe('unknown');
    expect(run.colour.reason).toBeTruthy();
    expect(run.fonts.symbol.source).toBe('unknown');
    expect(run.lang.source).toBe('unknown');
    expect(run.lang.reason).toBeTruthy();
  });

  it('scales the rendered size by normAutofit fontScale', () => {
    const deck = deckOf(
      sp({
        id: 3,
        name: 'Content 2',
        ph: { idx: 1 },
        inner: `<p:txBody><a:bodyPr><a:normAutofit fontScale="62500"/></a:bodyPr><a:lstStyle/>${p(r('Shrunk', '<a:rPr sz="3200"/>'))}</p:txBody>`,
      }),
    );
    const run = deck.resolveRun('s1-3/p0/r0');
    expect(run.size.value).toBe(32);
    expect(run.renderedSize).toBe(20);
  });

  it('detects Devanagari in a mixed run and uses the theme script font', () => {
    const deck = deckOf(body(p(r('नमस्ते world'))));
    const run = deck.resolveRun('s1-3/p0/r0');
    expect(run.script).toBe('Deva');
    expect(run.mixedScript).toBe(true);
    expect(run.effectiveFont).toMatchObject({ value: 'Mangal', source: 'theme' });
    expect(run.fonts.complexScript).toMatchObject({
      value: undefined,
      source: 'unknown',
      reason: 'theme minor cs typeface is empty',
    });
  });

  it('resolves Arabic runs in rtl paragraphs', () => {
    const deck = deckOf(body(p(r('مرحبا بالعالم'), '<a:pPr rtl="1"/>')));
    expect(deck.resolveParagraph('s1-3/p0').rtl).toMatchObject({
      value: true,
      source: 'paragraph',
    });
    const run = deck.resolveRun('s1-3/p0/r0');
    expect(run.script).toBe('Arab');
    expect(run.mixedScript).toBe(false);
    expect(run.effectiveFont).toMatchObject({ value: 'Times New Roman', source: 'theme' });
  });

  it('detects other scripts', () => {
    const deck = deckOf(
      body(
        p(
          r('שלום') +
            r('สวัสดี') +
            r('こんにちは') +
            r('한국어') +
            r('中文') +
            r('Привет') +
            r('123 !'),
        ) + p(r('中文', '<a:rPr lang="zh-TW"/>') + r('中文', '<a:rPr lang="ja-JP"/>') + r('')),
      ),
    );
    const scripts = [0, 1, 2, 3, 4, 5, 6].map((i) => deck.resolveRun(`s1-3/p0/r${i}`).script);
    expect(scripts).toEqual(['Hebr', 'Thai', 'Jpan', 'Hang', 'Hans', 'other', 'Latn']);
    expect([0, 1, 2].map((i) => deck.resolveRun(`s1-3/p1/r${i}`).script)).toEqual([
      'Hant',
      'Jpan',
      'Latn',
    ]);
    // Japanese uses the east Asian slot; the theme's ea typeface is empty, so its Jpan font applies
    expect(deck.resolveRun('s1-3/p0/r2').effectiveFont).toMatchObject({
      value: 'Yu Gothic',
      source: 'theme',
    });
    // Hebrew has no script font in the theme → unknown
    const he = deck.resolveRun('s1-3/p0/r0').effectiveFont;
    expect(he.source).toBe('unknown');
    expect(he.reason).toBeTruthy();
    // Cyrillic uses the latin slot
    expect(deck.resolveRun('s1-3/p0/r5').effectiveFont.value).toBe('Calibri');
  });

  it('reports the font as unknown when the theme is missing', () => {
    const deck = deckOf(title(p(r('No theme'))), { omitTheme: true });
    const run = deck.resolveRun('s1-2/p0/r0');
    expect(run.effectiveFont.source).toBe('unknown');
    expect(run.effectiveFont.reason).toBeTruthy();
    expect(run.fonts.latin.source).toBe('unknown');
    expect(run.size.value).toBe(44);
    expect(run.colour.source).toBe('unknown');
  });

  it('resolves hyperlinks through the slide relationships', () => {
    const pkg = openPackage(
      buildDeck({
        slides: [
          {
            xml: slideXml(
              body(
                p(
                  r('link', '<a:rPr><a:hlinkClick r:id="rId2"/></a:rPr>') +
                    r('dangling', '<a:rPr><a:hlinkClick r:id="rId9"/></a:rPr>') +
                    r(
                      'jump',
                      '<a:rPr><a:hlinkClick r:id="rId3" action="ppaction://hlinksldjump"/></a:rPr>',
                    ) +
                    r(
                      'action',
                      '<a:rPr><a:hlinkClick r:id="" action="ppaction://hlinkshowjump?jump=nextslide"/></a:rPr>',
                    ),
                ),
              ),
            ),
          },
        ],
      }),
    );
    expect(
      addRelationship(
        pkg,
        '/ppt/slides/slide1.xml',
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',
        'https://example.com/a',
        'External',
      ),
    ).toBe('rId2');
    expect(
      addRelationship(
        pkg,
        '/ppt/slides/slide1.xml',
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide',
        'slide1.xml',
      ),
    ).toBe('rId3');
    const deck = loadDeck(pkg);
    expect(deck.resolveRun('s1-3/p0/r0').hyperlink).toBe('https://example.com/a');
    expect(deck.resolveRun('s1-3/p0/r2').hyperlink).toBe('/ppt/slides/slide1.xml');
    expect(deck.resolveRun('s1-3/p0/r3').hyperlink).toBeNull();
    expect(deck.resolveRun('s1-3/p0/r1').hyperlink).toBeNull();
    expect(deck.warnings.map((w) => w.code)).toContain('BAD_REFERENCE');
  });

  it('falls back to the master body style for an unmatched placeholder', () => {
    const deck = deckOf(
      sp({ id: 5, name: 'Stray', ph: { type: 'body', idx: 7 }, inner: txBody(p(r('x'))) }),
    );
    const run = deck.resolveRun('s1-5/p0/r0');
    expect(run.size).toMatchObject({ value: 28, source: 'masterTextStyle' });
    expect(deck.warnings.map((w) => w.code)).toContain('PLACEHOLDER_UNMATCHED');
  });

  it('uses otherStyle for footer placeholders', () => {
    const layout = DEFAULT_LAYOUT.replace(
      '</p:spTree>',
      '<p:sp><p:nvSpPr><p:cNvPr id="9" name="Footer"/><p:cNvSpPr/><p:nvPr><p:ph type="ftr" idx="11"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp></p:spTree>',
    );
    const deck = deckOf(
      sp({ id: 6, name: 'F', ph: { type: 'ftr', idx: 11 }, inner: txBody(p(r('f'))) }),
      {
        layouts: [layout],
      },
    );
    expect(deck.resolveRun('s1-6/p0/r0').size).toMatchObject({
      value: 18,
      source: 'masterTextStyle',
    });
    expect(deck.warnings).toEqual([]);
  });

  it('warns when a layout placeholder has no master counterpart', () => {
    const layout = DEFAULT_LAYOUT.replace(
      '</p:spTree>',
      '<p:sp><p:nvSpPr><p:cNvPr id="9" name="Header"/><p:cNvSpPr/><p:nvPr><p:ph type="hdr"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp></p:spTree>',
    );
    const deck = deckOf(sp({ id: 6, name: 'H', ph: { type: 'hdr' }, inner: txBody(p(r('h'))) }), {
      layouts: [layout],
    });
    deck.resolveRun('s1-6/p0/r0');
    expect(deck.warnings.map((w) => w.code)).toEqual(['PLACEHOLDER_UNMATCHED']);
  });

  it('handles fields, breaks, table cells and unknown ids', async () => {
    const deck = deckOf(
      body(
        p(
          r('a') +
            '<a:br><a:rPr sz="1200"/></a:br><a:fld id="{X}" type="slidenum"><a:rPr b="1"/><a:t>1</a:t></a:fld>',
        ),
      ),
    );
    expect(deck.resolveRun('s1-3/p0/r1').size).toMatchObject({ value: 12, source: 'run' });
    expect(deck.resolveRun('s1-3/p0/r2').bold.value).toBe(true);
    expect(() => deck.resolveRun('s1-3/p0/r9')).toThrow(
      expect.objectContaining({ code: ErrorCode.MODEL_ID_NOT_FOUND }),
    );
    expect(() => deck.resolveParagraph('s1-3/p9')).toThrow(
      expect.objectContaining({ code: ErrorCode.MODEL_ID_NOT_FOUND }),
    );
    const corpus = (await generateCorpus()).find((d) => d.name === 'table')!;
    const tdeck = loadDeck(openPackage(corpus.bytes));
    const table = tdeck.slides[0]!.shapes.find((s) => s.kind === 'table')!;
    const cell = table.table!.cells[0]!;
    const cr = tdeck.resolveRun(cell.paragraphs[0]!.runs[0]!.id);
    expect(cr.text).toBe('r0c0');
    expect(cr.size.value).toBeGreaterThan(0);
    expect(tdeck.resolveParagraph(cell.paragraphs[0]!.id).level).toBe(0);
  });

  it('treats text fills other than solid as unknown colour', () => {
    const deck = deckOf(
      body(
        p(
          r('g', '<a:rPr><a:gradFill/></a:rPr>') +
            r('n', '<a:rPr><a:solidFill><a:schemeClr val="nope"/></a:solidFill></a:rPr>'),
        ),
      ),
    );
    const g = deck.resolveRun('s1-3/p0/r0').colour;
    expect(g.source).toBe('unknown');
    expect(g.reason).toMatch(/gradFill/);
    const n = deck.resolveRun('s1-3/p0/r1').colour;
    expect(n.source).toBe('unknown');
    expect(n.reason).toBeTruthy();
  });

  it('never modifies the package', async () => {
    const { writePackage } = await import('../src/index.js');
    const bytes = buildDeck({
      slides: [{ xml: slideXml(title(p(r('Hello'))) + body(p(r('x')))) }],
    });
    const pkg = openPackage(bytes);
    const before = writePackage(pkg);
    const deck = loadDeck(pkg);
    deck.resolveRun('s1-2/p0/r0');
    deck.resolveParagraph('s1-3/p0');
    expect(writePackage(pkg)).toEqual(before);
  });
});

describe('resolveParagraph', () => {
  it('resolves bullets, spacing and alignment', () => {
    const deck = deckOf(
      body(
        p(r('a')) +
          p(r('b'), '<a:pPr><a:buNone/></a:pPr>') +
          p(
            r('c'),
            '<a:pPr algn="ctr" marL="100" indent="-50"><a:lnSpc><a:spcPct val="150000"/></a:lnSpc><a:spcBef><a:spcPts val="600"/></a:spcBef></a:pPr>',
          ),
      ),
    );
    const a = deck.resolveParagraph('s1-3/p0');
    expect(a.bullet.source).toBe('masterTextStyle');
    expect(a.bullet.value).toEqual({
      type: 'char',
      char: '•',
      font: 'Arial',
      colour: null,
      sizePct: null,
    });
    expect(a.alignment).toMatchObject({ value: 'l', source: 'masterTextStyle' });
    expect(a.marginLeft).toMatchObject({ value: 228600, source: 'masterTextStyle' });
    expect(a.indent).toMatchObject({ value: -228600, source: 'masterTextStyle' });
    expect(a.lineSpacing).toMatchObject({ value: { unit: 'pct', value: 0.9 } });
    expect(a.spaceBefore).toMatchObject({ value: { unit: 'pt', value: 10 } });
    expect(a.spaceAfter).toEqual({ value: { unit: 'pt', value: 0 }, source: 'builtInDefault' });
    expect(a.rtl).toMatchObject({ value: false, source: 'masterTextStyle' });
    expect(a.level).toBe(0);
    expect(Object.isFrozen(a)).toBe(true);
    expect(deck.resolveParagraph('s1-3/p0')).toBe(a);

    expect(deck.resolveParagraph('s1-3/p1').bullet).toMatchObject({
      value: { type: 'none' },
      source: 'paragraph',
    });
    const c = deck.resolveParagraph('s1-3/p2');
    expect(c.lineSpacing).toMatchObject({
      value: { unit: 'pct', value: 1.5 },
      source: 'paragraph',
    });
    expect(c.spaceBefore).toMatchObject({ value: { unit: 'pt', value: 6 }, source: 'paragraph' });
    expect(c.alignment).toMatchObject({ value: 'ctr', source: 'paragraph' });
    expect(c.marginLeft.value).toBe(100);
    expect(c.indent.value).toBe(-50);
  });

  it('uses built-in defaults for a bare text box', () => {
    const deck = deckOf(textBox(p(r('a'))), {
      presentation: (l) =>
        `<p:presentation ${NSDECL}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>${l}</p:presentation>`,
    });
    const para = deck.resolveParagraph('s1-4/p0');
    expect(para.alignment).toEqual({ value: 'l', source: 'builtInDefault' });
    expect(para.lineSpacing).toEqual({
      value: { unit: 'pct', value: 1 },
      source: 'builtInDefault',
    });
    expect(para.spaceBefore).toEqual({ value: { unit: 'pt', value: 0 }, source: 'builtInDefault' });
    expect(para.rtl).toEqual({ value: false, source: 'builtInDefault' });
    expect(para.bullet).toEqual({ value: { type: 'none' }, source: 'builtInDefault' });
    expect(para.indent).toEqual({ value: 0, source: 'builtInDefault' });
    expect(para.marginLeft).toEqual({ value: 0, source: 'builtInDefault' });
  });

  it('resolves auto-numbered, picture and customised bullets', () => {
    const deck = deckOf(
      body(
        p(r('a'), '<a:pPr><a:buAutoNum type="arabicPeriod" startAt="3"/></a:pPr>') +
          p(r('b'), '<a:pPr><a:buAutoNum type="romanUcPeriod"/></a:pPr>') +
          p(r('c'), '<a:pPr><a:buBlip><a:blip r:embed="rId5"/></a:buBlip></a:pPr>') +
          p(
            r('d'),
            '<a:pPr><a:buClr><a:srgbClr val="FF0000"/></a:buClr><a:buSzPct val="80000"/><a:buFont typeface="+mj-lt"/><a:buChar char="-"/></a:pPr>',
          ) +
          p(r('e'), '<a:pPr><a:buClrTx/><a:buSzTx/><a:buFontTx/></a:pPr>') +
          p(
            r('f'),
            '<a:pPr><a:lnSpc><a:spcPts val="2400"/></a:lnSpc><a:spcAft><a:spcPct val="50000"/></a:spcAft></a:pPr>',
          ),
      ),
    );
    expect(deck.resolveParagraph('s1-3/p0').bullet.value).toEqual({
      type: 'autoNumber',
      scheme: 'arabicPeriod',
      startAt: 3,
    });
    expect(deck.resolveParagraph('s1-3/p1').bullet.value).toEqual({
      type: 'autoNumber',
      scheme: 'romanUcPeriod',
      startAt: 1,
    });
    expect(deck.resolveParagraph('s1-3/p2').bullet.value).toEqual({ type: 'picture' });
    const d = deck.resolveParagraph('s1-3/p3').bullet.value;
    expect(d).toMatchObject({ type: 'char', char: '-', font: 'Calibri Light', sizePct: 0.8 });
    expect(d?.type === 'char' && d.colour?.rgb).toBe('FF0000');
    expect(deck.resolveParagraph('s1-3/p4').bullet.value).toEqual({
      type: 'char',
      char: '•',
      font: null,
      colour: null,
      sizePct: null,
    });
    const f = deck.resolveParagraph('s1-3/p5');
    expect(f.lineSpacing.value).toEqual({ unit: 'pt', value: 24 });
    expect(f.spaceAfter.value).toEqual({ unit: 'pct', value: 0.5 });
  });
});
