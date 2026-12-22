import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck, Shape } from '@slidecraft/pptx-core';
import type { AiProvider } from '../ai/provider.js';
import { proposeEdits } from '../ai-edit/propose.js';
import type { AiEditRunInfo, RenderSlide } from '../ai-edit/propose.js';
import { GROUP_NAME } from './build.js';

/** What the model is asked to do with the picture of a finished infographic. */
export const INFOGRAPHIC_POLISH_GOAL =
  'This slide holds an infographic drawn by our tool (the group named "Infographic"). Look at the picture and fix only what is visibly wrong: text cut off or touching another shape, text that is too small to read, shapes off the slide, or uneven spacing. Keep every word and every shape. If it already looks clean and professional, answer done with no operations.';

export interface PolishResult {
  /** The deck to use: the polished one, or the input when nothing (safe) was changed. */
  bytes: Uint8Array;
  changed: boolean;
  /** What was changed, one plain sentence each. */
  sentences: string[];
  /** Why nothing was changed, when the AI could not help. */
  note: string | null;
  ai: AiEditRunInfo | null;
}

export interface PolishOptions {
  render?: RenderSlide;
  sensitive?: boolean;
  callTimeoutMs?: number;
  /** Time for the whole polish (ms, default 90 000). */
  deadlineMs?: number;
}

const flat = (shapes: readonly Shape[]): Shape[] =>
  shapes.flatMap((s) => (s.kind === 'group' ? [s, ...flat(s.children)] : [s]));

/** Every text of a slide, sorted: polishing must not change a single word. */
function textsOf(deck: Deck, slide: number): string[] {
  return flat(deck.slides[slide - 1]!.shapes)
    .flatMap((s) => s.paragraphs.map((p) => p.runs.map((r) => r.text).join('')))
    .filter((t) => t.trim())
    .sort();
}

/**
 * The last look at a built infographic: the AI sees the slide's picture and the brief and may
 * propose a few safe edits (nudge, resize, text size, spacing) through the checked edit engine,
 * at most two rounds. The result is used only when it is verified, every word is still there and
 * the infographic group is intact; otherwise (or when the AI cannot be reached) the input is
 * returned unchanged. Never throws for an AI problem.
 */
export async function polishInfographic(
  bytes: Uint8Array,
  slide: number,
  provider: AiProvider,
  options: PolishOptions = {},
): Promise<PolishResult> {
  const unchanged = (note: string | null, ai: AiEditRunInfo | null = null): PolishResult => ({
    bytes,
    changed: false,
    sentences: [],
    note,
    ai,
  });
  try {
    const out = await proposeEdits({
      deck: bytes,
      provider,
      slides: [slide],
      rounds: 2,
      goal: INFOGRAPHIC_POLISH_GOAL,
      deadlineMs: options.deadlineMs ?? 90_000,
      ...(options.render ? { render: options.render } : {}),
      ...(options.sensitive === false ? { sensitive: false } : {}),
      ...(options.callTimeoutMs ? { callTimeoutMs: options.callTimeoutMs } : {}),
    });
    const sentences = out.summary.fixed.sentences;
    if (!out.verify.ok || !sentences.length)
      return unchanged(
        out.summary.leftAlone[0]?.reason ?? (out.verify.ok ? null : 'The check refused the edits'),
        out.ai,
      );
    const before = loadDeck(openPackage(bytes));
    const after = loadDeck(openPackage(out.bytes));
    const same = JSON.stringify(textsOf(before, slide)) === JSON.stringify(textsOf(after, slide));
    const group = after.slides[slide - 1]!.shapes.some(
      (s) => s.name === GROUP_NAME && s.kind === 'group',
    );
    if (!same || !group)
      return unchanged('The AI polish was not used: it would have changed text.', out.ai);
    return { bytes: out.bytes, changed: true, sentences, note: null, ai: out.ai };
  } catch {
    return unchanged('The AI polish was skipped.');
  }
}
