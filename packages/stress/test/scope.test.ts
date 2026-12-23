import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checkScope,
  diffDecks,
  fixFonts,
  fixFontSizes,
  SCOPE_GUARD,
  scopeOf,
} from '@slidecraft/tools';
import { buildLongTitleDeck, buildTightDeck } from '../../tools/test/helpers/fit-deck.js';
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
      .filter(
        (c) =>
          !c.expectRefusal &&
          !c.tags.includes('huge') &&
          // thousands of shapes: covered by the stress run, too slow for a matrix of 60 variants
          !/tiny-huge-(shapes|table|slides|paragraph|images)/.test(c.id),
      )
      .slice(0, process.env.SCOPE_ALL ? f.cases.length : 1)
      .map((c) => c.id),
  );

const only = process.env.SCOPE_TOOL;

describe('scope guard matrix', () => {
  // the runtime gate would turn a violation into a refusal; the matrix wants the raw output
  beforeAll(() => {
    SCOPE_GUARD.enabled = false;
  });
  afterAll(() => {
    SCOPE_GUARD.enabled = true;
  });

  const tools = TOOLS.filter(
    (t) => scopeOf(t.tool, t.variant) && (!only || toolKey(t).startsWith(only)),
  );
  for (const spec of tools) {
    it(`${toolKey(spec)} stays inside its scope`, { timeout: 1_800_000 }, async () => {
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

/** Single-purpose tools never cross property classes, even when a deck tempts them to. */
describe('typeface and size stay apart', () => {
  const tempting = [
    // tight card headings: a wider heading font would overflow, a size change would "fix" it
    ['tight-headings', () => buildTightDeck()],
    ['long-titles', () => buildLongTitleDeck()],
  ] as const;
  const scripts = [
    // scripts the deck's Latin fonts have no glyphs for (a font change is tempting there)
    'devanagari-mixed-hi-mixed',
    'cjk-ja-mixed',
    'rtl-arabic-hebrew-ar-mixed',
    'language-mix-per-slide',
    'language-mix-indic-thai-shaping',
  ];
  const decks = async (): Promise<Array<[string, Uint8Array]>> => [
    ...tempting.map(([n, b]) => [n, b()] as [string, Uint8Array]),
    ...(await Promise.all(
      scripts.map(async (id) => [id, await deckBytes(id)] as [string, Uint8Array]),
    )),
  ];

  it('Fix fonts changes typefaces and never sizes', async () => {
    for (const [name, input] of await decks()) {
      for (const choice of [undefined, { heading: 'Verdana', body: 'Verdana' }]) {
        const r = await fixFonts(input, choice ? { choice } : {});
        const facets = Object.keys(diffDecks(input, r.bytes).byFacet);
        expect(
          facets.filter((f) => !/run\.font$|theme\.fonts$/.test(f)),
          name,
        ).toEqual([]);
      }
    }
  });

  it('Font sizes changes sizes and never typefaces', async () => {
    for (const [name, input] of await decks()) {
      const r = fixFontSizes(input);
      const facets = Object.keys(diffDecks(input, r.bytes).byFacet);
      expect(
        facets.filter((f) => !/run\.size$|body\.autofit$/.test(f)),
        name,
      ).toEqual([]);
    }
  });
});
