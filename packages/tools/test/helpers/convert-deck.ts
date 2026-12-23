import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import { buildDeck, sp, txBody } from '../../../pptx-core/test/helpers/deck-builder.js';
import { GP, NSDECL } from '../../../pptx-core/test/helpers/shape-deck.js';
import { OpcPatch } from '../../../pptx-core/test/helpers/opc-patch.js';
import { notesXml, PNG, REL } from '../../../pptx-core/test/helpers/structure-decks.js';

export { PNG };
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const p = (runs: string, pPr = ''): string => `<a:p>${pPr}${runs}</a:p>`;
export const r = (t: string, attrs = '', inner = ''): string =>
  `<a:r><a:rPr lang="en-US"${attrs}${inner ? `>${inner}</a:rPr>` : '/>'}<a:t>${t}</a:t></a:r>`;
const bullet = '<a:buChar char="&#8226;"/>';
const plain = '<a:pPr marL="0" indent="0"><a:buNone/></a:pPr>';
const bu = (lvl: number): string =>
  `<a:pPr marL="${342900 + lvl * 342900}" indent="-285750" lvl="${lvl}">${bullet}</a:pPr>`;
const num = (lvl: number, start = 1): string =>
  `<a:pPr marL="${342900 + lvl * 342900}" indent="-285750" lvl="${lvl}"><a:buAutoNum type="arabicPeriod"${start === 1 ? '' : ` startAt="${start}"`}/></a:pPr>`;
const title = (id: number, t: string): string =>
  sp({ id, name: `Title ${id}`, ph: { type: 'title' }, inner: txBody(p(r(t))) });
const body = (id: number, paras: string, y = 1500000): string =>
  sp({
    id,
    name: `Body ${id}`,
    ph: { idx: 1 },
    xfrm: { x: 500000, y, cx: 8000000, cy: 2600000 },
    inner: txBody(paras),
  });
const pic = (id: number, rId: string, x: number, y: number, alt = 'Company chart'): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}"${alt ? ` descr="${alt}"` : ''}/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="914400" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

/** A table of rows; a cell is text or `{ t, span, rowSpan, hMerge, vMerge }`. */
export type Cell =
  string | { t: string; span?: number; rowSpan?: number; hMerge?: boolean; vMerge?: boolean };
export const tbl = (id: number, rows: Cell[][], y = 2000000): string => {
  const cols = Math.max(...rows.map((x) => x.length));
  const tc = (c: Cell): string => {
    const o = typeof c === 'string' ? { t: c } : c;
    const attrs =
      (o.span ? ` gridSpan="${o.span}"` : '') +
      (o.rowSpan ? ` rowSpan="${o.rowSpan}"` : '') +
      (o.hMerge ? ' hMerge="1"' : '') +
      (o.vMerge ? ' vMerge="1"' : '');
    return `<a:tc${attrs}><a:txBody><a:bodyPr/><a:lstStyle/>${p(o.t ? r(o.t) : '<a:endParaRPr lang="en-US"/>')}</a:txBody><a:tcPr/></a:tc>`;
  };
  return (
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
    `<p:xfrm><a:off x="500000" y="${y}"/><a:ext cx="6000000" cy="${rows.length * 370840}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/>` +
    `<a:tblGrid>${Array.from({ length: cols }, () => '<a:gridCol w="2000000"/>').join('')}</a:tblGrid>` +
    rows.map((row) => `<a:tr h="370840">${row.map(tc).join('')}</a:tr>`).join('') +
    '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>'
  );
};
const sld = (tree: string, hidden = false): string =>
  `${XML_DECL}<p:sld ${NSDECL}${hidden ? ' show="0"' : ''}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

/**
 * A deck for the Markdown and Excel tools: formatting, links, nested bullets, numbered lists,
 * Markdown specials, tables with numbers and merged cells, a picture, notes and a hidden slide.
 */
export function buildConvertDeck(): Uint8Array {
  const s1 = sld(
    title(2, 'Q3 Review: Plan #1') +
      body(
        3,
        p(
          r('Grow ', ' b="1"') +
            r('revenue', ' i="1"') +
            r(' by 12% - see ') +
            `<a:r><a:rPr lang="en-US"><a:hlinkClick r:id="rIdLink1"/></a:rPr><a:t>our site</a:t></a:r>`,
          bu(0),
        ) +
          p(r('North region'), bu(1)) +
          p(r('Use *stars*, _under_ and [brackets] | pipes'), bu(1)) +
          p(r('Deep point'), bu(2)) +
          p(r('Hire two people'), bu(0)) +
          p(r('Step one'), num(0)) +
          p(r('Step two'), num(0)) +
          p(r('Detail of step two'), bu(1)) +
          p(r('Step three'), num(0)) +
          p(r('1. looks like a list'), plain) +
          p(r('# not a heading'), plain) +
          p(r('- or a rule') + `<a:br/>` + r('second line'), plain),
      ),
  );
  const s2 = sld(
    title(2, 'Numbers') +
      tbl(5, [
        ['Region', 'Sales', 'Growth', 'Code'],
        ['North', '₹1,200', '12.5%', '007'],
        ['South', '2,50,000', '-3%', '+91 98765'],
        ['West', '(450)', '1.5', 'Q3'],
      ]) +
      tbl(
        6,
        [
          [{ t: 'Merged heading', span: 2 }, { t: '', hMerge: true }, 'Total'],
          [{ t: 'Tall', rowSpan: 2 }, 'a', '1'],
          [{ t: '', vMerge: true }, 'b', '2'],
        ],
        3600000,
      ),
  );
  const s3 = sld(title(2, 'Hidden idea') + body(3, p(r('Secret plan'))), true);
  const s4 = sld(
    title(2, 'Picture slide') +
      pic(4, 'rIdImg', 600000, 1500000) +
      pic(5, 'rIdImg', 2600000, 1500000, '') +
      body(3, p(r('Caption text')), 3000000),
  );
  const base = buildDeck({
    slides: [
      { xml: s1, notes: notesXml('Open with the numbers\nThen the plan') },
      { xml: s2 },
      { xml: s3 },
      { xml: s4 },
    ],
  });
  return new OpcPatch(base)
    .defaultType('png', 'image/png')
    .add('ppt/media/image1.png', PNG)
    .rel('ppt/slides/slide4.xml', 'rIdImg', REL.image, '../media/image1.png')
    .rel('ppt/slides/slide1.xml', 'rIdLink1', REL.hyperlink, 'https://example.com/a(b)', true)
    .bytes();
}

const DGM = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/diagramData';
const smartArtFrame = (id: number): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Process diagram"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  '<p:xfrm><a:off x="500000" y="3800000"/><a:ext cx="6000000" cy="1500000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/diagram">' +
  '<dgm:relIds xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" r:dm="rIdDm" r:lo="rIdDm" r:qs="rIdDm" r:cs="rIdDm"/></a:graphicData></a:graphic></p:graphicFrame>';
const DGM_DATA = (items: string[]): string =>
  `${XML_DECL}<dgm:dataModel xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dgm:ptLst><dgm:pt modelId="{0}" type="doc"/>` +
  items
    .map(
      (t, i) =>
        `<dgm:pt modelId="{${i + 1}}"><dgm:t><a:bodyPr/><a:p><a:r><a:t>${t}</a:t></a:r></a:p></dgm:t></dgm:pt>`,
    )
    .join('') +
  '<dgm:pt modelId="{99}" type="pres"><dgm:t><a:bodyPr/><a:p><a:r><a:t>layout noise</a:t></a:r></a:p></dgm:t></dgm:pt></dgm:ptLst></dgm:dataModel>';

/** The convert deck plus a slide 5 with a native chart ("Revenue by region") and a SmartArt. */
export function buildConvertDeckWithObjects(): Uint8Array {
  const slide5 = sld(title(2, 'Charts and diagrams') + smartArtFrame(9));
  const base = buildDeck({
    slides: [{ xml: sld(title(2, 'Start') + body(3, p(r('Intro')))) }, { xml: slide5 }],
  });
  const patched = new OpcPatch(base)
    .add(
      'ppt/diagrams/data1.xml',
      DGM_DATA(['Plan', 'Build &amp; test', 'Ship']),
      'application/vnd.openxmlformats-officedocument.drawingml.diagramData+xml',
    )
    .rel('ppt/slides/slide2.xml', 'rIdDm', DGM, '../diagrams/data1.xml')
    .bytes();
  const edit = beginEdit(loadDeck(openPackage(patched)));
  edit.apply([
    {
      op: 'createChart',
      slide: 1,
      bounds: { x: 500000, y: 2500000, cx: 6000000, cy: 3000000 },
      chartType: 'column',
      title: 'Revenue by region',
      categories: ['North', 'South'],
      series: [
        { name: 'Q1', values: [10, 14.5] },
        { name: 'Q2', values: [12, 9] },
      ],
    },
  ]);
  return edit.write();
}
