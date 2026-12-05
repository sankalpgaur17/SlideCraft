import { buildDeck, DEFAULT_LAYOUT } from '../../../pptx-core/test/helpers/deck-builder.js';
import { patch } from '../../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../../pptx-core/test/helpers/shape-deck.js';
import { PNG, REL } from '../../../pptx-core/test/helpers/structure-decks.js';

const rPr = (font: string, sz: number, extra = '') =>
  `<a:rPr lang="en-US" sz="${sz}" dirty="0">${extra}<a:latin typeface="${font}"/></a:rPr>`;

/** A Canva-style text box: own position, `txBox`, one paragraph per text. */
export function canvaBox(
  id: number,
  x: number,
  y: number,
  texts: string[],
  font: string,
  sz: number,
  o: { cx?: number; cy?: number; fill?: string; style?: string; noFill?: boolean } = {},
): string {
  const paras = texts
    .map(
      (t) => `<a:p><a:pPr algn="l"/><a:r>${rPr(font, sz, o.fill ?? '')}<a:t>${t}</a:t></a:r></a:p>`,
    )
    .join('');
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${o.cx ?? 6000000}" cy="${o.cy ?? 330000}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${o.noFill === false ? '' : '<a:noFill/>'}</p:spPr>` +
    (o.style ?? '') +
    `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`
  );
}

export const tile = (id: number, x: number, y: number) =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Image ${id}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="2000000" cy="1500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

const BLANK_LAYOUT = DEFAULT_LAYOUT.replace(/<p:sp>[^]*<\/p:sp>/, '')
  .replace('type="obj"', 'type="blank"')
  .replace('name="Title and Content"', 'name="Blank"');

/** Title placeholder with a fill of its own: promoting a text box to it would change its look. */
const FILLED_TITLE_LAYOUT = DEFAULT_LAYOUT.replace(
  '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/>',
  '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:solidFill><a:srgbClr val="FFEEAA"/></a:solidFill></p:spPr>',
).replace('name="Title and Content"', 'name="Filled title"');

const BLACK = '<a:solidFill><a:srgbClr val="000000"/></a:solidFill>';
/** Shape style whose text colour is white: text without its own colour turns white in that box. */
const WHITE_TEXT_STYLE =
  '<p:style><a:lnRef idx="0"><a:scrgbClr r="0" g="0" b="0"/></a:lnRef><a:fillRef idx="0"><a:scrgbClr r="0" g="0" b="0"/></a:fillRef><a:effectRef idx="0"><a:scrgbClr r="0" g="0" b="0"/></a:effectRef><a:fontRef idx="minor"><a:srgbClr val="FFFFFF"/></a:fontRef></p:style>';

/**
 * A deck as Canva exports it.
 * 1: no title; big "Montserrat Bold" heading (s1-2), three per-line body boxes (s1-3..5).
 * 2: four tiled pictures (s2-2..5), "Poppins SemiBold" word boxes (s2-6, s2-7), large text low on the slide (s2-8).
 * 3: blank layout with text (s3-2). 4: layout whose title has a fill (s4-2), two lines that
 * merge into a box whose shape style colours text white (s4-3, s4-4).
 */
export function buildCanvaDeck(): Uint8Array {
  const s1 =
    canvaBox(2, 600000, 400000, ['Quarterly Review'], 'Montserrat Bold', 4400, { cy: 800000 }) +
    canvaBox(3, 600000, 2000000, ['Revenue grew 12% to ₹4.5 crore'], 'Open Sans', 1800) +
    canvaBox(4, 600000, 2330000, ['Two new offices opened'], 'Open Sans', 1800) +
    canvaBox(5, 600000, 2660000, ['Hiring plan on track'], 'Open Sans', 1800);
  const s2 =
    tile(2, 1000000, 1000000) +
    tile(3, 3000000, 1000000) +
    tile(4, 1000000, 2500000) +
    tile(5, 3000000, 2500000) +
    canvaBox(6, 6000000, 1000000, ['Hello'], 'Poppins SemiBold', 2000, { cx: 700000 }) +
    canvaBox(7, 6750000, 1000000, ['world'], 'Poppins SemiBold', 2000, { cx: 700000 }) +
    canvaBox(8, 600000, 5000000, ['Big closing line'], 'Open Sans', 4000, { cy: 700000 });
  const s3 = canvaBox(2, 600000, 600000, ['Thank you'], 'Open Sans', 3600);
  const s4 =
    canvaBox(2, 600000, 400000, ['Filled'], 'Open Sans', 4000, { cy: 700000, noFill: false }) +
    canvaBox(3, 600000, 3000000, ['Line one'], 'Open Sans', 1800, {
      fill: BLACK,
      style: WHITE_TEXT_STYLE,
    }) +
    canvaBox(4, 600000, 3330000, ['Line two'], 'Open Sans', 1800);
  const bytes = buildDeck({
    layouts: [DEFAULT_LAYOUT, BLANK_LAYOUT, FILLED_TITLE_LAYOUT],
    slides: [
      { xml: slideXml(s1) },
      { xml: slideXml(s2) },
      { xml: slideXml(s3), layout: 1 },
      { xml: slideXml(s4), layout: 2 },
    ],
  });
  return patch(bytes)
    .add('ppt/media/image1.png', PNG)
    .defaultType('png', 'image/png')
    .rel('ppt/slides/slide2.xml', 'rIdImg', REL.image, '../media/image1.png')
    .bytes();
}
