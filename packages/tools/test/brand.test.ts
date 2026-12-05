import { describe, expect, it } from 'vitest';
import {
  BRAND_RULES,
  brandKitFromDeck,
  checkBrand,
  imageHash,
  parseBrandKit,
  ToolError,
} from '../src/index.js';
import type { BrandDeviation, BrandKit } from '../src/index.js';
import {
  buildOffBrandDeck,
  buildReferenceDeck,
  LOGO,
  OTHER_PICTURE,
} from './helpers/brand-deck.js';
import { buildDeck, DEFAULT_MASTER } from '../../pptx-core/test/helpers/deck-builder.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { REL } from '../../pptx-core/test/helpers/structure-decks.js';

const lines = (d: BrandDeviation[]) => d.map((x) => `${x.slide} ${x.rule}: ${x.detail}`);

describe('imageHash', () => {
  it('is stable, depends on every byte and on the length', () => {
    expect(imageHash(LOGO)).toBe(imageHash(LOGO.slice()));
    expect(imageHash(LOGO)).not.toBe(imageHash(OTHER_PICTURE));
    expect(imageHash(new Uint8Array([0]))).not.toBe(imageHash(new Uint8Array([0, 0])));
    expect(imageHash(new Uint8Array([]))).toMatch(/^0-[0-9a-f]{8}$/);
  });
});

describe('brandKitFromDeck', () => {
  it('takes fonts, colours, logo, slide size and type sizes from a reference deck', () => {
    const kit = brandKitFromDeck(buildReferenceDeck());
    expect(kit.fonts).toEqual(['Calibri', 'Calibri Light']);
    expect(kit.colours).toEqual(
      expect.arrayContaining(['000000', 'FFFFFF', '44546A', 'E7E6E6', '4472C4', 'ED7D31']),
    );
    expect(kit.logo).toEqual({ hash: imageHash(LOGO), name: 'logo.png' });
    expect(kit.slideSize).toEqual({ cx: 12192000, cy: 6858000 });
    expect(kit.sizes).toEqual({ title: 44, body: 28 });
  });
});

describe('checkBrand', () => {
  const kit = brandKitFromDeck(buildReferenceDeck());
  const input = buildOffBrandDeck();
  const copy = input.slice();
  const r = checkBrand(input, kit);

  it('reports every deviation per slide with the tool that fixes it', () => {
    expect(lines(r.deviations)).toEqual([
      '0 slide-size: Slides are 4:3 (10 × 7.5 in); the brand uses 16:9 (13.33 × 7.5 in)',
      '0 theme-colour: Theme colour accent2 #123456 is not a brand colour',
      '1 font: Text in Comic Sans MS (1 piece)',
      '1 colour: Colour #FF0000 on text (1 use) is not a brand colour',
      '2 title-size: Title text is 36 pt; the brand uses 44 pt',
      '2 colour: Colour #00B050 on a shape fill (1 use) is not a brand colour',
      '2 logo: The logo is not on this slide',
    ]);
    const fix = (rule: string) => r.deviations.find((d) => d.rule === rule)?.fixTool;
    expect(fix('slide-size')).toBe('4-3-to-16-9');
    expect(fix('font')).toBe('fix-fonts');
    expect(fix('colour')).toBe('colours-and-theme');
    expect(fix('title-size')).toBe('font-sizes');
    expect(fix('logo')).toBeUndefined();
    expect(r.slides).toBe(3);
    expect(r.slidesOnBrand).toBe(1);
    expect(input).toEqual(copy);
  });

  it('a deck checked against its own kit is on brand', () => {
    const ref = buildReferenceDeck();
    expect(checkBrand(ref, brandKitFromDeck(ref)).deviations).toEqual([]);
  });

  it('checks only what the kit sets; neutrals can be counted', () => {
    const fontsOnly: BrandKit = { fonts: ['Calibri'], colours: [] };
    expect(lines(checkBrand(input, fontsOnly).deviations)).toEqual([
      '0 theme-font: Theme heading font Calibri Light is not a brand font',
      '1 font: Text in Calibri Light (1 piece)',
      '1 font: Text in Comic Sans MS (1 piece)',
      '2 font: Text in Calibri Light (1 piece)',
      '3 font: Text in Calibri Light (1 piece)',
    ]);
    const strict = checkBrand(input, { ...kit, allowNeutrals: false });
    expect(lines(strict.deviations)).toContain(
      '1 colour: Colour #333333 on a shape fill (1 use) is not a brand colour',
    );
    const noLogo = checkBrand(buildReferenceDeck(), { ...kit, logo: { hash: 'x', name: 'm.png' } });
    expect(lines(noLogo.deviations)).toEqual(['0 logo: The logo (m.png) is on none of the slides']);
  });

  it('colours within the tolerance count as brand colours', () => {
    const near = checkBrand(input, { ...kit, colours: [...kit.colours, 'FE0101', '00B151'] });
    expect(near.deviations.filter((d) => d.rule === 'colour')).toEqual([]);
  });
});

describe('checkBrand logo on the master', () => {
  it('a slide that hides master shapes does not show the master logo', () => {
    const pic =
      '<p:pic><p:nvPicPr><p:cNvPr id="30" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr></p:pic>';
    const bytes = patch(
      buildDeck({
        master: DEFAULT_MASTER.replace('</p:spTree>', `${pic}</p:spTree>`),
        slides: [
          { xml: slideXml('') },
          { xml: slideXml('').replace('<p:sld ', '<p:sld showMasterSp="0" ') },
        ],
      }),
    )
      .defaultType('png', 'image/png')
      .add('ppt/media/logo.png', LOGO)
      .rel('ppt/slideMasters/slideMaster1.xml', 'rIdLogo', REL.image, '../media/logo.png')
      .bytes();
    const r = checkBrand(bytes, {
      fonts: [],
      colours: [],
      logo: { hash: imageHash(LOGO), name: 'logo.png' },
    });
    expect(lines(r.deviations)).toEqual(['2 logo: The logo is not on this slide']);
  });
});

describe('parseBrandKit', () => {
  it('normalises a stored kit and refuses bad ones', () => {
    expect(
      parseBrandKit({
        fonts: [' Inter ', 'inter', ''],
        colours: ['#ff0000', 'abc', '00ff00'],
        slideSize: { cx: 12192000, cy: 6858000 },
        sizes: { title: 40 },
        logo: null,
      }),
    ).toEqual({
      fonts: ['Inter'],
      colours: ['FF0000', '00FF00'],
      slideSize: { cx: 12192000, cy: 6858000 },
      sizes: { title: 40 },
    });
    for (const bad of [null, 3, { fonts: 'x', colours: [] }, { fonts: [], colours: [1] }])
      expect(() => parseBrandKit(bad)).toThrow(ToolError);
    expect(() => parseBrandKit({ fonts: [], colours: [], sizes: { title: 900 } })).toThrow(/title/);
  });

  it('lists every rule', () => {
    expect(Object.keys(BRAND_RULES).sort()).toEqual([
      'body-size',
      'colour',
      'font',
      'logo',
      'slide-size',
      'theme-colour',
      'theme-font',
      'title-size',
    ]);
  });
});
