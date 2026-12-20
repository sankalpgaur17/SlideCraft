import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck } from '@slidecraft/pptx-core';
import { buildDeck } from '../../../pptx-core/test/helpers/deck-builder.js';
import type { DeckSpec } from '../../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../../pptx-core/test/helpers/shape-deck.js';

export const PT = 12700;
export const xfrm = (x: number, y: number, w: number, h: number, extra = ''): string =>
  `<a:xfrm${extra}><a:off x="${x * PT}" y="${y * PT}"/><a:ext cx="${w * PT}" cy="${h * PT}"/></a:xfrm>`;
export const run = (
  t: string,
  o: { sz?: number; b?: boolean; face?: string; colour?: string } = {},
) =>
  `<a:r><a:rPr lang="en-US"${o.sz ? ` sz="${o.sz * 100}"` : ''}${o.b ? ' b="1"' : ''}>` +
  (o.colour ? `<a:solidFill><a:srgbClr val="${o.colour}"/></a:solidFill>` : '') +
  `<a:latin typeface="${o.face ?? 'Calibri'}"/></a:rPr><a:t>${t}</a:t></a:r>`;
export const para = (runs: string, pPr = '') => `<a:p>${pPr}${runs}</a:p>`;

export interface BoxOpts {
  id?: number;
  geom?: string;
  fill?: string;
  line?: string;
  rot?: number;
  flip?: string;
  body?: string;
  paras?: string;
}
export const box = (x: number, y: number, w: number, h: number, o: BoxOpts = {}): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${o.id ?? 2}" name="Box ${o.id ?? 2}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
  `<p:spPr>${xfrm(x, y, w, h, `${o.rot ? ` rot="${o.rot * 60000}"` : ''}${o.flip ?? ''}`)}` +
  `<a:prstGeom prst="${o.geom ?? 'rect'}"><a:avLst/></a:prstGeom>` +
  (o.fill ? `<a:solidFill><a:srgbClr val="${o.fill}"/></a:solidFill>` : '<a:noFill/>') +
  (o.line ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${o.line}"/></a:solidFill></a:ln>` : '') +
  `</p:spPr>` +
  (o.paras
    ? `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" ${o.body ?? ''}><a:noAutofit/></a:bodyPr><a:lstStyle/>${o.paras}</p:txBody>`
    : '') +
  `</p:sp>`;

export const deckWith = (body: string, spec: Partial<DeckSpec> = {}, bg = ''): Deck =>
  loadDeck(openPackage(buildDeck({ slides: [{ xml: slideXml(body, bg) }], ...spec })));
