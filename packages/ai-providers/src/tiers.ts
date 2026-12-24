import type { AiRequest, AiTask, AiTier } from '@slidecraft/tools/ai';

/** Default model tier per task (design 2026-12-08): rewrites, notes and alt text are `fast`. */
export const TASK_TIERS: Record<AiTask, AiTier> = {
  classifyFontRoles: 'fast',
  reviewFontFix: 'strong',
  tightenText: 'fast',
  changeTone: 'fast',
  betterTitles: 'fast',
  altText: 'fast',
  speakerNotes: 'fast',
  translate: 'strong',
  dataToChart: 'strong',
  infographic: 'fast',
  infographicChoose: 'fast',
  reviewFix: 'strong',
  judgeItems: 'strong',
  slidey: 'fast',
  scanJudge: 'fast',
  slideEdit: 'strong',
};

/** Tasks that look at pictures: only providers that can see images take them. */
export const IMAGE_TASKS: readonly AiTask[] = ['altText', 'slideEdit'];

/** True when the request sends pictures or is a picture task (never sent to text-only models). */
export function needsImages(req: Pick<AiRequest, 'task' | 'images'>): boolean {
  return (req.images?.length ?? 0) > 0 || IMAGE_TASKS.includes(req.task);
}

/** The tier a request runs on: its own, else the task's default, else `strong`. */
export function tierOf(req: Pick<AiRequest, 'task' | 'tier'>): AiTier {
  return req.tier ?? TASK_TIERS[req.task] ?? 'strong';
}
