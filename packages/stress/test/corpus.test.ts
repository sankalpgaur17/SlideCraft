import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { FAMILIES } from '../src/corpus/index.js';

describe('corpus', () => {
  it('ids are unique', () => {
    const ids = FAMILIES.flatMap((f) => f.cases.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it.each(FAMILIES.map((f) => [f.name, f] as const))('%s first deck opens', async (_n, f) => {
    const c = f.cases.find((x) => !x.expectRefusal);
    if (!c) return;
    const deck = loadDeck(openPackage(await c.build()));
    expect(deck.slides.length).toBeGreaterThan(0);
  });
});
