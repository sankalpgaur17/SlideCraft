// Old 4:3 decks: Times/Arial, centred titles, clip-art style shapes, word-art-ish text with
// shadows and outlines, 4:3 pictures, footers typed by hand.
import { sentence, title } from '../support/content.js';
import { pngUri } from '../support/images.js';
import { bullets, finish, newPres, titleBodyMaster, wordy } from '../kit.js';
import { pick, rng } from '../rng.js';
import type { DeckCase, Family } from '../types.js';

function legacy(
  seed: number,
  o: { slides: number; placeholders?: boolean; pictures?: boolean; footer?: boolean },
): DeckCase {
  return {
    id: `legacy-4x3-${seed}`,
    family: 'legacy-4x3',
    description: `${o.slides} slides at 4:3 (10 x 7.5 in)${o.placeholders ? ', title/body placeholders' : ''}${o.pictures ? ', 4:3 pictures' : ''}${o.footer ? ', hand-typed footers' : ''}, shapes and shadowed titles`,
    tags: ['4:3', 'legacy'],
    async build() {
      const r = rng(seed * 59);
      const pres = newPres('LAYOUT_4x3');
      const font = pick(r, ['Times New Roman', 'Arial', 'Tahoma', 'Book Antiqua']);
      const master = o.placeholders
        ? titleBodyMaster(pres, { w: 10, h: 7.5, font, titleSize: 36, bodySize: 24 })
        : undefined;
      for (let i = 0; i < o.slides; i++) {
        const s = pres.addSlide(master ? { masterName: master } : {});
        s.background = { color: i % 2 ? 'FFFFF0' : 'FFFFFF' };
        const tOpts = {
          fontFace: font,
          fontSize: 36,
          bold: true,
          color: '003366',
          align: 'center' as const,
          shadow: { type: 'outer' as const, blur: 3, offset: 2, angle: 45, color: '808080' },
        };
        if (master) s.addText(title(i + seed), { placeholder: 'title', ...tOpts });
        else s.addText(title(i + seed), { x: 0.5, y: 0.4, w: 9, h: 1.2, ...tOpts });
        const body = bullets([sentence(i), wordy(i), sentence(i + 5)]);
        if (master) s.addText(body, { placeholder: 'body', fontFace: font });
        else
          s.addText(body, {
            x: 0.7,
            y: 1.9,
            w: o.pictures ? 5.2 : 8.6,
            h: 4.2,
            fontSize: 22,
            fontFace: font,
          });
        if (o.pictures)
          s.addImage({
            data: pngUri(400, 300, { seed: seed + i, noise: 30 }),
            x: 6.1,
            y: 2.2,
            w: 3.4,
            h: 2.55,
          });
        if (i % 2 === 0) {
          s.addShape('star5', { x: 8.4, y: 6.2, w: 0.9, h: 0.9, fill: { color: 'FFC000' } });
          s.addShape('rightArrow', { x: 0.6, y: 6.3, w: 1.6, h: 0.6, fill: { color: '99CCFF' } });
        }
        if (o.footer)
          s.addText(`ACME Corp Confidential    ${i + 1}`, {
            x: 0.5,
            y: 6.95,
            w: 9,
            h: 0.4,
            fontSize: 10,
            fontFace: font,
            align: 'center',
          });
        s.addNotes(`${sentence(i + 2)}`);
      }
      return finish(pres);
    },
  };
}

export const family: Family = {
  name: 'legacy-4x3',
  cases: [
    legacy(1, { slides: 5 }),
    legacy(2, { slides: 6, placeholders: true }),
    legacy(3, { slides: 5, pictures: true, footer: true }),
    legacy(4, { slides: 8, placeholders: true, pictures: true }),
    legacy(5, { slides: 4, footer: true }),
  ],
};
