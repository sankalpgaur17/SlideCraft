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

/** A one-row table whose cells hold the given raw paragraphs. */
export const table = (id: number, cells: string[], y = 4000000): string =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>` +
  `<p:xfrm><a:off x="500000" y="${y}"/><a:ext cx="6000000" cy="1000000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>` +
  `<a:tblGrid>${cells.map(() => '<a:gridCol w="2000000"/>').join('')}</a:tblGrid><a:tr h="370840">` +
  cells.map((c) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${c}</a:txBody></a:tc>`).join('') +
  '</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>';

/** Shape with an explicit id, position, raw spPr extras and optional text (EMU). */
export const shapeAt = (
  id: number,
  b: { x: number; y: number; cx: number; cy: number },
  opts: {
    extra?: string;
    paras?: string;
    name?: string;
    nvExtra?: string;
    xfrmAttrs?: string;
  } = {},
): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${opts.name ?? `Shape ${id}`}"/><p:cNvSpPr>${opts.nvExtra ?? ''}</p:cNvSpPr><p:nvPr/></p:nvSpPr>` +
  `<p:spPr><a:xfrm${opts.xfrmAttrs ?? ''}><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${opts.extra ?? ''}</p:spPr>` +
  (opts.paras ? `<p:txBody><a:bodyPr/><a:lstStyle/>${opts.paras}</p:txBody>` : '') +
  '</p:sp>';

/** Re-opens output bytes as a deck. */
export const reopen = (bytes: Uint8Array): Deck => loadDeck(openPackage(bytes));

/** A text box at (x, y, w, h) pt with its own bodyPr attributes / children. */
export const tbox = (
  id: number,
  b: { x: number; y: number; w: number; h: number },
  paras: string,
  bodyPr = 'wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"',
  bodyKids = '',
  xfrmAttrs = '',
): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Box ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr><a:xfrm${xfrmAttrs}><a:off x="${b.x * 12700}" y="${b.y * 12700}"/><a:ext cx="${b.w * 12700}" cy="${b.h * 12700}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
  `<p:txBody><a:bodyPr ${bodyPr}>${bodyKids}</a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
