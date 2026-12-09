// Text-heavy slides: walls of text, overflowing boxes, shrink-on-overflow, 3 bullet levels,
// long unbreakable URLs and words, tiny boxes.
import { sentence, sentences, title } from '../support/content.js';
import { finish, newPres, titleBodyMaster, wordy } from '../kit.js';
import { intIn, rng } from '../rng.js';
import type { DeckCase, Family } from '../types.js';

const LONG_URL =
  'https://reports.example.com/2026/annual/financial-statements/consolidated-balance-sheet-and-notes-v3-final-final.pdf';

function dense(
  seed: number,
  o: {
    slides: number;
    words: number;
    overflow?: boolean;
    shrink?: boolean;
    placeholders?: boolean;
    size?: number;
  },
): DeckCase {
  return {
    id: `dense-text-${seed}`,
    family: 'dense-text',
    description: `${o.slides} slides with ~${o.words} words each${o.overflow ? ', boxes too small (overflow)' : ''}${o.shrink ? ', shrink text on overflow' : ''}${o.placeholders ? ', body placeholders' : ''}`,
    tags: ['dense', 'fit', ...(o.overflow ? ['overflow'] : []), ...(o.shrink ? ['autofit'] : [])],
    async build() {
      const r = rng(seed * 313);
      const pres = newPres();
      const master = o.placeholders
        ? titleBodyMaster(pres, { w: 10, h: 5.625, bodySize: o.size ?? 14 })
        : undefined;
      for (let i = 0; i < o.slides; i++) {
        const s = pres.addSlide(master ? { masterName: master } : {});
        if (master) s.addText(title(i), { placeholder: 'title' });
        else s.addText(title(i), { x: 0.4, y: 0.2, w: 9.2, h: 0.7, fontSize: 26, bold: true });
        const parts: string[] = [];
        let k = 0;
        while (parts.join(' ').split(/\s+/).length < o.words) {
          parts.push(k % 3 ? sentence(i + k) : wordy(i + k));
          k++;
        }
        const paras = parts.map((t, n) => ({
          text: t,
          options: {
            bullet: n % 4 !== 0 ? { indent: 15 } : false,
            indentLevel: n % 4 === 0 ? 0 : ((n % 3) as 0 | 1 | 2),
            breakLine: true,
          },
        }));
        if (i % 4 === 3)
          paras.push({
            text: `Full report: ${LONG_URL}`,
            options: { bullet: false, indentLevel: 0, breakLine: true },
          });
        if (master)
          s.addText(paras, { placeholder: 'body', ...(o.shrink ? { fit: 'shrink' } : {}) });
        else
          s.addText(paras, {
            x: 0.4,
            y: 1.0,
            w: o.overflow ? 5.5 : 9.2,
            h: o.overflow ? 2.2 : 4.3,
            fontSize: o.size ?? 14,
            valign: 'top',
            ...(o.shrink ? { fit: 'shrink' } : {}),
          });
        if (o.overflow) {
          // a sidebar that the overflowing body runs into
          s.addText(sentences(i, 3).join(' '), {
            x: 6.1,
            y: 1.0,
            w: 3.5,
            h: 1.5,
            fontSize: 12,
            fill: { color: 'EEF3FA' },
          });
          s.addText('Supercalifragilisticexpialidociousnessandsomemore', {
            x: 6.1,
            y: 2.7,
            w: 1.4,
            h: 0.4,
            fontSize: 12,
          });
        }
        if (r() > 0.5)
          s.addText(`Note ${intIn(r, 1, 9)}: ${sentence(i)}`, {
            x: 0.4,
            y: 5.25,
            w: 9.2,
            h: 0.3,
            fontSize: 8,
            color: '808080',
          });
        s.addNotes(sentences(i, 4).join('\n'));
      }
      return finish(pres);
    },
  };
}

export const family: Family = {
  name: 'dense-text',
  cases: [
    dense(1, { slides: 5, words: 180 }),
    dense(2, { slides: 6, words: 260, overflow: true }),
    dense(3, { slides: 5, words: 220, shrink: true }),
    dense(4, { slides: 8, words: 160, placeholders: true }),
    dense(5, { slides: 4, words: 400, placeholders: true, shrink: true, size: 12 }),
    dense(6, { slides: 6, words: 120, overflow: true, size: 20 }),
  ],
};
