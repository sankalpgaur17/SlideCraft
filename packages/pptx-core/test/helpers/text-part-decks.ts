import { buildDeck, sp, txBody } from './deck-builder.js';
import { patch } from './opc-patch.js';
import { GP, NSDECL } from './shape-deck.js';
import { PNG, REL } from './structure-decks.js';

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const CT = 'application/vnd.openxmlformats-officedocument';
const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';

const r = (t: string, rPr = '<a:rPr lang="en-US"/>'): string => `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;

/** Notes slide whose body holds the given raw paragraphs. */
export const notesOf = (paras: string): string =>
  `${XML_DECL}<p:notes ${NSDECL}><p:cSld><p:spTree>${GP}` +
  sp({ id: 2, name: 'Slide Image', ph: { type: 'sldImg' } }) +
  sp({ id: 3, name: 'Notes', ph: { type: 'body', idx: 1 }, inner: txBody(paras) }) +
  '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>';

const title = (paras: string): string =>
  `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/>${paras}</c:rich></c:tx><c:overlay val="0"/></c:title>`;

/** Chart part with a rich-text chart title, a rich axis title and a cell-linked axis title. */
export const CHART_XML =
  `${XML_DECL}<c:chartSpace xmlns:c="${C}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart>` +
  title(
    `<a:p><a:pPr><a:defRPr sz="1400"/></a:pPr>${r('Sales ', '<a:rPr lang="en-US" b="1"/>')}${r('2026 Acme')}</a:p>`,
  ) +
  '<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>' +
  `<c:valAx><c:axId val="1"/>${title(`<a:p>${r('Revenue (Acme)')}</a:p>`)}</c:valAx>` +
  '<c:catAx><c:axId val="2"/><c:title><c:tx><c:strRef><c:f>Sheet1!$A$1</c:f></c:strRef></c:tx></c:title></c:catAx>' +
  '</c:plotArea></c:chart></c:chartSpace>';

const chartFrame = (id: number): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Chart ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  '<p:xfrm><a:off x="5000000" y="1500000"/><a:ext cx="3000000" cy="2000000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">' +
  `<c:chart xmlns:c="${C}" r:id="rIdChart"/></a:graphicData></a:graphic></p:graphicFrame>`;

const pic = (id: number, descr: string): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Logo" descr="${descr}"/><p:cNvPicPr><a:picLocks noChangeAspect="1" noMove="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="rIdImg"/><a:srcRect l="10000" r="5000"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  '<p:spPr><a:xfrm><a:off x="100000" y="100000"/><a:ext cx="1000000" cy="500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';

const slide = (tree: string): string =>
  `${XML_DECL}<p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

/**
 * Slide 1: title "Acme results", a text box (s1-3) "Acme grew 12% at acme.com", a chart (s1-4,
 * chart1.xml titled "Sales 2026 Acme"), a locked picture (s1-5, alt text "Acme logo", cropped).
 * Notes: "Thank Acme team" / "Acme" + line break + "next" / a slide-number field paragraph.
 * Slide 2: title "No notes here".
 */
export function buildTextPartDeck(): Uint8Array {
  const s1 =
    sp({
      id: 2,
      name: 'Title 1',
      ph: { type: 'title' },
      inner: txBody(`<a:p>${r('Acme results')}</a:p>`),
    }) +
    sp({
      id: 3,
      name: 'Text 2',
      xfrm: { x: 500000, y: 3000000, cx: 4000000, cy: 1000000 },
      inner: txBody(`<a:p>${r('Acme grew 12% at acme.com')}</a:p>`),
    }) +
    chartFrame(4) +
    pic(5, 'Acme logo');
  const notes = notesOf(
    `<a:p>${r('Thank ')}${r('Acme', '<a:rPr lang="en-US" i="1"/>')}${r(' team')}</a:p>` +
      `<a:p>${r('Acme')}<a:br><a:rPr lang="en-US"/></a:br>${r('next')}</a:p>` +
      '<a:p><a:fld id="{44444444-4444-4444-A444-444444444444}" type="slidenum"><a:rPr lang="en-US"/><a:t>1</a:t></a:fld></a:p>',
  );
  const s2 = sp({
    id: 2,
    name: 'Title 1',
    ph: { type: 'title' },
    inner: txBody(`<a:p>${r('No notes here')}</a:p>`),
  });
  const bytes = buildDeck({ slides: [{ xml: slide(s1), notes }, { xml: slide(s2) }] });
  return patch(bytes)
    .add('ppt/charts/chart1.xml', CHART_XML, `${CT}.drawingml.chart+xml`)
    .rel('ppt/slides/slide1.xml', 'rIdChart', REL.chart, '../charts/chart1.xml')
    .add('ppt/media/image1.png', PNG)
    .defaultType('png', 'image/png')
    .rel('ppt/slides/slide1.xml', 'rIdImg', REL.image, '../media/image1.png')
    .bytes();
}
