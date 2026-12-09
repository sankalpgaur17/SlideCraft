import { describe, expect, it } from 'vitest';
import {
  checkAltText,
  checkKept,
  checkMarkup,
  checkScript,
  checkShape,
  checkTokens,
  checkTranslated,
  checkTranslatedTokens,
  digitRuns,
  guessLatinLanguage,
  protectedTokens,
  scriptShare,
} from '../src/ai-tools/validate.js';

const texts = (s: string) => protectedTokens(s).map((t) => `${t.kind}:${t.text}`);

describe('protectedTokens', () => {
  it('finds numbers with units, currency, percent, ranges and times', () => {
    expect(texts('Revenue grew 12% to $1.2m in FY2024-25 at 10:30, up ₹ 500 or 3.5x')).toEqual([
      'number:12%',
      'number:$1.2m',
      'number:2024-25',
      'number:10:30',
      'number:₹ 500',
      'number:3.5',
    ]);
    expect(texts('USD 40 and 50 EUR, 2 million users, 1,200,000.50')).toEqual([
      'number:USD 40',
      'number:50 EUR',
      'number:2 million',
      'number:1,200,000.50',
    ]);
  });
  it('finds web addresses, e-mails, dates and phone numbers before plain numbers', () => {
    expect(
      texts(
        'Mail sales@acme.com or see https://acme.com/q3?x=1. On 5 March 2024, call +91 98765 43210.',
      ),
    ).toEqual([
      'url:sales@acme.com',
      'url:https://acme.com/q3?x=1',
      'date:5 March 2024',
      'phone:+91 98765 43210',
    ]);
    expect(texts('Due March 5, 2024 or Jan 2025 or 3rd May; visit acme.in/docs')).toEqual([
      'date:March 5, 2024',
      'date:Jan 2025',
      'date:3rd May',
      'url:acme.in/docs',
    ]);
    expect(texts('Call 020 7946 0958 now')).toEqual(['phone:020 7946 0958']);
  });
  it('finds digits of other scripts and squashes spaces', () => {
    expect(texts('वृद्धि १२% रही')).toEqual(['number:१२%']);
    expect(texts('₹ 500')).toEqual(['number:₹ 500']);
    expect(texts('no numbers here')).toEqual([]);
  });
});

describe('checkTokens', () => {
  it('accepts the same tokens and rejects dropped, changed or added ones', () => {
    expect(checkTokens('Sales grew 12% in 2024', 'Sales up 12% in 2024')).toBeNull();
    expect(checkTokens('Sales grew 12%', 'Sales grew 12 percent')!.reason).toBe('numbersChanged');
    expect(checkTokens('Sales grew 12%', 'Sales grew 13%')!.detail).toContain(
      'dropped or changed "12%"',
    );
    expect(checkTokens('Sales grew', 'Sales grew 40%')!.detail).toContain('added "40%"');
    expect(checkTokens('See acme.com', 'See acme.org')!.reason).toBe('numbersChanged');
  });
  it('allows new tokens from the context, and can skip keeping the source', () => {
    expect(checkTokens('Results', 'Revenue grew 12%', 'Revenue 12% higher')).toBeNull();
    expect(checkTokens('Results', 'Revenue grew 15%', 'Revenue 12% higher')).not.toBeNull();
    expect(checkTokens('', 'We sold 12 units', 'Sold 12 units', false)).toBeNull();
  });
  it('treats the sign as part of the number', () => {
    expect(checkTokens('Profit fell -5% this year', 'Profit rose 5% this year')).not.toBeNull();
    expect(checkTokens('Profit \u22125%', 'Profit 5%')).not.toBeNull();
    expect(checkTokens('Margin \u20133.2 pts', 'Margin 3.2 pts')).not.toBeNull();
    expect(checkTokens('Net (1,234) this year', 'Net 1,234 this year')).not.toBeNull();
    expect(checkTokens('Net ($5m) loss', 'Net $5m loss')).not.toBeNull();
    expect(checkTokens('Loss of -$5m', 'Loss of $5m')).not.toBeNull();
    expect(checkTokens('Profit 5%', 'Profit -5%')!.detail).toContain('added "-5%"');
    // any of the three minus signs is the same number
    expect(checkTokens('Profit \u22125%', 'Profit -5%')).toBeNull();
    expect(checkTokens('Net (1,234) this year', 'Net (1,234)')).toBeNull();
    // ranges and hyphenated words are not signs
    expect(texts('FY2024-25 and Q3-4 and 10 - 5')).toEqual([
      'number:2024-25',
      'number:3-4',
      'number:10',
      'number:5',
    ]);
    expect(texts('down -5% or \u22122 or (1,234) or (2024)')).toEqual([
      'number:-5%',
      'number:\u22122',
      'number:(1,234)',
      'number:2024',
    ]);
  });
  it('compares counts and, for exact rewrites, order', () => {
    expect(
      checkTokens('North grew 10%, South fell 20%', 'North grew 20%, South fell 10%'),
    ).not.toBeNull();
    expect(checkTokens('$5m in 2023 and $5m in 2024', '$5m in 2023 and 2024')!.detail).toContain(
      '"$5m"',
    );
    expect(checkTokens('$5m in 2023 and $5m in 2024', '$5m in 2023, $5m in 2024')).toBeNull();
    // with a context (Better titles) the order may change
    expect(checkTokens('10% and 20%', '20% and 10%', '')).toBeNull();
  });
});

describe('Translate tokens', () => {
  it('compares digit runs whatever the separators', () => {
    expect(digitRuns('1,200.5 and 7', false)).toEqual(['1', '200', '5', '7']);
    expect(
      checkTranslatedTokens('Revenue 1,200.5 in 2024', 'Umsatz 1.200,5 im 2024', false),
    ).toBeNull();
    expect(
      checkTranslatedTokens('Revenue 1,200 in 2024', 'Umsatz 1.300 im 2024', false)!.reason,
    ).toBe('numbersChanged');
  });
  it('lets a month name become a month number and back', () => {
    expect(checkTranslatedTokens('By March 2027', '2027年3月まで', false)).toBeNull();
    expect(checkTranslatedTokens('2027年3月まで', 'By March 2027', false)).toBeNull();
    expect(checkTranslatedTokens('By 2027', '2027年3月まで', false)).not.toBeNull();
    expect(checkTranslatedTokens('By March 2027', '2027年13月まで', false)).not.toBeNull();
  });
  it('accepts localised digits only when asked', () => {
    expect(checkTranslatedTokens('Growth 12%', 'वृद्धि १२%', false)).not.toBeNull();
    expect(checkTranslatedTokens('Growth 12%', 'वृद्धि १२%', true)).toBeNull();
    expect(checkTranslatedTokens('Growth 12%', 'نمو ١٢٪', true)).toBeNull();
  });
  it('keeps web addresses and currency symbols', () => {
    expect(checkTranslatedTokens('Visit acme.com', 'Visitez acme.fr', false)!.detail).toContain(
      'acme.com',
    );
    expect(checkTranslatedTokens('Costs $5', 'Coûte 5', false)!.detail).toContain('"$"');
    expect(checkTranslatedTokens('Costs $5', 'Coûte 5 $', false)).toBeNull();
  });
  it('keeps minus signs', () => {
    expect(checkTranslatedTokens('Loss of -5%', 'Perte de 5 %', false)!.detail).toContain('minus');
    expect(checkTranslatedTokens('Loss of -5%', 'Perte de \u22125 %', false)).toBeNull();
    expect(checkTranslatedTokens('Net (1,234)', 'Netto -1.234', false)).toBeNull();
    expect(checkTranslatedTokens('Net 1,234', 'Netto -1.234', false)).not.toBeNull();
    expect(checkTranslatedTokens('FY2024-25', 'Exercice 2024-25', false)).toBeNull();
    expect(checkTranslatedTokens('Down \u20133 pts', 'Baisse de -3 pts', false)).toBeNull();
  });
});

describe('checkMarkup and checkShape', () => {
  it('rejects markdown, labels, tags and quotes the source did not have', () => {
    expect(checkMarkup('Plain text', '**Plain** text')!.reason).toBe('markup');
    expect(checkMarkup('Plain text', '# Plain text')).not.toBeNull();
    expect(checkMarkup('Plain text', '- Plain text')).not.toBeNull();
    expect(checkMarkup('Plain text', 'Rewritten text: Plain')).not.toBeNull();
    expect(checkMarkup('Plain text', '"Plain text"')!.detail).toContain('quotes');
    expect(checkMarkup('"Quoted"', '"Quote"')).toBeNull();
    expect(checkMarkup('a <b>', 'a <b>')).toBeNull();
    expect(checkMarkup('a', '<b>a</b>')).not.toBeNull();
    expect(checkMarkup('See [x](y)', 'See [x](y)')).toBeNull();
    expect(checkMarkup('Sales', 'Sales: a colon later is fine')).toBeNull();
  });
  it('checks length, breaks and control characters', () => {
    expect(checkShape('abc', '  ', { max: 10 })!.reason).toBe('empty');
    expect(checkShape('abc', 'abcdefghijk', { max: 10 })!.reason).toBe('tooLong');
    expect(checkShape('abc', 'ab', { max: 10, min: 3 })!.reason).toBe('tooShort');
    expect(checkShape('abc', 'a\nb', { max: 10 })!.detail).toContain('one line');
    expect(checkShape('a\nb', 'a\nb', { max: 10 })).toBeNull();
    expect(checkShape('a\nb', 'a\nb\nc', { max: 10 })!.detail).toContain('at most 1');
    expect(checkShape('abc', 'a\u0007b', { max: 10 })!.reason).toBe('markup');
  });
  it('keeps link and field texts in order', () => {
    expect(checkKept('See acme.com on slide 3', ['acme.com', '3'])).toBeNull();
    expect(checkKept('Slide 3 at acme.com', ['acme.com', '3'])!.reason).toBe('linkLost');
    expect(checkKept('anything', ['', ''])).toBeNull();
  });
});

describe('scripts and languages', () => {
  it('measures the share of the target script, kept names aside', () => {
    expect(scriptShare('नमस्ते दुनिया', 'hi')).toBe(1);
    expect(scriptShare('Hello', 'hi')).toBe(0);
    expect(scriptShare('SlideDeck नमस्ते', 'hi', ['SlideDeck'])).toBe(1);
    expect(scriptShare('12 34', 'ar')).toBe(1);
    expect(checkScript('Hello world', 'ja')!.reason).toBe('wrongScript');
    expect(checkScript('こんにちは世界', 'ja')).toBeNull();
    expect(checkScript('你好世界', 'zh-Hans')).toBeNull();
    expect(checkScript('مرحبا بالعالم', 'ar')).toBeNull();
    expect(checkScript('A', 'ar')).toBeNull();
  });
  it('guesses Latin-script languages from common words', () => {
    expect(guessLatinLanguage('The results of the year and the plan for our team')).toBe('en');
    expect(guessLatinLanguage('Les résultats de la année et le plan pour nous')).toBe('fr');
    expect(guessLatinLanguage('Die Ergebnisse und das Ziel für den Markt')).toBe('de');
    expect(guessLatinLanguage('Acme')).toBeNull();
  });
  it('refuses untranslated or wrong-language answers', () => {
    const src = 'The results of the year and the plan for the team';
    expect(checkTranslated(src, src, 'fr', [])!.reason).toBe('notTranslated');
    expect(
      checkTranslated(src, 'Los resultados del año y el plan para el equipo', 'es', []),
    ).toBeNull();
    expect(
      checkTranslated(src, 'The results of the year and the plans for the team', 'de', [])!.detail,
    ).toContain('English');
    expect(checkTranslated(src, src, 'hi', [])!.detail).toContain('Hindi');
    expect(checkTranslated('SlideDeck', 'SlideDeck', 'fr', ['SlideDeck'])).toBeNull();
    expect(checkTranslated('Acme Q3', 'Acme Q3', 'fr', [])).not.toBeNull();
    expect(checkTranslated('Acme Q3', 'Acme Q3', 'fr', ['Acme'])).toBeNull();
  });
});

describe('checkAltText', () => {
  it('accepts a short description', () => {
    expect(checkAltText('Team of five people around a whiteboard', 'Picture 3')).toBeNull();
  });
  it('rejects empty, long, generic, file-name and name-only alt text', () => {
    expect(checkAltText('', 'Picture 3')!.reason).toBe('empty');
    expect(checkAltText('x'.repeat(126), 'Picture 3')!.reason).toBe('tooLong');
    expect(checkAltText('Image', 'Picture 3')!.reason).toBe('genericAltText');
    expect(checkAltText('Image of a cat', 'Picture 3')!.reason).toBe('genericAltText');
    expect(checkAltText('A picture showing a cat', 'Picture 3')!.reason).toBe('genericAltText');
    expect(checkAltText('IMG_2024.jpg', 'Picture 3')!.reason).toBe('genericAltText');
    expect(checkAltText('DSC 0042', 'Picture 3')!.reason).toBe('genericAltText');
    expect(checkAltText('Picture 3', 'Picture 3')!.reason).toBe('genericAltText');
    expect(checkAltText('**Cat** on a sofa', 'Picture 3')!.reason).toBe('markup');
    expect(checkAltText('Cat\non a sofa', 'Picture 3')!.reason).toBe('markup');
  });
});
