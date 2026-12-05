import { buildDeck, sp, txBody } from '../../../pptx-core/test/helpers/deck-builder.js';
import { picture } from '../../../pptx-core/test/helpers/edit-decks.js';
import { patch } from '../../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../../pptx-core/test/helpers/shape-deck.js';
import { PNG, REL } from '../../../pptx-core/test/helpers/structure-decks.js';
import { para, run } from '../helpers.js';

export const presentation = (cx: number, cy: number) => (sldIdLst: string) =>
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
  '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>' +
  sldIdLst +
  `<p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;

export const rect = (id: number, x: number, y: number, cx: number, cy: number, rot = 0) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr><a:xfrm${rot ? ` rot="${rot}"` : ''}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>`;

const connector = (id: number, st: number, end: number) =>
  `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="Line ${id}"/><p:cNvCxnSpPr><a:stCxn id="${st}" idx="3"/><a:endCxn id="${end}" idx="1"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr>` +
  `<p:spPr><a:xfrm><a:off x="4500000" y="2200000"/><a:ext cx="1000000" cy="0"/></a:xfrm><a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom></p:spPr></p:cxnSp>`;

const group = (id: number) =>
  `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="Group ${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
  '<p:grpSpPr><a:xfrm><a:off x="1000000" y="5000000"/><a:ext cx="2000000" cy="1000000"/><a:chOff x="0" y="0"/><a:chExt cx="1000000" cy="500000"/></a:xfrm></p:grpSpPr>' +
  `${rect(id + 1, 100000, 100000, 200000, 100000)}</p:grpSp>`;

const picPh = (id: number) =>
  picture(id, 'rIdImg')
    .replace('<p:nvPr/>', '<p:nvPr><p:ph type="pic" idx="2"/></p:nvPr>')
    .replace(
      '<a:off x="7000000" y="3000000"/><a:ext cx="2000000" cy="1000000"/>',
      '<a:off x="6000000" y="3000000"/><a:ext cx="2000000" cy="2000000"/>',
    );

/** A 4:3 deck: inherited title, body with its own box, text box, bar, picture, group, line. */
export function deck43(): Uint8Array {
  const body =
    sp({ id: 2, name: 'Title 1', ph: { type: 'title' }, inner: txBody(para(run('Plan'))) }) +
    sp({
      id: 3,
      name: 'Content 2',
      ph: { idx: 1 },
      xfrm: { x: 457200, y: 1600200, cx: 8229600, cy: 4525963 },
      inner: txBody(para(run('Point'))),
    }) +
    sp({
      id: 4,
      name: 'Box',
      xfrm: { x: 500000, y: 2000000, cx: 4000000, cy: 400000 },
      inner: txBody(para(run('Note'))),
    }) +
    rect(5, 0, 6400000, 9144000, 200000) +
    picture(6, 'rIdImg') +
    group(7) +
    connector(9, 4, 10) +
    rect(10, 5500000, 2000000, 1000000, 400000) +
    rect(11, 0, 0, 9144000, 500000, 5400000) +
    picPh(12);
  const bytes = buildDeck({
    presentation: presentation(9144000, 6858000),
    slides: [
      { xml: slideXml(body) },
      {
        xml: slideXml(
          '',
          '<p:bg><p:bgPr><a:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>',
        ),
      },
    ],
  });
  return patch(bytes)
    .add('ppt/media/image1.png', PNG)
    .defaultType('png', 'image/png')
    .rel('ppt/slides/slide1.xml', 'rIdImg', REL.image, '../media/image1.png')
    .rel('ppt/slides/slide2.xml', 'rIdImg', REL.image, '../media/image1.png')
    .bytes();
}
