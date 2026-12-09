// Picture-heavy decks: stretched pictures, a huge photo, cropped pictures, transparent PNG,
// SVG with PNG fallback, EMF, JPEG photos, a picture partly off the slide.
import jpeg from 'jpeg-js';
import { base64, png, pngUri } from '../support/images.js';
import { emu } from '../support/pkg.js';
import { pic } from '../support/xml.js';
import { newPres } from '../kit.js';
import { pkgOf } from '../support/pkg.js';
import type { Pkg } from '../support/pkg.js';
import { rng } from '../rng.js';
import type { DeckCase, Family } from '../types.js';

export function jpegBytes(w: number, h: number, seed: number, quality = 85): Uint8Array {
  const r = rng(seed);
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = (r() - 0.5) * 60;
      data[i] = Math.max(0, Math.min(255, (x / w) * 200 + 30 + n));
      data[i + 1] = Math.max(0, Math.min(255, (y / h) * 180 + 40 + n));
      data[i + 2] = Math.max(0, Math.min(255, 160 - (x / w) * 80 + n));
      data[i + 3] = 255;
    }
  return new Uint8Array(jpeg.encode({ data, width: w, height: h }, quality).data);
}

/** A tiny valid EMF: header, one rectangle, end of file. */
export function emfBytes(): Uint8Array {
  const b = new ArrayBuffer(152);
  const v = new DataView(b);
  let o = 0;
  const u32 = (x: number) => (v.setUint32(o, x, true), (o += 4));
  const i32 = (x: number) => (v.setInt32(o, x, true), (o += 4));
  const u16 = (x: number) => (v.setUint16(o, x, true), (o += 2));
  u32(1);
  u32(108);
  [0, 0, 99, 99].forEach(i32);
  [0, 0, 2645, 2645].forEach(i32);
  u32(0x464d4520);
  u32(0x10000);
  u32(152);
  u32(3);
  u16(1);
  u16(0);
  u32(0);
  u32(0);
  u32(0);
  [1024, 768, 320, 240].forEach(i32);
  u32(0);
  u32(0);
  u32(0);
  [320000, 240000].forEach(i32);
  // EMR_RECTANGLE
  u32(43);
  u32(24);
  [10, 10, 90, 90].forEach(i32);
  // EMR_EOF
  u32(14);
  u32(20);
  u32(0);
  u32(16);
  u32(20);
  return new Uint8Array(b);
}

const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" fill="#4472c4"/><circle cx="50" cy="50" r="40" fill="#ed7d31"/><text x="110" y="60" font-size="24" fill="#fff">Logo</text></svg>',
);

function svgPic(
  id: number,
  b: { x: number; y: number; cx: number; cy: number },
  pngRid: string,
  svgRid: string,
): string {
  return (
    `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Graphic ${id}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
    `<p:blipFill><a:blip r:embed="${pngRid}"><a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="http://schemas.microsoft.com/office/drawing/2016/SVG/main" r:embed="${svgRid}"/></a:ext></a:extLst></a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    `<p:spPr><a:xfrm><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
  );
}

type Variant = 'stretched' | 'huge' | 'cropped' | 'formats' | 'gallery' | 'offslide';

function images(seed: number, v: Variant): DeckCase {
  return {
    id: `images-heavy-${v}`,
    family: 'images-heavy',
    description: {
      stretched: 'photos squashed/stretched to wrong aspect ratios (1.3x to 3x)',
      huge: 'one 3000x2000 noisy photo and a 2400x1600 JPEG on small boxes (compress target)',
      cropped: 'pictures cropped with srcRect on each side, plus a crop-to-fit picture',
      formats: 'transparent PNG, SVG with PNG fallback, EMF, JPEG, GIF-free mix',
      gallery: '12 thumbnails per slide in a grid, captions under each',
      offslide: 'pictures bleeding off the slide edges and one fully off-slide',
    }[v],
    tags: ['images', v, ...(v === 'huge' ? ['heavy'] : [])],
    async build() {
      const r = rng(seed);
      const pres = newPres();
      const addTitle = (s: ReturnType<typeof pres.addSlide>, t: string) =>
        s.addText(t, { x: 0.4, y: 0.15, w: 9.2, h: 0.6, fontSize: 24, bold: true });
      if (v === 'stretched') {
        for (let i = 0; i < 4; i++) {
          const s = pres.addSlide();
          addTitle(s, `Team photo ${i + 1}`);
          const data = pngUri(400, 300, { seed: seed + i, noise: 30 });
          const f = [1.3, 1.8, 0.5, 3][i]!;
          s.addImage({
            data,
            x: 0.5,
            y: 1.0,
            w: 4 * Math.min(f, 2.2),
            h: 3 / Math.max(1, f / 2.2),
          });
          s.addImage({
            data: `data:image/jpeg;base64,${base64(jpegBytes(320, 240, seed + i))}`,
            x: 6,
            y: 1.0,
            w: 3.5,
            h: 1.2,
          });
          s.addText(`Caption: our office in city ${i + 1}, opened 2019.`, {
            x: 0.5,
            y: 4.9,
            w: 9,
            h: 0.4,
            fontSize: 12,
          });
        }
        return (await pkgOf(pres)).bytes();
      }
      if (v === 'huge') {
        const s = pres.addSlide();
        addTitle(s, 'Hero image');
        s.addImage({
          data: `data:image/png;base64,${base64(png(3000, 2000, { seed, noise: 60 }))}`,
          x: 1,
          y: 1,
          w: 3,
          h: 2,
        });
        const s2 = pres.addSlide();
        addTitle(s2, 'Second photo');
        s2.addImage({
          data: `data:image/jpeg;base64,${base64(jpegBytes(2400, 1600, seed, 95))}`,
          x: 1,
          y: 1,
          w: 2.4,
          h: 1.6,
        });
        return (await pkgOf(pres)).bytes();
      }
      if (v === 'cropped') {
        for (let i = 0; i < 3; i++) {
          const s = pres.addSlide();
          addTitle(s, `Cropped view ${i + 1}`);
          s.addImage({
            data: pngUri(600, 400, { seed: seed + i, noise: 20, ui: true }),
            x: 0.5,
            y: 1.0,
            w: 4,
            h: 3,
            sizing: { type: i === 0 ? 'crop' : i === 1 ? 'cover' : 'contain', w: 4, h: 3 },
          });
          s.addText(`Detail ${i + 1}: ${(r() * 100).toFixed(1)}% of screen`, {
            x: 5,
            y: 1,
            w: 4.5,
            h: 1,
            fontSize: 16,
          });
        }
        const pkg = await pkgOf(pres);
        const slide = pkg.slides()[0]!;
        const rid = pkg.addImage(slide, png(500, 500, { seed: 9 }));
        pkg.appendShapes(
          slide,
          pic(pkg.nextId(slide), { x: emu(5), y: emu(2.2), cx: emu(2), cy: emu(2) }, rid, {
            srcRect: '<a:srcRect l="10000" t="20000" r="5000" b="15000"/>',
          }),
        );
        return pkg.bytes();
      }
      if (v === 'formats') {
        const s = pres.addSlide();
        addTitle(s, 'Logos and graphics');
        s.addImage({
          data: `data:image/png;base64,${base64(png(300, 300, { seed, alpha: true }))}`,
          x: 0.5,
          y: 1.0,
          w: 2,
          h: 2,
        });
        s.addImage({
          data: `data:image/jpeg;base64,${base64(jpegBytes(640, 480, seed))}`,
          x: 3,
          y: 1.0,
          w: 2.67,
          h: 2,
        });
        pres
          .addSlide()
          .addText('Vector graphics', { x: 0.4, y: 0.15, w: 9.2, h: 0.6, fontSize: 24 });
        const pkg: Pkg = await pkgOf(pres);
        const slide2 = pkg.slides()[1]!;
        const fallback = pkg.addImage(slide2, png(200, 100, { seed: 3 }));
        const svgRid = pkg.addImage(slide2, SVG, 'svg');
        const emfRid = pkg.addImage(slide2, emfBytes(), 'emf');
        pkg.appendShapes(
          slide2,
          svgPic(
            pkg.nextId(slide2),
            { x: emu(0.5), y: emu(1), cx: emu(3), cy: emu(1.5) },
            fallback,
            svgRid,
          ) +
            pic(pkg.nextId(slide2) + 1, { x: emu(4), y: emu(1), cx: emu(2), cy: emu(2) }, emfRid, {
              name: 'EMF chart',
            }),
        );
        return pkg.bytes();
      }
      if (v === 'gallery') {
        for (let i = 0; i < 3; i++) {
          const s = pres.addSlide();
          addTitle(s, `Product gallery ${i + 1}`);
          for (let k = 0; k < 12; k++) {
            const x = 0.4 + (k % 6) * 1.55;
            const y = 1.0 + Math.floor(k / 6) * 2.1;
            s.addImage({
              data: pngUri(160, 120, { seed: seed * 13 + i * 12 + k, noise: 25 }),
              x,
              y,
              w: 1.4,
              h: 1.05,
            });
            s.addText(`Item ${i * 12 + k + 1}: $${(9.99 + k).toFixed(2)}`, {
              x,
              y: y + 1.1,
              w: 1.4,
              h: 0.4,
              fontSize: 9,
            });
          }
        }
        return (await pkgOf(pres)).bytes();
      }
      // offslide
      const s = pres.addSlide();
      addTitle(s, 'Full-bleed images');
      s.addImage({ data: pngUri(800, 450, { seed, noise: 20 }), x: -0.5, y: 1, w: 6, h: 3.4 });
      s.addImage({ data: pngUri(300, 300, { seed: seed + 1 }), x: 8.5, y: 4.2, w: 2, h: 2 });
      s.addImage({ data: pngUri(200, 200, { seed: seed + 2 }), x: 11, y: 1, w: 1.5, h: 1.5 });
      s.addText('Image credits: example.com/photos', { x: 0.4, y: 5.1, w: 6, h: 0.3, fontSize: 9 });
      return (await pkgOf(pres)).bytes();
    },
  };
}

export const family: Family = {
  name: 'images-heavy',
  cases: (['stretched', 'huge', 'cropped', 'formats', 'gallery', 'offslide'] as const).map((v, i) =>
    images(100 + i, v),
  ),
};
