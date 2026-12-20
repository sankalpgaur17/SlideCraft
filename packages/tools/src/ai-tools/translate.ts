import type { JsonSchema } from '../ai/provider.js';
import { checkNumber, flatShapes } from '../fixers/common.js';
import type { FixItem } from '../fixers/common.js';
import type { AiEdit } from './apply.js';
import {
  anchorTexts,
  checkLanguage,
  formatKey,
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
import { cleanAnswer, segmentParagraph, withPieces } from './segments.js';
import type { Segmented } from './segments.js';
import {
  checkKept,
  checkLeftover,
  checkMarkup,
  checkShape,
  checkTranslated,
  checkTranslatedTokens,
  checkTranslationLength,
  checkWellFormed,
  containsTerm,
  hasWords,
  isNameLike,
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
  /** Key terms and how they were translated, so later batches use the same words. */
  terms?: Array<{ from: string; to: string }>;
}

export const TRANSLATE_ITEM_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    text: { type: 'string', maxLength: 6000 },
    keep: { type: 'array', maxItems: 30, items: { type: 'string', maxLength: 100 } },
    terms: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        properties: {
          from: { type: 'string', maxLength: 60 },
          to: { type: 'string', maxLength: 60 },
        },
        required: ['from', 'to'],
        additionalProperties: false,
      },
    },
  },
  required: ['id', 'text', 'keep'],
  additionalProperties: false,
};

/** Most glossary entries kept for a run, and sent with one request. */
export const GLOSSARY_MAX = 80;
export const GLOSSARY_SEND = 30;

/**
 * Items, and characters of item JSON, per request: small enough that a free or slow model
 * answers well inside the gateway's 50 s limit (about 1,500 input tokens at most, even for
 * scripts with a token per character or two).
 */
export const TRANSLATE_BATCH_ITEMS = 12;
export const TRANSLATE_BATCH_CHARS = 2400;

const SCRIPT_HINT: Partial<Record<AiLanguage, string>> = {
  hi: 'Write natural, correct Hindi in Devanagari, as a professional Indian business translator would (good: "एकीकृत स्वास्थ्य रिकॉर्ड डेटाबेस"; bad: a made-up letter-by-letter spelling of an English word). For a technical term with no Hindi word in common use, use its usual Devanagari spelling (डेटाबेस, ब्लॉकचेन) or keep the English word and list it in "keep"; never invent a spelling and never mix Latin and Devanagari letters in one word.',
  ar: 'Write Modern Standard Arabic in Arabic script; never mix Latin and Arabic letters in one word.',
  'zh-Hans': 'Write Simplified Chinese characters (not Traditional).',
  ja: 'Write natural Japanese (kanji and kana) in the polite business register.',
};

export const TRANSLATE_SYSTEM = (to: AiLanguage, from: AiLanguage | undefined): string =>
  [
    `You translate the text of a PowerPoint deck into ${LANGUAGE_NAMES[to]}${from ? ` from ${LANGUAGE_NAMES[from]}` : ''}, naturally and accurately, in the register of business slides.`,
    SYSTEM_DATA_RULE,
    'Items are slide paragraphs, headings, table cells, speaker notes ("kind":"notes") or picture descriptions ("kind":"altText"); translate each one as a whole, every word of it. A heading is translated like any other text.',
    SCRIPT_HINT[to] ?? '',
    'Never translate or change: numbers, dates written in digits, currency amounts, percentages, web addresses, e-mails, code, and proper names or brands (people, companies, products).',
    'Keep every digit; keep every string listed in an item\'s "keep" verbatim and in the same order.',
    'List in "keep" the names, brands and terms you left in the original language (an empty list when none). Ordinary words are always translated, never kept.',
    'In "terms" give up to 5 key terms of the item with your translation ({"from":"<source words>","to":"<your words>"}), so the whole deck uses the same words. If settings.glossary is present, translate those terms exactly as it says.',
    'Keep the line breaks of each item; plain text only (no markdown, labels, list numbers or added quotes).',
    `Example: {"id":"a","text":"Customer growth in India"} becomes {"id":"a","text":"<the ${LANGUAGE_NAMES[to]} text>","keep":["India"]} only if you kept "India" as written; else "keep":[].`,
    `Reply with JSON only: {"items":[{"id":"<an id from the input>","text":"<the ${LANGUAGE_NAMES[to]} text>","keep":["<name>"],"terms":[{"from":"<term>","to":"<translation>"}]}]}, one entry per input item, ids unchanged.`,
    'If previousErrors is present, fix exactly those errors and answer every listed item again.',
  ]
    .filter(Boolean)
    .join(' ');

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
  const fmt = formatKey(deck);
  const segs = new Map<string, Segmented>();
  const pieceOf = new Map<string, { para: string; k: number }>();
  /** Accepted answers' key terms: source term (lower case) → translation. */
  const glossary = new Map<string, { from: string; to: string }>();
  const flagged = new Set<string>();
  const inconsistent: string[] = [];
  const keptNames = new Set<string>();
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
        // the enumerator ("1."), trailing colon and a formatted lead-in stay by rule
        const seg = segmentParagraph(deck, p, fmt);
        segs.set(p.id, seg);
        const anchors = anchorTexts(deck, p);
        rtlNow.set(p.id, deck.resolveParagraph(p.id).rtl.value === true);
        seg.pieces.forEach((pc, k) => {
          const id = seg.pieces.length === 1 ? p.id : `${p.id}#${k}`;
          const keep = anchors.filter((a) => pc.text.includes(a));
          pieceOf.set(id, { para: p.id, k });
          add(
            {
              id,
              slide: slide.index,
              payload: {
                id,
                ...(isFooter(s) ? { kind: 'footer' } : s.table ? { kind: 'tableCell' } : {}),
                text: pc.text,
                ...(keep.length ? { keep } : {}),
                ...(seg.pieces.length === 1 && mixedFormatting(deck, p, pc.start, pc.end)
                  ? { note: 'mixed formatting' }
                  : {}),
              },
            },
            pc.text,
            'paragraph',
          );
        });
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
  /** The answer for an item, without an enumerator or colon the rule already keeps. */
  const answerOf = (item: AskItem, a: TranslateAnswer): string => {
    const at = pieceOf.get(item.id);
    if (!at) return a.text;
    const seg = segs.get(at.para)!;
    return cleanAnswer(seg.text, seg.pieces[at.k]!, a.text);
  };
  const check = (item: AskItem, a: TranslateAnswer): Rejection | null => {
    const src = source.get(item.id)!;
    const out = answerOf(item, a);
    const keep = (item.payload.keep as string[] | undefined) ?? [];
    // only names, brands and terms (a capital or a digit) may stay in the source language
    const names = a.keep.filter((k) => k.trim() !== '' && src.includes(k) && isNameLike(k));
    const len = [...src].length;
    const breaks = (src.match(/\n/g) ?? []).length;
    const r =
      checkShape(src, out, {
        max: len * 3 + 20,
        maxBreaks: kinds.get(item.id) === 'notes' ? breaks + 5 : breaks,
      }) ??
      checkMarkup(src, out) ??
      checkKept(out, keep) ??
      checkTranslatedTokens(src, out, localise) ??
      missingName(out, names) ??
      checkWellFormed(out, to) ??
      checkTranslated(src, out, to, [...names, ...keep]) ??
      checkLeftover(src, out, to, [...names, ...keep]) ??
      checkTranslationLength(src, out, to);
    if (r) return r;
    // the same term is translated the same way across the deck (asked again once, then noted)
    const clash = [...glossary.values()].find(
      (g) => hasWords(src, g.from) && !containsTerm(out, g.to, to),
    );
    if (clash) {
      if (!flagged.has(item.id)) {
        flagged.add(item.id);
        return {
          reason: 'inconsistent',
          detail: `Use the deck's translation of "${clash.from}": "${clash.to}"`,
        };
      }
      inconsistent.push(
        `Slide ${item.slide}: "${clash.from}" is not translated as "${clash.to}" here`,
      );
    }
    for (const n of names) keptNames.add(n);
    for (const t of a.terms ?? []) {
      const key = t.from.trim().toLowerCase();
      if (glossary.size >= GLOSSARY_MAX || key.length < 3 || glossary.has(key)) continue;
      if (t.to.trim() === '' || !hasWords(src, t.from) || !containsTerm(out, t.to, to)) continue;
      glossary.set(key, { from: t.from.trim(), to: t.to.trim() });
    }
    return null;
  };
  /** The paragraph edit for its pieces' answers (in place when the pieces allow it). */
  const paragraphEdit = (
    paraId: string,
    slide: number,
    answers: readonly string[],
  ): AiEdit | FixItem => {
    const seg = segs.get(paraId)!;
    const before = seg.text;
    const after = withPieces(before, seg.pieces, answers);
    if (after.trim() === before.trim())
      return keptItem(
        paraId,
        slide,
        before,
        'nothingToTranslate',
        'Only names or brands: nothing to translate',
      );
    const wasRtl = rtlNow.get(paraId) ?? false;
    return {
      kind: 'paragraph',
      id: paraId,
      slide,
      before,
      after,
      lang: langTag,
      ...(to === 'ar' ? (wasRtl ? {} : { rtl: true }) : wasRtl ? { rtl: false } : {}),
      fit: true,
      ...(seg.inPlace && !answers.some((x) => x.includes('\n'))
        ? {
            ranges: seg.pieces.map((pc, k) => ({
              start: pc.start,
              end: pc.end,
              text: answers[k]!,
            })),
          }
        : {}),
    };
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
      settingsOf: (list) => {
        const texts = list.map((i) => source.get(i.id)!).join('\n');
        const terms = [...glossary.values()]
          .filter((g) => hasWords(texts, g.from))
          .slice(0, GLOSSARY_SEND);
        return terms.length
          ? { glossary: Object.fromEntries(terms.map((g) => [g.from, g.to])) }
          : undefined;
      },
      itemSchema: TRANSLATE_ITEM_SCHEMA,
      maxItems: TRANSLATE_BATCH_ITEMS,
      maxChars: TRANSLATE_BATCH_CHARS,
      // a failed chunk leaves only its own items untranslated
      keepGoing: true,
      outputTokens: (list) => 200 + list.reduce((n, i) => n + source.get(i.id)!.length * 2 + 40, 0),
      check,
    },
    summary: {
      done: (n) => `Translated ${n} ${n === 1 ? 'text' : 'texts'} into ${LANGUAGE_NAMES[to]}.`,
      none: `Nothing was translated into ${LANGUAGE_NAMES[to]}.`,
    },
    parts: {
      groupOf: (item) => {
        const at = item.id.indexOf('#');
        return at > 0 ? item.id.slice(0, at) : null;
      },
      textOf: (group) => noteGroups.get(group) ?? segs.get(group)?.text ?? '',
      join: (group, list): AiEdit | FixItem => {
        if (!group.startsWith('notes:'))
          return paragraphEdit(
            group,
            list[0]!.item.slide,
            list.map((x) => answerOf(x.item, x.answer)),
          );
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
      return paragraphEdit(item.id, item.slide, [answerOf(item, a)]);
    },
  });
  if (keptNames.size)
    result.report.notes.push(
      `Kept as written (names and terms): ${[...keptNames].slice(0, 30).join(', ')}`,
    );
  result.report.notes.push(...inconsistent);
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
