import type { ShowcasePair } from './showcase';

/** One autoplay round of the home hero (ms): the bad slide, the sweep, the fixed slide. */
export const TIMING = { before: 2500, sweep: 1200, after: 3000 } as const;

export type Phase = 'before' | 'sweep' | 'after';

export const clamp = (v: number): number => Math.min(100, Math.max(0, v));
/** Keyboard steps of the divider (percent of the width). */
const STEP = 5;
const PAGE = 20;

/** The next divider position for a key, or null when the key is not ours. */
export function keyStep(key: string, pos: number): number | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clamp(pos - STEP);
    case 'ArrowRight':
    case 'ArrowUp':
      return clamp(pos + STEP);
    case 'PageDown':
      return clamp(pos - PAGE);
    case 'PageUp':
      return clamp(pos + PAGE);
    case 'Home':
      return 0;
    case 'End':
      return 100;
    default:
      return null;
  }
}

/** The phase after `phase`, and whether it moves on to the next scenario. */
export function nextPhase(phase: Phase): { phase: Phase; advance: boolean } {
  if (phase === 'before') return { phase: 'sweep', advance: false };
  if (phase === 'sweep') return { phase: 'after', advance: false };
  return { phase: 'before', advance: true };
}

/** Caption of a scenario: its own caption when the manifest has one, else the chip label. */
export const captionOf = (s: ShowcasePair & { caption?: string | undefined }): string =>
  s.caption || s.label;
