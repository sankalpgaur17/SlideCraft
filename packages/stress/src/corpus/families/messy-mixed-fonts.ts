// Decks as people really make them: many fonts, jittered sizes, near-duplicate colours,
// boxes almost aligned, random bold/italic, text pasted from elsewhere.
import { sentence, title } from '../support/content.js';
import { bullets, finish, newPres, titleBodyMaster, wordy } from '../kit.js';
import { intIn, pick, rng } from '../rng.js';
import type { DeckCase, Family } from '../types.js';

const FONTS = [
  'Arial',
  'Calibri',
  'Times New Roman',
  'Comic Sans MS',
  'Georgia',
  'Verdana',
  'Tahoma',
  'Garamond',
  'Century Gothic',
  'Calibri Light',
  'Arial Narrow',
  'Trebuchet MS',
];
const BLUES = ['1F4E79', '1F4E7A', '204F79', '2E75B6', '2E74B5', '4472C4', '4473C5'];
const GREYS = ['595959', '5A5A5A', '7F7F7F', '808080', '404040'];

function messy(
  seed: number,
  slides: number,
  o: { placeholders?: boolean; fonts?: number } = {},
): DeckCase {
  return {
    id: `messy-mixed-fonts-${seed}`,
    family: 'messy-mixed-fonts',
    description: `${slides} slides, ${o.fonts ?? FONTS.length} fonts mixed per run, jittered sizes/colours/positions${o.placeholders ? ', placeholders with overrides' : ''}`,
    tags: ['messy', 'fonts', 'colours', 'alignment'],
    async build() {
      const r = rng(seed * 101);
      const fonts = FONTS.slice(0, o.fonts ?? FONTS.length);
      const pres = newPres();
      const master = o.placeholders ? titleBodyMaster(pres, { w: 10, h: 5.625 }) : undefined;
      for (let i = 0; i < slides; i++) {
        const s = pres.addSlide(master ? { masterName: master } : {});
        const jx = () => (r() - 0.5) * 0.12;
        const tOpts = {
          fontFace: pick(r, fonts),
          fontSize: intIn(r, 24, 40),
          color: pick(r, BLUES),
          bold: r() > 0.3,
        };
        if (master) s.addText(title(i + seed), { placeholder: 'title', ...tOpts });
        else s.addText(title(i + seed), { x: 0.5 + jx(), y: 0.3 + jx(), w: 9, h: 0.9, ...tOpts });
        // body: runs in different fonts within one paragraph
        const runs = Array.from({ length: intIn(r, 3, 6) }, (_, k) => ({
          text: `${k % 2 ? wordy(i + k) : sentence(i + k)} `,
          options: {
            fontFace: pick(r, fonts),
            fontSize: intIn(r, 13, 24),
            color: pick(r, r() > 0.5 ? GREYS : BLUES),
            bold: r() > 0.8,
            italic: r() > 0.85,
            breakLine: r() > 0.5,
          },
        }));
        if (master) s.addText(runs, { placeholder: 'body' });
        else s.addText(runs, { x: 0.5 + jx(), y: 1.4 + jx(), w: 6 + jx(), h: 3.4, valign: 'top' });
        // side boxes, nearly but not quite aligned
        const n = intIn(r, 1, 3);
        for (let k = 0; k < n; k++)
          s.addText(
            bullets([`${sentence(i * 3 + k).slice(0, 40)}`, `Item ${k + 1}: ${intIn(r, 1, 99)}%`]),
            {
              x: 6.8 + jx(),
              y: 1.4 + k * 1.2 + jx(),
              w: 2.8 + jx(),
              h: 1.0,
              fontFace: pick(r, fonts),
              fontSize: intIn(r, 11, 16),
              color: pick(r, GREYS),
              fill: { color: r() > 0.5 ? 'F2F2F2' : 'F3F3F3' },
            },
          );
        if (r() > 0.6)
          s.addShape('rect', {
            x: 0.5 + jx(),
            y: 5.0,
            w: 9,
            h: 0.05,
            fill: { color: pick(r, BLUES) },
          });
        if (r() > 0.5) s.addNotes(`Remember: ${sentence(i)}`);
      }
      return finish(pres);
    },
  };
}

export const family: Family = {
  name: 'messy-mixed-fonts',
  cases: [
    messy(1, 5),
    messy(2, 9, { placeholders: true }),
    messy(3, 15),
    messy(4, 7, { fonts: 3 }),
    messy(5, 12, { placeholders: true, fonts: 5 }),
    messy(6, 30),
  ],
};
