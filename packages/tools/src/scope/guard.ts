import { ToolError, ToolErrorCode } from '../errors.js';
import { diffDecks } from './diff.js';
import { checkScope, scopeOf } from './scope.js';
import type { ScopeOptions } from './scope.js';

/** Runtime settings of the scope gate (tests and very large decks adjust them). */
export const SCOPE_GUARD = {
  enabled: true,
  /** Decks whose original is larger than this (bytes) are not checked at run time. */
  maxInputBytes: 120 * 1024 * 1024,
};

/**
 * Last gate of a tool: the output may differ from the original only inside the tool's scope.
 * Throws `ToolError(OUT_OF_SCOPE)` with a plain reason otherwise, so the caller keeps the
 * original file. Unknown tool ids are not checked.
 */
export function assertScope(
  tool: string,
  input: Uint8Array,
  output: Uint8Array,
  options?: ScopeOptions,
): void {
  if (!SCOPE_GUARD.enabled || input.length > SCOPE_GUARD.maxInputBytes) return;
  const scope = scopeOf(tool);
  if (!scope) return;
  const check = checkScope(diffDecks(input, output), scope, options);
  if (check.ok) return;
  if ((globalThis as { process?: { env: Record<string, string> } }).process?.env.SCOPE_DEBUG)
    (globalThis as { console?: { error(s: string): void } }).console?.error(
      `SCOPE ${tool} ${JSON.stringify(check.counts)} ${JSON.stringify(check.violations.slice(0, 3).map((v) => v.change))}\n`,
    );
  throw new ToolError(ToolErrorCode.OUT_OF_SCOPE, check.message, {
    tool,
    counts: check.counts,
    examples: check.violations
      .slice(0, 5)
      .map((v) => `${v.change.facet} ${v.change.part} ${v.change.target ?? ''}`.trim()),
  });
}
