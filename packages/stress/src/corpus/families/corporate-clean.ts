import { bullets, finish, newPres, titleBodyMaster, wordy } from '../kit.js';
import { pick, rng } from '../rng.js';
import type { DeckCase, Family } from '../types.js';

const FONTS = ['Calibri', 'Arial', 'Segoe UI', 'Helvetica'] as const;
const TOPICS = ['Quarterly review', 'Strategy update', 'Product roadmap', 'Board meeting'];

/** Well-formed, consistent corporate decks: tools should change little and break nothing. */
function corporate(
  seed: number,
  slides: number,
  o: { placeholders?: boolean; huge?: boolean } = {},
): DeckCase {
  return {
    id: `corporate-clean-${seed}`,
    family: 'corporate-clean',
    description: `${slides} consistent slides: title, bullets, two-column slides, slide numbers, notes${o.placeholders ? ' (title/body placeholders)' : ''}`,
    tags: [
      'clean',
      'pptxgenjs',
      ...(o.huge ? ['huge'] : []),
      ...(o.placeholders ? ['placeholders'] : []),
    ],
    async build() {
      const r = rng(seed);
      const font = pick(r, FONTS);
      const pres = newPres();
      const master = o.placeholders ? titleBodyMaster(pres, { w: 10, h: 5.625, font }) : undefined;
      const topic = pick(r, TOPICS);
      const t = pres.addSlide();
      t.addText(topic, {
        x: 0.6,
        y: 1.8,
        w: 8.8,
        h: 1.2,
        fontSize: 40,
        bold: true,
        fontFace: font,
      });
      t.addText('Prepared 12 March 2026 | www.example.com', {
        x: 0.6,
        y: 3.1,
        w: 8.8,
        h: 0.6,
        fontSize: 16,
        fontFace: font,
        color: '555555',
      });
      for (let i = 1; i < slides; i++) {
        const s = pres.addSlide(master ? { masterName: master } : {});
        if (master) s.addText(`${topic}: part ${i}`, { placeholder: 'title' });
        else
          s.addText(`${topic}: part ${i}`, {
            x: 0.6,
            y: 0.4,
            w: 8.8,
            h: 0.8,
            fontSize: 28,
            bold: true,
            fontFace: font,
          });
        if (i % 3 === 0) {
          s.addText(`Revenue grew ${10 + i}% to $${(1.2 + i / 10).toFixed(1)}M`, {
            x: 0.6,
            y: 1.5,
            w: 4.2,
            h: 3,
            fontSize: 18,
            fontFace: font,
          });
          s.addText(`Costs fell ${i}% across ${i + 2} regions`, {
            x: 5.2,
            y: 1.5,
            w: 4.2,
            h: 3,
            fontSize: 18,
            fontFace: font,
          });
        } else {
          const items = [`Point one for slide ${i}`, `Point two with ${i * 7} items`, wordy(i)];
          if (master) s.addText(bullets(items), { placeholder: 'body' });
          else
            s.addText(bullets(items), {
              x: 0.6,
              y: 1.5,
              w: 8.8,
              h: 3.2,
              fontSize: 18,
              fontFace: font,
            });
        }
        if (!master)
          s.addText(`${i + 1}`, { x: 9.0, y: 5.1, w: 0.6, h: 0.4, fontSize: 10, fontFace: font });
        s.addNotes(`Speaker note for slide ${i + 1}: mention ${i * 3}%.`);
      }
      return finish(pres);
    },
  };
}

export const family: Family = {
  name: 'corporate-clean',
  cases: [
    corporate(1, 4),
    corporate(2, 8),
    corporate(3, 12, { placeholders: true }),
    corporate(4, 6, { placeholders: true }),
    corporate(5, 20),
    corporate(6, 200, { placeholders: true, huge: true }),
  ],
};
