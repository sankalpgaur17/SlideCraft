import { buildDeck } from '../../../pptx-core/test/helpers/deck-builder.js';
import { FOOTER_LAYOUT, slideNumberPh } from '../../../pptx-core/test/helpers/edit-decks.js';
import { makePng } from '../../../pptx-core/test/helpers/images.js';
import { patch } from '../../../pptx-core/test/helpers/opc-patch.js';
import { GP, NSDECL } from '../../../pptx-core/test/helpers/shape-deck.js';
import { REL } from '../../../pptx-core/test/helpers/structure-decks.js';

const IN = 914400;
const sld = (tree: string): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

const r = (t: string, rPr = ''): string =>
  `<a:r><a:rPr lang="en-US"${rPr ? ` ${rPr}` : ''}/><a:t>${t}</a:t></a:r>`;
const rf = (t: string, attrs: string, inner: string): string =>
  `<a:r><a:rPr lang="en-US" ${attrs}>${inner}</a:rPr><a:t>${t}</a:t></a:r>`;
const body = (paras: string): string => `<p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody>`;
const ph = (id: number, name: string, phXml: string, paras: string): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${phXml}</p:nvPr></p:nvSpPr><p:spPr/>${body(paras)}</p:sp>`;
const boxAt = (id: number, x: number, y: number, cx: number, cy: number, paras: string): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Box ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>${body(paras)}</p:sp>`;
const picAt = (id: number, rId: string, x: number, y: number, cx: number, cy: number): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Photo ${id}" descr="Team photo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;

const comic = '<a:latin typeface="Comic Sans MS"/>';
const offBlue = '<a:solidFill><a:srgbClr val="4070C0"/></a:solidFill>';

/** Slide texts, for tests that look for them. */
export const MESSY_TEXT = {
  title1: 'Quarterly review',
  revenue: 'Revenue grew 12% to ₹4.5 crore',
  agenda: 'Agenda',
  photos: 'Our team',
};

/**
 * A 3-slide deck with something for every Make it professional step:
 * 1: title in Comic Sans MS, body text in Arial at 28 pt with an off-theme blue run, a
 *    slide number (s1-20).
 * 2: title, an empty body placeholder (s2-3), three boxes whose left edges are 0.02 in apart
 *    (s2-4..6), a text box parked fully off the slide on the right (s2-7) and two overlapping
 *    text boxes (s2-8, s2-9); no slide number.
 * 3: title and a 4:3 photo stretched into a 2 × 1.2 in box (s3-4); no slide number.
 */
export function buildMessyDeck(o: { slideNumber?: boolean } = {}): Uint8Array {
  const s1 = sld(
    ph(
      2,
      'Title 1',
      '<p:ph type="title"/>',
      `<a:p>${rf(MESSY_TEXT.title1, 'sz="4000"', comic)}</a:p>`,
    ) +
      ph(
        3,
        'Content Placeholder 2',
        '<p:ph idx="1"/>',
        `<a:p>${rf(MESSY_TEXT.revenue, 'sz="2800"', '<a:latin typeface="Arial"/>')}</a:p>` +
          `<a:p>${rf('Margins held steady', 'sz="2800"', `${offBlue}<a:latin typeface="Arial"/>`)}</a:p>`,
      ) +
      (o.slideNumber === false ? '' : slideNumberPh(20, 1)),
  );
  const s2 = sld(
    ph(2, 'Title 1', '<p:ph type="title"/>', `<a:p>${r(MESSY_TEXT.agenda)}</a:p>`) +
      ph(3, 'Content Placeholder 2', '<p:ph idx="1"/>', '<a:p><a:endParaRPr lang="en-US"/></a:p>') +
      boxAt(4, 1000000, 1800000, 3000000, 600000, `<a:p>${r('Plan')}</a:p>`) +
      boxAt(5, 1018288, 2600000, 3000000, 600000, `<a:p>${r('Build')}</a:p>`) +
      boxAt(6, 990000, 3400000, 3000000, 600000, `<a:p>${r('Launch')}</a:p>`) +
      boxAt(7, 12500000, 2000000, 2000000, 600000, `<a:p>${r('Parked note')}</a:p>`) +
      boxAt(8, 6000000, 4500000, 3000000, 800000, `<a:p>${r('Overlap one')}</a:p>`) +
      boxAt(9, 6500000, 4700000, 3000000, 800000, `<a:p>${r('Overlap two')}</a:p>`),
  );
  const s3 = sld(
    ph(2, 'Title 1', '<p:ph type="title"/>', `<a:p>${r(MESSY_TEXT.photos)}</a:p>`) +
      picAt(4, 'rIdP', 4 * IN, 2 * IN, 2 * IN, Math.round(1.2 * IN)),
  );
  const base = buildDeck({
    layouts: [FOOTER_LAYOUT],
    slides: [{ xml: s1 }, { xml: s2 }, { xml: s3 }],
  });
  return patch(base)
    .defaultType('png', 'image/png')
    .add('ppt/media/image1.png', makePng(800, 600, { seed: 7 }))
    .rel('ppt/slides/slide3.xml', 'rIdP', REL.image, '../media/image1.png')
    .bytes();
}
