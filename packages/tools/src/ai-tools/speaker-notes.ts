import type { JsonSchema } from '../ai/provider.js';
import type { FixItem } from '../fixers/common.js';
import {
  checkEnum,
  checkLanguage,
  keptItem,
  openDeck,
  runTool,
  slideFilter,
  slideText,
  SYSTEM_DATA_RULE,
  titleOf,
} from './common.js';
import type { AiCommonOptions, AiToolInput, AiToolResult } from './common.js';
import type { AskItem } from './run.js';
import {
  checkMarkup,
  checkNames,
  checkNumberWords,
  checkScript,
  checkWellFormed,
  guessLatinLanguage,
  checkShape,
  checkTokens,
  LANGUAGE_NAMES,
  LANGUAGE_TAGS,
} from './validate.js';
import type { AiLanguage, Rejection } from './validate.js';

export type NotesLength = 'short' | 'medium' | 'detailed';

export interface SpeakerNotesOptions extends AiCommonOptions {
  length?: NotesLength;
  /** Language of the notes (default: the language the slides are written in, else `en`). */
  language?: AiLanguage;
  /** Replace existing notes (default false: slides with notes are kept). */
  overwrite?: boolean;
}

interface NotesAnswer {
  id: string;
  notes: string;
}

export const NOTES_ITEM_SCHEMA: JsonSchema = {
  type: 'object',
  properties: { id: { type: 'string' }, notes: { type: 'string', maxLength: 3000 } },
  required: ['id', 'notes'],
  additionalProperties: false,
};

/** Slides per request. */
export const NOTES_BATCH_ITEMS = 4;

/** Character limits per length: [min, max]. */
export const NOTES_LIMITS: Record<NotesLength, [number, number]> = {
  short: [40, 500],
  medium: [120, 1000],
  detailed: [250, 2000],
};

const LENGTH_HINT: Record<NotesLength, string> = {
  short: '2-3 sentences (at most 500 characters)',
  medium: 'one short paragraph of 4-6 sentences (at most 1000 characters)',
  detailed: 'two or three short paragraphs (at most 2000 characters)',
};

export const NOTES_SYSTEM = (length: NotesLength, language: AiLanguage): string =>
  [
    `You write speaker notes in ${LANGUAGE_NAMES[language]} for PowerPoint slides: what the presenter says while the slide is shown.`,
    SYSTEM_DATA_RULE,
    `Each item has the slide's title, its text and the neighbouring slides' titles for flow. Write ${LENGTH_HINT[length]}, in spoken, natural sentences.`,
    'Use only facts from the slide: never invent numbers, dates, names, examples or claims. Every number, date, amount and name you use must be written exactly as on the slide. Explain and connect the points instead of adding new ones.',
    'Good: "Revenue grew 12% in Q3, mostly from new customers in India. Next, we look at what drove that demand." Bad: "Revenue grew 12% thanks to our partnership with Google" (a name and a cause that are not on the slide).',
    'Plain text only: no markdown, bullets, headings or labels; paragraphs separated by a line break.',
    'Reply with JSON only: {"items":[{"id":"<an id from the input>","notes":"<the notes>"}]}, one entry per input item.',
    'If previousErrors is present, fix those errors.',
  ].join(' ');

const MAX_SLIDE_TEXT = 1500;

/** The language most of the slide text is written in (by script, then common words), else English. */
export function deckLanguage(deck: ReturnType<typeof openDeck>): AiLanguage {
  const text = deck.slides
    .slice(0, 30)
    .map((s) => slideText(deck, s.index, 1500))
    .join('\n');
  const count = (re: RegExp) => (text.match(re) ?? []).length;
  const letters = count(/\p{L}/gu) || 1;
  if (count(/\p{Script=Devanagari}/gu) / letters > 0.3) return 'hi';
  if (count(/\p{Script=Arabic}/gu) / letters > 0.3) return 'ar';
  if (count(/\p{Script=Hiragana}|\p{Script=Katakana}/gu) / letters > 0.05) return 'ja';
  if (count(/\p{Script=Han}/gu) / letters > 0.3) return 'zh-Hans';
  return guessLatinLanguage(text) ?? 'en';
}

/** Normalises notes: trimmed lines, no blank lines. */
const tidy = (s: string): string =>
  s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');

/**
 * Speaker notes per slide from that slide's text (with the neighbouring titles for flow), in the
 * chosen length and language. Slides that already have notes are kept unless `overwrite`; slides
 * without text are kept (nothing to say that would not be invented). Numbers must come from the
 * slide.
 */
export async function generateSpeakerNotes(
  args: AiToolInput<SpeakerNotesOptions>,
): Promise<AiToolResult> {
  const o = args.options ?? {};
  const length = checkEnum('length', o.length ?? 'medium', ['short', 'medium', 'detailed']);
  const deck = openDeck(args.deck);
  const language = checkLanguage('language', o.language ?? deckLanguage(deck));
  const want = slideFilter(deck, o.slides);
  const items: AskItem[] = [];
  const kept: FixItem[] = [];
  const context = new Map<string, string>();
  const before = new Map<string, string>();
  for (const slide of deck.slides) {
    if (!want(slide.index)) continue;
    const id = `notes:${slide.index}`;
    const existing = deck
      .notesParagraphs(slide.index)
      .map((p) => p.text)
      .join('\n');
    if (existing.trim() !== '' && o.overwrite !== true) {
      kept.push(
        keptItem(id, slide.index, existing, 'hasNotes', 'The slide already has speaker notes'),
      );
      continue;
    }
    const title = titleOf(deck, slide.index);
    const text = slideText(deck, slide.index, MAX_SLIDE_TEXT);
    if (text.trim() === '') {
      kept.push(keptItem(id, slide.index, '', 'noText', 'The slide has no text to base notes on'));
      continue;
    }
    const prev = slide.index > 1 ? titleOf(deck, slide.index - 1) : '';
    const next = slide.index < deck.slides.length ? titleOf(deck, slide.index + 1) : '';
    context.set(id, [text, prev, next].join('\n'));
    before.set(id, existing);
    items.push({
      id,
      slide: slide.index,
      payload: {
        id,
        slide: slide.index,
        of: deck.slides.length,
        title,
        text,
        ...(prev ? { previousTitle: prev } : {}),
        ...(next ? { nextTitle: next } : {}),
      },
    });
  }
  const [min, max] = NOTES_LIMITS[length];
  const check = (item: AskItem, a: NotesAnswer): Rejection | null => {
    const notes = tidy(a.notes);
    return (
      checkShape('', notes, { max, min, maxBreaks: 6 }) ??
      checkMarkup('', notes) ??
      checkScript(notes, language) ??
      checkWellFormed(notes, language) ??
      checkTokens('', notes, context.get(item.id)!, false) ??
      (language === 'en' ? checkNumberWords(notes, context.get(item.id)!) : null) ??
      // no invented names (German capitalises every noun, other scripts have no capitals)
      (['en', 'fr', 'es', 'pt', 'it'].includes(language)
        ? checkNames('', notes, context.get(item.id)!)
        : null)
    );
  };
  return runTool<NotesAnswer>({
    input: args.deck,
    provider: args.provider,
    items,
    textOf: (i) => titleOf(deck, i.slide) || `Slide ${i.slide}`,
    kept,
    reason: 'speakerNotes',
    options: o,
    ask: {
      task: 'speakerNotes',
      tier: 'fast',
      system: NOTES_SYSTEM(length, language),
      settings: { length, language },
      itemSchema: NOTES_ITEM_SCHEMA,
      maxItems: NOTES_BATCH_ITEMS,
      maxChars: 7000,
      outputTokens: (list) => 100 + list.length * Math.ceil(max / 2),
      check,
    },
    summary: {
      done: (n) => `Wrote speaker notes for ${n} ${n === 1 ? 'slide' : 'slides'}.`,
      none: 'No speaker notes were written.',
    },
    toEdit: (item, a) => ({
      kind: 'notes',
      id: item.id,
      slide: item.slide,
      before: before.get(item.id)!,
      after: tidy(a.notes),
      lang: LANGUAGE_TAGS[language],
    }),
  });
}
