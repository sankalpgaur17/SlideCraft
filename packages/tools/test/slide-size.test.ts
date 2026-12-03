import { describe, expect, it } from 'vitest';
import { verifyPackage } from '@slidecraft/pptx-core';
import {
  analyseSlideSize,
  aspectOf,
  convertSlideSize,
  SLIDE_SIZES,
  ToolError,
} from '../src/index.js';
import {
  buildDeck,
  DEFAULT_LAYOUT,
  sp,
  txBody,
} from '../../pptx-core/test/helpers/deck-builder.js';
import { picture } from '../../pptx-core/test/helpers/edit-decks.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { PNG, REL } from '../../pptx-core/test/helpers/structure-decks.js';
import { para, reopen, run } from './helpers.js';

const presentation = (cx: number, cy: number) => (sldIdLst: string) =>
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
  '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst>' +
  sldIdLst +
  `<p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;

const rect = (id: number, x: number, y: number, cx: number, cy: number, rot = 0) =>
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
function deck43(): Uint8Array {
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

describe('aspectOf and options', () => {
  it('names the two slide shapes and refuses other targets', () => {
    expect(aspectOf(SLIDE_SIZES['16:9'])).toBe('16:9');
    expect(aspectOf({ cx: 9144000, cy: 5143500 })).toBe('16:9');
    expect(aspectOf(SLIDE_SIZES['4:3'])).toBe('4:3');
    expect(aspectOf({ cx: 7560000, cy: 10692000 })).toBe('other');
    expect(() => convertSlideSize(deck43(), { to: '21:9' as never })).toThrow(ToolError);
    expect(() => analyseSlideSize(reopen(deck43()), undefined as never)).toThrow(/16:9/);
  });
});

describe('convertSlideSize 4:3 → 16:9', () => {
  const input = deck43();
  const result = convertSlideSize(input, { to: '16:9' });
  const out = reopen(result.bytes);
  const b = (id: string) => out.resolveShape(id).bounds.value;
  const dx = (12192000 - 9144000) / 2;

  it('changes the size and moves every shape by the rules; verified', () => {
    expect(verifyPackage(result.bytes).ok).toBe(true);
    expect(result.verify.ok).toBe(true);
    expect(out.slideSize).toEqual({ cx: 12192000, cy: 6858000 });
    // placeholders stretch with the layout (inherited and own)
    expect(b('s1-2')).toEqual({ x: 1117600, y: 365125, cx: 14020800, cy: 1325563 });
    expect(b('s1-3')).toEqual({ x: 609600, y: 1600200, cx: 10972800, cy: 4525963 });
    // text box, picture and group keep their size and are re-centred
    expect(b('s1-4')).toEqual({ x: 500000 + dx, y: 2000000, cx: 4000000, cy: 400000 });
    expect(b('s1-6')).toEqual({ x: 7000000 + dx, y: 3000000, cx: 2000000, cy: 1000000 });
    expect(b('s1-7')!.x).toBe(1000000 + dx);
    expect(b('s1-8')).toEqual({ x: 1200000 + dx, y: 5200000, cx: 400000, cy: 200000 });
    // the full-width bar stretches; a rotated one does not
    expect(b('s1-5')).toEqual({ x: 0, y: 6400000, cx: 12192000, cy: 200000 });
    expect(b('s1-11')!.cx).toBe(9144000);
    // the line between two moved boxes moves with them
    expect(b('s1-9')).toEqual({ x: 4500000 + dx, y: 2200000, cx: 1000000, cy: 0 });
    // the picture placeholder keeps its proportions inside its stretched box
    const pic = b('s1-12')!;
    expect(pic.cx / pic.cy).toBeCloseTo(1, 5);
    expect(pic.cx).toBe(2000000);
    expect(Math.abs(pic.x + pic.cx / 2 - (7000000 * 4) / 3)).toBeLessThan(2);
  });

  it('reports the slides, the stretched background and no shape off the slide', () => {
    const r = result.report;
    expect(r.fixed.map((f) => f.text)).toEqual(['10.00 × 7.50 in → 13.33 × 7.50 in', 'Slide 1']);
    expect(r.fixed[1]!.detail).toBe(
      '2 shapes stretched with the layout, 6 shapes re-centred, 1 shape stretched, 1 shape fitted at its proportions',
    );
    expect(r.unsure.map((u) => u.reason)).toEqual(['backgroundStretched']);
    expect(r.kept).toEqual([]);
  });
});

describe('convertSlideSize 16:9 → 4:3', () => {
  it('lists shapes that would fall off the slide and keeps unknown positions', () => {
    const input = buildDeck({
      slides: [
        {
          xml: slideXml(
            rect(4, 11000000, 1000000, 1000000, 500000) +
              rect(5, 0, 0, 12192000, 300000) +
              sp({ id: 6, name: 'Floating', inner: txBody(para(run('x'))) }),
          ),
        },
      ],
    });
    const r = convertSlideSize(input, { to: '4:3' });
    const out = reopen(r.bytes);
    expect(out.slideSize).toEqual(SLIDE_SIZES['4:3']);
    expect(out.resolveShape('s1-4').bounds.value!.x).toBe(11000000 - 1524000);
    expect(out.resolveShape('s1-5').bounds.value!.cx).toBe(9144000);
    expect(r.report.unsure.map((u) => [u.id, u.reason])).toEqual([['s1-4', 'offSlide']]);
    expect(r.report.kept.map((k) => [k.id, k.reason])).toEqual([['s1-6', 'unknownPosition']]);
  });

  it('leaves a deck that already has the size unchanged', () => {
    const input = buildDeck({
      layouts: [DEFAULT_LAYOUT],
      slides: [{ xml: slideXml(rect(4, 0, 0, 10, 10)) }],
    });
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.changes).toEqual([]);
    expect(r.report.notes).toEqual([
      'The slides are already 16:9 (13.33 × 7.50 in); nothing changed.',
    ]);
    expect(r.report.fixed).toEqual([]);
  });
});
