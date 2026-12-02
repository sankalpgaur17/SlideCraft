import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck } from '@slidecraft/pptx-core';
import { buildDeck, sp, txBody } from '../../pptx-core/test/helpers/deck-builder.js';
import type { DeckSpec } from '../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';

export {
  buildDeck,
  DEFAULT_MASTER,
  DEFAULT_THEME,
} from '../../pptx-core/test/helpers/deck-builder.js';
export { slideXml };

/** `<a:r>` with optional rPr attributes and children. */
export const run = (t: string, attrs = '', inner = ''): string =>
  `<a:r><a:rPr lang="en-US"${attrs}${inner ? `>${inner}</a:rPr>` : '/>'}<a:t>${t}</a:t></a:r>`;
export const para = (runs: string, pPr = ''): string => `<a:p>${pPr}${runs}</a:p>`;
export const latin = (face: string): string => `<a:latin typeface="${face}"/>`;

let nextId = 10;
/** Text box (not a placeholder) at the given position (EMU). */
export const box = (paras: string, y = 3000000, bodyPr?: string): string =>
  sp({
    id: nextId++,
    name: 'Box',
    xfrm: { x: 500000, y, cx: 8000000, cy: 1000000 },
    inner: bodyPr
      ? `<p:txBody><a:bodyPr>${bodyPr}</a:bodyPr><a:lstStyle/>${paras}</p:txBody>`
      : txBody(paras),
  });
export const titlePh = (paras: string, type = 'title'): string =>
  sp({ id: nextId++, name: 'Title', ph: { type }, inner: txBody(paras) });
export const bodyPh = (paras: string): string =>
  sp({ id: nextId++, name: 'Body', ph: { idx: 1 }, inner: txBody(paras) });

export const bytesOf = (slides: string[], spec: Partial<DeckSpec> = {}): Uint8Array =>
  buildDeck({ slides: slides.map((body) => ({ xml: slideXml(body) })), ...spec });
export const deckOf = (slides: string[], spec: Partial<DeckSpec> = {}): Deck =>
  loadDeck(openPackage(bytesOf(slides, spec)));

/** The id of the first run whose text equals `text`. */
export function runIdOf(deck: Deck, text: string): string {
  for (const slide of deck.slides) {
    const stack = [...slide.shapes];
    while (stack.length) {
      const s = stack.shift()!;
      stack.push(...s.children);
      const paras = [...s.paragraphs, ...(s.table?.cells.flatMap((c) => c.paragraphs) ?? [])];
      for (const p of paras) for (const r of p.runs) if (r.text === text) return r.id;
    }
  }
  throw new Error(`no run "${text}"`);
}

export const words = (n: number, w = 'word'): string =>
  Array.from({ length: n }, () => w).join(' ');
