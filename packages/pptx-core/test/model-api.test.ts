import { describe, expect, it } from 'vitest';
import * as index from '../src/index.js';
import * as internal from '../src/internal.js';
import { generateCorpus } from './helpers/corpus.js';

describe('public model API', () => {
  it('loadDeck works end-to-end on text-basic', async () => {
    const bytes = (await generateCorpus()).find((d) => d.name === 'text-basic')!.bytes;
    const deck = index.loadDeck(index.openPackage(bytes));
    expect(deck).toBeInstanceOf(index.Deck);
    const shape = deck.slides[0]!.shapes.find((s) => s.paragraphs.some((p) => p.runs.length > 0))!;
    const run = deck.resolveRun(shape.paragraphs[0]!.runs[0]!.id);
    expect(run.size.value).toBeGreaterThan(0);
    expect(typeof run.effectiveFont.value === 'string' || run.effectiveFont.value === null).toBe(
      true,
    );
  });

  it('keeps model internals out of the public entry point', () => {
    expect('elementOf' in index).toBe(false);
    expect('nsView' in index).toBe(false);
    expect('NS' in index).toBe(false);
  });

  it('exposes model internals on the internal entry point', () => {
    expect(typeof internal.elementOf.get).toBe('function');
    expect(typeof internal.nsView).toBe('function');
    expect(internal.NS).toBeDefined();
  });
});
