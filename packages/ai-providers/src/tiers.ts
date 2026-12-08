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
  reviewFix: 'strong',
  judgeItems: 'strong',
};

/** The tier a request runs on: its own, else the task's default, else `strong`. */
export function tierOf(req: Pick<AiRequest, 'task' | 'tier'>): AiTier {
  return req.tier ?? TASK_TIERS[req.task] ?? 'strong';
}
