import { PRO_STEP_LABELS } from '@slidecraft/tools';
import type { AiDecisionRecord, AiReport, ProStep } from '@slidecraft/tools';
import { aiCounts } from './engine';
import type { AiCheckOutcome } from './engine';

export const AI_FALLBACK_NOTE = 'AI check was not available, rules only.';

/** Why the AI check was not available, in plain words (after the fallback note). */
export function fallbackDetail(
  code: AiCheckOutcome['code'],
  limit?: AiCheckOutcome['limit'],
): string {
  switch (code) {
    case 'AI_NOT_SWITCHED_ON':
      return 'Our AI is not switched on yet. Everything below comes from our rules.';
    case 'AI_BUSY':
      return 'Our AI is busy right now. Everything below comes from our rules; try again in a minute for the AI check.';
    case 'AI_NETWORK':
      return 'We could not reach our AI. Everything below comes from our rules.';
    case 'PASS_REQUIRED':
    case 'PLAN_TOO_LOW':
      return 'The AI check comes with Premium and Max. Everything below comes from our rules.';
    case 'PASS_EXPIRED':
      return 'Your pass has ended, so the AI check was skipped. Everything below comes from our rules.';
    case 'LIMIT_REACHED':
      if (limit === 'failures')
        return 'Too many failed AI runs today, try again tomorrow. Everything below comes from our rules.';
      if (limit === 'monthly')
        return 'You have reached the 30 day AI limit of your pass. Everything below comes from our rules.';
      return 'Your AI usage is used up for now (it renews every 6 hours). Everything below comes from our rules.';
    default:
      return 'Everything below comes from our rules.';
  }
}

const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/** One-line summary of what the AI check did. */
export function aiCheckLine(ai: AiReport | undefined): string {
  const { looked, kept } = aiCounts(ai);
  if (looked === 0) return 'AI check: nothing was unclear, so our rules decided everything.';
  return `AI looked at ${items(looked)}, kept ${kept}.`;
}

const OUTCOME: Record<AiDecisionRecord['outcome'], string> = {
  fixed: 'Fixed',
  kept: 'Kept',
  unsure: 'Left for review',
};

/** One decision as a line: where, what, outcome and the AI's reason. */
export function decisionLine(d: AiDecisionRecord): string {
  const where = d.slide > 0 ? `Slide ${d.slide}` : 'Whole deck';
  const text = d.text ? ` · “${d.text}”` : '';
  return `${where}${text} - ${OUTCOME[d.outcome]}: ${d.reason}`;
}

/** The AI decisions to list (the ones it actually made). */
export const madeDecisions = (ai: AiReport | undefined): AiDecisionRecord[] =>
  (ai?.decisions ?? []).filter((d) => d.source === 'ai');

/** Make it professional: a step the AI review undid, as a line. */
export const revertedLine = (r: { step: ProStep; reason: string }): string =>
  `${PRO_STEP_LABELS[r.step]}: undone - ${r.reason}`;

/** The AI's view of one Spelling item or Brand deviation, appended to its detail. */
export function aiItemNote(ai: { decision: 'apply' | 'keep'; reason: string } | undefined): string {
  if (!ai) return '';
  return ai.decision === 'keep' ? ` Kept: ${ai.reason}` : ` (AI: ${ai.reason})`;
}
