// The style chooser: the AI looks at one slide (its picture when one can be drawn, and its text
// and structure) and says what the content is and which infographic styles suit it, with the
// slide's text already placed into each style's slots, so one call gives the choice and the
// mapping. The rules keep the last word: only styles whose text fits at a readable size can be
// suggested, every mapping goes through `checkMapping` and is drawn once to be sure, and when
// the AI is unavailable or its answer is refused the rules' ranking and mapping are used.
import type { AiProvider, JsonSchema } from '../ai/provider.js';
import { checkTimeout, openDeck, SYSTEM_DATA_RULE } from '../ai-tools/common.js';
import { askItems, newRunInfo, ProviderFailed } from '../ai-tools/run.js';
import type { AiRunInfo } from '../ai-tools/run.js';
import type { Rejection } from '../ai-tools/validate.js';
import type { RenderSlide } from '../ai-edit/propose.js';
import {
  checkMapping,
  INFOGRAPHIC_ANSWER_SCHEMA,
  planOfAnswer,
  planOfMapping,
  SLOT_RULES,
} from './ai.js';
import type { InfographicAnswer } from './ai.js';
import { styleFor } from './build.js';
import { frameFor, readSlideContent, rulesMapping } from './content.js';
import type { SlideContent } from './content.js';
import { drawInfographic } from './layouts.js';
import { rankLayoutsFitted } from './rank.js';
import { LAYOUT_IDS, LAYOUTS } from './types.js';
import type { InfoPlan, LayoutGroup, LayoutId } from './types.js';

/** What the AI says the slide's content is. */
export const CONTENT_KINDS = [
  'process',
  'comparison',
  'numbers',
  'hierarchy',
  'timeline',
  'list',
  'quote',
  'other',
] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

/** Most suggestions one answer carries. */
export const MAX_SUGGESTIONS = 5;
/** Text smaller than this (pt) is not readable: a suggestion drawn that small is dropped. */
export const MIN_READABLE_PT = 10;
/** The gateway's output limit for this task (checked there too). */
export const CHOOSE_MAX_OUTPUT_TOKENS = 4000;
/** Most bytes of the slide picture (before base64), the gateway's limit. */
const MAX_PICTURE_BYTES = 1_000_000;

/** One suggestion of the AI: a style, why, how sure, and the text placed into its slots. */
export interface ChooseSuggestionAnswer {
  style: LayoutId;
  reason: string;
  confidence: number;
  items: InfographicAnswer['items'];
  groupTitles: string[];
  centre: string;
}

/** One answer of the `infographicChoose` task. */
export interface ChooseAnswer {
  id: string;
  kind: ContentKind;
  noneFit: boolean;
  noneReason: string;
  suggestions: ChooseSuggestionAnswer[];
}

const MAPPING_ITEM_SCHEMA = (
  INFOGRAPHIC_ANSWER_SCHEMA.properties as Record<string, { items: JsonSchema }>
).items!.items;

export const CHOOSE_ANSWER_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    kind: { type: 'string', enum: [...CONTENT_KINDS] },
    noneFit: { type: 'boolean' },
    noneReason: { type: 'string', maxLength: 200 },
    suggestions: {
      type: 'array',
      maxItems: MAX_SUGGESTIONS,
      items: {
        type: 'object',
        properties: {
          style: { type: 'string', enum: [...LAYOUT_IDS] },
          reason: { type: 'string', maxLength: 160 },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          items: { type: 'array', maxItems: 10, items: MAPPING_ITEM_SCHEMA },
          groupTitles: { type: 'array', maxItems: 2, items: { type: 'string', maxLength: 60 } },
          centre: { type: 'string', maxLength: 80 },
        },
        required: ['style', 'reason', 'confidence', 'items', 'groupTitles', 'centre'],
        additionalProperties: false,
      },
    },
  },
  required: ['id', 'kind', 'noneFit', 'noneReason', 'suggestions'],
  additionalProperties: false,
};

export const CHOOSE_SYSTEM = [
  "You look at one presentation slide and choose which infographic styles suit its content, then place the slide's own text into each chosen style. You never write new content.",
  SYSTEM_DATA_RULE,
  'The item has the slide title, its paragraphs (id, level, text) in reading order, a few facts about the slide, and styles: the only styles you may suggest, each with id, name, what it is for, min and max items, what each item shows (value: a number or a date; groups: two columns; centre: one centre text) and textPt, the text size it would end at on this slide. A picture of the slide may be attached: use it to see what the slide is about and how it is laid out, but every word you place comes from the paragraphs.',
  'kind: what the content is: process (steps in order), comparison (two sides), numbers (figures or measures), hierarchy (levels, layers, parts of a whole), timeline (dates or phases over time), list (parallel points), quote, or other.',
  'suggestions: at most item.maxSuggestions, best first, each a different style id taken from item.styles. Prefer styles whose shape matches how the content is organised (order, sides, levels, figures) and whose textPt is comfortable (12 or more). Do not suggest a style because it looks nice if the content does not have its structure.',
  'reason: one plain sentence for a non-expert saying why this style suits this slide, in the slide\'s own terms, at most 110 characters (for example "5 steps in order suit Chevron steps"). No jargon, no style ids. confidence: 0 to 1, how well the style suits the content.',
  "For every suggestion make the mapping for its style: between its min and max items, in the slide's order. Each item lists the ids of the paragraphs it comes from (a point and the deeper points under it); use each paragraph at most once within one suggestion and use as many as fit.",
  ...SLOT_RULES,
  'noneFit: true, with noneReason (one plain sentence), when no listed style suits the slide, for example long running prose or a single idea with no structure; then suggestions may be empty or hold only the closest styles. Otherwise noneFit is false and noneReason is empty.',
  'Answer with {"items": [...]}, one entry with the item id.',
].join('\n');

/** What the rules know about one style on this slide. */
export interface StyleFact {
  layout: LayoutId;
  /** Smallest text size (pt) when drawn with the rules' mapping, or the common level. */
  textPt: number;
  /** Position in the rules' ranking (0 is best). */
  rank: number;
  why: string;
}

/** One suggestion that passed every check, ready to build. */
export interface ChooseSuggestion {
  layout: LayoutId;
  /** One plain line for the user. */
  reason: string;
  /** 0 to 1. */
  confidence: number;
  plan: InfoPlan;
  /** Paragraph ids the plan does not show. */
  left: string[];
  /** `ai`: the AI's choice and mapping; `rules`: ranked and mapped by the rules. */
  by: 'ai' | 'rules';
}

export interface ChooseResult {
  /** Who chose: the AI (its answer was used), or the rules (no AI, or its answer was refused). */
  by: 'ai' | 'rules';
  kind: ContentKind | null;
  /** The AI found no style that suits the slide: the suggestions are the best standard ones. */
  noneFit: boolean;
  noneReason: string;
  suggestions: ChooseSuggestion[];
  notes: string[];
  /** Why single AI suggestions were dropped (for logs and tests). */
  dropped: string[];
  ai: AiRunInfo;
}

export interface ChooseOptions {
  /** Most items per style (the style's maximum when omitted). */
  maxItems?: number;
  /** Most suggestions (default and limit 5). */
  maxSuggestions?: number;
  aiTimeoutMs?: number;
  /** Ask only models that do not keep the data (default true). */
  sensitive?: boolean;
  /** Draws the slide as a picture for the model; without it (or when it fails) text only. */
  render?: RenderSlide;
}

const bad = (detail: string): Rejection => ({ reason: 'notAllowed', detail });
const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);

const KIND_OF_GROUP: Record<LayoutGroup, ContentKind> = {
  process: 'process',
  compare: 'comparison',
  numbers: 'numbers',
  hierarchy: 'hierarchy',
  time: 'timeline',
  lists: 'list',
};

/** The styles that fit this slide at a readable size, best first, with their facts. */
export function styleFacts(
  deckBytes: Uint8Array,
  slide: number,
): { content: SlideContent; facts: StyleFact[] } {
  const deck = openDeck(deckBytes);
  const content = readSlideContent(deck, slide);
  const facts = rankLayoutsFitted(deck, content)
    .filter((f) => f.fits)
    .map(
      (f, rank): StyleFact => ({
        layout: f.layout,
        textPt: f.smallest ?? f.level ?? 0,
        rank,
        why: f.why,
      }),
    );
  return { content, facts };
}

/** The rules' suggestions: the best fitting styles with the rules' mapping. */
function rulesSuggestions(
  content: SlideContent,
  slide: number,
  facts: readonly StyleFact[],
  options: ChooseOptions,
  count: number,
): ChooseSuggestion[] {
  return facts.slice(0, count).map((f) => {
    const m = rulesMapping(content, f.layout, options.maxItems);
    return {
      layout: f.layout,
      reason: f.why,
      confidence: 0,
      plan: planOfMapping(slide, f.layout, m),
      left: m.left,
      by: 'rules',
    };
  });
}

/**
 * Checks the AI's suggestions one by one: a listed (fitting) style, shown once, a mapping that
 * `checkMapping` accepts, drawn at a readable size. Returns the ones that pass, in the AI's order,
 * and why the others were dropped.
 */
function vet(
  deckBytes: Uint8Array,
  slide: number,
  content: SlideContent,
  facts: readonly StyleFact[],
  a: ChooseAnswer,
  options: ChooseOptions,
): { valid: ChooseSuggestion[]; dropped: string[] } {
  const deck = openDeck(deckBytes);
  const frame = frameFor(deck, content, 'add');
  const style = styleFor(deck, content);
  const fitting = new Set(facts.map((f) => f.layout));
  const seen = new Set<LayoutId>();
  const valid: ChooseSuggestion[] = [];
  const dropped: string[] = [];
  const limit = Math.min(MAX_SUGGESTIONS, options.maxSuggestions ?? MAX_SUGGESTIONS);
  for (const s of a.suggestions) {
    const at = LAYOUTS[s.style]?.name ?? s.style;
    if (!fitting.has(s.style)) {
      dropped.push(`${at}: its text does not fit this slide at a readable size`);
      continue;
    }
    if (seen.has(s.style)) {
      dropped.push(`${at}: suggested twice`);
      continue;
    }
    const def = LAYOUTS[s.style];
    const cap = Math.min(def.max, options.maxItems ?? def.max);
    if (s.items.length > cap) {
      dropped.push(`${at}: ${s.items.length} items, at most ${cap}`);
      continue;
    }
    const answer: InfographicAnswer = {
      id: a.id,
      items: s.items,
      groupTitles: s.groupTitles,
      centre: s.centre,
    };
    const refused = checkMapping(content, s.style, answer);
    if (refused) {
      dropped.push(`${at}: ${refused.detail}`);
      continue;
    }
    const plan = planOfAnswer(slide, s.style, answer);
    const drawn = frame
      ? drawInfographic({
          layout: s.style,
          items: plan.items,
          groupTitles: plan.groupTitles,
          centre: plan.centre,
          frame,
          style,
        })
      : null;
    if (!drawn) {
      dropped.push(`${at}: the AI's text does not fit this style`);
      continue;
    }
    const sizes = drawn.shapes.flatMap((sh) =>
      (sh.text?.paragraphs ?? []).filter((p) => p.text.trim().length > 3).map((p) => p.size),
    );
    const smallest = sizes.length ? Math.min(...sizes) : drawn.level;
    if (smallest < MIN_READABLE_PT) {
      dropped.push(`${at}: its text would be only ${smallest} pt`);
      continue;
    }
    seen.add(s.style);
    const shown = new Set(plan.items.flatMap((i) => i.source));
    valid.push({
      layout: s.style,
      reason: clip(s.reason.trim(), 120),
      confidence: Math.max(0, Math.min(1, s.confidence)),
      plan,
      left: content.paragraphs
        .filter(
          (p) =>
            !shown.has(p.id) && p.text !== plan.groupTitles[0] && p.text !== plan.groupTitles[1],
        )
        .map((p) => p.id),
      by: 'ai',
    });
    if (valid.length >= limit) break;
  }
  return { valid, dropped };
}

/** Output tokens one suggestion needs for this slide, and how many fit the budget. */
function budget(content: SlideContent, wanted: number): { perSuggestion: number; count: number } {
  const chars = content.paragraphs.reduce((n, p) => n + p.text.length, 0);
  const perSuggestion = 160 + Math.ceil(chars / 3);
  const room = CHOOSE_MAX_OUTPUT_TOKENS - 300;
  return { perSuggestion, count: Math.max(0, Math.min(wanted, Math.floor(room / perSuggestion))) };
}

/**
 * Chooses the infographic styles for slide `slide`. The AI (task `infographicChoose`, a picture
 * of the slide when `render` gives one, plus the text and the rules' fit facts) names the kind of
 * content, up to five suited styles with a plain reason and the text placed into each; every
 * suggestion is checked and drawn, so the user only sees styles that work. Without a provider,
 * when the AI cannot be reached, or when no suggestion survives the checks, the rules' ranking
 * and mapping are returned instead (`by: 'rules'`). The deck is only read.
 */
export async function chooseInfographics(
  deckBytes: Uint8Array,
  slide: number,
  provider: AiProvider | null,
  options: ChooseOptions = {},
): Promise<ChooseResult> {
  const { content, facts } = styleFacts(deckBytes, slide);
  const info = newRunInfo();
  const dropped: string[] = [];
  const wanted = Math.min(MAX_SUGGESTIONS, options.maxSuggestions ?? MAX_SUGGESTIONS);
  const rules = (note: string | null, noneFit = false, noneReason = ''): ChooseResult => {
    const best = facts[0] ? LAYOUTS[facts[0].layout].group : null;
    return {
      by: 'rules',
      kind: best ? KIND_OF_GROUP[best] : null,
      noneFit,
      noneReason,
      suggestions: rulesSuggestions(content, slide, facts, options, 3),
      notes: note ? [note] : [],
      dropped,
      ai: info,
    };
  };
  if (!provider || content.paragraphs.length === 0 || facts.length === 0) return rules(null);
  const { perSuggestion, count } = budget(content, wanted);
  if (count < 1)
    return rules('This slide has too much text for the AI to choose from, so our rules chose.');

  let image = null;
  if (options.render) {
    try {
      const r = await options.render(deckBytes, slide);
      if (r && (r.dataBase64.length * 3) / 4 <= MAX_PICTURE_BYTES) image = r;
    } catch {
      info.notes.push('The slide could not be drawn for the AI, so it saw the text only.');
    }
  }
  const payload = {
    id: `slide${slide}`,
    title: content.title,
    paragraphs: content.paragraphs.map((p) => ({ id: p.id, level: p.level, text: p.text })),
    facts: {
      topLevelPoints: content.paragraphs.filter((p) => p.level === 0).length,
      twoColumns: !!content.groups,
      otherShapesKept: content.keepShapes.length,
    },
    maxSuggestions: count,
    styles: facts.map((f) => {
      const def = LAYOUTS[f.layout];
      const cap = Math.min(def.max, options.maxItems ?? def.max);
      return {
        id: f.layout,
        name: def.name,
        for: def.blurb,
        min: def.uses.groups ? 2 : def.min,
        max: cap,
        shows: {
          value: def.uses.value ?? 'none',
          groups: def.uses.groups ?? false,
          centre: def.uses.centre ?? false,
        },
        textPt: Math.round(f.textPt),
      };
    }),
  };
  const ask = (picture: typeof image) =>
    askItems<ChooseAnswer>(
      provider,
      [
        {
          id: payload.id,
          slide,
          payload,
          ...(picture ? { image: picture } : {}),
        },
      ],
      {
        task: 'infographicChoose',
        tier: 'fast',
        system: CHOOSE_SYSTEM,
        itemSchema: CHOOSE_ANSWER_SCHEMA,
        maxItems: 1,
        maxChars: 40_000,
        maxImages: 1,
        maxImageBytes: MAX_PICTURE_BYTES,
        outputTokens: () => 300 + count * perSuggestion,
        check: (_i, a) => {
          const v = vet(deckBytes, slide, content, facts, a, options);
          if (v.valid.length || a.noneFit) return null;
          return bad(
            a.suggestions.length
              ? `None of the suggestions was usable (${v.dropped.slice(0, 3).join('; ')})`
              : 'Suggest at least one style, or set noneFit to true',
          );
        },
        timeoutMs: checkTimeout(options.aiTimeoutMs),
        ...(options.sensitive === false ? { sensitive: false } : {}),
      },
      info,
    );
  try {
    let res;
    try {
      res = await ask(image);
    } catch (e) {
      if (!(e instanceof ProviderFailed) || !image) throw e;
      // the picture may be what failed (a model that cannot see): once more with the text only
      info.failed = false;
      info.notes.push('The AI could not use the slide picture, so it saw the text only.');
      res = await ask(null);
    }
    const a = res.answers.get(payload.id);
    if (!a) {
      const why = res.rejected.get(payload.id)?.detail ?? 'no answer';
      return rules(`The AI's choice was not used (${why}), so our rules chose.`);
    }
    const v = vet(deckBytes, slide, content, facts, a, options);
    dropped.push(...v.dropped);
    for (const d of v.dropped) info.notes.push(`Dropped an AI suggestion: ${d}`);
    if (!v.valid.length) {
      const r = rules(
        a.noneFit ? null : 'The AI suggested nothing usable, so our rules chose.',
        a.noneFit,
        a.noneFit ? a.noneReason : '',
      );
      return { ...r, by: a.noneFit ? 'ai' : 'rules', kind: a.kind };
    }
    return {
      by: 'ai',
      kind: a.kind,
      noneFit: a.noneFit,
      noneReason: a.noneFit ? a.noneReason : '',
      suggestions: v.valid,
      notes: [],
      dropped,
      ai: info,
    };
  } catch (e) {
    if (!(e instanceof ProviderFailed)) throw e;
    info.failed = true;
    return rules('The AI could not be reached, so our rules chose.');
  }
}
