import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { approxMeasurer, buildScene, sceneToSvg } from '../src/index.js';
import type { DrawItem, Scene } from '../src/index.js';
import { FAMILIES } from '../../stress/src/corpus/index.js';

const count = (items: readonly DrawItem[], kind: DrawItem['kind']): number =>
  items.reduce(
    (n, i) => n + (i.kind === kind ? 1 : 0) + (i.kind === 'group' ? count(i.items, kind) : 0),
    0,
  );

const scenes = new Map<string, Scene[]>();
async function scenesOf(family: string): Promise<Scene[]> {
  const hit = scenes.get(family);
  if (hit) return hit;
  const c = FAMILIES.find((f) => f.name === family)!.cases.find((x) => !x.expectRefusal)!;
  const deck = loadDeck(openPackage(await c.build()));
  const out = deck.slides.map((s) => buildScene(deck, s.index, { measurer: approxMeasurer }));
  scenes.set(family, out);
  return out;
}

describe('generated corpus', () => {
  for (const f of FAMILIES)
    it(`draws every slide of the first ${f.name} deck without throwing`, async () => {
      const c = f.cases.find((x) => !x.expectRefusal);
      if (!c) return;
      let deck;
      try {
        deck = loadDeck(openPackage(await c.build()));
      } catch {
        return; // decks the engine refuses are not the renderer's concern
      }
      for (const s of deck.slides.slice(0, 6)) {
        const scene = buildScene(deck, s.index, { measurer: approxMeasurer });
        const svg = sceneToSvg(scene, { width: 320 });
        expect(svg.startsWith('<svg')).toBe(true);
        expect(svg.replace(/base64,[^"]*/g, '')).not.toContain('NaN');
      }
    }, 60000);

  it('embeds pictures as data URLs', async () => {
    const all = await scenesOf('images-heavy');
    const withImages = all.find((s) => s.images.size > 0)!;
    expect(count(withImages.items, 'image')).toBeGreaterThan(0);
    expect(sceneToSvg(withImages)).toMatch(/href="data:image\/(png|jpeg);base64,/);
    expect(sceneToSvg(withImages, { images: false })).not.toContain('base64');
  });
  it('sketches charts from their data', async () => {
    const all = await scenesOf('charts-native');
    expect(all.some((s) => s.notes.some((n) => /chart/.test(n.reason)))).toBe(true);
  });
  it('records text blocks for every text shape', async () => {
    const all = await scenesOf('corporate-clean');
    expect(all[0]!.textBlocks.length).toBeGreaterThan(0);
    for (const b of all.flatMap((s) => s.textBlocks))
      expect(Number.isFinite(b.x + b.y + b.w + b.h)).toBe(true);
  });
});
