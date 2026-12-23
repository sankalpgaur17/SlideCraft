import { describe, expect, it } from 'vitest';
import { checkScope, diffDecks, scopeOf } from '@slidecraft/tools';
import { FAMILIES } from '../src/corpus/index.js';
import { deckBytes } from '../src/harness/job.js';
import { TOOLS, toolKey } from '../src/harness/tools.js';
import type { ToolCtx } from '../src/harness/tools.js';

/**
 * Scope guard matrix: every tool variant on a spread of generated decks must stay inside its
 * declared scope (`packages/tools/src/scope/scope.ts`). A violation is a tool changing something
 * it is not meant to change.
 */
const ctx: ToolCtx = { other: () => deckBytes('corporate-clean-1') };

/** Cases per family: SCOPE_ALL=1 runs every case, otherwise the first one of each family. */
const caseIds = (): string[] =>
  FAMILIES.flatMap((f) =>
    f.cases
      .filter((c) => !c.expectRefusal && !c.tags.includes('huge'))
      .slice(0, process.env.SCOPE_ALL ? f.cases.length : 1)
      .map((c) => c.id),
  );

const only = process.env.SCOPE_TOOL;

describe('scope guard matrix', () => {
  const tools = TOOLS.filter((t) => scopeOf(t.tool, t.variant) && (!only || toolKey(t).startsWith(only)));
  for (const spec of tools) {
    it(`${toolKey(spec)} stays inside its scope`, async () => {
      const scope = scopeOf(spec.tool, spec.variant)!;
      const bad: string[] = [];
      for (const id of caseIds()) {
        const input = await deckBytes(id);
        let outputs;
        try {
          outputs = (await spec.run(input, ctx)).outputs;
        } catch {
          continue; // a refusal leaves the file alone
        }
        for (const o of outputs) {
          const check = checkScope(diffDecks(input, o.bytes), scope);
          if (!check.ok)
            bad.push(
              `${id}: ${Object.entries(check.counts)
                .map(([f, n]) => `${f}x${n}`)
                .join(', ')}`,
            );
        }
      }
      expect(bad).toEqual([]);
    });
  }
});
