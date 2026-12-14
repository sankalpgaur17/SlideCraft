import {
  askSlidey,
  recommendTools,
  SLIDEY_MAX_INPUT_CHARS,
  SLIDEY_MAX_TURNS,
  SLIDEY_TOOLS,
} from '@slidecraft/tools';
import type { AiProvider, SlideyAnswer, SlideyToolPick, SlideyTurn } from '@slidecraft/tools';
import { gatewayConfig } from '@/features/ai-tools/config';
import { GatewayProvider } from '@/features/ai-tools/gateway';

export type { SlideyAnswer, SlideyToolPick, SlideyTurn };

/**
 * The browser side of Slidey, the site's helper. It asks the AI gateway (`POST /v1/complete`,
 * task `slidey`) through the shared brain in `@slidecraft/tools` WITHOUT a pass or dev token,
 * and falls back to the offline recommender on any error, a busy gateway or no gateway at all.
 * Slidey only ever sees what the visitor types in its panel; nothing is stored.
 */

/** What Slidey says when the AI cannot answer and the rules pick the tools. */
export const RESTING = 'Slidey is resting, here are my best matches.';

/** Turns sent with each question (and kept in the panel). */
export const MAX_TURNS = SLIDEY_MAX_TURNS;

/** Longest message a visitor can send. */
export const MAX_INPUT = SLIDEY_MAX_INPUT_CHARS;

/** Picks shown when the rules find nothing that matches. */
const DEFAULT_PICKS = ['make-it-professional', 'quality-scan'];

/** The last `MAX_TURNS` turns, without empty ones. */
export function trimHistory(turns: readonly SlideyTurn[], max = MAX_TURNS): SlideyTurn[] {
  return turns.filter((t) => t.text.trim() !== '').slice(-max);
}

/** A message as Slidey takes it: single spaces, no control characters, at most `MAX_INPUT`. */
export function cleanMessage(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_INPUT)
  );
}

const pick = (slug: string, why?: string): SlideyToolPick | null => {
  const t = SLIDEY_TOOLS.find((x) => x.slug === slug && !x.comingSoon);
  return t ? { slug: t.slug, name: t.name, plan: t.plan, ...(why ? { why } : {}) } : null;
};

/** The rules' answer to a message: the resting line and up to three tools. */
export function rulesAnswer(text: string): SlideyAnswer {
  const found = recommendTools(text, 3)
    .map((r) => pick(r.slug, r.why))
    .filter((x): x is SlideyToolPick => x !== null);
  const tools = found.length
    ? found
    : DEFAULT_PICKS.map((s) => pick(s)).filter((x): x is SlideyToolPick => x !== null);
  return { reply: RESTING, tools: tools.slice(0, 3), source: 'rules' };
}

/** Asks the AI: throws when it could not answer (the caller falls back to the rules). */
export type AskAi = (history: SlideyTurn[]) => Promise<SlideyAnswer>;

/** The gateway as an `AskAi`, or null when no gateway is configured (rules only). */
export function gatewayAsk(): AskAi | null {
  const config = gatewayConfig({
    buildUrl: process.env.NEXT_PUBLIC_AI_GATEWAY_URL ?? '',
    origin: typeof location === 'undefined' ? '' : location.origin,
    storage: typeof localStorage === 'undefined' ? null : localStorage,
    // Slidey never sends a pass
    passToken: null,
  });
  if (!config) return null;
  // and never a dev token: only the gateway address is used
  const url = config.url;
  return async (history) => {
    const provider = new GatewayProvider({ url });
    const answer = await askSlidey({ history, provider: provider as AiProvider });
    if (provider.lastError) throw provider.lastError;
    if (answer.source !== 'ai' || !answer.reply.trim()) throw new Error('No AI answer');
    return answer;
  };
}

/**
 * Slidey's answer to the conversation (its last turn is the visitor's message): the AI's when
 * it answers, else the rules' (no gateway, an error, 429, an empty answer).
 */
export async function answerSlidey(
  history: readonly SlideyTurn[],
  ask: AskAi | null = gatewayAsk(),
): Promise<SlideyAnswer> {
  const turns = trimHistory(history);
  const last = [...turns].reverse().find((t) => t.role === 'user')?.text ?? '';
  if (!ask) return rulesAnswer(last);
  try {
    const answer = await ask(turns);
    return { ...answer, tools: answer.tools.slice(0, 3) };
  } catch {
    return rulesAnswer(last);
  }
}
