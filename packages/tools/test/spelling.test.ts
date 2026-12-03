import { describe, expect, it } from 'vitest';
import {
  applySpellingFix,
  checkSpelling,
  rankSuggestions,
  SPELL_RULES,
  spellingVariants,
  ToolError,
} from '../src/index.js';
import type { SpellItem } from '../src/index.js';
import { enGB, enUS } from './helpers/speller.js';
import { buildSpellingDeck } from './helpers/spelling-deck.js';
import { reopen } from './helpers.js';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';

const input = buildSpellingDeck();

const find = (items: SpellItem[], rule: string, text?: string) =>
  items.find((i) => i.rule === rule && (text === undefined || i.text === text));
const summary = (items: SpellItem[]) => items.map((i) => `${i.slide} ${i.rule} ${i.text}`);

describe('consistency rules (no dictionary)', () => {
  const copy = input.slice();
  const r = checkSpelling(input);

  it('finds mixed spellings, capitalisation, formats, punctuation, spaces and repeats', () => {
    expect(r.spelling).toBe(false);
    expect(summary(r.items)).toEqual([
      '1 repeated-word the the',
      '1 mixed-spelling color',
      '1 capitalisation powerpoint',
      '1 double-space 1 double space',
      '2 number-format ₹100,000',
      '2 currency-format Rs. 500',
      '2 date-format 1/2/2026',
      '3 bullet-punctuation Body',
    ]);
    expect(input).toEqual(copy);
  });

  it('explains each item and offers a fix where one is safe', () => {
    const mixed = find(r.items, 'mixed-spelling')!;
    expect(mixed.detail).toBe('Spelled “colour” 2 times and “color” once in this deck');
    expect(mixed.suggestions).toEqual([{ label: 'colour', replacement: 'colour' }]);
    expect(mixed.fix!.ids).toHaveLength(1);
    expect(find(r.items, 'repeated-word')!.suggestions).toEqual([
      { label: 'the', replacement: '$1' },
    ]);
    expect(find(r.items, 'capitalisation')!.suggestions[0]!.label).toBe('PowerPoint');
    expect(find(r.items, 'capitalisation')!.detail).toBe(
      'Written “PowerPoint” 2 times and “powerpoint” once',
    );
    expect(find(r.items, 'number-format')!.detail).toContain('1,00,000');
    expect(find(r.items, 'number-format')!.fix).toBeNull();
    expect(find(r.items, 'date-format')!.detail).toContain('2 Jan 2026');
    expect(find(r.items, 'currency-format')!.detail).toContain('₹');
    expect(find(r.items, 'bullet-punctuation')!.detail).toBe(
      '2 bullets end with a full stop and 1 does not',
    );
    expect(find(r.items, 'double-space')!.suggestions[0]!.label).toBe('one space');
  });
});

describe('spelling with a dictionary', () => {
  it('flags unknown words with ranked suggestions, in slides and notes, English only', () => {
    const r = checkSpelling(input, { speller: enGB, variant: 'en-GB' });
    expect(r.spelling).toBe(true);
    const spelled = r.items.filter((i) => i.rule === 'spelling').map((i) => [i.slide, i.text]);
    expect(spelled).toEqual([
      [1, 'recieve'],
      [2, 'Teh'],
    ]);
    expect(find(r.items, 'spelling', 'Teh')!.suggestions[0]!.label).toBe('The');
    expect(find(r.items, 'spelling', 'recieve')!.suggestions[0]!.label).toBe('receive');
    expect(find(r.items, 'spelling', 'recieve')!.detail).toContain('speaker notes');
  });

  it('a US dictionary flags British spellings that have no US twin in the deck', () => {
    const r = checkSpelling(input, { speller: enUS, variant: 'en-US' });
    expect(r.items.filter((i) => i.rule === 'spelling').map((i) => i.text)).toContain('colours');
    expect(find(r.items, 'mixed-spelling')!.text).toBe('color');
  });
});

describe('applySpellingFix', () => {
  it('applies one item with the Find & replace engine, verified', () => {
    let bytes = input;
    for (const pick of [
      (items: SpellItem[]) => find(items, 'mixed-spelling')!,
      (items: SpellItem[]) => find(items, 'repeated-word')!,
      (items: SpellItem[]) => find(items, 'double-space')!,
      (items: SpellItem[]) => find(items, 'spelling', 'recieve')!,
      (items: SpellItem[]) => find(items, 'capitalisation')!,
    ]) {
      const item = pick(checkSpelling(bytes, { speller: enGB }).items);
      const res = applySpellingFix(bytes, item.fix!, item.suggestions[0]!.replacement);
      expect(res.replaced).toBe(item.occurrences);
      expect(res.verify.ok).toBe(true);
      if (item.rule === 'double-space')
        expect(res.report.fixed[0]!.detail).toBe('Extra spaces between words removed');
      bytes = res.bytes;
    }
    const deck = reopen(bytes);
    const text = deck.slides[0]!.shapes[1]!.paragraphs.map((p) =>
      p.runs.map((x) => x.text).join(''),
    );
    expect(text[0]).toBe('Our colour palette uses the brand colours.');
    expect(text[1]).toBe('The colour of the logo is fixed.');
    expect(text[3]).toBe('Revenue grew fast.');
    expect(text[4]).toBe('We use PowerPoint for decks.');
    expect(deck.notesParagraphs(1)[0]!.text).toBe('Remember the receive step.');
    const left = checkSpelling(bytes, { speller: enGB }).items.map((i) => i.rule);
    expect(left).not.toContain('mixed-spelling');
    expect(left).not.toContain('double-space');
    expect(input).toEqual(buildSpellingDeck());
  });

  it('refuses a fix without matches', () => {
    expect(() =>
      applySpellingFix(input, { query: { text: 'x', matchCase: true }, ids: [] }, 'y'),
    ).toThrow(ToolError);
  });
});

describe('helpers', () => {
  it('ranks transpositions and close words first, keeping case', () => {
    expect(rankSuggestions('teh', ['ten', 'eh', 'tech', 'the'])).toEqual(['the', 'ten', 'eh']);
    expect(rankSuggestions('Teh', ['ten', 'the'])).toEqual(['The', 'Ten']);
    expect(rankSuggestions('TEH', ['the'])).toEqual(['THE']);
  });

  it('pairs British and American spellings', () => {
    expect(spellingVariants('colour')).toContain('color');
    expect(spellingVariants('organisation')).toContain('organization');
    expect(spellingVariants('analysed')).toContain('analyzed');
    expect(spellingVariants('centre')).toContain('center');
    expect(spellingVariants('catalogue')).toContain('catalog');
    expect(spellingVariants('travelled')).toContain('traveled');
    expect(spellingVariants('licence')).toContain('license');
    expect(spellingVariants('grey')).toContain('gray');
    expect(spellingVariants('for')).toEqual([]);
  });

  it('lists every rule', () => {
    expect(Object.keys(SPELL_RULES)).toHaveLength(9);
    const deck = loadDeck(openPackage(input));
    expect(deck.slides).toHaveLength(4);
  });
});
