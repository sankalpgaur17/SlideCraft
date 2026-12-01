import { describe, expect, it } from 'vitest';
import { openPackage } from '../src/index.js';
import { resolveColour } from '../src/model/colour.js';
import type { ColourContext } from '../src/model/colour.js';
import { loadDeck } from '../src/model/deck.js';
import { nsView } from '../src/model/ns.js';
import { presetColour } from '../src/model/preset-colours.js';
import type { DeckWarning, ResolvedColour } from '../src/model/types.js';
import { parseXml } from '../src/xml/parse.js';
import { buildDeck, DEFAULT_LAYOUT } from './helpers/deck-builder.js';

const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const slideXml = (ovr = ''): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>${ovr}</p:sld>`;

function deckOf(slideOvr = '') {
  return loadDeck(openPackage(buildDeck({ slides: [{ xml: slideXml(slideOvr) }] })));
}
const deck = deckOf();
const theme = deck.themeFor(deck.masterParts[0]!);
const defaultMap = deck.colourMapFor({ slide: 1 });

function run(
  xml: string,
  extra: Partial<ColourContext> = {},
): { c: ResolvedColour | undefined; warnings: DeckWarning[] } {
  const doc = parseXml(`<a:root ${NSDECL}>${xml}</a:root>`);
  const el = doc.root.children.find((c) => c.type === 'element')! as never;
  const warnings: DeckWarning[] = [];
  const c = resolveColour(el, { ns: nsView(doc), theme, map: defaultMap, ...extra }, (w) =>
    warnings.push(w),
  );
  return { c, warnings };
}
const hex = (xml: string, extra?: Partial<ColourContext>) => run(xml, extra).c?.rgb;
const near = (actual: string | undefined, expected: string) => {
  expect(actual).toBeDefined();
  for (const i of [0, 2, 4])
    expect(
      Math.abs(parseInt(actual!.slice(i, i + 2), 16) - parseInt(expected.slice(i, i + 2), 16)),
    ).toBeLessThanOrEqual(1);
};
const scheme = (name: string, inner = '') => `<a:schemeClr val="${name}">${inner}</a:schemeClr>`;

describe('resolveColour', () => {
  it('matches Office reference values for lumMod/lumOff', () => {
    near(hex(scheme('accent1', '<a:lumMod val="75000"/>')), '2F5597');
    near(hex(scheme('accent1', '<a:lumMod val="50000"/>')), '203864');
    near(hex(scheme('accent1', '<a:lumMod val="60000"/><a:lumOff val="40000"/>')), '8FAADC');
    near(hex(scheme('accent1', '<a:lumMod val="20000"/><a:lumOff val="80000"/>')), 'DAE3F3');
  });

  it('shade and tint use linear light', () => {
    near(hex('<a:srgbClr val="FFFFFF"><a:shade val="50000"/></a:srgbClr>'), 'BCBCBC');
    near(hex('<a:srgbClr val="000000"><a:tint val="50000"/></a:srgbClr>'), 'BCBCBC');
  });

  it('handles alpha transforms', () => {
    expect(run('<a:srgbClr val="FF0000"><a:alpha val="50000"/></a:srgbClr>').c?.alpha).toBe(0.5);
    expect(
      run('<a:srgbClr val="FF0000"><a:alpha val="50000"/><a:alphaMod val="50000"/></a:srgbClr>').c
        ?.alpha,
    ).toBe(0.25);
    expect(
      run('<a:srgbClr val="FF0000"><a:alpha val="50000"/><a:alphaOff val="70000"/></a:srgbClr>').c
        ?.alpha,
    ).toBe(1);
    expect(run('<a:srgbClr val="ff0000"/>').c).toEqual({
      rgb: 'FF0000',
      alpha: 1,
      ref: { kind: 'srgb', value: 'FF0000' },
      transforms: [],
    });
  });

  it('resolves system, preset, scrgb and hsl colours', () => {
    expect(hex('<a:sysClr val="windowText" lastClr="000000"/>')).toBe('000000');
    expect(hex('<a:sysClr val="window"/>')).toBe('FFFFFF');
    expect(run('<a:sysClr val="foo"/>').warnings[0]?.code).toBe('BAD_REFERENCE');
    expect(hex('<a:prstClr val="dkBlue"/>')).toBe('00008B');
    expect(hex('<a:prstClr val="medAquamarine"/>')).toBe('66CDAA');
    expect(hex('<a:prstClr val="ltGray"/>')).toBe('D3D3D3');
    expect(run('<a:prstClr val="nope"/>').warnings[0]?.code).toBe('BAD_REFERENCE');
    expect(hex('<a:hslClr hue="0" sat="100000" lum="50000"/>')).toBe('FF0000');
    expect(hex('<a:hslClr hue="7200000" sat="100000" lum="50000"/>')).toBe('00FF00');
    expect(hex('<a:scrgbClr r="100000" g="0" b="0"/>')).toBe('FF0000');
    expect(hex('<a:scrgbClr r="50000" g="50000" b="50000"/>')).toBe('BCBCBC');
  });

  it('maps scheme names through the colour map', () => {
    const r = run(scheme('tx1')).c!;
    expect(r.rgb).toBe('000000');
    expect(r.ref).toEqual({ kind: 'scheme', name: 'tx1' });
    const t = run(scheme('bg1', '<a:lumMod val="95000"/>')).c!;
    expect(t.transforms).toEqual([{ name: 'lumMod', val: 95000 }]);
    expect(hex(scheme('dk2'))).toBe('44546A');
  });

  it('honours slide clrMapOvr overrides, keeps on masterClrMapping', () => {
    const over = deckOf(
      '<p:clrMapOvr><a:overrideClrMapping bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:clrMapOvr>',
    );
    const m = over.colourMapFor({ slide: 1 });
    expect(m.get('tx1')).toBe('lt1');
    expect(hex(scheme('tx1'), { map: m })).toBe('FFFFFF');
    const keep = deckOf('<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>');
    expect(keep.colourMapFor({ slide: 1 }).get('tx1')).toBe('dk1');
  });

  it('builds colour maps for layouts, masters and missing parts', () => {
    expect(deck.colourMapFor({ master: deck.masterParts[0]! }).get('bg1')).toBe('lt1');
    expect(deck.colourMapFor({ layout: deck.layoutParts[0]! }).get('tx2')).toBe('dk2');
    const lay = loadDeck(
      openPackage(
        buildDeck({
          layouts: [
            DEFAULT_LAYOUT.replace(
              '<a:masterClrMapping/>',
              '<a:overrideClrMapping bg1="dk1" tx1="lt1" bg2="dk2" tx2="lt2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>',
            ),
          ],
          slides: [{ xml: slideXml() }],
        }),
      ),
    );
    expect(lay.colourMapFor({ slide: 1 }).get('tx1')).toBe('lt1');
    expect(lay.colourMapFor({ layout: lay.layoutParts[0]! }).get('bg1')).toBe('dk1');
    expect(lay.colourMapFor({ master: lay.masterParts[0]! }).get('bg1')).toBe('lt1');
    expect(lay.colourMapFor({ slide: 99 }).get('tx1')).toBe('dk1');
    expect(lay.colourMapFor({ layout: 'ppt/slideLayouts/none.xml' }).get('tx1')).toBe('dk1');
  });

  it('substitutes phClr', () => {
    const ph = run(scheme('accent2')).c!;
    expect(hex(scheme('phClr'), { phClr: ph })).toBe('ED7D31');
    const t = run(scheme('phClr', '<a:alpha val="40000"/>'), { phClr: ph }).c!;
    expect(t.alpha).toBe(0.4);
    const none = run(scheme('phClr'));
    expect(none.c).toBeUndefined();
    expect(none.warnings[0]?.code).toBe('BAD_REFERENCE');
  });

  it('warns on unknown transforms, unknown scheme names and bad values', () => {
    const u = run('<a:srgbClr val="FF0000"><a:foo val="1"/></a:srgbClr>');
    expect(u.c).toBeUndefined();
    expect(u.warnings[0]?.code).toBe('UNKNOWN_COLOUR_TRANSFORM');
    expect(run(scheme('nonsense')).warnings[0]?.code).toBe('BAD_REFERENCE');
    expect(run('<a:srgbClr val="xyz"/>').warnings[0]?.code).toBe('BAD_REFERENCE');
    expect(run('<a:other/>').warnings[0]?.code).toBe('BAD_REFERENCE');
    const noTheme = run(scheme('accent1'), { theme: null });
    expect(noTheme.c).toBeUndefined();
    expect(noTheme.warnings).toEqual([]);
  });

  it('applies the remaining transforms', () => {
    const t = (inner: string, base = '4472C4') =>
      hex(`<a:srgbClr val="${base}">${inner}</a:srgbClr>`);
    expect(t('<a:comp/>', 'FF0000')).toBe('00FFFF');
    expect(t('<a:inv/>', 'FF0000')).toBe('00FFFF');
    expect(t('<a:gray/>', 'FFFFFF')).toBe('FFFFFF');
    expect(t('<a:gray/>', 'FF0000')).toBe('4D4D4D');
    expect(t('<a:hueOff val="7200000"/>', 'FF0000')).toBe('00FF00');
    expect(t('<a:hueMod val="200000"/>', '00FF00')).toBe('0000FF');
    expect(t('<a:hue val="14400000"/>', 'FF0000')).toBe('0000FF');
    expect(t('<a:satMod val="0"/>', 'FF0000')).toBe('808080');
    expect(t('<a:satOff val="-100000"/>', 'FF0000')).toBe('808080');
    expect(t('<a:sat val="0"/>', 'FF0000')).toBe('808080');
    expect(t('<a:lum val="100000"/>')).toBe('FFFFFF');
    expect(t('<a:red val="0"/><a:green val="100000"/><a:blue val="0"/>')).toBe('00FF00');
    expect(t('<a:redMod val="0"/><a:greenMod val="0"/><a:blueMod val="0"/>')).toBe('000000');
    expect(t('<a:redOff val="100000"/><a:greenOff val="100000"/><a:blueOff val="100000"/>')).toBe(
      'FFFFFF',
    );
    expect(t('<a:gamma/><a:invGamma/>', '808080')).toBe('808080');
  });

  it('warns and ignores transforms missing a required val', () => {
    for (const name of ['lumMod', 'lumOff', 'tint', 'shade', 'alpha', 'satMod', 'hueOff', 'red']) {
      const res = run(`<a:srgbClr val="FF0000"><a:${name}/></a:srgbClr>`);
      expect(res.c?.rgb).toBe('FF0000');
      expect(res.c?.alpha).toBe(1);
      expect(res.c?.transforms).toEqual([]);
      expect(res.warnings.map((w) => w.code)).toEqual(['UNKNOWN_COLOUR_TRANSFORM']);
    }
    const bad = run('<a:srgbClr val="FF0000"><a:lumMod val="abc"/></a:srgbClr>');
    expect(bad.c?.rgb).toBe('FF0000');
    expect(bad.warnings[0]?.code).toBe('UNKNOWN_COLOUR_TRANSFORM');
    // valueless transforms still apply
    expect(run('<a:srgbClr val="FF0000"><a:inv/></a:srgbClr>').warnings).toEqual([]);
  });

  it('rejects colour elements outside the DrawingML namespace', () => {
    const res = run('<x:srgbClr xmlns:x="urn:example" val="FF0000"/>');
    expect(res.c).toBeUndefined();
    expect(res.warnings[0]?.code).toBe('BAD_REFERENCE');
  });

  it('exposes the preset table lookup', () => {
    expect(presetColour('white')).toBe('FFFFFF');
    expect(presetColour('bogus')).toBeUndefined();
  });
});
