import type { SpellingResult } from '@slidecraft/tools';

/**
 * After a suggestion is applied the deck is checked again by the rules only (no new AI calls);
 * the AI's views of the items that are still there are carried over from the earlier check,
 * with its pick first again. The AI report keeps only the decisions of items still listed.
 */
export function carryAi(prev: SpellingResult, next: SpellingResult): SpellingResult {
  if (!prev.ai) return next;
  const views = new Map(prev.items.flatMap((i) => (i.ai ? [[i.id, i.ai] as const] : [])));
  const items = next.items.map((item) => {
    const ai = views.get(item.id);
    if (!ai) return item;
    const suggestions = [...item.suggestions];
    const at = ai.choice ? suggestions.findIndex((s) => s.label === ai.choice) : -1;
    if (at > 0) suggestions.unshift(...suggestions.splice(at, 1));
    return { ...item, ai, suggestions };
  });
  const still = new Set(next.items.map((i) => i.id));
  return {
    ...next,
    items,
    ai: { ...prev.ai, decisions: prev.ai.decisions.filter((d) => still.has(d.id)) },
  };
}
