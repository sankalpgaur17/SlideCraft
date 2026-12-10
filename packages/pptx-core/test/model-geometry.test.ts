import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../src/index.js';
import { sp, txBody } from './helpers/deck-builder.js';
import { deckOf, NSDECL, GP } from './helpers/shape-deck.js';

const xfrm = (x: number, y: number, cx: number, cy: number, attrs = '', ch = ''): string =>
  `<a:xfrm${attrs}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/>${ch}</a:xfrm>`;
const rect = (id: number, name: string, x: string): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${x}</p:spPr></p:sp>`;
const grp = (id: number, x: string, inner: string): string =>
  `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="G${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>${x}</p:grpSpPr>${inner}</p:grpSp>`;
const chXfrm = (x: number, y: number, cx: number, cy: number, attrs = '', ccx = 1000): string =>
  xfrm(x, y, cx, cy, attrs, `<a:chOff x="0" y="0"/><a:chExt cx="${ccx}" cy="${ccx}"/>`);

describe('resolveShape geometry', () => {
  it('inherits bounds from the master when layout and slide have no xfrm', () => {
    const deck = deckOf(sp({ id: 2, name: 'Title 1', ph: { type: 'title' }, inner: txBody('') }));
    const s = deck.resolveShape('s1-2');
    expect(s.bounds).toMatchObject({
      value: { x: 838200, y: 365125, cx: 10515600, cy: 1325563 },
      source: 'master',
    });
    expect(s.localXfrm).not.toBeNull();
    expect(Object.isFrozen(s)).toBe(true);
    expect(deck.resolveShape('s1-2')).toBe(s);
    expect(deck.warnings).toEqual([]);
  });

  it('reports a shape that has its own xfrm as source shape', () => {
    const deck = deckOf(rect(5, 'R', xfrm(10, 20, 30, 40, ' rot="2700000" flipH="1"')));
    const s = deck.resolveShape('s1-5');
    expect(s.bounds).toMatchObject({ value: { x: 10, y: 20, cx: 30, cy: 40 }, source: 'shape' });
    expect(s.localXfrm).toEqual({ off: [10, 20], ext: [30, 40], chOff: null, chExt: null });
    expect(s.rotation.value).toBe(45);
    expect(s.flipH).toBe(true);
    expect(s.flipV).toBe(false);
    expect(s.groupTransformed).toBe(false);
  });

  it('takes the layout xfrm when the slide has none', () => {
    const layout = `<?xml version="1.0"?><p:sldLayout ${NSDECL}><p:cSld><p:spTree>${GP}${sp({ id: 2, name: 'T', ph: { type: 'title' }, xfrm: { x: 1, y: 2, cx: 3, cy: 4 } })}</p:spTree></p:cSld></p:sldLayout>`;
    const deck = deckOf(sp({ id: 2, name: 'Title 1', ph: { type: 'title' } }), {
      layouts: [layout],
    });
    expect(deck.resolveShape('s1-2').bounds).toMatchObject({
      value: { x: 1, y: 2, cx: 3, cy: 4 },
      source: 'layout',
    });
  });

  it('is unknown for a plain shape without xfrm, and for an unmatched placeholder', () => {
    const deck = deckOf(rect(5, 'R', '') + sp({ id: 6, name: 'X', ph: { type: 'pic', idx: 77 } }));
    const a = deck.resolveShape('s1-5');
    expect(a.bounds.source).toBe('unknown');
    expect(a.bounds.reason).toBeTruthy();
    expect(a.rotation.source).toBe('unknown');
    expect(a.localXfrm).toBeNull();
    expect(deck.resolveShape('s1-6').bounds.source).toBe('unknown');
  });

  it('maps child bounds through a group', () => {
    const deck = deckOf(
      grp(10, chXfrm(1000, 1000, 2000, 2000), rect(11, 'C', xfrm(100, 100, 500, 500))),
    );
    expect(deck.resolveShape('s1-11').bounds.value).toEqual({
      x: 1200,
      y: 1200,
      cx: 1000,
      cy: 1000,
    });
    expect(deck.resolveShape('s1-10').localXfrm?.chExt).toEqual([1000, 1000]);
    expect(deck.resolveShape('s1-11').groupTransformed).toBe(false);
  });

  it('composes nested groups, innermost first', () => {
    const innerX = xfrm(
      100,
      0,
      500,
      500,
      '',
      '<a:chOff x="0" y="0"/><a:chExt cx="1000" cy="1000"/>',
    );
    const inner = grp(12, innerX, rect(13, 'C', xfrm(100, 100, 500, 500)));
    const deck = deckOf(grp(10, chXfrm(1000, 1000, 2000, 2000), inner));
    // inner (scale 0.5, offset 100,0): x=100+100*0.5=150, y=0+100*0.5=50, size 250
    // outer (scale 2, offset 1000):    x=1000+150*2=1300, y=1000+50*2=1100, size 500
    // (reverse order would give x=700, y=600, size 500)
    expect(deck.resolveShape('s1-13').bounds.value).toEqual({ x: 1300, y: 1100, cx: 500, cy: 500 });
  });

  it('uses scale 1 when chExt is zero', () => {
    const deck = deckOf(
      grp(10, chXfrm(1000, 1000, 2000, 2000, '', 0), rect(11, 'C', xfrm(100, 100, 500, 500))),
    );
    expect(deck.resolveShape('s1-11').bounds.value).toEqual({ x: 1100, y: 1100, cx: 500, cy: 500 });
  });

  it('adds group rotation and flags groupTransformed', () => {
    const deck = deckOf(
      grp(
        10,
        chXfrm(0, 0, 1000, 1000, ' rot="5400000"'),
        rect(11, 'C', xfrm(0, 0, 10, 10, ' rot="2700000"')),
      ) + grp(12, chXfrm(0, 0, 1000, 1000, ' flipV="1"'), rect(13, 'D', xfrm(0, 0, 10, 10))),
    );
    const c = deck.resolveShape('s1-11');
    expect(c.rotation.value).toBe(135);
    expect(c.groupTransformed).toBe(true);
    const d = deck.resolveShape('s1-13');
    expect(d.rotation.value).toBe(0);
    expect(d.groupTransformed).toBe(true);
  });

  it('normalises negative rotation and reads graphicFrame p:xfrm', () => {
    const frame = `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="7" name="F"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm rot="-5400000"><a:off x="1" y="2"/><a:ext cx="3" cy="4"/></p:xfrm><a:graphic><a:graphicData uri="x"/></a:graphic></p:graphicFrame>`;
    const s = deckOf(frame).resolveShape('s1-7');
    expect(s.bounds.value).toEqual({ x: 1, y: 2, cx: 3, cy: 4 });
    expect(s.rotation.value).toBe(270);
  });

  it('throws MODEL_ID_NOT_FOUND for unknown ids', () => {
    expect(() => deckOf(rect(5, 'R', '')).resolveShape('s1-99')).toThrowError(
      expect.objectContaining({ code: ErrorCode.MODEL_ID_NOT_FOUND }),
    );
  });
});

describe('autofit', () => {
  const bodyOf = (bodyPr: string, extra = ''): string =>
    `<p:sp><p:nvSpPr><p:cNvPr id="5" name="T"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/>${extra}<p:txBody>${bodyPr}<a:lstStyle/><a:p/></p:txBody></p:sp>`;

  it('reads normAutofit with fractions', () => {
    const s = deckOf(
      bodyOf('<a:bodyPr><a:normAutofit fontScale="90000" lnSpcReduction="10000"/></a:bodyPr>'),
    ).resolveShape('s1-5');
    expect(s.autofit).toMatchObject({
      value: { type: 'normal', fontScale: 0.9, lineSpacingReduction: 0.1 },
      source: 'shape',
    });
  });

  it('defaults normAutofit attributes, and reads none and shape', () => {
    const f = (x: string) =>
      deckOf(bodyOf(`<a:bodyPr>${x}</a:bodyPr>`)).resolveShape('s1-5').autofit.value;
    expect(f('<a:normAutofit/>')).toEqual({
      type: 'normal',
      fontScale: 1,
      lineSpacingReduction: 0,
    });
    expect(f('<a:noAutofit/>')).toEqual({ type: 'none' });
    expect(f('<a:spAutoFit/>')).toEqual({ type: 'shape' });
  });

  it('falls back to none as a built-in default', () => {
    const s = deckOf(bodyOf('<a:bodyPr/>')).resolveShape('s1-5');
    expect(s.autofit).toEqual({ value: { type: 'none' }, source: 'builtInDefault' });
    expect(deckOf(rect(6, 'R', '')).resolveShape('s1-6').autofit.source).toBe('builtInDefault');
  });

  it('inherits from the layout placeholder', () => {
    const layout = `<?xml version="1.0"?><p:sldLayout ${NSDECL}><p:cSld><p:spTree>${GP}<p:sp><p:nvSpPr><p:cNvPr id="3" name="C"/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr><a:normAutofit fontScale="50000"/></a:bodyPr><a:lstStyle/><a:p/></p:txBody></p:sp></p:spTree></p:cSld></p:sldLayout>`;
    const deck = deckOf(
      sp({
        id: 3,
        name: 'C',
        ph: { idx: 1 },
        inner: txBody('<a:p><a:r><a:rPr sz="4000"/><a:t>x</a:t></a:r></a:p>'),
      }),
      { layouts: [layout] },
    );
    expect(deck.resolveShape('s1-3').autofit).toMatchObject({
      value: { type: 'normal', fontScale: 0.5 },
      source: 'layout',
    });
    // carry-over (b): rendered size uses the effective autofit
    const run = deck.resolveRun('s1-3/p0/r0');
    expect(run.size.value).toBe(40);
    expect(run.renderedSize).toBe(20);
  });
});

describe('textBodyProps', () => {
  const box = (bodyPr: string): string =>
    `<p:sp><p:nvSpPr><p:cNvPr id="5" name="T"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody>${bodyPr}<a:lstStyle/><a:p/></p:txBody></p:sp>`;

  it('reads insets, anchor, wrap and direction from the shape', () => {
    const deck = deckOf(
      box(
        '<a:bodyPr lIns="0" tIns="12700" rIns="25400" bIns="1" anchor="ctr" wrap="none" vert="vert"/>',
      ),
    );
    expect(deck.textBodyProps('s1-5')).toEqual({
      insets: { l: 0, t: 12700, r: 25400, b: 1 },
      anchor: 'ctr',
      wrap: 'none',
      vert: 'vert',
    });
  });

  it('uses the defaults without settings, and for bad inset values', () => {
    expect(deckOf(box('<a:bodyPr lIns="x" tIns="-5"/>')).textBodyProps('s1-5')).toEqual({
      insets: { l: 91440, t: 45720, r: 91440, b: 45720 },
      anchor: 't',
      wrap: 'square',
      vert: 'horz',
    });
    expect(deckOf(rect(6, 'R', '')).textBodyProps('s1-6').anchor).toBe('t');
  });

  it('inherits each setting through the placeholder chain', () => {
    const layout = `<?xml version="1.0"?><p:sldLayout ${NSDECL}><p:cSld><p:spTree>${GP}<p:sp><p:nvSpPr><p:cNvPr id="3" name="C"/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr anchor="b" lIns="0"/><a:lstStyle/><a:p/></p:txBody></p:sp></p:spTree></p:cSld></p:sldLayout>`;
    const deck = deckOf(
      sp({
        id: 3,
        name: 'C',
        ph: { idx: 1 },
        inner: txBody('<a:p><a:r><a:t>x</a:t></a:r></a:p>', { bodyPr: 'rIns="0"' }),
      }),
      { layouts: [layout] },
    );
    const p = deck.textBodyProps('s1-3');
    expect(p.anchor).toBe('b');
    expect(p.insets).toEqual({ l: 0, t: 45720, r: 0, b: 45720 });
  });
});
