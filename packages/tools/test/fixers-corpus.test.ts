import { describe, expect, it } from 'vitest';
import {
  findMatches,
  fixAlignment,
  fixColours,
  fixFontSizes,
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

const FIXERS: Array<[string, (b: Uint8Array) => FixResult]> = [
  ['font sizes', (b) => fixFontSizes(b)],
  ['colours', (b) => fixColours(b)],
  ['colours + palette', (b) => fixColours(b, { palette: 'forest' })],
  ['alignment', (b) => fixAlignment(b)],
  ['stretched images', (b) => fixStretchedImages(b)],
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

describe('fixers on the corpus and fixture decks', () => {
  it('verify, leave the input alone and are idempotent', { timeout: 120_000 }, async () => {
    const decks = [
      ...(await generateCorpus()),
      ...buildFixtureDecks(),
      { name: 'rich', bytes: buildRichDeck() },
      { name: 'edit', bytes: buildEditDeck() },
      { name: 'text parts', bytes: buildTextPartDeck() },
      { name: 'images', bytes: buildImageDeck() },
    ];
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

  it('runs every fixer on a 200-slide deck in reasonable time', { timeout: 60_000 }, async () => {
    const bytes = await generateLargeDeck(200);
    const t0 = Date.now();
    for (const [, fix] of FIXERS) expect(fix(bytes).verify.ok).toBe(true);
    expect(Date.now() - t0).toBeLessThan(45_000);
  });
});
