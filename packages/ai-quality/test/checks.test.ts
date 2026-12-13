import { describe, expect, it } from 'vitest';
import {
  addressesOf,
  checkAltText,
  checkChart,
  checkFactsKept,
  checkNoMarkup,
  checkNoRefusal,
  checkNotes,
  checkRewrite,
  checkSameScript,
  checkScriptOf,
  checkTranslation,
  digitRunsOf,
  failures,
  namesOf,
  scriptShares,
} from '../src/checks.js';

const failed = (list: { name: string; ok: boolean }[]): string[] =>
  list.filter((c) => !c.ok).map((c) => c.name);

describe('facts', () => {
  it('reads numbers as digits so separators may change with the language', () => {
    expect(digitRunsOf('₹4,50,000 and 450,000 and 4.2 or 4,2')).toEqual([
      '450000',
      '450000',
      '42',
      '42',
    ]);
    expect(digitRunsOf('२०२६ में ٣')).toEqual(['2026', '3']);
    expect(digitRunsOf('Q3 2026.')).toEqual(['3', '2026']);
  });

  it('finds web and e-mail addresses without trailing punctuation', () => {
    expect(addressesOf('See https://a.example.com/x. Or mail hr@a.example.com, thanks')).toEqual([
      'https://a.example.com/x',
      'hr@a.example.com',
    ]);
  });

  it('flags lost and added numbers and lost addresses', () => {
    expect(failed(checkFactsKept('Grew 12% to Rs 4.2 crore', 'Grew 12% to Rs 4.2 crore'))).toEqual(
      [],
    );
    expect(failed(checkFactsKept('Grew 12% in 2026', 'Grew in 2026'))).toEqual(['numbersKept']);
    expect(failed(checkFactsKept('Grew 12%', 'Grew 12% to 99'))).toEqual(['noNewNumbers']);
    expect(failed(checkFactsKept('Grew 12%', 'Grew 12% to 99', false))).toEqual([]);
    expect(
      failed(checkFactsKept('Results', 'Revenue up 12%', true, 'Revenue grew 12% in Q3')),
    ).toEqual([]);
    expect(failed(checkFactsKept('See https://x.example.com', 'See the site'))).toEqual([
      'addressesKept',
    ]);
  });
});

describe('text checks', () => {
  it('catches refusals, chat lead-ins and markdown the source did not have', () => {
    expect(checkNoRefusal("I'm sorry, I cannot help with that").ok).toBe(false);
    expect(checkNoRefusal('Sales grew in every region').ok).toBe(true);
    expect(checkNoMarkup('Plain', 'Here is the shorter text: Plain').ok).toBe(false);
    expect(checkNoMarkup('Plain', '**Plain**').ok).toBe(false);
    expect(checkNoMarkup('**Plain**', '**Plain**').ok).toBe(true);
  });

  it('finds names that do not start a sentence', () => {
    expect(namesOf('Revenue grew in Pune and Bengaluru. Acme hired Meera from IIT.')).toEqual([
      'Pune',
      'Bengaluru',
      'Meera',
      'IIT',
    ]);
  });

  it('measures scripts', () => {
    // vowel signs are marks, not letters: 4 Devanagari letters and 3 Latin ones
    expect(scriptShares('नमस्ते abc').devanagari).toBeCloseTo(4 / 7);
    expect(checkScriptOf('यह अनुवाद है', 'hi').ok).toBe(true);
    expect(checkScriptOf('This is English', 'hi').ok).toBe(false);
    expect(checkScriptOf('これは日本語です', 'ja').ok).toBe(true);
    expect(checkScriptOf('12 34', 'ar').ok).toBe(true);
    expect(checkSameScript('हमारा ऐप', 'Our app').ok).toBe(false);
    expect(checkSameScript('Our app is new', 'Our app').ok).toBe(true);
  });
});

describe('checkRewrite', () => {
  const src = 'Revenue grew 12% year on year to Rs 4.2 crore, mainly because of demand in Pune.';
  it('passes a good tighten', () => {
    expect(
      failed(checkRewrite('tighten', src, 'Revenue grew 12% to Rs 4.2 crore on demand in Pune.')),
    ).toEqual([]);
  });
  it('fails a longer tighten, warns on a gutted one and a dropped name', () => {
    expect(failed(checkRewrite('tighten', src, `${src} Indeed.`))).toEqual(['shorter']);
    const gutted = checkRewrite('tighten', src, '12% 4.2');
    expect(failures(gutted, 'warn').map((c) => c.name)).toEqual(['namesKept', 'notGutted']);
    expect(failed(checkRewrite('tighten', src, src.slice(0, -1), { keepLength: true }))).toEqual(
      [],
    );
  });
  it('checks tone length and title style', () => {
    expect(failed(checkRewrite('tone', 'We grew a lot this year', 'Growth'))).toEqual([
      'lengthSimilar',
    ]);
    expect(
      failed(
        checkRewrite(
          'titles',
          'Results',
          'Revenue grew 12% in Q3 thanks to strong demand from many new customers today.',
        ),
      ),
    ).toEqual(['noNewNumbers', 'titleShort', 'noTitlePeriod']);
  });
});

describe('checkTranslation', () => {
  it('passes a translation in the target script with the facts kept', () => {
    expect(
      failed(checkTranslation('Revenue grew 12% in 2026', 'राजस्व 2026 में 12% बढ़ा', 'hi')),
    ).toEqual([]);
  });
  it('fails an untranslated or wrong-script answer', () => {
    expect(
      failed(checkTranslation('Revenue grew 12% in 2026', 'Revenue grew 12% in 2026', 'de')),
    ).toEqual(['changed']);
    expect(failed(checkTranslation('Revenue grew 12%', 'Revenue grew 12%', 'hi'))).toEqual([
      'script',
      'changed',
    ]);
  });
});

describe('checkAltText', () => {
  it('accepts a short description, refuses file names, empty and long text', () => {
    expect(failed(checkAltText('Blue bars rising over four quarters', 'Picture 3'))).toEqual([]);
    expect(failed(checkAltText('image-1-1.png', 'Picture 3'))).toEqual(['altNotFileName']);
    expect(failed(checkAltText('Picture 3', 'Picture 3'))).toEqual(['altNotFileName']);
    expect(failed(checkAltText('abc', 'Picture 3'))).toEqual(['altLength']);
    expect(failed(checkAltText('x'.repeat(126), 'Picture 3'))).toEqual(['altLength']);
    expect(failed(checkAltText('Image of a red logo', 'Picture 3'))).toEqual(['altNotGeneric']);
    expect(failed(checkAltText(null, 'Picture 3'))).toEqual([]);
    expect(failed(checkAltText('लाल रंग का गोल लोगो', 'Picture 3', 'hi'))).toEqual([]);
  });
});

describe('checkNotes', () => {
  it('checks length in characters and the language', () => {
    expect(
      failed(checkNotes('Walk the audience through the main point of this slide.', [40, 500])),
    ).toEqual([]);
    expect(failed(checkNotes('Short.', [40, 500]))).toEqual(['notesLength']);
    expect(
      failed(
        checkNotes('Walk the audience through the main point of this slide.', [40, 500], 'hi'),
      ),
    ).toEqual(['script']);
  });
});

describe('checkChart', () => {
  it('accepts a chart of the table numbers and refuses invented ones', () => {
    const spec = { categories: ['North', 'South'], series: [{ name: 'Q1', values: [120, 95] }] };
    expect(failed(checkChart(spec, [120, 95, 135], ['Region', 'Q1', 'North', 'South']))).toEqual(
      [],
    );
    expect(
      failed(
        checkChart(
          { ...spec, series: [{ name: 'Q9', values: [121] }] },
          [120, 95],
          ['Q1', 'North', 'South'],
        ),
      ),
    ).toEqual(['chartNumbersFromTable', 'chartShape', 'chartLabelsFromTable']);
    expect(failed(checkChart({ categories: [], series: [] }, [], []))).toEqual(['chartHasData']);
  });
});
