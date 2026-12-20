import type { AiRequest } from '@slidecraft/tools/ai';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The `id`s of the `items` of a value, or null when it has no such list. */
function itemIds(v: unknown): (string | undefined)[] | null {
  if (!isRecord(v) || !Array.isArray(v.items)) return null;
  return v.items.map((i) => (isRecord(i) && typeof i.id === 'string' ? i.id : undefined));
}

/**
 * The gateway's own check of a free model's answer, on top of the output schema (which the
 * adapter checks, with one repair call): when the request sends `items` with ids, the answer may
 * only use those ids, each once. A free answer that fails it escalates to the paid model; the
 * paid answer is returned as it is (the tools check every answer themselves).
 */
export function answerProblems(output: unknown, req: Pick<AiRequest, 'input'>): string[] {
  const asked = itemIds(req.input);
  const answered = itemIds(output);
  if (!asked || !answered) return [];
  const known = new Set(asked.filter((id): id is string => id !== undefined));
  if (!known.size) return [];
  const problems: string[] = [];
  const seen = new Set<string>();
  answered.forEach((id, i) => {
    if (id === undefined) return;
    if (!known.has(id)) problems.push(`$.items[${i}].id: unknown id "${id.slice(0, 40)}"`);
    else if (seen.has(id)) problems.push(`$.items[${i}].id: duplicate id "${id.slice(0, 40)}"`);
    seen.add(id);
  });
  return problems;
}
