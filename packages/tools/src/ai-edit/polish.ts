import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { AiProvider } from '../ai/provider.js';
import { EDGE_MARGIN } from '../fit/report.js';
import { slideFit } from './describe.js';
import { proposeEdits } from './propose.js';
import type { AiEditRunInfo, RenderSlide } from './propose.js';

export interface PolishInput {
  /** The deck a rules-only fixer just produced. */
  bytes: Uint8Array;
  provider: AiProvider;
  render: RenderSlide;
  /** What to look at, in one sentence (the tool's own goal). */
  goal: string;
  /** 1-based slides to look at when they still show a problem; all slides when omitted. */
  slides?: number[];
  /** Most slides sent to the model (default 6): the rest are left as the rules made them. */
  maxSlides?: number;
  callTimeoutMs?: number;
}

export interface PolishResult {
  /** The polished deck; the input bytes when nothing was changed or anything went wrong. */
  bytes: Uint8Array;
  /** Edits the engine applied and verified. */
  applied: number;
  /** Plain sentences for the report. */
  sentences: string[];
  /** Why nothing came of it (failure, nothing to do), for the report notes. */
  note: string | null;
  ai: AiEditRunInfo | null;
}

/** Slides whose text still does not fit, overlaps other text or crowds a slide edge. */
export function slidesNeedingALook(bytes: Uint8Array, among?: readonly number[]): number[] {
  const deck = loadDeck(openPackage(bytes.slice()));
  const out: number[] = [];
  for (const slide of among ?? deck.slides.map((s) => s.index)) {
    if (slide < 1 || slide > deck.slides.length) continue;
    const snap = slideFit(deck, slide);
    const dim = snap.slide;
    const bad = [...snap.shapes.values()].some(
      (s) =>
        !s.fits ||
        (dim &&
          s.ink &&
          (s.ink.x < EDGE_MARGIN * dim.w ||
            s.ink.y < EDGE_MARGIN * dim.h ||
            dim.w - s.ink.x - s.ink.w < EDGE_MARGIN * dim.w ||
            dim.h - s.ink.y - s.ink.h < EDGE_MARGIN * dim.h)),
    );
    if (bad || snap.overlaps.size > 0) out.push(slide);
  }
  return out;
}

/**
 * The last look: the AI sees a picture of the slides that still show a problem after the rules
 * and may fix them with the safe edit list (`proposeEdits`: every edit checked and verified
 * against `bytes`). Never required: any failure, a refused check or a deck that does not verify
 * gives the input back with a note.
 */
export async function polishSlides(input: PolishInput): Promise<PolishResult> {
  const unchanged = (note: string | null, ai: AiEditRunInfo | null = null): PolishResult => ({
    bytes: input.bytes,
    applied: 0,
    sentences: [],
    note,
    ai,
  });
  try {
    const slides = slidesNeedingALook(input.bytes, input.slides).slice(0, input.maxSlides ?? 6);
    if (!slides.length) return unchanged(null);
    const r = await proposeEdits({
      deck: input.bytes,
      provider: input.provider,
      render: input.render,
      goal: input.goal,
      slides,
      rounds: 1,
      sensitive: false,
      ...(input.callTimeoutMs ? { callTimeoutMs: input.callTimeoutMs } : {}),
    });
    if (!r.verify.ok) return unchanged('The AI look was skipped (its edits did not verify)', r.ai);
    if (r.summary.fixed.count === 0) return unchanged(null, r.ai);
    return {
      bytes: r.bytes,
      applied: r.summary.fixed.count,
      sentences: r.summary.fixed.sentences,
      note: null,
      ai: r.ai,
    };
  } catch {
    return unchanged('The AI look was skipped (it could not be reached)');
  }
}
