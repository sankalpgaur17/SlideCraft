import { describe, expect, it } from 'vitest';
import { DEFAULT_MASTER, sp, txBody } from './helpers/deck-builder.js';
import { deckOf } from './helpers/shape-deck.js';

const MASTER = '/ppt/slideMasters/slideMaster1.xml';
const box = (id: number, paras: string, bodyPr?: string): string =>
  sp({
    id,
    name: `Box ${id}`,
    inner: bodyPr
      ? `<p:txBody><a:bodyPr>${bodyPr}</a:bodyPr><a:lstStyle/>${paras}</p:txBody>`
      : txBody(paras),
  });
const para = (t: string, rPr = '<a:rPr lang="en-US"/>'): string =>
  `<a:p><a:r>${rPr}<a:t>${t}</a:t></a:r></a:p>`;

describe('deck text info', () => {
  it('reads theme fonts and the master body size', () => {
    const deck = deckOf(box(4, para('x')));
    const t = deck.themeFonts(MASTER)!;
    expect(t.part).toBe('/ppt/theme/theme1.xml');
    expect(t.major.latin).toBe('Calibri Light');
    expect(t.minor.scripts.get('Deva')).toBe('Mangal');
    expect(deck.masterBodySize(MASTER)).toBe(28);
    expect(deck.themeFonts('/ppt/nope.xml')).toBeNull();
    expect(deck.masterBodySize('/ppt/nope.xml')).toBeUndefined();
    const noSize = deckOf(box(4, para('x')), {
      master: DEFAULT_MASTER.replace('<a:defRPr sz="2800"', '<a:defRPr'),
    });
    expect(noSize.masterBodySize(MASTER)).toBeUndefined();
  });

  it('detects WordArt-like styled text', () => {
    const deck = deckOf(
      box(2, para('plain') + para('none', '')) +
        box(3, para('arch'), '<a:prstTxWarp prst="textArchUp"><a:avLst/></a:prstTxWarp>') +
        box(4, para('flat'), '<a:prstTxWarp prst="textNoShape"/>') +
        box(5, para('3d'), '<a:scene3d/>') +
        box(
          6,
          para(
            'outlined',
            '<a:rPr><a:ln w="9525"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln></a:rPr>',
          ) +
            para('noline', '<a:rPr><a:ln><a:noFill/></a:ln></a:rPr>') +
            para('grad', '<a:rPr><a:gradFill/></a:rPr>'),
        ) +
        `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="7" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="1" cy="1"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid><a:gridCol w="1"/></a:tblGrid><a:tr h="1"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${para('cell')}</a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
    );
    expect(deck.styledText('s1-2/p0/r0')).toBeNull();
    expect(deck.styledText('s1-2/p1/r0')).toBeNull();
    expect(deck.styledText('s1-3/p0/r0')).toBe('warp');
    expect(deck.styledText('s1-4/p0/r0')).toBeNull();
    expect(deck.styledText('s1-5/p0/r0')).toBe('3d');
    expect(deck.styledText('s1-6/p0/r0')).toBe('outline');
    expect(deck.styledText('s1-6/p1/r0')).toBeNull();
    expect(deck.styledText('s1-6/p2/r0')).toBe('fill');
    expect(deck.styledText('s1-7/c0,0/p0/r0')).toBeNull();
  });
});
