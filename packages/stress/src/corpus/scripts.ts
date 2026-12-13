// Shared builder for the non-Latin script families (RTL, CJK, Devanagari): slides of mixed
// script and Latin text with numbers, tables and notes, in the script's usual fonts.
import { bullets, finish, newPres, titleBodyMaster } from './kit.js';
import { pick, rng } from './rng.js';
import type { DeckCase } from './types.js';

export interface ScriptSpec {
  family: string;
  lang: string;
  fonts: string[];
  rtl?: boolean;
  titles: string[];
  lines: string[];
  /** Vertical East Asian text on one box. */
  vertical?: boolean;
}

export function scriptCase(
  s: ScriptSpec,
  id: string,
  o: { slides: number; seed: number; placeholders?: boolean; mixLatin?: boolean; table?: boolean },
): DeckCase {
  return {
    id: `${s.family}-${id}`,
    family: s.family,
    description: `${o.slides} slides of ${s.lang} text${o.mixLatin ? ' mixed with English in the same runs' : ''}${o.placeholders ? ', placeholders' : ''}${o.table ? ', a table' : ''}${s.rtl ? ', right-to-left' : ''}`,
    tags: ['script', s.lang, ...(s.rtl ? ['rtl'] : [])],
    async build() {
      const r = rng(o.seed);
      const pres = newPres();
      if (s.rtl) pres.rtlMode = true;
      const font = pick(r, s.fonts);
      const master = o.placeholders ? titleBodyMaster(pres, { w: 10, h: 5.625, font }) : undefined;
      const base = {
        fontFace: font,
        lang: s.lang,
        ...(s.rtl ? { rtlMode: true, align: 'right' as const } : {}),
      };
      for (let i = 0; i < o.slides; i++) {
        const sl = pres.addSlide(master ? { masterName: master } : {});
        const t = s.titles[i % s.titles.length]!;
        if (master) sl.addText(t, { placeholder: 'title', ...base });
        else sl.addText(t, { x: 0.4, y: 0.3, w: 9.2, h: 0.8, fontSize: 30, bold: true, ...base });
        const lines = [0, 1, 2].map((k) => {
          const l = s.lines[(i + k) % s.lines.length]!;
          return o.mixLatin && k === 1 ? `${l} (Revenue ${12 + i}% / Acme Corp, www.acme.com)` : l;
        });
        if (master) sl.addText(bullets(lines), { placeholder: 'body', ...base });
        else
          sl.addText(bullets(lines), {
            x: 0.4,
            y: 1.3,
            w: s.vertical && i === 1 ? 6 : 9.2,
            h: 3.2,
            fontSize: 18,
            ...base,
          });
        if (s.vertical && i === 1)
          sl.addText(s.lines[0]!, {
            x: 7,
            y: 1.3,
            w: 1.2,
            h: 3.5,
            fontSize: 18,
            vert: 'eaVert',
            ...base,
          });
        if (o.table && i === o.slides - 1)
          sl.addTable(
            [
              [{ text: s.titles[0]! }, { text: '2025' }, { text: '2026' }],
              [{ text: s.lines[0]!.slice(0, 12) }, { text: '1,250' }, { text: '1,480' }],
              [{ text: s.lines[1]!.slice(0, 12) }, { text: '₹3,40,000' }, { text: '12.5%' }],
            ] as never,
            { x: 0.4, y: 4.0, w: 6, fontSize: 12, ...base },
          );
        sl.addNotes(`${s.lines[(i + 3) % s.lines.length]} 2026`);
      }
      return finish(pres);
    },
  };
}
