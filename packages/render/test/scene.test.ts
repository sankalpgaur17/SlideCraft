import { describe, expect, it } from 'vitest';
import {
  approxMeasurer,
  autoNumberLabel,
  buildScene,
  fontStack,
  layoutText,
  presetGeometry,
  sceneToSvg,
} from '../src/index.js';
import type { DrawItem, GroupItem, LayoutParagraph, LayoutRun, TextItem } from '../src/index.js';
import { box, deckWith, para, PT, run, xfrm } from './helpers/decks.js';
import { GP, NSDECL } from '../../pptx-core/test/helpers/shape-deck.js';

const opts = { measurer: approxMeasurer };
const flat = (items: readonly DrawItem[]): DrawItem[] =>
  items.flatMap((i) => (i.kind === 'group' ? [i, ...flat(i.items)] : [i]));
const texts = (items: readonly DrawItem[]): TextItem[] =>
  flat(items).filter((i): i is TextItem => i.kind === 'text');

const lrun = (text: string, size = 18): LayoutRun => ({
  text,
  font: { family: fontStack('Calibri'), size, bold: false, italic: false },
  paint: { type: 'solid', rgb: '000000', alpha: 1 },
  underline: false,
  strike: false,
  letterSpacing: 0,
  baseline: 0,
  highlight: null,
  rtl: false,
});
const lpara = (runs: LayoutRun[], o: Partial<LayoutParagraph> = {}): LayoutParagraph => ({
  runs,
  align: 'l',
  marL: 0,
  indent: 0,
  lineSpacing: undefined,
  spaceBefore: undefined,
  spaceAfter: undefined,
  bullet: null,
  rtl: false,
  emptySize: 18,
  ...o,
});
const area = { x: 0, y: 0, w: 100, h: 200, anchor: 't', wrap: true, lineReduction: 0 };

describe('text layout', () => {
  it('wraps at spaces within the width', () => {
    const r = layoutText(
      [lpara([lrun('one two three four five six seven eight')])],
      area,
      approxMeasurer,
    );
    expect(r.lines).toBeGreaterThan(2);
    for (const t of texts(r.items)) expect(t.x + t.width).toBeLessThanOrEqual(100.01);
  });
  it('does not wrap with wrap none and breaks long words otherwise', () => {
    const none = layoutText(
      [lpara([lrun('one two three four five six')])],
      { ...area, wrap: false },
      approxMeasurer,
    );
    expect(none.lines).toBe(1);
    const long = layoutText([lpara([lrun('x'.repeat(60))])], area, approxMeasurer);
    expect(long.lines).toBeGreaterThan(1);
  });
  it('breaks CJK text between letters', () => {
    const r = layoutText(
      [lpara([lrun('這是一個很長的中文句子需要換行顯示在方框內')])],
      area,
      approxMeasurer,
    );
    expect(r.lines).toBeGreaterThan(1);
  });
  it('aligns centre and right, and anchors bottom', () => {
    const c = texts(
      layoutText([lpara([lrun('Hi')], { align: 'ctr' })], area, approxMeasurer).items,
    )[0]!;
    expect(c.x + c.width / 2).toBeCloseTo(50, 0);
    const r = texts(
      layoutText([lpara([lrun('Hi')], { align: 'r' })], area, approxMeasurer).items,
    )[0]!;
    expect(r.x + r.width).toBeCloseTo(100, 0);
    const b = layoutText([lpara([lrun('Hi')])], { ...area, anchor: 'b' }, approxMeasurer);
    expect(b.y + b.h).toBeCloseTo(200, 0);
  });
  it('puts right-to-left text and its bullet on the right', () => {
    const bullet = { text: '•', font: lrun('').font, paint: lrun('').paint };
    const r = layoutText(
      [lpara([lrun('مرحبا')], { rtl: true, align: 'r', marL: 20, indent: -20, bullet })],
      area,
      approxMeasurer,
    );
    const [t, b] = texts(r.items);
    expect(t!.x + t!.width).toBeCloseTo(80, 0);
    expect(b!.x + b!.width).toBeCloseTo(100, 0);
  });
  it('keeps a bullet next to right-aligned text', () => {
    const bullet = { text: '•', font: lrun('').font, paint: lrun('').paint };
    const r = layoutText(
      [lpara([lrun('Hi')], { align: 'r', marL: 20, indent: -20, bullet })],
      area,
      approxMeasurer,
    );
    const [t, b] = texts(r.items);
    expect(t!.x + t!.width).toBeCloseTo(100, 0);
    expect(t!.x - b!.x).toBeCloseTo(20, 5);
  });
  it('draws bullets hanging at the indent and text at the margin', () => {
    const r = layoutText(
      [
        lpara([lrun('Item')], {
          marL: 20,
          indent: -20,
          bullet: { text: '•', font: lrun('').font, paint: lrun('').paint },
        }),
      ],
      area,
      approxMeasurer,
    );
    const [item, bullet] = texts(r.items);
    expect(bullet!.text).toBe('•');
    expect(bullet!.x).toBeCloseTo(0, 5);
    expect(item!.x).toBeCloseTo(20, 5);
  });
  it('honours line spacing and paragraph spacing', () => {
    const one = layoutText([lpara([lrun('a')]), lpara([lrun('b')])], area, approxMeasurer);
    const two = layoutText(
      [
        lpara([lrun('a')], { lineSpacing: { unit: 'pct', value: 2 } }),
        lpara([lrun('b')], { spaceBefore: { unit: 'pt', value: 12 } }),
      ],
      area,
      approxMeasurer,
    );
    expect(two.h).toBeCloseTo(one.h + 18 * 1.2 + 12, 5);
  });
  it('justifies all but the last line', () => {
    const r = layoutText(
      [lpara([lrun('aa bb cc dd ee ff gg hh ii jj kk ll')], { align: 'just' })],
      area,
      approxMeasurer,
    );
    const ts = texts(r.items);
    const firstLineY = ts[0]!.y;
    const first = ts.filter((t) => t.y === firstLineY);
    const last = first[first.length - 1]!;
    expect(last.x + last.width).toBeCloseTo(100, 0);
  });
});

describe('labels and geometry', () => {
  it('numbers auto lists in every scheme', () => {
    expect(autoNumberLabel('arabicPeriod', 3)).toBe('3.');
    expect(autoNumberLabel('alphaUcParenR', 2)).toBe('B)');
    expect(autoNumberLabel('romanLcPeriod', 4)).toBe('iv.');
    expect(autoNumberLabel('arabicParenBoth', 1)).toBe('(1)');
    expect(autoNumberLabel('alphaLcPlain', 27)).toBe('aa');
  });
  it('maps fonts to metric twins and script faces', () => {
    expect(fontStack('Calibri')).toMatch(/^Calibri, Carlito/);
    expect(fontStack('Calibri Light')).toContain('Carlito');
    expect(fontStack('Cambria')).toMatch(/serif$/);
    expect(fontStack('Mangal', 'Deva')).toContain('Noto Sans Devanagari');
  });
  it('knows common presets and reports unknown ones', () => {
    for (const p of [
      'roundRect',
      'ellipse',
      'chevron',
      'rightArrow',
      'star5',
      'hexagon',
      'bentConnector3',
    ])
      expect(presetGeometry(p, 100, 50).approximated).toBe(false);
    expect(presetGeometry('gear9', 100, 50).approximated).toBe(true);
  });
});

describe('buildScene', () => {
  it('draws fills, outlines and text of a shape', () => {
    const deck = deckWith(
      box(10, 20, 200, 60, {
        fill: 'D96846',
        line: '000000',
        paras: para(run('Hello world', { sz: 20 })),
      }),
    );
    const s = buildScene(deck, 1, opts);
    expect(s.width).toBe(960);
    const paths = flat(s.items).filter((i) => i.kind === 'path');
    expect(
      paths.some((p) => p.kind === 'path' && p.fill?.type === 'solid' && p.fill.rgb === 'D96846'),
    ).toBe(true);
    expect(paths.some((p) => p.kind === 'path' && p.stroke !== null)).toBe(true);
    const t = texts(s.items);
    expect(t.map((x) => x.text)).toEqual(['Hello world']);
    expect(t[0]!.font.size).toBe(20);
    expect(s.textBlocks[0]).toMatchObject({ x: 10, y: 20, lines: 1, text: 'Hello world' });
  });
  it('rotates a shape about its centre and keeps flipped text readable', () => {
    const deck = deckWith(
      box(0, 0, 100, 50, { fill: 'FF0000', rot: 90, flip: ' flipV="1"', paras: para(run('Up')) }),
    );
    const groups = flat(buildScene(deck, 1, opts).items).filter(
      (i): i is GroupItem => i.kind === 'group',
    );
    const shape = groups[0]!.transform!;
    expect(shape[0]).toBeCloseTo(0, 5);
    expect(shape[1]).toBeCloseTo(1, 5);
    expect(shape[4] + shape[0] * 50 + shape[2] * 25).toBeCloseTo(50, 5); // centre stays
    const text = groups[1]!.transform!;
    expect(text[3]).toBeCloseTo(0, 5); // rotated 270: no mirror
    expect(text[0] * text[3] - text[1] * text[2]).toBeCloseTo(1, 5);
  });
  it('turns group children about the group centre', () => {
    const grp =
      `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="5" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
      `<p:grpSpPr><a:xfrm rot="${180 * 60000}"><a:off x="0" y="0"/><a:ext cx="${200 * PT}" cy="${100 * PT}"/><a:chOff x="0" y="0"/><a:chExt cx="${200 * PT}" cy="${100 * PT}"/></a:xfrm></p:grpSpPr>` +
      box(0, 0, 50, 50, { id: 6, fill: '00FF00' }) +
      `</p:grpSp>`;
    const s = buildScene(deckWith(grp), 1, opts);
    const g = s.items[0] as GroupItem;
    expect(g.kind).toBe('group');
    expect(g.transform![0]).toBeCloseTo(-1, 5);
    expect(g.transform![4]).toBeCloseTo(200, 5);
    expect((g.items[0] as GroupItem).shapeId).toBe('s1-6');
  });
  it('draws tables with fills, borders and text', () => {
    const cell = (t: string, fill: string) =>
      `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${para(run(t, { sz: 12 }))}</a:txBody><a:tcPr><a:lnB w="12700"><a:solidFill><a:srgbClr val="333333"/></a:solidFill></a:lnB><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></a:tcPr></a:tc>`;
    const tbl =
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="7" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
      `<p:xfrm><a:off x="${10 * PT}" y="${10 * PT}"/><a:ext cx="${200 * PT}" cy="${40 * PT}"/></p:xfrm>` +
      `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid><a:gridCol w="${100 * PT}"/><a:gridCol w="${100 * PT}"/></a:tblGrid>` +
      `<a:tr h="${20 * PT}">${cell('A', 'EEEEEE')}${cell('B', 'DDDDDD')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const s = buildScene(deckWith(tbl), 1, opts);
    const all = flat(s.items);
    expect(
      all.filter((i) => i.kind === 'path' && i.fill?.type === 'solid' && i.fill.rgb === 'DDDDDD'),
    ).toHaveLength(1);
    expect(all.filter((i) => i.kind === 'path' && i.stroke)).toHaveLength(2);
    expect(texts(s.items).map((t) => t.text)).toEqual(['A', 'B']);
  });
  it('draws pictures with their crop and records missing ones', () => {
    const pic = (rId: string) =>
      `<p:pic><p:nvPicPr><p:cNvPr id="3" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rId}"/><a:srcRect l="25000" r="25000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr>${xfrm(0, 0, 100, 100)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    const s = buildScene(deckWith(pic('rIdNone')), 1, opts);
    expect(s.notes.some((n) => n.kind === 'skipped' && /picture/.test(n.reason))).toBe(true);
    expect(sceneToSvg(s)).toContain('<svg');
  });
  it('draws charts and SmartArt as labelled boxes and never throws', () => {
    const frame = (uri: string) =>
      `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="9" name="X"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
      `<p:xfrm><a:off x="0" y="0"/><a:ext cx="${100 * PT}" cy="${100 * PT}"/></p:xfrm><a:graphic><a:graphicData uri="${uri}"/></a:graphic></p:graphicFrame>`;
    const s = buildScene(
      deckWith(frame('http://schemas.openxmlformats.org/drawingml/2006/diagram')),
      1,
      opts,
    );
    expect(
      texts(s.items)
        .map((t) => t.text)
        .join(' '),
    ).toMatch(/SmartArt|Object/);
  });
  it('draws master shapes unless showMasterSp is off', () => {
    const deck = deckWith(box(0, 0, 10, 10, { fill: '111111' }));
    const withTpl = flat(buildScene(deck, 1, opts).items).length;
    const without = flat(buildScene(deck, 1, { ...opts, template: false }).items).length;
    expect(withTpl).toBeGreaterThanOrEqual(without);
  });
  it('uses the slide background', () => {
    const bg =
      '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="CDCBD6"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>';
    const s = buildScene(deckWith('', {}, bg), 1, opts);
    expect(s.background).toMatchObject({ type: 'solid', rgb: 'CDCBD6' });
    expect(() => buildScene(deckWith(''), 2, opts)).toThrow(RangeError);
  });
  it('writes well-formed SVG with escaped text', () => {
    const s = buildScene(
      deckWith(box(0, 0, 300, 50, { paras: para(run('A &amp; B &lt;C&gt;')) })),
      1,
      opts,
    );
    const svg = sceneToSvg(s, { width: 480 });
    expect(svg).toContain('width="480" height="270"');
    expect(svg).toContain('&amp;');
    expect(svg).not.toMatch(/<text[^>]*>[^<]*<C/);
    void NSDECL;
    void GP;
  });
});

describe('more shapes', () => {
  it('reads custom geometry, gradients, arrow heads and vertical text', () => {
    const cust =
      `<p:sp><p:nvSpPr><p:cNvPr id="4" name="C"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(0, 0, 100, 100)}` +
      `<a:custGeom><a:pathLst><a:path w="100" h="100"><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="100" y="0"/></a:lnTo>` +
      `<a:cubicBezTo><a:pt x="100" y="50"/><a:pt x="50" y="100"/><a:pt x="0" y="100"/></a:cubicBezTo><a:quadBezTo><a:pt x="0" y="50"/><a:pt x="10" y="10"/></a:quadBezTo>` +
      `<a:arcTo wR="10" hR="10" stAng="0" swAng="5400000"/><a:close/></a:path></a:pathLst></a:custGeom>` +
      `<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill></p:spPr></p:sp>`;
    const formula =
      `<p:sp><p:nvSpPr><p:cNvPr id="5" name="F"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(0, 0, 10, 10)}` +
      `<a:custGeom><a:pathLst><a:path w="100" h="100"><a:moveTo><a:pt x="w" y="0"/></a:moveTo></a:path></a:pathLst></a:custGeom><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill></p:spPr></p:sp>`;
    const cxn =
      `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="6" name="L"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(0, 0, 100, 0)}` +
      `<a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom><a:ln w="19050"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:prstDash val="dash"/><a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>`;
    const vert = box(200, 0, 50, 200, {
      id: 7,
      body: 'vert="vert270"',
      paras: para(run('Sideways')),
    });
    const s = buildScene(deckWith(cust + formula + cxn + vert), 1, opts);
    const all = flat(s.items);
    expect(all.some((i) => i.kind === 'path' && i.fill?.type === 'linear')).toBe(true);
    expect(all.some((i) => i.kind === 'path' && /C/.test(i.d) && /A/.test(i.d))).toBe(true);
    expect(all.some((i) => i.kind === 'path' && (i.heads?.length ?? 0) === 1)).toBe(true);
    expect(s.notes.some((n) => /formulas/.test(n.reason))).toBe(true);
    expect(texts(s.items).map((t) => t.text)).toContain('Sideways');
    const svg = sceneToSvg(s);
    expect(svg).toContain('<linearGradient');
    expect(svg).toContain('stroke-dasharray');
  });
  it('draws numbered lists, layout shapes and a missing slide number field', () => {
    const list =
      para(
        run('One'),
        '<a:pPr marL="342900" indent="-342900"><a:buAutoNum type="arabicPeriod"/></a:pPr>',
      ) +
      para(
        run('Two'),
        '<a:pPr marL="342900" indent="-342900"><a:buAutoNum type="arabicPeriod"/></a:pPr>',
      ) +
      para(
        run('Dot'),
        '<a:pPr marL="342900" indent="-342900"><a:buFont typeface="Wingdings"/><a:buChar char="§"/></a:pPr>',
      ) +
      `<a:p><a:fld id="{1}" type="slidenum"><a:rPr lang="en-US"/><a:t>‹#›</a:t></a:fld></a:p>`;
    const s = buildScene(deckWith(box(0, 0, 400, 300, { paras: list })), 1, opts);
    const t = texts(s.items).map((x) => x.text);
    expect(t).toEqual(expect.arrayContaining(['1.', '2.', 'One', 'Two', '\u25aa', '1']));
  });
});
