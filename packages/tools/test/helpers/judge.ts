import { FakeProvider } from '../../src/index.js';
import type { AiRequest } from '../../src/index.js';

export interface JudgedInputItem {
  id: string;
  kind: string;
  slide: number;
  facts: Record<string, unknown>;
  choices?: string[];
}

type Answer = { decision: 'apply' | 'keep'; reason?: string; choice?: string } | null;

/**
 * A FakeProvider that answers `judgeItems` calls item by item (`null`: no answer for it) and
 * reports usage and a provider name. Other tasks (e.g. the font fixer's) answer `other(req)`.
 */
export function judgeProvider(
  decide: (item: JudgedInputItem) => Answer,
  other?: (req: AiRequest) => unknown,
): FakeProvider {
  return new FakeProvider((req) => {
    if (req.task !== 'judgeItems')
      return {
        output: other ? other(req) : { items: [] },
        usage: { inputTokens: 5, outputTokens: 5 },
        model: 'fake-model',
        provider: 'fake',
      };
    const items = (req.input as { items: JudgedInputItem[] }).items;
    return {
      output: {
        items: items.flatMap((it) => {
          const a = decide(it);
          if (!a) return [];
          return [
            {
              id: it.id,
              decision: a.decision,
              reason: a.reason ?? `${a.decision} ${it.kind}`,
              ...(a.choice ? { choice: a.choice } : {}),
            },
          ];
        }),
      },
      usage: { inputTokens: 100, outputTokens: 20 },
      model: 'fake-model',
      provider: 'fake',
    };
  });
}

/** Items of every judgeItems request a provider received. */
export const judged = (p: FakeProvider): JudgedInputItem[] =>
  p.requests
    .filter((r) => r.task === 'judgeItems')
    .flatMap((r) => (r.input as { items: JudgedInputItem[] }).items);
