import { buildDeck, DEFAULT_LAYOUT, sp, txBody } from './deck-builder.js';
import { patch } from './opc-patch.js';
import { NSDECL, GP } from './shape-deck.js';
import { PNG, REL, timing } from './structure-decks.js';

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export const run = (t: string, rPr = '<a:rPr lang="en-US"/>'): string =>
  `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;

/** A rectangle with geometry, fill, outline and optional text. */
export const rect = (
  id: number,
  x: number,
  y: number,
  cx: number,
  cy: number,
  extra = '<a:solidFill><a:schemeClr val="accent1"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>',
  text = '',
): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Box ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${extra}</p:spPr>` +
  (text ? txBody(text) : '') +
  '</p:sp>';

export const connector = (
  id: number,
  prst: string,
  b: { x: number; y: number; cx: number; cy: number },
  st: number | null,
  end: number | null,
  xfrmAttrs = '',
): string =>
  `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="Connector ${id}"/><p:cNvCxnSpPr>` +
  (st !== null ? `<a:stCxn id="${st}" idx="3"/>` : '') +
  (end !== null ? `<a:endCxn id="${end}" idx="1"/>` : '') +
  `</p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm${xfrmAttrs}><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></a:xfrm>` +
  `<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom><a:ln w="9525"><a:solidFill><a:srgbClr val="333333"/></a:solidFill></a:ln></p:spPr></p:cxnSp>`;

export const picture = (id: number, rId: string, crop = ''): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}" descr="A picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rId}"/>${crop}<a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="7000000" y="3000000"/><a:ext cx="2000000" cy="1000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

export const group = (id: number, inner: string): string =>
  `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="Group ${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
  '<p:grpSpPr><a:xfrm><a:off x="0" y="4000000"/><a:ext cx="2000000" cy="1000000"/><a:chOff x="0" y="0"/><a:chExt cx="1000000" cy="500000"/></a:xfrm></p:grpSpPr>' +
  `${inner}</p:grpSp>`;

const title = (t: string): string =>
  sp({ id: 2, name: 'Title 1', ph: { type: 'title' }, inner: txBody(`<a:p>${run(t)}</a:p>`) });

export const BOX_TEXT =
  `<a:p>${run('Up 12%', '<a:rPr lang="en-US" sz="2400" b="1"/>')}${run(' on $4.5m', '<a:rPr lang="en-US" sz="2400"/>')}<a:br><a:rPr lang="en-US"/></a:br>${run('Next')}</a:p>` +
  `<a:p>${run('Second')}</a:p>`;

export const SLIDE1_BODY =
  title('Revenue 2026') +
  rect(4, 1000000, 1000000, 3000000, 1000000, undefined, BOX_TEXT) +
  rect(5, 5000000, 1000000, 2000000, 1000000, '') +
  connector(6, 'straightConnector1', { x: 4000000, y: 1500000, cx: 1000000, cy: 0 }, 4, 5) +
  connector(7, 'bentConnector3', { x: 4000000, y: 1400000, cx: 1000000, cy: 200000 }, 4, 5) +
  group(8, rect(9, 100000, 100000, 200000, 100000, '')) +
  picture(10, 'rIdImg');

const sld = (tree: string, tail = ''): string =>
  `${XML_DECL}<p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${tail}</p:sld>`;

/** Title-and-content layout that also has date, footer and slide-number placeholders. */
export const FOOTER_LAYOUT = DEFAULT_LAYOUT.replace(
  '</p:spTree>',
  '<p:sp><p:nvSpPr><p:cNvPr id="4" name="Date Placeholder 3"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="dt" sz="half" idx="10"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:fld id="{11111111-1111-4111-A111-111111111111}" type="datetimeFigureOut"><a:rPr lang="en-US"/><a:t>12/3/2026</a:t></a:fld><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="5" name="Footer Placeholder 4"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="ftr" sz="quarter" idx="11"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="6" name="Slide Number Placeholder 5"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldNum" sz="quarter" idx="12"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:fld id="{22222222-2222-4222-A222-222222222222}" type="slidenum"><a:rPr lang="en-US"/><a:t>‹#›</a:t></a:fld><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>' +
    '</p:spTree>',
).replace('<p:cSld name="Title and Content">', '<p:cSld name="Title and Content (footer)">');

export const TITLE_LAYOUT = DEFAULT_LAYOUT.replace('type="obj"', 'type="title"').replace(
  '<p:ph type="title"/>',
  '<p:ph type="ctrTitle"/>',
);

/** Footer placeholder on a slide, inheriting position from the layout. */
export const slideNumberPh = (id: number, n: number): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Slide Number Placeholder ${id - 1}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldNum" sz="quarter" idx="12"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:fld id="{33333333-3333-4333-A333-333333333333}" type="slidenum"><a:rPr lang="en-US"/><a:t>${n}</a:t></a:fld><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`;
export const footerPh = (id: number, text: string): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Footer Placeholder ${id - 1}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="ftr" sz="quarter" idx="11"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="1000"/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;

export interface EditDeckOptions {
  /** Extra shapes for slide 2. */
  slide2?: string;
  /** Layouts (index 0 = default layout used by slides 1-2). */
  layouts?: string[];
  /** Layout index per slide (1-based slide → 0-based layout). */
  slideLayouts?: number[];
  /** Extra slides (raw spTree content). */
  more?: Array<{ body: string; layout?: number }>;
}

/**
 * Two slides: slide 1 has a title placeholder, a text box (s1-4) with formatted runs, a plain
 * box (s1-5), a straight (s1-6) and an elbow (s1-7) connector between them, a group (s1-8)
 * scaling its child (s1-9) by 2, a picture (s1-10) and animation timing on s1-5.
 */
export function buildEditDeck(o: EditDeckOptions = {}): Uint8Array {
  const slides = [
    { xml: sld(SLIDE1_BODY, timing([5])), layout: o.slideLayouts?.[0] ?? 0 },
    {
      xml: sld(
        title('Second slide') + rect(4, 1000000, 1000000, 3000000, 1000000) + (o.slide2 ?? ''),
      ),
      layout: o.slideLayouts?.[1] ?? 0,
    },
    ...(o.more ?? []).map((m) => ({ xml: sld(m.body), layout: m.layout ?? 0 })),
  ];
  const bytes = buildDeck({ slides, ...(o.layouts ? { layouts: o.layouts } : {}) });
  return patch(bytes)
    .add('ppt/media/image1.png', PNG)
    .defaultType('png', 'image/png')
    .rel('ppt/slides/slide1.xml', 'rIdImg', REL.image, '../media/image1.png')
    .bytes();
}
