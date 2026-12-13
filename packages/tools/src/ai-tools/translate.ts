import type { JsonSchema } from '../ai/provider.js';
import { checkNumber, flatShapes } from '../fixers/common.js';
import type { FixItem } from '../fixers/common.js';
import type { AiEdit } from './apply.js';
import {
  anchorTexts,
  checkLanguage,
  hasLetters,
  invalidOption,
  isFooter,
  keptItem,
  looksLikeCode,
  mixedFormatting,
  openDeck,
  paragraphText,
  runTool,
  slideFilter,
  SYSTEM_DATA_RULE,
} from './common.js';
import type { AiCommonOptions, AiToolInput, AiToolResult } from './common.js';
import type { AskItem } from './run.js';
import {
  checkKept,
  checkMarkup,
  checkShape,
  checkTranslated,
  checkTranslatedTokens,
  LANGUAGE_NAMES,
  LANGUAGE_TAGS,
} from './validate.js';
import type { AiLanguage, Rejection } from './validate.js';

export interface TranslateOptions extends AiCommonOptions {
  to: AiLanguage;
  /** Source language when known; detected by the AI when omitted. */
  from?: AiLanguage;
  /** Language tag written on translated text (default per language, e.g. `pt-BR`, `hi-IN`). */
  langTag?: string;
  /** Allow digits in the target script (e.g. Devanagari or Arabic-Indic digits); default false. */
  localiseDigits?: boolean;
  /** Smallest font scale (%) a box may shrink to so the translation fits (default 60, 30-100). */
  minFontScale?: number;
  /** Translate speaker notes (default true). */
  notes?: boolean;
  /** Translate alt text (default true). */
  altText?: boolean;
}

interface TranslateAnswer {
  id: string;
  text: string;
  keep: string[];
}

export const TRANSLATE_ITEM_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    text: { type: 'string', maxLength: 6000 },
    keep: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 100 } },
  },
  required: ['id', 'text', 'keep'],
  additionalProperties: false,
};

/**
 * Items, and characters of item JSON, per request: small enough that a free or slow model
 * answers well inside the gateway's 50 s limit (about 1,500 input tokens at most, even for
 * scripts with a token per character or two).
 */
export const TRANSLATE_BATCH_ITEMS = 12;
export const TRANSLATE_BATCH_CHARS = 2400;

export const TRANSLATE_SYSTEM = (to: AiLanguage, from: AiLanguage | undefined): string =>
  [
    `You translate the text of a PowerPoint deck into ${LANGUAGE_NAMES[to]}${from ? ` from ${LANGUAGE_NAMES[from]}` : ''}, naturally and accurately, in the register of business slides.`,
    SYSTEM_DATA_RULE,
    'Items are slide paragraphs, table cells, speaker notes ("kind":"notes") or picture descriptions ("kind":"altText"); translate each one as a whole.',
    'Never translate or change: numbers, dates written in digits, currency amounts, percentages, web addresses, e-mails, code, and proper names or brands (people, companies, products).',
    'Keep every digit; keep every string listed in an item\'s "keep" verbatim and in the same order.',
    'List in "keep" the names and brands you left untranslated (an empty list when none).',
    'Keep the line breaks of each item; plain text only (no markdown, labels or added quotes).',
    `Reply with JSON only: {"items":[{"id":"<an id from the input>","text":"<the ${LANGUAGE_NAMES[to]} text>","keep":["<name>"]}]}, one entry per input item, ids unchanged.`,
    'If previousErrors is present, fix those errors.',
  ].join(' ');

/**
 * Translates slide text (paragraphs, tables, groups), speaker notes and alt text into one of the
 * 10 languages. Translated runs get the language tag; Arabic paragraphs read right to left (and
 * paragraphs leaving Arabic left to right); a box whose text grows shrinks in 5 % steps down to
 * `minFontScale`, beyond that its text stays in the original language and is listed. Numbers,
 * addresses and names the AI keeps are checked; untranslated answers are refused.
 */
export async function translateDeck(args: AiToolInput<TranslateOptions>): Promise<AiToolResult> {
  const o = args.options ?? ({} as TranslateOptions);
  const to = checkLanguage('to', o.to);
  const from = o.from === undefined ? undefined : checkLanguage('from', o.from);
  const minFontScale = o.minFontScale ?? 60;
  checkNumber('minFontScale', minFontScale, 30, 100);
  const langTag = o.langTag ?? LANGUAGE_TAGS[to];
  if (typeof langTag !== 'string' || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(langTag))
    throw invalidOption('langTag', langTag, 'langTag must be a language tag such as pt-PT');
  const localise = o.localiseDigits === true;
  const deck = openDeck(args.deck);
  const want = slideFilter(deck, o.slides);

  const items: AskItem[] = [];
  const kept: FixItem[] = [];
  const source = new Map<string, string>();
  const kinds = new Map<string, 'paragraph' | 'notes' | 'altText'>();
  const rtlNow = new Map<string, boolean>();
  const noteGroups = new Map<string, string>();
  const fieldNotes = new Set<number>();
  const add = (item: AskItem, text: string, kind: 'paragraph' | 'notes' | 'altText'): void => {
    items.push(item);
    source.set(item.id, text);
    kinds.set(item.id, kind);
  };
  for (const slide of deck.slides) {
    if (!want(slide.index)) continue;
    for (const s of flatShapes(slide.shapes)) {
      if (s.placeholder && (s.placeholder.type === 'dt' || s.placeholder.type === 'sldNum'))
        continue;
      const paras = [...s.paragraphs, ...(s.table?.cells.flatMap((c) => c.paragraphs) ?? [])];
      for (const p of paras) {
        const text = paragraphText(p);
        if (!hasLetters(text)) continue;
        if (looksLikeCode(text)) {
          kept.push(
            keptItem(
              p.id,
              slide.index,
              text,
              'looksLikeCode',
              'Looks like code or a formula: not translated',
            ),
          );
          continue;
        }
        const keep = anchorTexts(deck, p);
        rtlNow.set(p.id, deck.resolveParagraph(p.id).rtl.value === true);
        add(
          {
            id: p.id,
            slide: slide.index,
            payload: {
              id: p.id,
              ...(isFooter(s) ? { kind: 'footer' } : s.table ? { kind: 'tableCell' } : {}),
              text,
              ...(keep.length ? { keep } : {}),
              ...(mixedFormatting(deck, p) ? { note: 'mixed formatting' } : {}),
            },
          },
          text,
          'paragraph',
        );
      }
      if (o.altText !== false && s.altText && hasLetters(s.altText) && !s.decorative)
        add(
          {
            id: `alt:${s.id}`,
            slide: slide.index,
            payload: { id: `alt:${s.id}`, kind: 'altText', text: s.altText },
          },
          s.altText,
          'altText',
        );
    }
    if (o.notes !== false) {
      const paras = deck.notesParagraphs(slide.index);
      const notes = paras.map((p) => p.text).join('\n');
      if (paras.some((p) => p.runs.some((r) => r.kind === 'field'))) fieldNotes.add(slide.index);
      if (hasLetters(notes)) {
        const id = `notes:${slide.index}`;
        const parts = notesParts(notes);
        if (parts.length === 1)
          add(
            { id, slide: slide.index, payload: { id, kind: 'notes', text: notes } },
            notes,
            'notes',
          );
        else {
          // long notes: asked by groups of paragraphs and joined back (all parts or none)
          noteGroups.set(id, notes);
          parts.forEach((text, k) => {
            const pid = `${id}#${k}`;
            add(
              { id: pid, slide: slide.index, payload: { id: pid, kind: 'notes', text } },
              text,
              'notes',
            );
          });
        }
      }
    }
  }
  const check = (item: AskItem, a: TranslateAnswer): Rejection | null => {
    const src = source.get(item.id)!;
    const keep = (item.payload.keep as string[] | undefined) ?? [];
    const names = a.keep.filter((k) => k.trim() !== '' && src.includes(k));
    const len = [...src].length;
    const breaks = (src.match(/\n/g) ?? []).length;
    return (
      checkShape(src, a.text, {
        max: len * 3 + 20,
        maxBreaks: kinds.get(item.id) === 'notes' ? breaks + 5 : breaks,
      }) ??
      checkMarkup(src, a.text) ??
      checkKept(a.text, keep) ??
      checkTranslatedTokens(src, a.text, localise) ??
      missingName(a.text, names) ??
      checkTranslated(src, a.text, to, [...names, ...keep])
    );
  };

  const result = await runTool<TranslateAnswer>({
    input: args.deck,
    provider: args.provider,
    items,
    textOf: (i) => source.get(i.id)!,
    kept,
    reason: 'translate',
    options: o,
    minFontScale,
    ask: {
      task: 'translate',
      tier: 'strong',
      system: TRANSLATE_SYSTEM(to, from),
      settings: { to, from: from ?? 'auto', localiseDigits: localise },
      itemSchema: TRANSLATE_ITEM_SCHEMA,
      maxItems: TRANSLATE_BATCH_ITEMS,
      maxChars: TRANSLATE_BATCH_CHARS,
      // a failed chunk leaves only its own items untranslated
      keepGoing: true,
      outputTokens: (list) => 200 + list.reduce((n, i) => n + source.get(i.id)!.length * 2 + 40, 0),
      check,
    },
    parts: {
      groupOf: (item) => {
        const at = item.id.indexOf('#');
        return item.id.startsWith('notes:') && at > 0 ? item.id.slice(0, at) : null;
      },
      textOf: (group) => noteGroups.get(group)!,
      join: (group, list): AiEdit | FixItem => {
        const before = noteGroups.get(group)!;
        const after = list
          .map((x) => x.answer.text)
          .join('\n')
          .trim();
        const slide = list[0]!.item.slide;
        if (after === before.trim())
          return keptItem(
            group,
            slide,
            before,
            'nothingToTranslate',
            'Only names or brands: nothing to translate',
          );
        return { kind: 'notes', id: group, slide, before, after, lang: langTag };
      },
    },
    toEdit: (item, a): AiEdit | FixItem => {
      const before = source.get(item.id)!;
      const after = a.text.trim();
      const kind = kinds.get(item.id)!;
      if (after === before.trim())
        return keptItem(
          item.id,
          item.slide,
          before,
          'nothingToTranslate',
          'Only names or brands: nothing to translate',
        );
      if (kind === 'notes')
        return { kind: 'notes', id: item.id, slide: item.slide, before, after, lang: langTag };
      if (kind === 'altText')
        return {
          kind: 'altText',
          id: item.id.slice(4),
          slide: item.slide,
          before,
          after,
          decorative: false,
        };
      const wasRtl = rtlNow.get(item.id) ?? false;
      return {
        kind: 'paragraph',
        id: item.id,
        slide: item.slide,
        before,
        after,
        lang: langTag,
        ...(to === 'ar' ? (wasRtl ? {} : { rtl: true }) : wasRtl ? { rtl: false } : {}),
        fit: true,
      };
    },
  });
  // setNotes writes plain runs: slide number and date fields in the notes become text
  for (const f of result.report.fixed) {
    const n = f.id.startsWith('notes:') ? Number(f.id.slice(6)) : NaN;
    if (fieldNotes.has(n))
      result.report.notes.push(
        `Slide ${n} speaker notes had a slide number or date field; in the translated notes it is plain text`,
      );
  }
  return result;
}

function missingName(output: string, names: readonly string[]): Rejection | null {
  const lost = names.filter((n) => !output.includes(n));
  return lost.length
    ? {
        reason: 'keepLost',
        detail: `Names listed in "keep" must appear verbatim: ${lost.map((n) => `"${n}"`).join(', ')}`,
      }
    : null;
}

/** Longest part of a notes page asked in one item (its answer stays within the output limit). */
export const NOTES_PART_CHARS = 2500;

/**
 * A notes page as parts of whole paragraphs, each at most `NOTES_PART_CHARS` characters where
 * it can be (a longer single paragraph stays one part and is refused as too long by askItems).
 */
export function notesParts(notes: string, max = NOTES_PART_CHARS): string[] {
  if (notes.length <= max) return [notes];
  const parts: string[] = [];
  let cur: string[] = [];
  let len = 0;
  for (const line of notes.split('\n')) {
    if (cur.length && len + 1 + line.length > max) {
      parts.push(cur.join('\n'));
      cur = [];
      len = 0;
    }
    len += (cur.length ? 1 : 0) + line.length;
    cur.push(line);
  }
  if (cur.length) parts.push(cur.join('\n'));
  return parts;
}
