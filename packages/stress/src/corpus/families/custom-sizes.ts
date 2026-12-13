// Unusual slide sizes: A4 landscape and portrait, 21:9, 4:5 portrait (social), Letter, and a
// tiny 4 x 3 in card. Content laid out relative to the size.
import { sentence, title } from '../support/content.js';
import { pngUri } from '../support/images.js';
import { bullets, finish, newPres, titleBodyMaster } from '../kit.js';
import type { DeckCase, Family } from '../types.js';

const SIZES = {
  'a4-landscape': { w: 11.69, h: 8.27 },
  'a4-portrait': { w: 8.27, h: 11.69 },
  'ultrawide-21x9': { w: 13.33, h: 5.71 },
  'portrait-4x5': { w: 8, h: 10 },
  letter: { w: 11, h: 8.5 },
  'card-4x3in': { w: 4, h: 3 },
} as const;

type Size = keyof typeof SIZES;

function custom(name: Size, slides: number, placeholders: boolean): DeckCase {
  const { w, h } = SIZES[name];
  return {
    id: `custom-sizes-${name}`,
    family: 'custom-sizes',
    description: `${slides} slides at ${w} x ${h} in${placeholders ? ' with title/body placeholders' : ''}, a picture and a footer line`,
    tags: ['size', name],
    async build() {
      const pres = newPres();
      pres.defineLayout({ name: `L_${name}`, width: w, height: h });
      pres.layout = `L_${name}`;
      const m = Math.min(w, h) * 0.06;
      const master = placeholders
        ? titleBodyMaster(pres, {
            w,
            h,
            titleSize: Math.round(Math.min(w, h) * 3.5),
            bodySize: Math.max(10, Math.round(Math.min(w, h) * 2)),
          })
        : undefined;
      for (let i = 0; i < slides; i++) {
        const s = pres.addSlide(master ? { masterName: master } : {});
        if (master) s.addText(title(i), { placeholder: 'title' });
        else
          s.addText(title(i), {
            x: m,
            y: m,
            w: w - 2 * m,
            h: h * 0.14,
            fontSize: Math.round(Math.min(w, h) * 3.5),
            bold: true,
          });
        const items = bullets([sentence(i), sentence(i + 1)]);
        if (master) s.addText(items, { placeholder: 'body' });
        else
          s.addText(items, {
            x: m,
            y: h * 0.22,
            w: (w - 2 * m) * 0.6,
            h: h * 0.6,
            fontSize: Math.max(9, Math.round(Math.min(w, h) * 2)),
          });
        s.addImage({
          data: pngUri(300, 200, { seed: i + 3, noise: 20 }),
          x: w * 0.68,
          y: h * 0.3,
          w: w * 0.27,
          h: w * 0.18,
        });
        s.addText(`Page ${i + 1} | 2026`, {
          x: m,
          y: h - m - 0.3,
          w: w - 2 * m,
          h: 0.3,
          fontSize: 9,
          color: '808080',
        });
      }
      return finish(pres);
    },
  };
}

export const family: Family = {
  name: 'custom-sizes',
  cases: [
    custom('a4-landscape', 4, true),
    custom('a4-portrait', 3, false),
    custom('ultrawide-21x9', 4, false),
    custom('portrait-4x5', 3, true),
    custom('letter', 4, false),
    custom('card-4x3in', 3, false),
  ],
};
