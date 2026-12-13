import { describe, expect, it } from 'vitest';
import {
  checkAccessibility,
  convertSlideSize,
  fitRegressions,
  fitSnapshotOf,
  makeProfessional,
  translateDeck,
} from '@slidecraft/tools';
import { fakeProvider } from '../src/harness/providers.js';
import { deckBytes } from '../src/harness/job.js';

/** Regressions of the stress findings fixed after the first fix wave, on their corpus decks. */
describe('stress fixes', () => {
  // fonts (a heading role decided only once Font sizes ran), Font sizes (roles changing once
  // captions shrank), Alignment (a slide number added after the Alignment step)
  it.each(['google-slides-export-norm-autofit', 'dense-text-1', 'finance-numbers-6'])(
    'Make it professional: a second run on its own output changes nothing (%s)',
    async (id) => {
      const once = await makeProfessional(await deckBytes(id));
      const twice = await makeProfessional(once.bytes);
      const changed = twice.report.steps
        .filter((s) => s.fixed.length)
        .map((s) => `${s.tool}:${s.fixed.length}`);
      expect(changed).toEqual([]);
    },
  );
});

describe('4:3 / 16:9 on poster and portrait decks', () => {
  it.each([
    ['custom-sizes-portrait-4x5', '16:9'],
    ['custom-sizes-portrait-4x5', '4:3'],
    ['real-world-patterns-academic-poster', '4:3'],
    ['real-world-patterns-academic-poster', '16:9'],
  ] as const)('%s to %s: no text fits worse than before', async (id, to) => {
    const input = await deckBytes(id);
    const r = convertSlideSize(input, { to });
    const regs = fitRegressions(fitSnapshotOf(input), fitSnapshotOf(r.bytes));
    expect(regs.map((x) => `${x.shapeId}:${x.kind}`)).toEqual([]);
  });
});

describe('Translate keeps one-line text on one line', () => {
  it.each([
    ['corporate-clean-3', 'de'],
    ['real-world-patterns-contest-tight-14', 'ja'],
    ['groups-transforms-offset-children', 'hi'],
  ] as const)('%s into %s: no translated one-line text wraps', async (id, to) => {
    const input = await deckBytes(id);
    const r = await translateDeck({
      deck: input,
      provider: fakeProvider('plausible'),
      options: { to },
    });
    const regs = fitRegressions(fitSnapshotOf(input), fitSnapshotOf(r.bytes));
    expect(regs.map((x) => `${x.shapeId}:${x.kind}`)).toEqual([]);
  });
});

describe('Accessibility raises low contrast', () => {
  it('grey text on a light card reaches 4.5:1 and nothing is left to fix', async () => {
    const r = checkAccessibility(await deckBytes('messy-mixed-fonts-1'));
    expect(r.report.fixed.filter((f) => f.reason === 'contrast').length).toBeGreaterThan(0);
    expect(r.issues.filter((i) => i.rule === 'low-contrast')).toEqual([]);
    expect(checkAccessibility(r.bytes).report.fixed).toEqual([]);
  });
});
