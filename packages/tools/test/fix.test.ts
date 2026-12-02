import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { describe, expect, it } from 'vitest';
import { fixFonts, ToolError } from '../src/index.js';
import { generateCorpus, generateLargeDeck } from '../../pptx-core/test/helpers/corpus.js';
import { buildFixtureDecks } from '../../pptx-core/test/helpers/fixture-decks.js';
import { bodyPh, box, bytesOf, latin, para, run, runIdOf, titlePh, words } from './helpers.js';

const SZ18 = ' sz="1800"';
const BODY_A = `${words(20, 'alpha')}.`;
const BODY_B = `${words(20, 'beta')}.`;

const mixed = (): Uint8Array =>
  bytesOf([
    titlePh(para(run('Annual review', '', latin('Arial')))) +
      bodyPh(
        para(run(BODY_A, SZ18, latin('Times New Roman'))) + para(run(BODY_B, SZ18, latin('Arial'))),
      ) +
      box(para(run('const x = 1;', SZ18, latin('Consolas'))), 6000000),
    titlePh(para(run('Next steps', '', latin('Arial')))) +
      bodyPh(para(run(`${words(20, 'delta')}.`, SZ18, latin('Arial')))),
  ]);

const fontIn = (bytes: Uint8Array, text: string): string | undefined => {
  const deck = loadDeck(openPackage(bytes));
  return deck.resolveRun(runIdOf(deck, text)).effectiveFont.value;
};

describe('fixFonts', () => {
  it('fixes a mixed deck and verifies the result', async () => {
    const input = mixed();
    const copy = input.slice();
    const result = await fixFonts(input);
    expect(input).toEqual(copy);
    expect(result.verify.ok).toBe(true);
    expect(fontIn(result.bytes, 'Annual review')).toBe('Arial');
    expect(fontIn(result.bytes, BODY_A)).toBe('Arial');
    expect(fontIn(result.bytes, 'const x = 1;')).toBe('Consolas');
    expect(result.report.fixed).toBe(1); // only the Times run changes visibly
    const deck = loadDeck(openPackage(input));
    expect(result.report.kept).toEqual([
      { runId: runIdOf(deck, 'const x = 1;'), reason: 'monospace' },
    ]);
    expect(result.report).toMatchObject({ aiNotes: [], findings: [], usage: { calls: 0 } });
    expect(result.changes.length).toBeGreaterThan(0);
  });

  it('respects a chosen heading font', async () => {
    const result = await fixFonts(mixed(), { choice: { heading: 'Georgia' } });
    expect(fontIn(result.bytes, 'Annual review')).toBe('Georgia');
    expect(fontIn(result.bytes, 'Next steps')).toBe('Georgia');
    expect(fontIn(result.bytes, BODY_B)).toBe('Arial');
    expect(result.verify.ok).toBe(true);
  });

  it('Review Focus 5: fixing its own output again changes nothing', async () => {
    const first = await fixFonts(mixed(), { choice: { heading: 'Georgia', body: 'Verdana' } });
    const second = await fixFonts(first.bytes);
    expect(second.changes).toEqual([]);
    expect(second.bytes).toEqual(first.bytes);
  });

  it('rejects an empty chosen font', async () => {
    await expect(fixFonts(mixed(), { choice: { body: ' ' } })).rejects.toBeInstanceOf(ToolError);
  });

  it('fixes every corpus and fixture deck with a verified result', async () => {
    const decks = [...(await generateCorpus()), ...buildFixtureDecks()];
    for (const d of decks) {
      const copy = d.bytes.slice();
      const result = await fixFonts(d.bytes);
      expect(result.verify.ok, d.name).toBe(true);
      expect(d.bytes, d.name).toEqual(copy);
      const again = await fixFonts(result.bytes);
      expect(again.changes, d.name).toEqual([]);
    }
  });

  it('fixes a 200-slide deck in under 6 s', { timeout: 30_000 }, async () => {
    const bytes = await generateLargeDeck(200);
    const t0 = performance.now();
    const result = await fixFonts(bytes);
    const ms = performance.now() - t0;
    if (ms > 3000) console.info(`fixFonts perf: 200 slides in ${ms.toFixed(0)} ms`);
    expect(result.verify.ok).toBe(true);
    expect(ms).toBeLessThan(6000);
  });
});
