import { describe, expect, it } from 'vitest';
import {
  applyCautiousFixes,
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
import { sp, txBody } from '../../pptx-core/test/helpers/deck-builder.js';
import { bytesOf, box, para, reopen, run } from './helpers.js';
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

describe('one-click fixes change only the occurrences the check reported', () => {
  const tbox = (id: number, lines: string[], lang = 'en-US') =>
    sp({
      id,
      name: 'Text',
      xfrm: { x: 600000, y: 1500000 + id * 100000, cx: 6000000, cy: 900000 },
      inner: txBody(
        lines.map((l) => para(run(l).replace('lang="en-US"', `lang="${lang}"`))).join(''),
      ),
    });
  const titleSp = (id: number, t: string) =>
    sp({ id, name: 'Title', ph: { type: 'title' }, inner: txBody(para(run(t))) });
  const texts = (bytes: Uint8Array) =>
    reopen(bytes).slides.flatMap((s) =>
      s.shapes.flatMap((x) => x.paragraphs.map((p) => p.runs.map((r) => r.text).join(''))),
    );

  it('capitals: never the title or a sentence start', () => {
    const input = bytesOf([
      titleSp(2, 'Revenue') +
        tbox(3, [
          'Revenue grew this year.',
          'We track revenue weekly and revenue monthly.',
          'The Revenue team met.',
        ]),
    ]);
    const item = find(checkSpelling(input).items, 'capitalisation', 'Revenue')!;
    expect(item.occurrences).toBe(1);
    expect(item.fix!.ids).toEqual(['s1-3/p2@4-11']);
    const res = applySpellingFix(input, item.fix!, item.suggestions[0]!.replacement);
    expect(res.verify.ok).toBe(true);
    expect(texts(res.bytes)).toEqual([
      'Revenue',
      'Revenue grew this year.',
      'We track revenue weekly and revenue monthly.',
      'The revenue team met.',
    ]);
  });

  it('mixed spellings: never text in another language', () => {
    const input = bytesOf([
      tbox(2, ['Our colour is blue.', 'The colour is fixed.', 'The color varies.']) +
        tbox(3, ['El color es rojo'], 'es-ES'),
    ]);
    const item = find(checkSpelling(input).items, 'mixed-spelling', 'color')!;
    expect(item.occurrences).toBe(1);
    const res = applySpellingFix(input, item.fix!, 'colour');
    expect(texts(res.bytes)).toEqual([
      'Our colour is blue.',
      'The colour is fixed.',
      'The colour varies.',
      'El color es rojo',
    ]);
  });

  it('spelling: a word flagged at a sentence start leaves its mid-sentence names alone', () => {
    const input = bytesOf([tbox(2, ['Kanpurr is far.', 'We visit Kanpurr often.'])]);
    const speller = {
      correct: (w: string) => w.toLowerCase() !== 'kanpurr',
      suggest: () => ['Kanpur'],
    };
    const item = find(checkSpelling(input, { speller }).items, 'spelling', 'Kanpurr')!;
    expect(item.occurrences).toBe(1);
    const res = applySpellingFix(input, item.fix!, 'Kanpur');
    expect(texts(res.bytes)).toEqual(['Kanpur is far.', 'We visit Kanpurr often.']);
  });

  it('a stale fix whose text moved changes nothing', () => {
    const input = bytesOf([tbox(2, ['The color varies.', 'Our colour is blue.', 'colour'])]);
    const item = find(checkSpelling(input).items, 'mixed-spelling', 'color')!;
    const other = bytesOf([tbox(2, ['A color varies.', 'Our colour is blue.', 'colour'])]);
    const res = applySpellingFix(other, item.fix!, 'colour');
    expect(res.replaced).toBe(0);
    expect(texts(res.bytes)[0]).toBe('A color varies.');
  });

  it('repeated words: English only, and valid doubles or names are report only', () => {
    const input = bytesOf([
      tbox(2, ['We know that that works.', 'They visited Bora Bora.', 'Send the the file.']) +
        tbox(3, ['nous nous sommes vus'], 'fr-FR'),
    ]);
    const items = checkSpelling(input).items.filter((i) => i.rule === 'repeated-word');
    expect(items.map((i) => [i.text, i.fix ? i.occurrences : 'report'])).toEqual([
      ['that that', 'report'],
      ['Bora Bora', 'report'],
      ['the the', 1],
    ]);
  });
});

describe('applyCautiousFixes (one click)', () => {
  const deck = bytesOf([
    box(
      para(run('Our results are are strong  and the colour looks good, color matters')) +
        para(run('We recieve feedback from Zomato customers')) +
        para(run('The plattform and Kanpurr office')),
    ),
  ]);
  const texts = (b: Uint8Array) =>
    reopen(b)
      .slides[0]!.shapes.flatMap((s) => s.paragraphs)
      .map((p) => p.runs.map((r) => r.text).join(''));

  it('fixes only the unambiguous items and lists the rest', () => {
    const copy = deck.slice();
    const before = checkSpelling(deck, { speller: enGB, variant: 'en-GB' }).items;
    const r = applyCautiousFixes(deck, { speller: enGB, variant: 'en-GB' });
    expect(deck).toEqual(copy);
    const out = texts(r.bytes).join(' | ');
    expect(out).toContain('are strong and');
    expect(out).not.toContain('are are');
    expect(out).toContain('colour matters');
    expect(out).toContain('receive');
    // a name is never invented into a word
    expect(out).toContain('Zomato');
    expect(r.applied.length).toBeGreaterThanOrEqual(3);
    expect(r.verify?.ok).toBe(true);
    expect(r.remaining.length).toBeLessThan(before.length);
    // the original is untouched and the output opens
    expect(r.applied.every((a) => a.count >= 1)).toBe(true);
  });

  it('skips what the AI kept and changes nothing when there is nothing cautious', () => {
    const clean = bytesOf([box(para(run('All good here')))]);
    const r = applyCautiousFixes(clean, { speller: enGB });
    expect(r.applied).toEqual([]);
    expect(r.bytes).toEqual(clean);
  });
});
