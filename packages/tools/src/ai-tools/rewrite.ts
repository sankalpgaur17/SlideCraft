import type { JsonSchema } from '../ai/provider.js';
import { checkNumber, flatShapes } from '../fixers/common.js';
import type { FixItem } from '../fixers/common.js';
import type { AiEdit } from './apply.js';
import {
  anchorTexts,
  checkEnum,
  formatKey,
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
import { cleanAnswer, segmentParagraph, withPieces } from './segments.js';
import type { Piece, Segmented } from './segments.js';
import {
  checkKept,
  checkMarkup,
  checkNames,
  checkNegation,
  checkShape,
  checkTokens,
  checkWellFormed,
} from './validate.js';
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
  'Keep every name of a person, company, product or place exactly as written, and add no new ones.',
  'If an item cannot be improved, return its text unchanged. If previousErrors is present, fix exactly those errors.',
].join(' ');

/** A body paragraph the writing tools may rewrite, or why it is left alone. */
interface Candidate {
  item: AskItem;
  /** The words sent (without a typed enumerator, trailing colon or bold lead-in). */
  text: string;
  seg: Segmented;
  piece: Piece;
}

function bodyCandidates(
  input: Uint8Array,
  slides: unknown,
  minWords: number,
): { deck: ReturnType<typeof openDeck>; candidates: Candidate[]; kept: FixItem[] } {
  const deck = openDeck(input);
  const want = slideFilter(deck, slides);
  const fmt = formatKey(deck);
  const candidates: Candidate[] = [];
  const kept: FixItem[] = [];
  for (const slide of deck.slides) {
    if (!want(slide.index)) continue;
    for (const s of flatShapes(slide.shapes)) {
      if (s.kind !== 'shape' || isTitle(s) || isFooter(s)) continue;
      for (const p of s.paragraphs) {
        const full = paragraphText(p);
        const seg = segmentParagraph(deck, p, fmt);
        // a bold "Key point:" lead-in stays as it is; only the words after it are rewritten
        const piece = seg.pieces[seg.pieces.length - 1]!;
        const text = piece.text;
        if (wordCount(text) < minWords || !hasLetters(text)) continue;
        const keep = anchorTexts(deck, p).filter((a) => text.includes(a));
        if (looksLikeCode(full))
          kept.push(
            keptItem(
              p.id,
              slide.index,
              full,
              'looksLikeCode',
              'Looks like code or a formula: left as it is',
            ),
          );
        else if (mixedFormatting(deck, p, piece.start, piece.end))
          kept.push(
            keptItem(
              p.id,
              slide.index,
              full,
              'mixedFormatting',
              'Parts of it are formatted differently (bold, colour …): rewriting would lose that',
            ),
          );
        else
          candidates.push({
            text,
            seg,
            piece,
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
    checkTokens(source, output, context) ??
    checkWellFormed(output, 'en') ??
    checkNames(source, output, context) ??
    checkNegation(source, output)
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

/**
 * The edit for a rewritten candidate: only its words change; the enumerator, colon and lead-in
 * stay in place with their formatting.
 */
function candidateEdit(
  c: Candidate,
  answer: string,
  unchangedReason: string,
  unchangedDetail: string,
): AiEdit | FixItem {
  const next = cleanAnswer(c.seg.text, c.piece, answer);
  if (next.trim() === c.text.trim())
    return keptItem(c.item.id, c.item.slide, c.seg.text, unchangedReason, unchangedDetail);
  const others = c.seg.pieces.slice(0, -1);
  const after = withPieces(c.seg.text, [...others, c.piece], [...others.map((x) => x.text), next]);
  return {
    kind: 'paragraph',
    id: c.item.id,
    slide: c.item.slide,
    before: c.seg.text,
    after,
    ...(c.seg.inPlace && !next.includes('\n')
      ? { ranges: [{ start: c.piece.start, end: c.piece.end, text: next }] }
      : {}),
  };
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
    'Never add information that is not in the paragraph, and never drop a fact, number, name or condition ("not", "only", "by March").',
    'Good: "We are going to be working on improving the onboarding process for all of our new customers in Q3" becomes "We will improve onboarding for new customers in Q3". Bad: "Better onboarding soon" (drops Q3 and who it is for) or "We will double onboarding speed in Q3" (invents a fact).',
    REPLY,
  ].join(' ');

/** Shorter, clearer body paragraphs (titles, tables, footers, code and mixed formatting left alone). */
export async function tightenText(args: AiToolInput<TightenOptions>): Promise<AiToolResult> {
  const o = args.options ?? {};
  const strength = checkEnum('strength', o.strength ?? 'medium', ['light', 'medium', 'strong']);
  const keepLength = o.keepLength === true;
  const { candidates, kept } = bodyCandidates(args.deck, o.slides, o.minWords ?? 8);
  const text = new Map(candidates.map((c) => [c.item.id, c.text]));
  const cand = new Map(candidates.map((c) => [c.item.id, c]));
  const clean = (item: AskItem, a: TextAnswer): string => {
    const c = cand.get(item.id)!;
    return cleanAnswer(c.seg.text, c.piece, a.text);
  };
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
        const out = clean(item, a);
        if (out.trim() === src.trim()) return null;
        const len = [...src.trim()].length;
        return rewriteCheck(
          src,
          out,
          keepOf(item),
          keepLength ? Math.ceil(len * 1.1) : len,
          Math.ceil(len * 0.2),
        );
      },
    },
    summary: {
      done: (n) => `Tightened ${n} ${n === 1 ? 'paragraph' : 'paragraphs'}.`,
      none: 'Nothing needed tightening.',
    },
    toEdit: (item, a) =>
      candidateEdit(cand.get(item.id)!, a.text, 'alreadyTight', 'The AI found nothing to tighten'),
  });
}

// ── Change tone ──────────────────────────────────────────────────────────────

export type Tone = 'formal' | 'friendly' | 'persuasive' | 'neutral';

export interface ToneOptions extends AiCommonOptions {
  /** Default `formal`. */
  tone?: Tone;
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
    'Change only the wording and tone, never the meaning: keep every fact, number, name, promise and condition, and keep a "not" or "never" as a negative.',
    'Good (formal): "We\'re gonna fix the bugs fast" becomes "We will resolve the defects promptly". Bad: "All defects are already resolved" (changes the meaning) or "We will resolve all 40 defects" (invents a number).',
    REPLY,
  ].join(' ');

/** Body paragraphs rewritten in the chosen tone (same candidates and checks as Tighten text). */
export async function changeTone(args: AiToolInput<ToneOptions>): Promise<AiToolResult> {
  const o = args.options ?? ({} as ToneOptions);
  const tone = checkEnum('tone', o.tone ?? 'formal', [
    'formal',
    'friendly',
    'persuasive',
    'neutral',
  ]);
  const { candidates, kept } = bodyCandidates(args.deck, o.slides, o.minWords ?? 4);
  const text = new Map(candidates.map((c) => [c.item.id, c.text]));
  const cand = new Map(candidates.map((c) => [c.item.id, c]));
  const clean = (item: AskItem, a: TextAnswer): string => {
    const c = cand.get(item.id)!;
    return cleanAnswer(c.seg.text, c.piece, a.text);
  };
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
        const out = clean(item, a);
        if (out.trim() === src.trim()) return null;
        const len = [...src.trim()].length;
        return rewriteCheck(
          src,
          out,
          keepOf(item),
          Math.max(Math.ceil(len * 1.4), len + 30),
          Math.ceil(len * 0.5),
        );
      },
    },
    summary: {
      done: (n) => `Rewrote ${n} ${n === 1 ? 'paragraph' : 'paragraphs'} in a ${tone} tone.`,
      none: `Nothing needed changing: the tone already reads ${tone}.`,
    },
    toEdit: (item, a) =>
      candidateEdit(
        cand.get(item.id)!,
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
    summary: {
      done: (n) => `Rewrote ${n} ${n === 1 ? 'title' : 'titles'}.`,
      none: 'Every title already states its point.',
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
