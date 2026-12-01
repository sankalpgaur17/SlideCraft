import { describe, expect, it } from 'vitest';
import { openPackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import type { Shape } from '../src/model/types.js';
import { generateLargeDeck } from './helpers/corpus.js';

function walk(shapes: readonly Shape[], visit: (s: Shape) => void): void {
  for (const s of shapes) {
    visit(s);
    walk(s.children, visit);
  }
}

describe('model performance', () => {
  it('loads and resolves a 200-slide deck in under 4 s', { timeout: 30_000 }, async () => {
    const bytes = await generateLargeDeck(200);
    const t0 = performance.now();
    const deck = loadDeck(openPackage(bytes));
    let runs = 0;
    for (const slide of deck.slides) {
      deck.resolveBackground(slide.index);
      walk(slide.shapes, (s) => {
        deck.resolveShape(s.id);
        for (const p of s.paragraphs) {
          deck.resolveParagraph(p.id);
          for (const r of p.runs) {
            deck.resolveRun(r.id);
            runs++;
          }
        }
      });
    }
    const ms = performance.now() - t0;
    if (ms > 2000)
      console.info(`model perf: 200 slides, ${runs} runs resolved in ${ms.toFixed(0)} ms`);
    expect(deck.slides).toHaveLength(200);
    expect(runs).toBeGreaterThanOrEqual(200 * 8);
    expect(ms).toBeLessThan(4000);
  });
});
