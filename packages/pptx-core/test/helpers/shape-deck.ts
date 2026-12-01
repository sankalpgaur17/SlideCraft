import { openPackage } from '../../src/index.js';
import { loadDeck } from '../../src/model/deck.js';
import type { Deck } from '../../src/model/deck.js';
import type { DeckSpec } from './deck-builder.js';
import { buildDeck } from './deck-builder.js';

export const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
export const GP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
export const slideXml = (body: string, bg = ''): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld>${bg}<p:spTree>${GP}${body}</p:spTree></p:cSld></p:sld>`;
export const deckOf = (body: string, spec: Partial<DeckSpec> = {}, bg = ''): Deck =>
  loadDeck(openPackage(buildDeck({ slides: [{ xml: slideXml(body, bg) }], ...spec })));
