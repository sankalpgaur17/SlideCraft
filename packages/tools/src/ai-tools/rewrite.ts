import type { JsonSchema } from '../ai/provider.js';
import { checkNumber, flatShapes } from '../fixers/common.js';
import type { FixItem } from '../fixers/common.js';
import type { AiEdit } from './apply.js';
import {
  anchorTexts,
  checkEnum,
  hasLetters,
  isFooter,
  isTitle,
  keptItem,
  looksLikeCode,
  mixedFormatting,
  openDeck,
  paragraphText,
  runTool,
  slideFilter,
  slideText,
  SYSTEM_DATA_RULE,
  wordCount,
} from './common.js';
import type { AiCommonOptions, AiToolInput, AiToolResult } from './common.js';
import type { AskItem } from './run.js';
import { checkKept, checkMarkup, checkShape, checkTokens } from './validate.js';
import type { Rejection } from './validate.js';

interface TextAnswer {
  id: string;
  text: string;
}

export const TEXT_ITEM_SCHEMA: JsonSchema = {
  type: 'object',
  properties: { id: { type: 'string' }, text: { type: 'string', maxLength: 2000 } },
  required: ['id', 'text'],
  additionalProperties: false,
};

/** Items per request: Tighten text and Tone. */
export const REWRITE_BATCH_ITEMS = 12;
/** Items per request: Better titles. */
export const TITLES_BATCH_ITEMS = 8;

const REPLY = [
  'Reply with JSON only: {"items":[{"id":"<an id from the input>","text":"<the new text>"}]}, one entry per input item, ids unchanged.',
  'Keep every number, date, amount, percentage, web address, e-mail and phone number exactly as written; never add new ones.',
  'Keep every string listed in an item\'s "keep" verbatim and in the same order.',
  'Plain text only: no markdown, labels, quotes or list markers; keep the line breaks the text has, add none.',
  'If an item cannot be improved, return its text unchanged. If previousErrors is present, fix those errors.',
].join(' ');

/** A body paragraph the writing tools may rewrite, or why it is left alone. */
interface Candidate {
  item: AskItem;
  text: string;
}

function bodyCandidates(
  input: Uint8Array,
  slides: unknown,
  minWords: number,
): { deck: ReturnType<typeof openDeck>; candidates: Candidate[]; kept: FixItem[] } {
  const deck = openDeck(input);
  const want = slideFilter(deck, slides);
  const candidates: Candidate[] = [];
  const kept: FixItem[] = [];
  for (const slide of deck.slides) {
    if (!want(slide.index)) continue;
    for (const s of flatShapes(slide.shapes)) {
      if (s.kind !== 'shape' || isTitle(s) || isFooter(s)) continue;
      for (const p of s.paragraphs) {
        const text = paragraphText(p);
        if (wordCount(text) < minWords || !hasLetters(text)) continue;
        const keep = anchorTexts(deck, p);
        if (looksLikeCode(text))
          kept.push(
            keptItem(
              p.id,
              slide.index,
              text,
              'looksLikeCode',
              'Looks like code or a formula: left as it is',
            ),
          );
        else if (mixedFormatting(deck, p))
          kept.push(
            keptItem(
              p.id,
              slide.index,
              text,
              'mixedFormatting',
              'Parts of it are formatted differently (bold, colour …): rewriting would lose that',
            ),
          );
        else
          candidates.push({
            text,
            item: {
              id: p.id,
              slide: slide.index,
              payload: { id: p.id, text, ...(keep.length ? { keep } : {}) },
            },
          });
      }
    }
  }
  return { deck, candidates, kept };
}

const keepOf = (item: AskItem): string[] => (item.payload.keep as string[] | undefined) ?? [];

/** The rewrite checks shared by Tighten, Tone and Better titles. */
function rewriteCheck(
  source: string,
  output: string,
  keep: readonly string[],
  max: number,
  min: number,
  context?: string,
): Rejection | null {
  return (
    checkShape(source, output, { max, min }) ??
    checkMarkup(source, output) ??
    checkKept(output, keep) ??
    checkTokens(source, output, context)
  );
}

function toEditOrKept(
  item: AskItem,
  before: string,
  after: string,
  unchangedReason: string,
  unchangedDetail: string,
): AiEdit | FixItem {
  if (after.trim() === before.trim())
    return keptItem(item.id, item.slide, before, unchangedReason, unchangedDetail);
  return { kind: 'paragraph', id: item.id, slide: item.slide, before, after: after.trim() };
}

// ── Tighten text ─────────────────────────────────────────────────────────────

export type TightenStrength = 'light' | 'medium' | 'strong';

export interface TightenOptions extends AiCommonOptions {
  strength?: TightenStrength;
  /** Clearer wording at about the same length (up to 10 % longer) instead of shorter text. */
  keepLength?: boolean;
  /** Shortest paragraph considered, in words (default 8). */
  minWords?: number;
}

const STRENGTH_HINT: Record<TightenStrength, string> = {
  light:
    'Light: remove filler words and redundancy only, about 10-20% shorter, same sentence structure.',
  medium: 'Medium: about 30% shorter, crisp sentences, active voice.',
  strong:
    'Strong: about half the length, short slide-style phrases (fragments are fine), only the key point.',
};

export const TIGHTEN_SYSTEM = (strength: TightenStrength, keepLength: boolean): string =>
  [
    'You edit the body text of PowerPoint slides so each paragraph is shorter and clearer, keeping its meaning, language and facts.',
    SYSTEM_DATA_RULE,
    keepLength
      ? 'Make the wording clearer at about the same length (at most 10% longer); do not shorten it much.'
      : STRENGTH_HINT[strength],
    'Never add information that is not in the paragraph.',
    REPLY,
  ].join(' ');

/** Shorter, clearer body paragraphs (titles, tables, footers, code and mixed formatting left alone). */
export async function tightenText(args: AiToolInput<TightenOptions>): Promise<AiToolResult> {
  const o = args.options ?? {};
  const strength = checkEnum('strength', o.strength ?? 'medium', ['light', 'medium', 'strong']);
  const keepLength = o.keepLength === true;
  const { candidates, kept } = bodyCandidates(args.deck, o.slides, o.minWords ?? 8);
  const text = new Map(candidates.map((c) => [c.item.id, c.text]));
  return runTool<TextAnswer>({
    input: args.deck,
    provider: args.provider,
    items: candidates.map((c) => c.item),
    textOf: (i) => text.get(i.id)!,
    kept,
    reason: 'tightenText',
    options: o,
    ask: {
      task: 'tightenText',
      tier: 'fast',
      system: TIGHTEN_SYSTEM(strength, keepLength),
      settings: { strength, keepLength },
      itemSchema: TEXT_ITEM_SCHEMA,
      maxItems: REWRITE_BATCH_ITEMS,
      maxChars: 4000,
      outputTokens: (items) =>
        200 + items.reduce((n, i) => n + (text.get(i.id)!.length >> 1) + 30, 0),
      check: (item, a) => {
        const src = text.get(item.id)!;
        if (a.text.trim() === src.trim()) return null;
        const len = [...src.trim()].length;
        return rewriteCheck(
          src,
          a.text,
          keepOf(item),
          keepLength ? Math.ceil(len * 1.1) : len,
          Math.ceil(len * 0.2),
        );
      },
    },
    toEdit: (item, a) =>
      toEditOrKept(
        item,
        text.get(item.id)!,
        a.text,
        'alreadyTight',
        'The AI found nothing to tighten',
      ),
  });
}

// ── Change tone ──────────────────────────────────────────────────────────────

export type Tone = 'formal' | 'friendly' | 'persuasive' | 'neutral';

export interface ToneOptions extends AiCommonOptions {
  tone: Tone;
  /** Shortest paragraph considered, in words (default 4). */
  minWords?: number;
}

const TONE_HINT: Record<Tone, string> = {
  formal: 'Formal: professional, precise and polite; no slang or contractions.',
  friendly: 'Friendly: warm, simple and direct, as if speaking to a colleague; still professional.',
  persuasive:
    'Persuasive: confident and benefit-led, with strong verbs; no exaggeration or invented claims.',
  neutral: 'Neutral: plain, factual and balanced; no hype or emotion.',
};

export const TONE_SYSTEM = (tone: Tone): string =>
  [
    'You rewrite the body text of PowerPoint slides in a new tone, keeping its meaning, language, facts and roughly its length.',
    SYSTEM_DATA_RULE,
    TONE_HINT[tone],
    'Never add information that is not in the paragraph.',
    REPLY,
  ].join(' ');

/** Body paragraphs rewritten in the chosen tone (same candidates and checks as Tighten text). */
export async function changeTone(args: AiToolInput<ToneOptions>): Promise<AiToolResult> {
  const o = args.options ?? ({} as ToneOptions);
  const tone = checkEnum('tone', o.tone, ['formal', 'friendly', 'persuasive', 'neutral']);
  const { candidates, kept } = bodyCandidates(args.deck, o.slides, o.minWords ?? 4);
  const text = new Map(candidates.map((c) => [c.item.id, c.text]));
  return runTool<TextAnswer>({
    input: args.deck,
    provider: args.provider,
    items: candidates.map((c) => c.item),
    textOf: (i) => text.get(i.id)!,
    kept,
    reason: 'changeTone',
    options: o,
    ask: {
      task: 'changeTone',
      tier: 'fast',
      system: TONE_SYSTEM(tone),
      settings: { tone },
      itemSchema: TEXT_ITEM_SCHEMA,
      maxItems: REWRITE_BATCH_ITEMS,
      maxChars: 4000,
      outputTokens: (items) => 200 + items.reduce((n, i) => n + text.get(i.id)!.length + 30, 0),
      check: (item, a) => {
        const src = text.get(item.id)!;
        if (a.text.trim() === src.trim()) return null;
        const len = [...src.trim()].length;
        return rewriteCheck(
          src,
          a.text,
          keepOf(item),
          Math.max(Math.ceil(len * 1.4), len + 30),
          Math.ceil(len * 0.3),
        );
      },
    },
    toEdit: (item, a) =>
      toEditOrKept(
        item,
        text.get(item.id)!,
        a.text,
        'toneAlreadyFits',
        'The AI found the tone already fits',
      ),
  });
}

// ── Better titles ────────────────────────────────────────────────────────────

export interface TitleOptions extends AiCommonOptions {
  /** Most growth of a title's length (default 0.2 = 20 %; at least 12 characters more are always allowed). */
  maxGrowth?: number;
}

export const TITLES_SYSTEM = [
  "You rewrite PowerPoint slide titles so each one states the slide's main point (an action title), using only facts from that slide.",
  SYSTEM_DATA_RULE,
  "Each item has the current title and the slide's other text as context. Keep the title's language, keep it about as long as it is (never more than maxLength characters) and on one line.",
  'Numbers, dates and amounts may only come from the title or the slide text, written exactly as there.',
  REPLY,
].join(' ');

const MAX_CONTEXT = 1200;

/** Titles that state the point, from that slide's own text (title placeholders only). */
export async function betterTitles(args: AiToolInput<TitleOptions>): Promise<AiToolResult> {
  const o = args.options ?? {};
  const growth = o.maxGrowth ?? 0.2;
  checkNumber('maxGrowth', growth, 0, 2);
  const deck = openDeck(args.deck);
  const want = slideFilter(deck, o.slides);
  const items: AskItem[] = [];
  const kept: FixItem[] = [];
  const text = new Map<string, string>();
  const context = new Map<string, string>();
  const maxLen = new Map<string, number>();
  for (const slide of deck.slides) {
    if (!want(slide.index)) continue;
    const title = flatShapes(slide.shapes).find(isTitle);
    if (!title) continue;
    const paras = title.paragraphs.filter((p) => paragraphText(p).trim() !== '');
    const first = paras[0];
    if (!first) {
      kept.push(
        keptItem(
          title.id,
          slide.index,
          '',
          'emptyTitle',
          'The title is empty: write one, or use Fix Canva/Google exports',
        ),
      );
      continue;
    }
    const t = paragraphText(first);
    if (paras.length > 1) {
      kept.push(
        keptItem(
          first.id,
          slide.index,
          t,
          'multiParagraphTitle',
          'The title has several paragraphs: left as it is',
        ),
      );
      continue;
    }
    if (mixedFormatting(deck, first)) {
      kept.push(
        keptItem(
          first.id,
          slide.index,
          t,
          'mixedFormatting',
          'Parts of the title are formatted differently: rewriting would lose that',
        ),
      );
      continue;
    }
    const ctx = slideText(deck, slide.index, MAX_CONTEXT, (s) => s.id === title.id);
    if (!ctx) {
      kept.push(
        keptItem(
          first.id,
          slide.index,
          t,
          'noContext',
          'The slide has no other text to take the point from',
        ),
      );
      continue;
    }
    const len = [...t.trim()].length;
    const max = Math.max(Math.ceil(len * (1 + growth)), len + 12);
    const keep = anchorTexts(deck, first);
    text.set(first.id, t);
    context.set(first.id, ctx);
    maxLen.set(first.id, max);
    items.push({
      id: first.id,
      slide: slide.index,
      payload: {
        id: first.id,
        title: t,
        maxLength: max,
        slideText: ctx,
        ...(keep.length ? { keep } : {}),
      },
    });
  }
  return runTool<TextAnswer>({
    input: args.deck,
    provider: args.provider,
    items,
    textOf: (i) => text.get(i.id)!,
    kept,
    reason: 'betterTitles',
    options: o,
    ask: {
      task: 'betterTitles',
      tier: 'fast',
      system: TITLES_SYSTEM,
      itemSchema: TEXT_ITEM_SCHEMA,
      maxItems: TITLES_BATCH_ITEMS,
      maxChars: 8000,
      outputTokens: (list) => 100 + list.length * 60,
      check: (item, a) => {
        const src = text.get(item.id)!;
        if (a.text.trim() === src.trim()) return null;
        return rewriteCheck(
          src,
          a.text,
          keepOf(item),
          maxLen.get(item.id)!,
          3,
          context.get(item.id),
        );
      },
    },
    toEdit: (item, a) =>
      toEditOrKept(
        item,
        text.get(item.id)!,
        a.text,
        'titleAlreadyClear',
        'The AI found the title already states the point',
      ),
  });
}
