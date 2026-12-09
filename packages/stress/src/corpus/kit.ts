// Shared bits for the harness builder's families: a title+body master, filler-rich sentences.
import { finish, newPres } from './support/pkg.js';
import type { Pres, Slide } from './support/pkg.js';

export { finish, newPres };
export type { Pres, Slide };

/** Defines a master with title and body placeholders sized for the presentation's layout. */
export function titleBodyMaster(
  pres: Pres,
  o: { w: number; h: number; font?: string; name?: string; titleSize?: number; bodySize?: number },
): string {
  const name = o.name ?? 'TITLE_BODY';
  const m = Math.min(o.w, o.h) * 0.06;
  pres.defineSlideMaster({
    title: name,
    background: { color: 'FFFFFF' },
    objects: [
      {
        placeholder: {
          options: {
            name: 'title',
            type: 'title',
            x: m,
            y: m,
            w: o.w - 2 * m,
            h: o.h * 0.15,
            fontFace: o.font ?? 'Calibri',
            fontSize: o.titleSize ?? 28,
          },
          text: '',
        },
      },
      {
        placeholder: {
          options: {
            name: 'body',
            type: 'body',
            x: m,
            y: m + o.h * 0.18,
            w: o.w - 2 * m,
            h: o.h * 0.68,
            fontFace: o.font ?? 'Calibri',
            fontSize: o.bodySize ?? 18,
          },
          text: '',
        },
      },
    ],
    slideNumber: { x: o.w - 0.9, y: o.h - 0.5, w: 0.6, h: 0.35, fontSize: 10 },
  });
  return name;
}

/** Sentences with filler words (Tighten text has something to remove) and protected tokens. */
export const WORDY = [
  'We really need to very quickly grow revenue by 15% before 31 March 2027.',
  'It is actually quite important that we basically keep churn under 2.5% every month.',
  'The team just simply delivered 48 releases and truly improved uptime to 99.95%.',
  'Our pipeline is really strong at $3.4M, with 120 qualified leads in Q4.',
  'Customers really love the product; NPS rose from 31 to 47 in one year.',
  'We are very confident the Pune and Austin offices will open by June 2027.',
];

export const wordy = (i: number): string => WORDY[i % WORDY.length]!;

export const bullets = (items: string[], o: Record<string, unknown> = {}) =>
  items.map((text) => ({ text, options: { bullet: true, breakLine: true, ...o } }));

export const slidesOf = (pres: Pres, n: number, master?: string): Slide[] =>
  Array.from({ length: n }, () => pres.addSlide(master ? { masterName: master } : {}));
