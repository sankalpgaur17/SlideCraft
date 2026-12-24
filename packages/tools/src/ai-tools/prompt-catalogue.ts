import { CLASSIFY_OUTPUT_SCHEMA, CLASSIFY_SYSTEM } from '../ai/classify.js';
import { JUDGE_BATCH_ITEMS, JUDGE_ITEM_SCHEMA, JUDGE_SYSTEM } from '../ai/judge.js';
import type { AiTask, AiTier, JsonSchema } from '../ai/provider.js';
import { REVIEW_OUTPUT_SCHEMA, REVIEW_SYSTEM } from '../ai/review.js';
import { SLIDEY_OUTPUT_SCHEMA, slideySystemPrompt } from '../slidey/slidey.js';
import { SCAN_JUDGE_SYSTEM } from '../scan/judge-scan.js';
import { PRO_REVIEW_SCHEMA, PRO_REVIEW_SYSTEM } from '../fixers/make-professional.js';
import { CHART_ANSWER_SCHEMA, CHART_BATCH_ITEMS, DATA_TO_CHART_SYSTEM } from './data-to-chart.js';
import {
  REWRITE_BATCH_ITEMS,
  TEXT_ITEM_SCHEMA,
  TIGHTEN_SYSTEM,
  TONE_SYSTEM,
  type TightenStrength,
  type Tone,
} from './rewrite.js';
import { itemsOutputSchema } from './run.js';
import {
  NOTES_BATCH_ITEMS,
  NOTES_ITEM_SCHEMA,
  NOTES_SYSTEM,
  type NotesLength,
} from './speaker-notes.js';
import { TRANSLATE_BATCH_ITEMS, TRANSLATE_ITEM_SCHEMA, TRANSLATE_SYSTEM } from './translate.js';
import { AI_LANGUAGES } from './validate.js';
import { INFOGRAPHIC_ANSWER_SCHEMA, INFOGRAPHIC_SYSTEM } from '../infographics/ai.js';
import { CHOOSE_ANSWER_SCHEMA, CHOOSE_SYSTEM } from '../infographics/choose.js';
import { SLIDE_EDIT_SCHEMA, SLIDE_EDIT_SYSTEM } from './slide-edit.js';

/** One prompt the tools can send: the task, its fixed system prompt and its output schema. */
export interface PromptEntry {
  task: AiTask;
  system: string;
  outputSchema: JsonSchema;
  /** The model tier the tool asks for (absent: the provider's default for the task). */
  tier?: AiTier;
  /** Whether the tool may attach pictures (slide pictures for `slideEdit`). */
  images: boolean;
}

/** Tier and pictures per task, exactly as the tools send them (checked by a test). */
export const TASK_SHAPE: Record<AiTask, { tier?: AiTier; images: boolean }> = {
  tightenText: { tier: 'fast', images: false },
  changeTone: { tier: 'fast', images: false },
  betterTitles: { tier: 'fast', images: false },
  altText: { tier: 'fast', images: true },
  speakerNotes: { tier: 'fast', images: false },
  translate: { tier: 'strong', images: false },
  dataToChart: { tier: 'strong', images: false },
  infographic: { tier: 'fast', images: false },
  infographicChoose: { tier: 'fast', images: true },
  judgeItems: { tier: 'strong', images: false },
  reviewFix: { tier: 'strong', images: false },
  classifyFontRoles: { images: false },
  reviewFontFix: { images: false },
  slidey: { tier: 'fast', images: false },
  scanJudge: { tier: 'fast', images: false },
  slideEdit: { tier: 'strong', images: true },
};

const STRENGTHS: readonly TightenStrength[] = ['light', 'medium', 'strong'];
const TONES: readonly Tone[] = ['formal', 'friendly', 'persuasive', 'neutral'];
const LENGTHS: readonly NotesLength[] = ['short', 'medium', 'detailed'];

/**
 * Every (task, system prompt, output schema) the website's tools can send, for every option
 * value. Better titles and Alt text are off the site (2026-12-14), so their prompts are left out
 * and the gateway refuses them in `pass` mode; their code stays in this package. The AI
 * gateway accepts only these in `pass` mode (`apps/ai-gateway/scripts/gen-prompt-allowlist.mjs`
 * hashes them), so it cannot be used as a general model proxy. The deck content travels in
 * `input` and is never part of the list. Add an entry here with every new prompt or option.
 */
export function promptCatalogue(): PromptEntry[] {
  const out: PromptEntry[] = [];
  const add = (task: AiTask, system: string, outputSchema: JsonSchema) =>
    out.push({ task, system, outputSchema, ...TASK_SHAPE[task] });
  const textItems = itemsOutputSchema(TEXT_ITEM_SCHEMA, REWRITE_BATCH_ITEMS);
  for (const s of STRENGTHS)
    for (const keep of [false, true]) add('tightenText', TIGHTEN_SYSTEM(s, keep), textItems);
  for (const t of TONES) add('changeTone', TONE_SYSTEM(t), textItems);
  for (const len of LENGTHS)
    for (const lang of AI_LANGUAGES)
      add(
        'speakerNotes',
        NOTES_SYSTEM(len, lang),
        itemsOutputSchema(NOTES_ITEM_SCHEMA, NOTES_BATCH_ITEMS),
      );
  const translateItems = itemsOutputSchema(TRANSLATE_ITEM_SCHEMA, TRANSLATE_BATCH_ITEMS);
  for (const to of AI_LANGUAGES)
    for (const from of [undefined, ...AI_LANGUAGES])
      add('translate', TRANSLATE_SYSTEM(to, from), translateItems);
  add(
    'dataToChart',
    DATA_TO_CHART_SYSTEM,
    itemsOutputSchema(CHART_ANSWER_SCHEMA, CHART_BATCH_ITEMS),
  );
  add('infographic', INFOGRAPHIC_SYSTEM, itemsOutputSchema(INFOGRAPHIC_ANSWER_SCHEMA, 1));
  add('infographicChoose', CHOOSE_SYSTEM, itemsOutputSchema(CHOOSE_ANSWER_SCHEMA, 1));
  add('classifyFontRoles', CLASSIFY_SYSTEM, CLASSIFY_OUTPUT_SCHEMA);
  add('reviewFontFix', REVIEW_SYSTEM, REVIEW_OUTPUT_SCHEMA);
  add('judgeItems', JUDGE_SYSTEM, itemsOutputSchema(JUDGE_ITEM_SCHEMA, JUDGE_BATCH_ITEMS));
  add('reviewFix', PRO_REVIEW_SYSTEM, PRO_REVIEW_SCHEMA);
  add('slidey', slideySystemPrompt, SLIDEY_OUTPUT_SCHEMA);
  add('scanJudge', SCAN_JUDGE_SYSTEM, itemsOutputSchema(JUDGE_ITEM_SCHEMA, JUDGE_BATCH_ITEMS));
  add('slideEdit', SLIDE_EDIT_SYSTEM, SLIDE_EDIT_SCHEMA);
  // the same prompt reached by two option values (keepLength ignores the strength) counts once
  const seen = new Set<string>();
  return out.filter((e) => {
    const key = `${e.task}\n${e.system}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
