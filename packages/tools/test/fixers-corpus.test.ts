import { describe, expect, it } from 'vitest';
import {
  findMatches,
  fixAlignment,
  fixColours,
  fixEmptyPlaceholders,
  fixFontSizes,
  fixOffSlide,
  makeProfessional,
  fixFooter,
  fixStretchedImages,
  replaceMatches,
} from '../src/index.js';
import type { FixResult } from '../src/index.js';
import { generateCorpus, generateLargeDeck } from '../../pptx-core/test/helpers/corpus.js';
import { buildFixtureDecks } from '../../pptx-core/test/helpers/fixture-decks.js';
import { buildRichDeck } from '../../pptx-core/test/helpers/structure-decks.js';
import { buildEditDeck } from '../../pptx-core/test/helpers/edit-decks.js';
import { buildTextPartDeck } from '../../pptx-core/test/helpers/text-part-decks.js';
import { buildImageDeck } from './helpers/image-deck.js';
import { buildMessyDeck } from './helpers/messy-deck.js';

const FIXERS: Array<[string, (b: Uint8Array) => FixResult]> = [
  ['font sizes', (b) => fixFontSizes(b)],
  ['colours', (b) => fixColours(b)],
  ['colours + palette', (b) => fixColours(b, { palette: 'forest' })],
  ['alignment', (b) => fixAlignment(b)],
  ['stretched images', (b) => fixStretchedImages(b)],
  ['empty placeholders', (b) => fixEmptyPlaceholders(b)],
  ['off-slide', (b) => fixOffSlide(b)],
  ['footer', (b) => fixFooter(b, { slideNumber: true, footerText: 'Footer', date: true })],
  [
    'find & replace',
    (b) => {
      const q = { text: 'e' };
      return replaceMatches(
        b,
        q,
        findMatches(b, q).matches.map((m) => m.id),
        'é',
      );
    },
  ],
];

const allDecks = async () => [
  ...(await generateCorpus()),
  ...buildFixtureDecks(),
  { name: 'rich', bytes: buildRichDeck() },
  { name: 'edit', bytes: buildEditDeck() },
  { name: 'text parts', bytes: buildTextPartDeck() },
  { name: 'images', bytes: buildImageDeck() },
  { name: 'messy', bytes: buildMessyDeck() },
];

describe('fixers on the corpus and fixture decks', () => {
  it('verify, leave the input alone and are idempotent', { timeout: 240_000 }, async () => {
    const decks = await allDecks();
    for (const d of decks)
      for (const [name, fix] of FIXERS) {
        const label = `${name} on ${d.name}`;
        const copy = d.bytes.slice();
        const first = fix(d.bytes);
        expect(first.verify.ok, label).toBe(true);
        expect(d.bytes, label).toEqual(copy);
        if (name === 'find & replace') continue;
        expect(fix(first.bytes).changes, label).toEqual([]);
      }
  });

  it(
    'Make it professional verifies on every deck, with no failed step',
    { timeout: 240_000 },
    async () => {
      for (const d of await allDecks()) {
        const copy = d.bytes.slice();
        const r = await makeProfessional(d.bytes);
        expect(r.verify.ok, d.name).toBe(true);
        expect(d.bytes, d.name).toEqual(copy);
        const failed = r.report.steps.filter((s) => s.status === 'failed');
        expect(
          failed.map((s) => `${s.tool}: ${s.notes[0]}`),
          d.name,
        ).toEqual([]);
      }
    },
  );

  it('runs every fixer on a 200-slide deck', { timeout: 120_000 }, async () => {
    const bytes = await generateLargeDeck(200);
    for (const [, fix] of FIXERS) expect(fix(bytes).verify.ok).toBe(true);
  });
});
