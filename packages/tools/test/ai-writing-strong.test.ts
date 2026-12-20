import { describe, expect, it } from 'vitest';
import { changeTone, generateSpeakerNotes, tightenText, translateDeck } from '../src/index.js';
import { FakeProvider } from '../src/ai/fake-provider.js';
import { coreOf, cleanAnswer } from '../src/ai-tools/segments.js';
import {
  checkLeftover,
  checkMarkup,
  checkNames,
  checkNegation,
  checkWellFormed,
  containsTerm,
  checkTranslationLength,
  namesOf,
} from '../src/ai-tools/validate.js';
import { deckLanguage } from '../src/ai-tools/speaker-notes.js';
import { answering } from './helpers/ai-deck.js';
import { box, bytesOf, para, reopen, run } from './helpers.js';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';

const HEADING = '1.Unified Health Record Database using Blockchain';
const BODY = 'Patients own their records and share them with doctors safely';
const HI_BODY = 'मरीज़ अपने रिकॉर्ड के मालिक हैं और उन्हें डॉक्टरों के साथ सुरक्षित रूप से साझा करते हैं';
const HI_HEAD = 'एकीकृत स्वास्थ्य रिकॉर्ड डेटाबेस, ब्लॉकचेन का उपयोग करके';

/** The real heading: "1.Unified ..." bold and underlined, then ":  " in its own plain run. */
const deck = bytesOf([box(para(run(HEADING, ' b="1" u="sng"') + run(':  ')) + para(run(BODY)))]);
const textOf = (bytes: Uint8Array, id: string) =>
  reopen(bytes)
    .getParagraph(id)
    .runs.map((r) => r.text)
    .join('');

describe('Translate: numbered headings', () => {
  it.each([
    ['with a space after the number', `1. ${HI_HEAD} :`],
    ['without the number', HI_HEAD],
    ['exactly like the source', `1.${HI_HEAD}:`],
  ])('translates "1.Unified ..." when the AI answers %s', async (_, answer) => {
    const provider = answering((item) =>
      String(item.text).startsWith('Unified')
        ? { text: answer, keep: [] }
        : { text: HI_BODY, keep: [] },
    );
    const res = await translateDeck({ deck, provider, options: { to: 'hi' } });
    expect(res.verify.ok).toBe(true);
    expect(res.report.unsure).toEqual([]);
    // the AI sees only the words: the enumerator and colon stay by rule
    const sent = (provider.requests[0]!.input as { items: Array<{ text: string }> }).items;
    expect(sent[0]!.text).toBe('Unified Health Record Database using Blockchain');
    const id = res.report.fixed[0]!.id;
    expect(textOf(res.bytes, id)).toBe(`1.${HI_HEAD}:  `);
    // the heading keeps its bold underline, the colon run stays plain
    const out = reopen(res.bytes);
    const runs = out.getParagraph(id).runs;
    expect(out.resolveRun(runs[0]!.id).bold.value).toBe(true);
    expect(runs.at(-1)!.text).toBe(':  ');
    expect(out.resolveRun(runs[0]!.id).lang.value).toBe('hi-IN');
    expect(res.summary).toBe('Translated 2 texts into Hindi.');
  });

  it('refuses English words left in a Hindi answer, then accepts the repaired one', async () => {
    let round = 0;
    const provider = answering((item, req) => {
      if (!String(item.text).startsWith('Unified')) return { text: HI_BODY, keep: [] };
      round++;
      if (round === 1) return { text: 'यूनिफाइड हेल्थ रिकॉर्ड डेटाबेस using Blockchain', keep: [] };
      expect(JSON.stringify(req.input)).toContain(
        'Words left untranslated: \\"using\\", \\"Blockchain\\"',
      );
      expect(JSON.stringify(req.input)).toContain('your answer was');
      return { text: 'एकीकृत स्वास्थ्य रिकॉर्ड डेटाबेस Blockchain का उपयोग करके', keep: ['Blockchain'] };
    });
    const res = await translateDeck({ deck, provider, options: { to: 'hi' } });
    expect(res.report.unsure).toEqual([]);
    expect(res.report.notes).toContain('Kept as written (names and terms): Blockchain');
  });

  it('keeps the original instead of garbled text, and lists it', async () => {
    const provider = answering((item) =>
      String(item.text).startsWith('Unified')
        ? { text: 'यूनिfied हेल्थ रिकॉर्ड डेटाबेस ब्लॉकचेन', keep: [] }
        : { text: HI_BODY, keep: [] },
    );
    const res = await translateDeck({ deck, provider, options: { to: 'hi' } });
    expect(res.report.unsure).toEqual([expect.objectContaining({ reason: 'garbled' })]);
    expect(textOf(res.bytes, res.report.unsure[0]!.id)).toBe(`${HEADING}:  `);
    expect(res.summary).toBe('Translated 1 text into Hindi. 1 item left as it was (see details).');
  });

  it('uses one translation per term across the deck (glossary from earlier batches)', async () => {
    const many = bytesOf(
      Array.from({ length: 3 }, (_, i) =>
        box(para(run(`Unified records for clinic number ${i + 1} are stored safely here`))),
      ),
    );
    let calls = 0;
    const provider = answering((item, req) => {
      const n = String(item.text).match(/\d+/)![0];
      const g = (req.input as { settings: { glossary?: Record<string, string> } }).settings
        .glossary;
      calls++;
      if (calls === 1)
        return {
          text: `क्लिनिक नंबर ${n} के एकीकृत रिकॉर्ड यहाँ सुरक्षित रूप से रखे जाते हैं`,
          keep: [],
          terms: [{ from: 'Unified records', to: 'एकीकृत रिकॉर्ड' }],
        };
      // a later answer that drifts is asked again with the glossary term
      const term = g?.['Unified records'] && calls > 2 ? 'एकीकृत रिकॉर्ड' : 'यूनिफाइड रिकॉर्ड';
      return { text: `क्लिनिक नंबर ${n} के ${term} यहाँ सुरक्षित रूप से रखे जाते हैं`, keep: [] };
    });
    const res = await translateDeck({
      deck: many,
      provider,
      options: { to: 'hi' },
    });
    // one item per batch here would need tiny batches: the deck fits one batch, so the drift
    // shows inside it and is repaired on the second call
    expect(res.report.unsure).toEqual([]);
    expect(res.edits.every((e) => e.after?.includes('एकीकृत रिकॉर्ड'))).toBe(true);
  });

  it('says plainly when the AI could not be reached', async () => {
    const provider = new FakeProvider(() => {
      throw new Error('network down');
    });
    const res = await translateDeck({ deck, provider, options: { to: 'hi' } });
    expect(res.summary).toBe(
      'The AI could not be reached, so nothing was changed. Please try again in a few minutes.',
    );
  });
});

describe('Tighten and Tone keep facts', () => {
  const body = bytesOf([
    box(
      para(
        run(
          '2.We are going to be working with Zomato on improving the onboarding of all new customers in Pune',
        ),
      ) + para(run('We will not launch the product before the security review has been completed')),
    ),
  ]);
  it('keeps the enumerator and refuses dropped names or a lost "not"', async () => {
    const provider = answering((item) => ({
      text: String(item.text).startsWith('We are')
        ? '2. We will improve onboarding for new customers in Pune'
        : 'We will launch the product after the security review',
    }));
    const res = await tightenText({ deck: body, provider });
    expect(res.report.unsure.map((u) => u.reason).sort()).toEqual(['keepLost', 'meaningChanged']);
    const sent = (provider.requests[0]!.input as { items: Array<{ text: string }> }).items;
    expect(sent[0]!.text.startsWith('We are going')).toBe(true);
  });

  it('applies a good rewrite and keeps "2." in front', async () => {
    const provider = answering((item) => ({
      text: String(item.text).startsWith('We are')
        ? '2. We will improve onboarding with Zomato for new customers in Pune'
        : (item.text as string),
    }));
    const res = await tightenText({ deck: body, provider });
    expect(res.report.unsure).toEqual([]);
    expect(res.edits[0]!.after).toBe(
      '2.We will improve onboarding with Zomato for new customers in Pune',
    );
    expect(res.summary).toBe('Tightened 1 paragraph.');
  });

  it('Tone refuses invented names', async () => {
    const provider = answering((item) => ({
      text: String(item.text).startsWith('We are')
        ? 'We are delighted to partner with Zomato and Google to enhance onboarding for all new customers in Pune'
        : (item.text as string),
    }));
    const res = await changeTone({ deck: body, provider });
    expect(res.report.unsure).toEqual([expect.objectContaining({ reason: 'invented' })]);
  });
});

describe('Speaker notes', () => {
  const slides = bytesOf([
    box(para(run('Revenue grew 12% in Q3 thanks to new customers in India'))),
  ]);
  it('refuses a note with a name that is not on the slide', async () => {
    const provider = answering(() => ({
      notes:
        'Revenue grew 12% in Q3, and most of that growth came from new customers in India. We owe a lot of it to our partnership with Google, which opened the market for us.',
    }));
    const res = await generateSpeakerNotes({ deck: slides, provider });
    expect(res.report.unsure).toEqual([expect.objectContaining({ reason: 'invented' })]);
  });
  it('writes notes in the deck language by default', async () => {
    const hi = bytesOf([box(para(run(HI_BODY)))]);
    expect(deckLanguage(loadDeck(openPackage(hi)))).toBe('hi');
    const provider = answering(() => ({ notes: `${HI_BODY}। यह हमारी सबसे बड़ी प्राथमिकता है।` }));
    const res = await generateSpeakerNotes({ deck: hi, provider });
    expect(provider.requests[0]!.system).toContain('in Hindi');
    expect(res.summary).toBe('Wrote speaker notes for 1 slide.');
  });
});

describe('writing checks', () => {
  it('splits typed enumerators off, never digits of a number', () => {
    expect(coreOf('1.Unified Health :  ').text).toBe('Unified Health');
    expect(coreOf('(iv) Next steps').text).toBe('Next steps');
    expect(coreOf('• Point').text).toBe('Point');
    expect(coreOf('1.5 million users').text).toBe('1.5 million users');
    expect(coreOf('3.2.1 Overview').text).toBe('Overview');
    expect(coreOf('e.g. this').text).toBe('e.g. this');
    expect(cleanAnswer('1.Text:', { start: 2, end: 6, text: 'Text' }, '1. Texte :')).toBe('Texte');
  });
  it('accepts "1. ..." for a source written "1.Unified"', () => {
    expect(checkMarkup('1.Unified', '1. एकीकृत')).toBeNull();
    expect(checkMarkup('Unified', '1. एकीकृत')?.reason).toBe('markup');
  });
  it('finds words left untranslated', () => {
    expect(checkLeftover('Use the API today', 'आज API का उपयोग करें', 'hi', [])).toBeNull();
    expect(
      checkLeftover('Our big team in the city', 'Notre big team in the city', 'fr', [])?.reason,
    ).toBe('leftInSource');
    expect(checkLeftover('Grow fast', 'Croître vite', 'fr', [])).toBeNull();
  });
  it('finds garbled text', () => {
    expect(checkWellFormed('एकीकृत रिकॉर्ड', 'hi')).toBeNull();
    expect(checkWellFormed('ि एकीकृत', 'hi')?.reason).toBe('garbled');
    expect(checkWellFormed('काा', 'hi')?.reason).toBe('garbled');
    expect(checkWellFormed('abc\uFFFD', 'fr')?.reason).toBe('garbled');
    expect(checkWellFormed('nonononononono', 'fr')?.reason).toBe('garbled');
    expect(checkWellFormed('使用AI技术', 'zh-Hans')).toBeNull();
  });
  it('length, terms, names and negation', () => {
    expect(
      checkTranslationLength('A fairly long sentence about growth', 'Court', 'fr')?.reason,
    ).toBe('tooShort');
    expect(containsTerm('les données unifiées', 'données unifié', 'fr')).toBe(true);
    expect(namesOf('We met Zomato in Pune. Next we grow.')).toEqual(['Zomato', 'Pune']);
    expect(checkNames('Sales in Pune', 'Sales in Delhi')?.reason).toBe('keepLost');
    expect(checkNegation('We will not ship', 'We ship')?.reason).toBe('meaningChanged');
    expect(checkNegation('We won\u2019t ship', 'We will never ship')).toBeNull();
  });
});
