import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  deduplicateMedia,
  ErrorCode,
  imageUsage,
  loadDeck,
  openPackage,
  removeUnusedMedia,
  replaceMedia,
  verifyPackage,
  verifyStructure,
  writePackage,
} from '../src/index.js';
import type { PptxPackage } from '../src/index.js';
import { relativeTarget } from '../src/structure/media.js';
import { buildDeck, DEFAULT_LAYOUT } from './helpers/deck-builder.js';
import { patch } from './helpers/opc-patch.js';
import { GP, NSDECL } from './helpers/shape-deck.js';
import { JPEG, PNG, REL } from './helpers/structure-decks.js';

const CT = 'application/vnd.openxmlformats-officedocument';
const xmlOf = (bytes: Uint8Array, name: string): string => strFromU8(unzipSync(bytes)[name]!);
const sld = (tree: string, bg = ''): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld>${bg}<p:spTree>${GP}${tree}</p:spTree></p:cSld></p:sld>`;
const xfrm = (cx: number, cy: number, x = 0, y = 0): string =>
  `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>`;
const pic = (id: number, rId: string, cx: number, cy: number, fill = ''): string =>
  `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Pic ${id}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>` +
  `<p:blipFill><a:blip r:embed="${rId}"/>${fill || '<a:stretch><a:fillRect/></a:stretch>'}</p:blipFill>` +
  `<p:spPr>${cx > 0 ? xfrm(cx, cy) : ''}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
const IN = 914400;

/**
 * slide 1: picture of image1 at 2×1 in; group (scaled ×2) holding image2 at 1×1 in; shape
 *   with picture fill of image3 at 3×3 in, cropped 50% wide; background picture of image4.
 * slide 2: image1 again at 4×2 in; tiled fill of image5; picture placeholder (image6) without
 *   its own xfrm (inherits 3×2 in from the layout); an unused image rel (image7).
 * layout: picture of image2 at 1×1 in. chart part: image8.
 */
function mediaDeck(): Uint8Array {
  const group =
    `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="5" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${2 * IN}" cy="${2 * IN}"/><a:chOff x="0" y="0"/><a:chExt cx="${IN}" cy="${IN}"/></a:xfrm></p:grpSpPr>` +
    pic(6, 'rIdI2', IN, IN) +
    '</p:grpSp>';
  const fillShape =
    `<p:sp><p:nvSpPr><p:cNvPr id="7" name="Fill"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(3 * IN, 3 * IN)}` +
    '<a:blipFill><a:blip r:embed="rIdI3"/><a:srcRect l="25000" r="25000"/><a:stretch><a:fillRect/></a:stretch></a:blipFill></p:spPr></p:sp>';
  const bg =
    '<p:bg><p:bgPr><a:blipFill><a:blip r:embed="rIdI4"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>';
  const s1 = sld(pic(4, 'rIdI1', 2 * IN, IN) + group + fillShape, bg);
  const tiled =
    `<p:sp><p:nvSpPr><p:cNvPr id="4" name="Tile"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(IN, IN)}` +
    '<a:blipFill><a:blip r:embed="rIdI5"/><a:tile tx="0" ty="0" sx="100000" sy="100000"/></a:blipFill></p:spPr></p:sp>';
  const phPic =
    '<p:pic><p:nvPicPr><p:cNvPr id="5" name="Ph"/><p:cNvPicPr/><p:nvPr><p:ph type="pic" idx="13"/></p:nvPr></p:nvPicPr>' +
    '<p:blipFill><a:blip r:embed="rIdI6"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr/></p:pic>';
  const s2 = sld(pic(3, 'rIdI1b', 4 * IN, 2 * IN) + tiled + phPic);
  const layout = DEFAULT_LAYOUT.replace(
    '</p:spTree>',
    pic(9, 'rIdL', IN, IN) +
      `<p:sp><p:nvSpPr><p:cNvPr id="10" name="PicPh"/><p:cNvSpPr/><p:nvPr><p:ph type="pic" idx="13"/></p:nvPr></p:nvSpPr><p:spPr>${xfrm(3 * IN, 2 * IN)}</p:spPr></p:sp></p:spTree>`,
  );
  const base = buildDeck({ layouts: [layout], slides: [{ xml: s1 }, { xml: s2 }] });
  return patch(base)
    .defaultType('png', 'image/png')
    .defaultType('jpeg', 'image/jpeg')
    .add('ppt/media/image1.png', PNG)
    .add('ppt/media/image2.png', new Uint8Array([...PNG, 1]))
    .add('ppt/media/image3.jpeg', JPEG)
    .add('ppt/media/image4.png', new Uint8Array([...PNG, 2]))
    .add('ppt/media/image5.png', new Uint8Array([...PNG, 3]))
    .add('ppt/media/image6.png', new Uint8Array([...PNG, 4]))
    .add('ppt/media/image7.png', new Uint8Array([...PNG, 5]))
    .add('ppt/media/image8.png', new Uint8Array([...PNG, 6]))
    .rel('ppt/slides/slide1.xml', 'rIdI1', REL.image, '../media/image1.png')
    .rel('ppt/slides/slide1.xml', 'rIdI2', REL.image, '../media/image2.png')
    .rel('ppt/slides/slide1.xml', 'rIdI3', REL.image, '../media/image3.jpeg')
    .rel('ppt/slides/slide1.xml', 'rIdI4', REL.image, '../media/image4.png')
    .rel('ppt/slides/slide2.xml', 'rIdI1b', REL.image, '../media/image1.png')
    .rel('ppt/slides/slide2.xml', 'rIdI5', REL.image, '../media/image5.png')
    .rel('ppt/slides/slide2.xml', 'rIdI6', REL.image, '../media/image6.png')
    .rel('ppt/slides/slide2.xml', 'rIdI7', REL.image, '../media/image7.png')
    .rel('ppt/slideLayouts/slideLayout1.xml', 'rIdL', REL.image, '../media/image2.png')
    .add(
      'ppt/charts/chart1.xml',
      `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"/>`,
      `${CT}.drawingml.chart+xml`,
    )
    .rel('ppt/slides/slide2.xml', 'rIdC', REL.chart, '../charts/chart1.xml')
    .rel('ppt/charts/chart1.xml', 'rId1', REL.image, '../media/image8.png')
    .bytes();
}

const transform = (bytes: Uint8Array, fn: (pkg: PptxPackage) => void): Uint8Array => {
  const pkg = openPackage(bytes);
  fn(pkg);
  return writePackage(pkg);
};

describe('imageUsage', () => {
  const uses = imageUsage(openPackage(mediaDeck()));
  const size = (part: string): Array<[number, number, boolean, boolean]> =>
    (uses.get(part) ?? []).map((u) => [
      Math.round(u.cx / 9144) / 100,
      Math.round(u.cy / 9144) / 100,
      u.estimated,
      u.tiled,
    ]);

  it('measures pictures on every slide that shows them', () => {
    expect(size('/ppt/media/image1.png')).toEqual([
      [2, 1, false, false],
      [4, 2, false, false],
    ]);
  });
  it('applies group scaling and covers layouts', () => {
    expect(size('/ppt/media/image2.png').sort()).toEqual([
      [1, 1, false, false],
      [2, 2, false, false],
    ]);
  });
  it('enlarges a cropped picture fill so the visible part keeps its resolution', () => {
    expect(size('/ppt/media/image3.jpeg')).toEqual([[6, 3, false, false]]);
  });
  it('uses the slide size for backgrounds and parts it cannot measure', () => {
    expect(size('/ppt/media/image4.png')).toEqual([[13.33, 7.5, true, false]]);
    expect(size('/ppt/media/image8.png')).toEqual([[13.33, 7.5, true, false]]);
  });
  it('flags tiled fills', () => {
    expect(size('/ppt/media/image5.png')).toEqual([[1, 1, false, true]]);
  });
  it('resolves a placeholder picture without its own size from the layout', () => {
    expect(size('/ppt/media/image6.png')).toEqual([[3, 2, false, false]]);
  });
  it('reports no use for an image nothing in the XML shows', () => {
    expect(uses.has('/ppt/media/image7.png')).toBe(false);
  });
});

describe('replaceMedia', () => {
  it('replaces bytes in place when the type is unchanged', () => {
    const src = mediaDeck();
    let name = '';
    const out = transform(src, (pkg) => {
      name = replaceMedia(pkg, '/ppt/media/image1.png', new Uint8Array([...PNG, 9]), 'image/png');
    });
    expect(name).toBe('/ppt/media/image1.png');
    expect(unzipSync(out)['ppt/media/image1.png']!.at(-1)).toBe(9);
    expect(verifyPackage(out).ok).toBe(true);
  });

  it('renames PNG → JPEG and repoints every relationship', () => {
    const src = mediaDeck();
    let name = '';
    const out = transform(src, (pkg) => {
      name = replaceMedia(pkg, '/ppt/media/image1.png', JPEG, 'image/jpeg');
    });
    expect(name).toBe('/ppt/media/image1.jpeg');
    const files = unzipSync(out);
    expect(files['ppt/media/image1.png']).toBeUndefined();
    expect(files['ppt/media/image1.jpeg']).toEqual(JPEG);
    expect(xmlOf(out, 'ppt/slides/_rels/slide1.xml.rels')).toContain('../media/image1.jpeg');
    expect(xmlOf(out, 'ppt/slides/_rels/slide2.xml.rels')).toContain('../media/image1.jpeg');
    const pkg = openPackage(out);
    expect(pkg.contentType('/ppt/media/image1.jpeg')).toBe('image/jpeg');
    expect(verifyPackage(out).ok).toBe(true);
    const report = verifyStructure(src, out, {
      keptSlides: [1, 2],
      mayChange: (p) => p.endsWith('.rels'),
      mayAdd: (p) => p === '/ppt/media/image1.jpeg',
      mayRemove: (p) => p === '/ppt/media/image1.png',
      imageMayChange: (p) => p === '/ppt/media/image1.png',
    });
    expect(report.differences).toEqual([]);
    // without the allowance the new image bytes are caught
    const strict = verifyStructure(src, out, {
      keptSlides: [1, 2],
      mayChange: (p) => p.endsWith('.rels'),
      mayAdd: (p) => p === '/ppt/media/image1.jpeg',
      mayRemove: (p) => p === '/ppt/media/image1.png',
    });
    expect(strict.differences.map((d) => d.kind)).toContain('geometry');
  });

  it('adds a Default when the extension has none and avoids name clashes', () => {
    const src = patch(mediaDeck())
      .add('ppt/media/image1.gif', new Uint8Array([71, 73, 70]), 'image/gif')
      .bytes();
    let name = '';
    const out = transform(src, (pkg) => {
      name = replaceMedia(pkg, '/ppt/media/image1.png', new Uint8Array([1, 2]), 'image/gif');
    });
    expect(name).toBe('/ppt/media/image1-1.gif');
    expect(xmlOf(out, '[Content_Types].xml')).toContain('Extension="gif"');
    expect(verifyPackage(out).ok).toBe(true);
  });

  it('keeps the name and sets an Override for types without a known extension', () => {
    const out = transform(mediaDeck(), (pkg) => {
      expect(replaceMedia(pkg, '/ppt/media/image1.png', PNG, 'image/x-custom')).toBe(
        '/ppt/media/image1.png',
      );
    });
    expect(openPackage(out).contentType('/ppt/media/image1.png')).toBe('image/x-custom');
  });

  it('refuses parts that do not exist and rels parts', () => {
    const pkg = openPackage(mediaDeck());
    for (const p of ['/ppt/media/nope.png', '/ppt/slides/_rels/slide1.xml.rels'])
      expect(() => replaceMedia(pkg, p, PNG, 'image/png')).toThrow(
        expect.objectContaining({ code: ErrorCode.PART_NOT_FOUND }),
      );
  });

  it('repoints package-level relationships with a root-relative target', () => {
    const src = patch(mediaDeck())
      .add('docProps/thumbnail.png', PNG)
      .rel(
        '',
        'rIdT',
        'http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail',
        'docProps/thumbnail.png',
      )
      .bytes();
    const out = transform(src, (pkg) => {
      replaceMedia(pkg, '/docProps/thumbnail.png', JPEG, 'image/jpeg');
    });
    expect(xmlOf(out, '_rels/.rels')).toContain('Target="docProps/thumbnail.jpeg"');
    expect(verifyPackage(out).ok).toBe(true);
  });
});

describe('relativeTarget', () => {
  it('walks up and down folders', () => {
    expect(relativeTarget('/ppt/slides/slide1.xml', '/ppt/media/a.png')).toBe('../media/a.png');
    expect(relativeTarget('/ppt/presentation.xml', '/ppt/media/a.png')).toBe('media/a.png');
    expect(relativeTarget('/ppt/slides/slide1.xml', '/ppt/slides/slide2.xml')).toBe('slide2.xml');
    expect(relativeTarget('/a/b/c.xml', '/x.png')).toBe('../../x.png');
  });
});

describe('deduplicateMedia', () => {
  it('repoints duplicates at the first copy and removes them', () => {
    const src = patch(mediaDeck())
      .add('ppt/media/image9.png', PNG) // same bytes as image1
      .rel('ppt/slides/slide2.xml', 'rIdI9', REL.image, '../media/image9.png')
      .replace('ppt/slides/slide2.xml', '</p:spTree>', `${pic(20, 'rIdI9', IN, IN)}</p:spTree>`)
      .bytes();
    let result: ReturnType<typeof deduplicateMedia> | null = null;
    const out = transform(src, (pkg) => {
      result = deduplicateMedia(pkg);
    });
    expect([...result!.replaced]).toEqual([['/ppt/media/image9.png', '/ppt/media/image1.png']]);
    expect(unzipSync(out)['ppt/media/image9.png']).toBeUndefined();
    expect(xmlOf(out, 'ppt/slides/_rels/slide2.xml.rels')).toMatch(
      /Id="rIdI9"[^>]*Target="..\/media\/image1.png"/,
    );
    expect(verifyPackage(out).ok).toBe(true);
    expect(loadDeck(openPackage(out)).slides).toHaveLength(2);
  });

  it('changes nothing when every media part is distinct', () => {
    const pkg = openPackage(mediaDeck());
    expect(deduplicateMedia(pkg).replaced.size).toBe(0);
    expect(pkg.dirty.size).toBe(0);
  });

  it('never merges parts of a different content type', () => {
    const src = patch(mediaDeck()).add('ppt/media/same.bin', PNG, 'image/x-other').bytes();
    const pkg = openPackage(src);
    expect(deduplicateMedia(pkg).replaced.size).toBe(0);
  });
});

describe('removeUnusedMedia', () => {
  it('drops image relationships nothing references, and the image', () => {
    const src = mediaDeck();
    let removed: string[] = [];
    const out = transform(src, (pkg) => {
      removed = removeUnusedMedia(pkg);
    });
    expect(removed).toEqual(['/ppt/media/image7.png']);
    expect(xmlOf(out, 'ppt/slides/_rels/slide2.xml.rels')).not.toContain('rIdI7');
    expect(verifyPackage(out).ok).toBe(true);
  });

  it('returns nothing when every image is used', () => {
    const once = transform(mediaDeck(), (pkg) => removeUnusedMedia(pkg));
    expect(removeUnusedMedia(openPackage(once))).toEqual([]);
  });
});
