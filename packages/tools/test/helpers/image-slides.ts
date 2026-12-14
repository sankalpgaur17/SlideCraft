import { buildDeck, sp, txBody } from '../../../pptx-core/test/helpers/deck-builder.js';
import { picture } from '../../../pptx-core/test/helpers/edit-decks.js';
import { makeJpeg } from '../../../pptx-core/test/helpers/images.js';
import { patch } from '../../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../../pptx-core/test/helpers/shape-deck.js';
import { PNG, REL } from '../../../pptx-core/test/helpers/structure-decks.js';
import { presentation } from './slide-size-deck.js';

export { makeJpeg };

export const SIZES = {
  '16:9': { cx: 12192000, cy: 6858000 },
  '4:3': { cx: 9144000, cy: 6858000 },
  portrait: { cx: 6858000, cy: 12192000 },
} as const;
export type SizeName = keyof typeof SIZES;

const r = (t: string): string => `<a:r><a:rPr lang="en-US" sz="2000"/><a:t>${t}</a:t></a:r>`;
const paras = (lines: string[]): string => lines.map((l) => `<a:p>${r(l)}</a:p>`).join('');

/** The texts of the test deck, by slide. */
export const IMAGE_TEXT = {
  solarTitle: 'Clean power for every roof',
  solar: ['Panels pay back in six years', 'Quiet, safe and low upkeep', 'Installed in one day'],
  teamTitle: 'Our team',
  team: ['Engineers and installers across ACME regions', 'Training every quarter'],
  thanks: 'Thank you',
  fullTitle: 'Terms',
  chartTitle: 'Photo slide',
} as const;

/**
 * A deck of `size` for Add images:
 * 1. title + three short lines on the left half (room on the right, or below on portrait);
 * 2. title + two lines (an acronym "ACME" in the text) with existing speaker notes;
 * 3. "Thank you" title only (the AI says no picture);
 * 4. title + a text box whose long text fills the content area (no room);
 * 5. title + a large picture already (skipped).
 */
export function buildImagesDeck(size: SizeName = '16:9'): Uint8Array {
  const { cx, cy } = SIZES[size];
  const m = Math.round(Math.min(cx, cy) * 0.06);
  const portrait = cy > cx;
  const title = (id: number, t: string) =>
    sp({
      id,
      name: 'Title 1',
      ph: { type: 'title' },
      xfrm: { x: m, y: m, cx: cx - 2 * m, cy: Math.round(cy * (portrait ? 0.08 : 0.14)) },
      inner: txBody(paras([t])),
    });
  const top = m + Math.round(cy * (portrait ? 0.1 : 0.18));
  const half = portrait
    ? { x: m, y: top, cx: cx - 2 * m, cy: Math.round(cy * 0.25) }
    : { x: m, y: top, cx: Math.round(cx * 0.45), cy: cy - top - m };
  const body = (id: number, lines: string[]) =>
    sp({ id, name: 'Text 2', xfrm: half, inner: txBody(paras(lines)) });
  const full = sp({
    id: 3,
    name: 'Text 2',
    xfrm: { x: m, y: top, cx: cx - 2 * m, cy: cy - top - m },
    inner: txBody(
      paras(
        Array.from(
          { length: 40 },
          () =>
            'These terms apply to every order and every installation we make across all regions',
        ),
      ),
    ),
  });
  const notes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
    sp({ id: 3, name: 'Notes', ph: { type: 'body', idx: 1 }, inner: txBody(paras(['Introduce the team'])) }) +
    '</p:spTree></p:cSld></p:notes>';
  const bigPic = picture(4, 'rIdImg')
    .replace('<a:off x="7000000" y="3000000"/>', `<a:off x="${m}" y="${top}"/>`)
    .replace('<a:ext cx="2000000" cy="1000000"/>', `<a:ext cx="${cx - 2 * m}" cy="${cy - top - m}"/>`);
  const bytes = buildDeck({
    presentation: presentation(cx, cy),
    slides: [
      { xml: slideXml(title(2, IMAGE_TEXT.solarTitle) + body(3, [...IMAGE_TEXT.solar])) },
      { xml: slideXml(title(2, IMAGE_TEXT.teamTitle) + body(3, [...IMAGE_TEXT.team])), notes },
      { xml: slideXml(title(2, IMAGE_TEXT.thanks)) },
      { xml: slideXml(title(2, IMAGE_TEXT.fullTitle) + full) },
      { xml: slideXml(title(2, IMAGE_TEXT.chartTitle) + bigPic) },
    ],
  });
  return patch(bytes)
    .add('ppt/media/image1.png', PNG)
    .defaultType('png', 'image/png')
    .rel('ppt/slides/slide5.xml', 'rIdImg', REL.image, '../media/image1.png')
    .bytes();
}
