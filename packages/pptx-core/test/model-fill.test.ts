import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../src/index.js';
import { deckOf } from './helpers/shape-deck.js';

const shape = (spPr: string, style = '', id = 5): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="S"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${spPr}</p:spPr>${style}</p:sp>`;
const style = (fill: string, ln: string): string =>
  `<p:style><a:lnRef idx="${ln}"><a:schemeClr val="accent1"/></a:lnRef><a:fillRef idx="${fill}"><a:schemeClr val="accent1"/></a:fillRef><a:effectRef idx="0"><a:schemeClr val="accent1"/></a:effectRef><a:fontRef idx="minor"/></p:style>`;

describe('fill', () => {
  it('resolves an own solid scheme colour', () => {
    const s = deckOf(shape('<a:solidFill><a:schemeClr val="accent2"/></a:solidFill>')).resolveShape(
      's1-5',
    );
    expect(s.fill.source).toBe('shape');
    expect(s.fill.value).toMatchObject({ type: 'solid', colour: { rgb: 'ED7D31' } });
  });

  it('uses fillRef from the shape style', () => {
    const s = deckOf(shape('', style('1', '0'))).resolveShape('s1-5');
    expect(s.fill.source).toBe('shapeStyle');
    expect(s.fill.value).toMatchObject({ type: 'solid', colour: { rgb: '4472C4' } });
  });

  it('uses theme gradient styles and bg fill styles', () => {
    const g = deckOf(shape('', style('2', '0'))).resolveShape('s1-5').fill.value;
    expect(g).toMatchObject({ type: 'gradient', angle: 90 });
    const bg = deckOf(shape('', style('1001', '0'))).resolveShape('s1-5').fill.value;
    expect(bg).toMatchObject({ type: 'solid' });
    const none = deckOf(shape('', style('0', '0'))).resolveShape('s1-5').fill;
    expect(none.value).toEqual({ type: 'none' });
    expect(none.source).toBe('shapeStyle');
  });

  it('warns and is unknown for a fillRef beyond the theme lists', () => {
    const deck = deckOf(shape('', style('9', '9')));
    const s = deck.resolveShape('s1-5');
    expect(s.fill.source).toBe('unknown');
    expect(s.outline.source).toBe('unknown');
    expect(deck.warnings.some((w) => w.code === 'BAD_REFERENCE')).toBe(true);
  });

  it('reads gradients with fractional positions', () => {
    const f = deckOf(
      shape(
        '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst><a:lin ang="5400000"/></a:gradFill>',
      ),
    ).resolveShape('s1-5').fill.value;
    expect(f).toMatchObject({ type: 'gradient', angle: 90 });
    if (f?.type !== 'gradient') throw new Error('not gradient');
    expect(f.stops[1]!.pos).toBe(1);
    expect(f.stops[0]!.colour.rgb).toBe('FF0000');
    const radial = deckOf(
      shape(
        '<a:gradFill><a:gsLst><a:gs pos="50000"><a:srgbClr val="FF0000"/></a:gs></a:gsLst><a:path path="circle"/></a:gradFill>',
      ),
    ).resolveShape('s1-5').fill.value;
    expect(radial).toMatchObject({ type: 'gradient', angle: null });
  });

  it('reads noFill, pattern, group and picture fills', () => {
    const f = (x: string) => deckOf(shape(x)).resolveShape('s1-5').fill.value;
    expect(f('<a:noFill/>')).toEqual({ type: 'none' });
    expect(f('<a:grpFill/>')).toEqual({ type: 'group' });
    const none = { l: 0, t: 0, r: 0, b: 0 };
    expect(f('<a:blipFill><a:blip r:embed="rId9"/></a:blipFill>')).toEqual({
      type: 'picture',
      relId: 'rId9',
      mode: 'none',
      crop: none,
    });
    expect(f('<a:blipFill><a:blip/><a:tile/></a:blipFill>')).toEqual({
      type: 'picture',
      relId: null,
      mode: 'tile',
      crop: none,
    });
    expect(
      f('<a:blipFill><a:blip/><a:srcRect t="5000" b="-200"/><a:stretch/></a:blipFill>'),
    ).toEqual({
      type: 'picture',
      relId: null,
      mode: 'stretch',
      crop: { ...none, t: 5000, b: -200 },
    });
    expect(
      f(
        '<a:pattFill prst="pct5"><a:fgClr><a:srgbClr val="112233"/></a:fgClr><a:bgClr><a:srgbClr val="FFFFFF"/></a:bgClr></a:pattFill>',
      ),
    ).toMatchObject({
      type: 'pattern',
      preset: 'pct5',
      fg: { rgb: '112233' },
      bg: { rgb: 'FFFFFF' },
    });
    expect(f('<a:pattFill/>')).toEqual({ type: 'pattern', preset: '', fg: null, bg: null });
  });

  it('is none by built-in default for plain shapes', () => {
    expect(deckOf(shape('')).resolveShape('s1-5').fill).toEqual({
      value: { type: 'none' },
      source: 'builtInDefault',
    });
  });

  it('inherits a placeholder fill from the layout then the master', () => {
    const layout = `<?xml version="1.0"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill><a:ln w="9525"><a:noFill/></a:ln></p:spPr></p:sp></p:spTree></p:cSld></p:sldLayout>`;
    const deck = deckOf(
      `<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>`,
      { layouts: [layout] },
    );
    const s = deck.resolveShape('s1-2');
    expect(s.fill).toMatchObject({ source: 'layout', value: { type: 'solid' } });
    expect(s.outline).toMatchObject({
      source: 'layout',
      value: { fill: { type: 'none' }, width: 9525, dash: null },
    });
    const plain = deckOf(
      `<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>`,
    );
    expect(plain.resolveShape('s1-2').fill.value).toEqual({ type: 'none' });
  });

  it('picture shapes use their blipFill', () => {
    const pic = `<p:pic><p:nvPicPr><p:cNvPr id="8" name="P"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId4"/></p:blipFill><p:spPr/></p:pic>`;
    const s = deckOf(pic).resolveShape('s1-8');
    expect(s.fill).toMatchObject({ value: { type: 'picture', relId: 'rId4' }, source: 'shape' });
  });
});

describe('style references and warnings', () => {
  it('fillRef idx 0 is none even without a theme', () => {
    const deck = deckOf(shape('', style('0', '0')), { omitTheme: true });
    const s = deck.resolveShape('s1-5');
    expect(s.fill).toMatchObject({ value: { type: 'none' }, source: 'shapeStyle' });
    expect(s.outline.value).toMatchObject({ fill: { type: 'none' } });
  });

  it('resolving runs does not resolve fills or add unrelated warnings', () => {
    const box = `<p:sp><p:nvSpPr><p:cNvPr id="5" name="S"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>${style('9', '9')}<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>x</a:t></a:r></a:p></p:txBody></p:sp>`;
    const deck = deckOf(box);
    deck.resolveRun('s1-5/p0/r0');
    expect(deck.warnings).toEqual([]);
  });
});

describe('outline', () => {
  it('uses lnRef from the shape style', () => {
    const s = deckOf(shape('', style('1', '2'))).resolveShape('s1-5');
    expect(s.outline.source).toBe('shapeStyle');
    expect(s.outline.value).toMatchObject({
      width: 12700,
      dash: 'solid',
      fill: { type: 'solid', colour: { rgb: '4472C4' } },
    });
  });

  it('own a:ln wins and merges with the style colour', () => {
    const s = deckOf(
      shape('<a:ln w="38100"><a:prstDash val="dash"/></a:ln>', style('1', '2')),
    ).resolveShape('s1-5');
    expect(s.outline.source).toBe('shape');
    expect(s.outline.value).toMatchObject({
      width: 38100,
      dash: 'dash',
      fill: { type: 'solid', colour: { rgb: '4472C4' } },
    });
  });

  it('own a:ln with its own fill', () => {
    const s = deckOf(
      shape('<a:ln w="38100"><a:solidFill><a:srgbClr val="123456"/></a:solidFill></a:ln>'),
    ).resolveShape('s1-5');
    expect(s.outline.value).toMatchObject({ width: 38100, fill: { colour: { rgb: '123456' } } });
  });

  it('lnRef idx 0 means no line; nothing at all is a built-in default', () => {
    const none = deckOf(shape('', style('1', '0'))).resolveShape('s1-5').outline;
    expect(none.value).toMatchObject({ fill: { type: 'none' }, width: null });
    const dflt = deckOf(shape('')).resolveShape('s1-5').outline;
    expect(dflt).toEqual({
      value: { fill: { type: 'none' }, width: null, dash: null },
      source: 'builtInDefault',
    });
  });
});

describe('resolveBackground', () => {
  it('falls through to the master bgRef with the theme bg fill', () => {
    const deck = deckOf('');
    const bg = deck.resolveBackground(1);
    expect(bg.source).toBe('master');
    expect(bg.part).toBe('/ppt/slideMasters/slideMaster1.xml');
    expect(bg.value).toMatchObject({ type: 'solid', colour: { rgb: 'FFFFFF' } });
    expect(deck.resolveBackground(1)).toBe(bg);
  });

  it('prefers the slide bgPr', () => {
    const deck = deckOf(
      '',
      {},
      '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="102030"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>',
    );
    expect(deck.resolveBackground(1)).toMatchObject({
      source: 'shape',
      value: { type: 'solid', colour: { rgb: '102030' } },
    });
  });

  it('resolves a slide bgRef into the fill styles', () => {
    const deck = deckOf(
      '',
      {},
      '<p:bg><p:bgRef idx="3"><a:schemeClr val="accent1"/></p:bgRef></p:bg>',
    );
    expect(deck.resolveBackground(1)).toMatchObject({
      source: 'shape',
      value: { type: 'gradient' },
    });
  });

  it('is unknown when nothing defines a background, and throws for a bad slide', () => {
    const master = `<?xml version="1.0"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:sldMaster>`;
    const deck = deckOf('', { master });
    const bg = deck.resolveBackground(1);
    expect(bg.source).toBe('unknown');
    expect(bg.reason).toBeTruthy();
    expect(() => deck.resolveBackground(5)).toThrowError(
      expect.objectContaining({ code: ErrorCode.MODEL_ID_NOT_FOUND }),
    );
  });
});
