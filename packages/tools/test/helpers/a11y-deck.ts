import { buildDeck, sp, txBody } from '../../../pptx-core/test/helpers/deck-builder.js';
import { patch } from '../../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../../pptx-core/test/helpers/shape-deck.js';
import { PNG, REL } from '../../../pptx-core/test/helpers/structure-decks.js';

const DECORATIVE =
  '<a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext></a:extLst>';

/** Text run without a language (the deck has no default language either). */
const r = (t: string, rPr = ''): string =>
  `<a:r>${rPr ? `<a:rPr${rPr}/>` : ''}<a:t>${t}</a:t></a:r>`;
const p = (runs: string): string => `<a:p>${runs}</a:p>`;

export const a11yTitle = (id: number, t: string): string =>
  sp({ id, name: 'Title', ph: { type: 'title' }, inner: txBody(p(r(t))) });
const text = (id: number, y: number, paras: string, name = `Text ${id}`): string =>
  sp({
    id,
    name,
    xfrm: { x: 600000, y, cx: 6000000, cy: 600000 },
    inner: txBody(paras),
  });
export const a11yPicture = (id: number, attrs: string, inner = ''): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}"${attrs}>${inner}</p:cNvPr><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="8000000" y="${id * 300000}"/><a:ext cx="900000" cy="900000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

/** A one-column table: two rows, header cell text styled with `headRPr`. */
export const a11yTable = (id: number, headRPr: string, tblPr = ''): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  `<p:xfrm><a:off x="600000" y="${id * 400000}"/><a:ext cx="3000000" cy="740000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>${tblPr}` +
  '<a:tblGrid><a:gridCol w="3000000"/></a:tblGrid>' +
  `<a:tr h="370000"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${p(r('Region', ` lang="en-GB"${headRPr}`))}</a:txBody><a:tcPr/></a:tc></a:tr>` +
  `<a:tr h="370000"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${p(r('North', ' lang="en-GB"'))}</a:txBody><a:tcPr/></a:tc></a:tr>` +
  '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>';

/**
 * A deck with one of each accessibility problem (no default language anywhere):
 * 1 "Overview": picture without alt text (s1-3), decorative picture (s1-4), alt text that is a
 *   file name (s1-5); text box s1-6 with Latin text without a language ("Plain words") and
 *   Devanagari text without one; a "click here" link (s1-7).
 * 2 "Overview" (duplicate title): table s2-3 with a bold first row and no header flag, table
 *   s2-4 with a plain first row; 9 pt text (s2-5); light grey text on white (s2-6).
 * 3 no title. 4 "Agenda": a text box (s4-2) is read before the title (s4-3).
 * Latin text elsewhere is marked en-GB, so en-GB is the deck's Latin language.
 */
export function buildA11yDeck(): Uint8Array {
  const s1 =
    a11yTitle(2, 'Overview') +
    a11yPicture(3, '') +
    a11yPicture(4, '', DECORATIVE) +
    a11yPicture(5, ' descr="image5.png"') +
    text(6, 2000000, p(r('Plain words')) + p(r('नमस्ते दुनिया'))) +
    text(
      7,
      3000000,
      p(
        r('For details ', ' lang="en-GB"') +
          '<a:r><a:rPr lang="en-GB"><a:hlinkClick r:id="rIdLink"/></a:rPr><a:t>click here</a:t></a:r>',
      ),
    );
  const s2 =
    a11yTitle(2, 'overview ') +
    a11yTable(3, ' b="1"') +
    a11yTable(4, '') +
    text(5, 4200000, p(r('Small print', ' lang="en-GB" sz="900"'))) +
    text(
      6,
      5000000,
      p(
        `<a:r><a:rPr lang="en-GB"><a:solidFill><a:srgbClr val="CCCCCC"/></a:solidFill></a:rPr><a:t>Faint text</a:t></a:r>`,
      ),
    );
  const s3 = text(2, 1000000, p(r('No title here', ' lang="en-GB"')));
  const s4 =
    text(2, 3000000, p(r('Body first', ' lang="en-GB"'))) +
    a11yTitle(3, 'Agenda').replace('<a:t>', '<a:t>').replace('<a:r>', '<a:r><a:rPr lang="en-GB"/>');
  const base = buildDeck({
    slides: [s1, s2, s3, s4].map((b) => ({ xml: slideXml(b) })),
  });
  return patch(base)
    .replace('ppt/presentation.xml', / lang="en-US"/g, '')
    .replace('ppt/slideMasters/slideMaster1.xml', / lang="en-US"/g, '')
    .add('ppt/media/image1.png', PNG)
    .defaultType('png', 'image/png')
    .rel('ppt/slides/slide1.xml', 'rIdImg', REL.image, '../media/image1.png')
    .rel('ppt/slides/slide1.xml', 'rIdLink', REL.hyperlink, 'https://example.com/', true)
    .bytes();
}
