import type { AiProvider, JsonSchema } from '../ai/provider.js';
import { checkTimeout, openDeck, SYSTEM_DATA_RULE } from '../ai-tools/common.js';
import { askItems, newRunInfo, ProviderFailed } from '../ai-tools/run.js';
import type { AiRunInfo } from '../ai-tools/run.js';
import { checkMarkup, checkTokens } from '../ai-tools/validate.js';
import type { Rejection } from '../ai-tools/validate.js';
import { readSlideContent, rulesMapping } from './content.js';
import type { Mapping, SlideContent } from './content.js';
import { LAYOUTS } from './types.js';
import type { InfoItem, InfoPlan, LayoutId } from './types.js';

/** One answer of the `infographic` task: the slide's paragraphs mapped into the style's slots. */
export interface InfographicAnswer {
  id: string;
  items: Array<{
    paragraphs: string[];
    label: string;
    detail: string;
    value: string;
    group: number;
  }>;
  groupTitles: string[];
  centre: string;
}

export const INFOGRAPHIC_ANSWER_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    items: {
      type: 'array',
      maxItems: 10,
      items: {
        type: 'object',
        properties: {
          paragraphs: { type: 'array', maxItems: 20, items: { type: 'string' } },
          label: { type: 'string', maxLength: 60 },
          detail: { type: 'string', maxLength: 1200 },
          value: { type: 'string', maxLength: 40 },
          group: { type: 'integer', minimum: 0, maximum: 1 },
        },
        required: ['paragraphs', 'label', 'detail', 'value', 'group'],
        additionalProperties: false,
      },
    },
    groupTitles: { type: 'array', maxItems: 2, items: { type: 'string', maxLength: 60 } },
    centre: { type: 'string', maxLength: 80 },
  },
  required: ['id', 'items', 'groupTitles', 'centre'],
  additionalProperties: false,
};

/** How an item's slots are filled from its paragraphs (shared with the style chooser). */
export const SLOT_RULES: readonly string[] = [
  "detail: the item's text copied exactly from its paragraphs (whole paragraphs or the part after a heading, lines joined with \\n). Never reword, shorten, translate or add to it.",
  'label: a short heading of at most 5 words, taken from the paragraph (the words before a colon) or written by you from its words; empty when the detail is already short. No numbers in a label unless the paragraph has them.',
  "value: only when the style shows a value, the number (with its unit, currency or percent sign) or the date copied exactly from the item's paragraphs; else empty. Never round or change a number.",
  "group: 0 or 1, the column of a comparison (0 left, 1 right); 0 for every other style. groupTitles: the two column headings copied from the slide (empty strings when it has none). centre: the hub style's centre text (the slide title or a few of its words), else empty.",
];

export const INFOGRAPHIC_SYSTEM = [
  "You map a presentation slide's text into the slots of an infographic style. You never write new content.",
  SYSTEM_DATA_RULE,
  'The item has the slide title, its paragraphs (id, level, text) in reading order, and the style: name, min and max items, and what each item shows (value: a number or a date; groups: two columns; centre: one centre text).',
  "Make between min and max items, in the slide's order. Each item lists the ids of the paragraphs it comes from (a point and the deeper points under it); use each paragraph at most once and use as many as fit.",
  ...SLOT_RULES,
  'Answer with {"items": [...]}, one entry with the item id.',
].join('\n');

const words = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;
const norm = (s: string): string => s.replace(/[\s\u00A0\u202F]+/g, ' ').trim();
const bad = (detail: string): Rejection => ({ reason: 'notAllowed', detail });

/**
 * Checks an AI mapping against the slide: the item count fits the style, paragraph ids exist and
 * are used once, details and values are copied from their paragraphs, labels are short and
 * plain, numbers, dates, amounts and web addresses of the paragraphs are all shown and none are
 * added. Null accepts it.
 */
export function checkMapping(
  content: SlideContent,
  layout: LayoutId,
  a: InfographicAnswer,
): Rejection | null {
  const def = LAYOUTS[layout];
  const byId = new Map(content.paragraphs.map((p) => [p.id, p]));
  const all = [content.title, ...content.paragraphs.map((p) => p.text)].join('\n');
  const n = a.items.length;
  const min = def.uses.groups ? 2 : def.min;
  if (n < min || n > def.max) return bad(`Make ${min} to ${def.max} items (you made ${n})`);
  if (
    def.uses.groups &&
    !(a.items.some((i) => i.group === 0) && a.items.some((i) => i.group === 1))
  )
    return bad('A comparison needs items in both groups (0 and 1)');
  const used = new Set<string>();
  for (const [k, it] of a.items.entries()) {
    const at = `Item ${k + 1}`;
    if (!it.paragraphs.length) return bad(`${at} lists no paragraph ids`);
    for (const id of it.paragraphs) {
      if (!byId.has(id)) return bad(`${at}: paragraph "${id}" does not exist`);
      if (used.has(id)) return bad(`${at}: paragraph "${id}" is used twice`);
      used.add(id);
    }
    const srcTexts = it.paragraphs.map((id) => norm(byId.get(id)!.text));
    const src = srcTexts.join('\n');
    if (!norm(it.label) && !norm(it.detail) && !norm(it.value)) return bad(`${at} has no text`);
    for (const line of it.detail.split('\n').map(norm).filter(Boolean))
      if (!srcTexts.some((t) => t.includes(line)))
        return bad(
          `${at}: detail must be copied exactly from its paragraphs ("${line.slice(0, 40)}" is not)`,
        );
    if (it.value && (!def.uses.value || !src.includes(norm(it.value))))
      return bad(
        def.uses.value
          ? `${at}: value "${it.value}" must be copied exactly from its paragraphs`
          : `${at}: this style shows no value; leave value empty`,
      );
    if (words(it.label) > 5 || it.label.length > 40)
      return bad(`${at}: label "${it.label}" is longer than 5 words`);
    const markup = checkMarkup(src, it.label) ?? checkMarkup(src, it.detail);
    if (markup) return markup;
    const shown = [it.value, it.label, it.detail].filter(Boolean).join('\n');
    const tok = checkTokens(src, shown, all);
    if (tok) return { reason: tok.reason, detail: `${at}: ${tok.detail}` };
    if (!def.uses.groups && it.group !== 0) return bad(`${at}: group must be 0 for this style`);
  }
  for (const t of [...a.groupTitles, a.centre].filter(Boolean)) {
    const tok = checkTokens('', t, all);
    if (tok) return tok;
    if (words(t) > 8) return bad(`"${t.slice(0, 40)}" is longer than 8 words`);
  }
  return null;
}

/** The plan of an accepted answer. */
export function planOfAnswer(slide: number, layout: LayoutId, a: InfographicAnswer): InfoPlan {
  const def = LAYOUTS[layout];
  const items: InfoItem[] = a.items.map((it) => ({
    label: norm(it.label),
    detail: it.detail.split('\n').map(norm).filter(Boolean).join('\n'),
    value: def.uses.value ? norm(it.value) : '',
    group: def.uses.groups && it.group === 1 ? 1 : 0,
    source: [...it.paragraphs],
  }));
  if (def.uses.groups) items.sort((x, y) => x.group - y.group);
  return {
    slide,
    layout,
    items,
    groupTitles: def.uses.groups
      ? [norm(a.groupTitles[0] ?? ''), norm(a.groupTitles[1] ?? '')]
      : ['', ''],
    centre: def.uses.centre ? norm(a.centre) : '',
  };
}

export const planOfMapping = (slide: number, layout: LayoutId, m: Mapping): InfoPlan => ({
  slide,
  layout,
  items: m.items,
  groupTitles: m.groupTitles,
  centre: m.centre,
});

export interface ProposeOptions {
  /** Most items to show (the style's maximum when omitted). */
  maxItems?: number;
  aiTimeoutMs?: number;
  /** Ask only models that do not keep the data (default true). */
  sensitive?: boolean;
}

export interface Proposal {
  plan: InfoPlan;
  /** `ai`: the AI's mapping, checked; `rules`: the rules' mapping (no AI, or its answer refused). */
  by: 'ai' | 'rules';
  /** Paragraph ids the plan does not show. */
  left: string[];
  notes: string[];
  ai: AiRunInfo;
}

/**
 * Proposes how slide `slide`'s text fills style `layout`: the AI maps the paragraphs into the
 * slots (task `infographic`, text only) and every answer is checked (`checkMapping`); when the AI
 * cannot be reached or its answer is refused twice, the rules' mapping is proposed instead.
 */
export async function proposeInfographic(
  deckBytes: Uint8Array,
  slide: number,
  layout: LayoutId,
  provider: AiProvider | null,
  options: ProposeOptions = {},
): Promise<Proposal> {
  const deck = openDeck(deckBytes);
  const content = readSlideContent(deck, slide);
  const rules = rulesMapping(content, layout, options.maxItems);
  const info = newRunInfo();
  const fallback = (note: string | null): Proposal => ({
    plan: planOfMapping(slide, layout, rules),
    by: 'rules',
    left: rules.left,
    notes: note ? [note] : [],
    ai: info,
  });
  if (!provider || content.paragraphs.length === 0) return fallback(null);
  const def = LAYOUTS[layout];
  const max = Math.min(def.max, options.maxItems ?? def.max);
  const item = {
    id: `slide${slide}`,
    slide,
    payload: {
      id: `slide${slide}`,
      title: content.title,
      paragraphs: content.paragraphs.map((p) => ({ id: p.id, level: p.level, text: p.text })),
      style: {
        name: def.name,
        min: def.uses.groups ? 2 : def.min,
        max,
        value: def.uses.value ?? 'none',
        groups: def.uses.groups ?? false,
        centre: def.uses.centre ?? false,
      },
    },
  };
  try {
    const res = await askItems<InfographicAnswer>(
      provider,
      [item],
      {
        task: 'infographic',
        tier: 'fast',
        system: INFOGRAPHIC_SYSTEM,
        itemSchema: INFOGRAPHIC_ANSWER_SCHEMA,
        maxItems: 1,
        maxChars: 12000,
        outputTokens: () => 300 + content.paragraphs.reduce((s, p) => s + p.text.length, 0) / 2,
        check: (_i, a) =>
          a.items.length > max
            ? bad(`Make at most ${max} items`)
            : checkMapping(content, layout, a),
        timeoutMs: checkTimeout(options.aiTimeoutMs),
        ...(options.sensitive === false ? { sensitive: false } : {}),
      },
      info,
    );
    const a = res.answers.get(item.id);
    if (!a) {
      const why = res.rejected.get(item.id)?.detail ?? 'no answer';
      return fallback(`The AI's mapping was not used (${why}), so the text was mapped by rules.`);
    }
    const plan = planOfAnswer(slide, layout, a);
    const shown = new Set(plan.items.flatMap((i) => i.source));
    const left = content.paragraphs
      .filter(
        (p) => !shown.has(p.id) && p.text !== plan.groupTitles[0] && p.text !== plan.groupTitles[1],
      )
      .map((p) => p.id);
    return { plan, by: 'ai', left, notes: [], ai: info };
  } catch (e) {
    if (!(e instanceof ProviderFailed)) throw e;
    info.failed = true;
    return fallback('The AI could not be reached, so the text was mapped by rules.');
  }
}
