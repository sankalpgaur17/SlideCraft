import { buildDeck, DEFAULT_LAYOUT } from '../../../pptx-core/test/helpers/deck-builder.js';
import { makeJpeg, makePng } from '../../../pptx-core/test/helpers/images.js';
import { patch } from '../../../pptx-core/test/helpers/opc-patch.js';
import { GP, NSDECL } from '../../../pptx-core/test/helpers/shape-deck.js';
import { PNG, REL } from '../../../pptx-core/test/helpers/structure-decks.js';

const IN = 914400;
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const sld = (tree: string): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld></p:sld>`;
export const pic = (
  id: number,
  rId: string,
  w: number,
  h: number,
  o: { crop?: string; descr?: string } = {},
): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}"${o.descr !== undefined ? ` descr="${o.descr}"` : ''}/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rId}"/>${o.crop ?? ''}<a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(w * IN)}" cy="${Math.round(h * IN)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
const tiled = (id: number, rId: string): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Tile"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${IN}" cy="${IN}"/></a:xfrm>` +
  `<a:blipFill><a:blip r:embed="${rId}"/><a:tile tx="0" ty="0" sx="100000" sy="100000"/></a:blipFill></p:spPr></p:sp>`;

export const IMAGES = {
  photo: makePng(500, 375, { seed: 1 }),
  big: makeJpeg(800, 600, 95, { seed: 2 }),
  alpha: makePng(400, 400, { alpha: 128, seed: 3 }),
  tile: makeJpeg(200, 200, 95, { seed: 4 }),
  flat: makePng(600, 300, { noise: false }),
  layout: makeJpeg(400, 225, 95, { seed: 5 }),
};

/**
 * Image-heavy deck (16:9):
 * 1: opaque photo PNG 500×375 at 1.5×1.125 in; JPEG 800×600 at 2×1.5 in cropped to the middle
 *    half; transparent PNG 400×400 at 1×1 in; an image relationship nothing shows.
 * 2: the same JPEG bytes again (image4.jpeg) at 2.5×1.875 in; a 2×2 PNG; a GIF; a video.
 * 3: a tiled fill; a flat (few colours) PNG 600×300 at 2×1 in.
 * 4: text only. Layout 2 (used by no slide) shows a JPEG 400×225.
 */
export function buildImageDeck(): Uint8Array {
  const s1 = sld(
    pic(2, 'rIdA', 1.5, 1.125) +
      pic(3, 'rIdB', 2, 1.5, { crop: '<a:srcRect l="25000" r="25000"/>' }) +
      pic(4, 'rIdC', 1, 1),
  );
  const s2 = sld(pic(2, 'rIdD', 2.5, 1.875) + pic(3, 'rIdE', 1, 1) + pic(4, 'rIdG', 2, 2));
  const s3 = sld(tiled(2, 'rIdT') + pic(3, 'rIdF', 2, 1));
  const s4 = sld(
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>The end</a:t></a:r></a:p></p:txBody></p:sp>',
  );
  const layout2 = DEFAULT_LAYOUT.replace('name="Title and Content"', 'name="Picture"').replace(
    '</p:spTree>',
    `${pic(9, 'rIdL', 13.33, 7.5)}</p:spTree>`,
  );
  const base = buildDeck({
    layouts: [DEFAULT_LAYOUT, layout2],
    slides: [{ xml: s1 }, { xml: s2 }, { xml: s3 }, { xml: s4 }],
  });
  return patch(base)
    .defaultType('png', 'image/png')
    .defaultType('jpeg', 'image/jpeg')
    .defaultType('gif', 'image/gif')
    .defaultType('mp4', 'video/mp4')
    .add('ppt/media/image1.png', IMAGES.photo)
    .add('ppt/media/image2.jpeg', IMAGES.big)
    .add('ppt/media/image3.png', IMAGES.alpha)
    .add('ppt/media/image4.jpeg', IMAGES.big)
    .add('ppt/media/image5.png', PNG)
    .add('ppt/media/image6.gif', new Uint8Array([71, 73, 70, 56, 57, 97, 1, 0, 1, 0]))
    .add('ppt/media/image7.jpeg', IMAGES.tile)
    .add('ppt/media/image8.png', IMAGES.flat)
    .add('ppt/media/image9.png', makePng(64, 64, { seed: 9 }))
    .add('ppt/media/image10.jpeg', IMAGES.layout)
    .add('ppt/media/media1.mp4', new Uint8Array(2048).fill(7))
    .rel('ppt/slides/slide1.xml', 'rIdA', REL.image, '../media/image1.png')
    .rel('ppt/slides/slide1.xml', 'rIdB', REL.image, '../media/image2.jpeg')
    .rel('ppt/slides/slide1.xml', 'rIdC', REL.image, '../media/image3.png')
    .rel('ppt/slides/slide1.xml', 'rIdU', REL.image, '../media/image9.png')
    .rel('ppt/slides/slide2.xml', 'rIdD', REL.image, '../media/image4.jpeg')
    .rel('ppt/slides/slide2.xml', 'rIdE', REL.image, '../media/image5.png')
    .rel('ppt/slides/slide2.xml', 'rIdG', REL.image, '../media/image6.gif')
    .rel('ppt/slides/slide2.xml', 'rIdV', `${R}/video`, '../media/media1.mp4')
    .rel('ppt/slides/slide3.xml', 'rIdT', REL.image, '../media/image7.jpeg')
    .rel('ppt/slides/slide3.xml', 'rIdF', REL.image, '../media/image8.png')
    .rel('ppt/slideLayouts/slideLayout2.xml', 'rIdL', REL.image, '../media/image10.jpeg')
    .bytes();
}
