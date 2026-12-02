import { describe, expect, it } from 'vitest';
import { ErrorCode, openPackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import { elementOf } from '../src/model/shapes.js';
import type { Shape } from '../src/model/types.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';
import { generateCorpus } from './helpers/corpus.js';

const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const GP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
const slideXml = (body: string, decl = NSDECL, extra = ''): string =>
  `<?xml version="1.0"?><p:sld ${decl}${extra}><p:cSld><p:spTree>${GP}${body}</p:spTree></p:cSld></p:sld>`;
const deckOf = (body: string, extra = '') =>
  loadDeck(openPackage(buildDeck({ slides: [{ xml: slideXml(body, NSDECL, extra) }] })));
const corpus = async (name: string) =>
  loadDeck(openPackage((await generateCorpus()).find((d) => d.name === name)!.bytes));
const para = (inner: string) => `<a:p>${inner}</a:p>`;
const run = (t: string) => `<a:r><a:t>${t}</a:t></a:r>`;
const grp = (id: number, inner: string) =>
  `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="G${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:grpSp>`;

describe('shape tree', () => {
  it('reads tables', async () => {
    const shapes = (await corpus('table')).slides[0]!.shapes;
    const t = shapes.filter((s) => s.kind === 'table');
    expect(t).toHaveLength(1);
    expect(t[0]!.table!.rows).toBe(4);
    expect(t[0]!.table!.cols).toBe(5);
    expect(t[0]!.table!.cells[0]!.id).toMatch(/^s1-\d+\/c0,0$/);
    expect(t[0]!.table!.cells[0]!.paragraphs[0]!.runs[0]!.text).toBe('r0c0');
    expect(t[0]!.paragraphs).toEqual([]);
  });

  it('reads charts and reports them skipped', async () => {
    const deck = await corpus('charts');
    const charts = deck.slides.flatMap((s) => s.shapes).filter((s) => s.kind === 'chart');
    expect(charts.length).toBeGreaterThan(0);
    expect(charts[0]!.chartPart).toMatch(/^\/ppt\/charts\//);
    expect(deck.skipped.find((k) => k.shapeId === charts[0]!.id)).toMatchObject({
      kind: 'chart',
      reason: 'chart internals not modelled',
    });
  });

  it('reads pictures', async () => {
    const shapes = (await corpus('images')).slides[0]!.shapes;
    expect(shapes.some((s) => s.kind === 'picture')).toBe(true);
  });

  it('nests groups', () => {
    const inner = grp(20, sp({ id: 21, name: 'c' }));
    const deck = deckOf(grp(10, sp({ id: 11, name: 'a' }) + sp({ id: 12, name: 'b' }) + inner));
    const g = deck.slides[0]!.shapes[0]!;
    expect(g.kind).toBe('group');
    expect(g.children).toHaveLength(3);
    expect(g.children[0]!.parentId).toBe(g.id);
    const ng = g.children[2]!;
    expect(ng.kind).toBe('group');
    expect(ng.children[0]!.parentId).toBe(ng.id);
    expect(deck.getShape('s1-21').name).toBe('c');
  });

  it('disambiguates duplicate ids stably', () => {
    const xml = sp({ id: 5, name: 'x' }) + sp({ id: 5, name: 'y' });
    const ids = (d: ReturnType<typeof deckOf>) => d.slides[0]!.shapes.map((s) => s.id);
    expect(ids(deckOf(xml))).toEqual(['s1-5', 's1-5~2']);
    expect(ids(deckOf(xml))).toEqual(ids(deckOf(xml)));
  });

  it('is independent of namespace prefixes', () => {
    const body = sp({ id: 2, name: 'a', inner: txBody(para(run('hi'))) });
    const plain = deckOf(body);
    const renamed = loadDeck(
      openPackage(
        buildDeck({
          slides: [
            {
              xml: slideXml(body, NSDECL)
                .replace(/<(\/?)p:/g, '<$1ns0:')
                .replace(/<(\/?)a:/g, '<$1ns1:')
                .replace('xmlns:p=', 'xmlns:ns0=')
                .replace('xmlns:a=', 'xmlns:ns1='),
            },
          ],
        }),
      ),
    );
    expect(JSON.stringify(renamed.slides[0]!.shapes)).toBe(JSON.stringify(plain.slides[0]!.shapes));
    expect(renamed.slides[0]!.shapes[0]!.paragraphs[0]!.runs[0]!.text).toBe('hi');
  });

  const ac = (req: string) =>
    `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">` +
    `<mc:Choice Requires="${req}">${sp({ id: 7, name: 'choice' })}</mc:Choice>` +
    `<mc:Fallback><p:pic><p:nvPicPr><p:cNvPr id="8" name="fb"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill/><p:spPr/></p:pic></mc:Fallback></mc:AlternateContent>`;

  it('resolves AlternateContent', () => {
    const a = deckOf(ac('p14')).slides[0]!.shapes;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: 'shape', alternateContent: true, name: 'choice' });
    const b = deckOf(ac('xyz')).slides[0]!.shapes;
    expect(b[0]).toMatchObject({ kind: 'picture', alternateContent: true, name: 'fb' });
    const none = deckOf(
      '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="q"/></mc:AlternateContent>',
    );
    expect(none.slides[0]!.shapes).toEqual([]);
  });

  it('models runs, fields and breaks', () => {
    const deck = deckOf(
      sp({
        id: 2,
        name: 'a',
        inner: txBody(
          `<a:p><a:pPr lvl="2"/>${run('one')}<a:br/><a:fld id="{1}" type="slidenum"><a:t>3</a:t></a:fld></a:p>`,
        ),
      }),
    );
    const p = deck.slides[0]!.shapes[0]!.paragraphs[0]!;
    expect(p.level).toBe(2);
    expect(p.runs.map((r) => r.kind)).toEqual(['text', 'break', 'field']);
    expect(p.runs[1]!.text).toBe('\n');
    expect(p.runs[2]!.fieldType).toBe('slidenum');
    expect(deck.getRun('s1-2/p0/r0').text).toBe('one');
    expect(deck.getParagraph('s1-2/p0')).toBe(p);
    expect(elementOf.get(p)).toBeDefined();
  });

  it('throws MODEL_ID_NOT_FOUND for unknown ids', () => {
    const deck = deckOf(sp({ id: 2, name: 'a' }));
    for (const f of [
      () => deck.getShape('s99-1'),
      () => deck.getShape('garbage'),
      () => deck.getParagraph('s1-2/p9'),
      () => deck.getRun('s1-2/p0/r0'),
    ])
      expect(f).toThrowError(expect.objectContaining({ code: ErrorCode.MODEL_ID_NOT_FOUND }));
  });

  const frame = (id: number, uri: string, inner = '') =>
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="f${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm/><a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;

  it('treats SmartArt, OLE and unknown frames as skipped', () => {
    const deck = deckOf(
      frame(2, 'http://schemas.openxmlformats.org/drawingml/2006/diagram') +
        frame(3, 'http://schemas.openxmlformats.org/presentationml/2006/ole') +
        frame(4, 'urn:other') +
        '<p:contentPart><p:nvContentPartPr><p:cNvPr id="5" name="cp"/></p:nvContentPartPr></p:contentPart>',
    );
    const s = deck.slides[0]!.shapes;
    expect(s.map((x) => x.kind)).toEqual(['smartart', 'ole', 'unknown', 'unknown']);
    expect(s[0]!.paragraphs).toHaveLength(0);
    expect(deck.skipped.map((k) => k.reason)).toEqual([
      'SmartArt not modelled',
      'embedded object not modelled',
      'unknown element graphicFrame',
      'unknown element contentPart',
    ]);
  });

  it('reads the decorative mark', () => {
    const pic = (id: number, val: string) =>
      `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="p"><a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="${val}"/></a:ext></a:extLst></p:cNvPr><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill/><p:spPr/></p:pic>`;
    const deck = deckOf(pic(2, '1') + pic(3, '0') + sp({ id: 4, name: 'plain' }));
    expect(deck.slides[0]!.shapes.map((s) => s.decorative)).toEqual([true, false, false]);
  });

  it('detects media pictures and placeholders', () => {
    const pic = (id: number, nvPr: string) =>
      `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="p" descr="alt" title="t" hidden="1"/><p:cNvPicPr/><p:nvPr>${nvPr}</p:nvPr></p:nvPicPr><p:blipFill/><p:spPr/></p:pic>`;
    const deck = deckOf(
      pic(2, '<a:videoFile r:link="rId9"/>') +
        pic(
          3,
          '<p:extLst><p:ext uri="x"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"/></p:ext></p:extLst>',
        ) +
        pic(4, '') +
        sp({ id: 6, name: 'ph', ph: { idx: 3 } }) +
        sp({ id: 7, name: 'ph2', ph: { type: 'bogus' } }) +
        '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="9" name="c"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr></p:cxnSp>',
    );
    const s = deck.slides[0]!.shapes;
    expect(s.map((x) => x.kind)).toEqual([
      'media', 'media', 'picture', 'shape', 'shape', 'connector',
    ]); // prettier-ignore
    expect(s[0]).toMatchObject({ altText: 'alt', altTitle: 't', hidden: true });
    expect(s[3]!.placeholder).toEqual({ type: 'obj', idx: 3, sz: null, orient: null });
    expect(s[4]!.placeholder!.type).toBe('obj');
    expect(deck.skipped.filter((k) => k.reason === 'media not modelled')).toHaveLength(2);
  });

  it('models table spans', () => {
    const tc = (attrs: string, t: string) =>
      `<a:tc${attrs}><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${run(t)}</a:p></a:txBody></a:tc>`;
    const deck = deckOf(
      frame(
        2,
        'http://schemas.openxmlformats.org/drawingml/2006/table',
        `<a:tbl><a:tblGrid><a:gridCol w="1"/><a:gridCol w="1"/></a:tblGrid><a:tr h="1">${tc(' gridSpan="2" rowSpan="x"', 'a')}${tc(' hMerge="1"', '')}</a:tr><a:tr h="1">${tc(' vMerge="1"', '')}${tc('', 'd')}</a:tr></a:tbl>`,
      ),
    );
    const t = deck.slides[0]!.shapes[0]!.table!;
    expect(t.cells.map((c) => [c.gridSpan, c.rowSpan, c.hMerge, c.vMerge])).toEqual([
      [2, 1, false, false],
      [1, 1, true, false],
      [1, 1, false, true],
      [1, 1, false, false],
    ]);
    expect(deck.getParagraph('s1-2/c1,1/p0').runs[0]!.text).toBe('d');
  });

  it('warns on dangling chart references', () => {
    const chartFrame = (id: number, attrs: string) =>
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="c"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"${attrs}/></a:graphicData></a:graphic></p:graphicFrame>`;
    const deck = deckOf(chartFrame(2, ' r:id="rId99"') + chartFrame(3, ''));
    expect(deck.warnings).toEqual([]);
    const shapes = deck.slides[0]!.shapes;
    expect(shapes.map((x) => x.chartPart)).toEqual([null, null]);
    const w = deck.warnings.filter((x) => x.code === 'BAD_REFERENCE');
    expect(w).toHaveLength(2);
    expect(w[0]!.part).toBe(deck.slides[0]!.partName);
    expect(w[0]!.detail).toContain('rId99');
    void deck.slides[0]!.shapes;
    expect(deck.warnings).toHaveLength(2);
  });

  it('counts duplicate ids across nesting levels', () => {
    const deck = deckOf(sp({ id: 5, name: 'a' }) + grp(9, sp({ id: 5, name: 'b' })));
    const g = deck.slides[0]!.shapes[1]!;
    expect(deck.slides[0]!.shapes[0]!.id).toBe('s1-5');
    expect(g.children[0]!.id).toBe('s1-5~2');
  });

  it('uses the fallback when Requires mixes known and unknown prefixes', () => {
    const shapes = deckOf(ac('p14 xyz')).slides[0]!.shapes;
    expect(shapes[0]).toMatchObject({ kind: 'picture', name: 'fb' });
  });

  it('is lazy and cached', () => {
    const deck = deckOf(sp({ id: 2, name: 'a' }));
    const s: readonly Shape[] = deck.slides[0]!.shapes;
    expect(deck.slides[0]!.shapes).toBe(s);
  });
});
