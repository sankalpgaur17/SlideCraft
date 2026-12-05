import {
  buildDeck,
  DEFAULT_THEME,
  sp,
  txBody,
} from '../../../pptx-core/test/helpers/deck-builder.js';
import { makePng } from '../../../pptx-core/test/helpers/images.js';
import { patch } from '../../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../../pptx-core/test/helpers/shape-deck.js';
import { REL } from '../../../pptx-core/test/helpers/structure-decks.js';
import { para, run } from '../helpers.js';
import { presentation } from './slide-size-deck.js';

/** The brand logo (a small PNG) and another picture. */
export const LOGO = makePng(64, 32, { seed: 7 });
export const OTHER_PICTURE = makePng(64, 64, { seed: 8 });

const logo = (id: number, rId = 'rIdLogo') =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Logo" descr="Company logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
  `<p:spPr><a:xfrm><a:off x="10800000" y="200000"/><a:ext cx="1000000" cy="500000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
const title = (id: number, t: string, rPr = '') =>
  sp({ id, name: 'Title', ph: { type: 'title' }, inner: txBody(para(run(t, rPr))) });
const body = (id: number, t: string, rPr = '', inner = '') =>
  sp({ id, name: 'Body', ph: { idx: 1 }, inner: txBody(para(run(t, rPr, inner))) });
const filled = (id: number, rgb: string) =>
  sp({
    id,
    name: `Bar ${id}`,
    xfrm: { x: 0, y: 6000000, cx: 12192000, cy: 400000 },
    inner: '',
  }).replace('</a:xfrm>', `</a:xfrm><a:solidFill><a:srgbClr val="${rgb}"/></a:solidFill>`);

const withImages = (
  bytes: Uint8Array,
  slides: Array<{ n: number; rId: string; image: string }>,
  images: Array<[string, Uint8Array]>,
) => {
  const p = patch(bytes).defaultType('png', 'image/png');
  for (const [name, data] of images) p.add(`ppt/media/${name}`, data);
  for (const s of slides)
    p.rel(`ppt/slides/slide${s.n}.xml`, s.rId, REL.image, `../media/${s.image}`);
  return p.bytes();
};

/**
 * Reference deck (16:9, Office theme: Calibri Light / Calibri, Office colours): two slides
 * with the logo top right, titles at the master's 44 pt, body 28 pt, one accent text colour.
 */
export function buildReferenceDeck(): Uint8Array {
  const base = buildDeck({
    slides: [
      { xml: slideXml(title(2, 'Brand') + body(3, 'Hello') + logo(4)) },
      {
        xml: slideXml(
          title(2, 'Second') +
            body(3, 'Accent', '', '<a:solidFill><a:srgbClr val="4472C4"/></a:solidFill>') +
            logo(4),
        ),
      },
    ],
  });
  return withImages(
    base,
    [
      { n: 1, rId: 'rIdLogo', image: 'logo.png' },
      { n: 2, rId: 'rIdLogo', image: 'logo.png' },
    ],
    [['logo.png', LOGO]],
  );
}

/**
 * A deck off brand: 4:3, theme accent2 changed to 123456;
 * 1: logo; body text in Comic Sans MS in red (FF0000); a dark grey bar (neutral, allowed).
 * 2: no logo (another picture instead); title at 36 pt; a green bar (00B050).
 * 3: on brand apart from the slide size (logo, Calibri, theme colours).
 */
export function buildOffBrandDeck(): Uint8Array {
  const base = buildDeck({
    theme: DEFAULT_THEME.replace('ED7D31', '123456'),
    presentation: presentation(9144000, 6858000),
    slides: [
      {
        xml: slideXml(
          title(2, 'Welcome') +
            body(
              3,
              'Big news',
              '',
              '<a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:latin typeface="Comic Sans MS"/>',
            ) +
            logo(4) +
            filled(5, '333333'),
        ),
      },
      {
        xml: slideXml(
          title(2, 'Numbers', ' sz="3600"') +
            body(3, 'Fine') +
            logo(4, 'rIdOther') +
            filled(5, '00B050'),
        ),
      },
      { xml: slideXml(title(2, 'Thanks') + body(3, 'Bye') + logo(4)) },
    ],
  });
  return withImages(
    base,
    [
      { n: 1, rId: 'rIdLogo', image: 'logo.png' },
      { n: 2, rId: 'rIdOther', image: 'other.png' },
      { n: 3, rId: 'rIdLogo', image: 'logo.png' },
    ],
    [
      ['logo.png', LOGO],
      ['other.png', OTHER_PICTURE],
    ],
  );
}
