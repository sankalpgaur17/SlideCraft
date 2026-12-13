import { describe, expect, it } from 'vitest';
import {
  checkAccessibility,
  convertSlideSize,
  fixAlignment,
  fixFontSizes,
  fitRegressions,
  fitSnapshotOf,
  makeProfessional,
  translateDeck,
} from '@slidecraft/tools';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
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

describe('Alignment settles in one run', () => {
  // snaps made the middle cards of a row "moved", so their gaps were evened only on a second run
  it.each([
    ['real-world-patterns-contest-5-cards', false],
    ['real-world-patterns-contest-5-cards', true],
  ] as const)('%s (AI %s): a second run moves nothing', async (id, ai) => {
    const options = { provider: ai ? fakeProvider('plausible') : undefined, sensitive: true };
    const once = await fixAlignment(await deckBytes(id), options);
    const twice = await fixAlignment(once.bytes, options);
    expect(twice.report.fixed.map((f) => `${f.id}: ${f.detail}`)).toEqual([]);
  });
});

describe('the AI judge settles in one run', () => {
  const ai = () => ({ provider: fakeProvider('plausible'), sensitive: true });
  it('Font sizes AI: a second run changes nothing (messy-mixed-fonts-3)', async () => {
    const once = await fixFontSizes(await deckBytes('messy-mixed-fonts-3'), ai());
    const twice = await fixFontSizes(once.bytes, ai());
    expect(twice.report.fixed.map((f) => `${f.id}: ${f.detail}`)).toEqual([]);
  });
  it.each(['messy-mixed-fonts-3', 'real-world-patterns-contest-5-cards'])(
    'Make it professional AI: a second run changes nothing (%s)',
    async (id) => {
      const once = await makeProfessional(await deckBytes(id), ai());
      const twice = await makeProfessional(once.bytes, ai());
      expect(
        twice.report.steps.flatMap((s) => s.fixed.map((f) => `${s.tool} ${f.id}: ${f.detail}`)),
      ).toEqual([]);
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

describe('4:3 / 16:9 with a card on the text', () => {
  // a card over body text was placed by its own relative position while the body stretched,
  // so it landed on other lines of the body
  it.each([
    ['messy-mixed-fonts-2', '4:3'],
    ['messy-mixed-fonts-5', '4:3'],
    ['messy-mixed-fonts-2', '16:9'],
    ['messy-mixed-fonts-5', '16:9'],
  ] as const)('%s to %s: no text fits worse than before', async (id, to) => {
    const input = await deckBytes(id);
    const r = convertSlideSize(input, { to });
    const regs = fitRegressions(fitSnapshotOf(input), fitSnapshotOf(r.bytes));
    expect(regs.map((x) => `${x.shapeId}:${x.kind}:${x.other ?? ''}`)).toEqual([]);
  });
});

describe('4:3 / 16:9 keeps the margins', () => {
  const margins = (bytes: Uint8Array) => {
    const deck = loadDeck(openPackage(bytes));
    const { cx: W, cy: H } = deck.slideSize;
    const out = new Map<string, number[]>();
    for (const slide of deck.slides)
      for (const sh of slide.shapes) {
        const b = deck.resolveShape(sh.id).bounds.value;
        if (b) out.set(sh.id, [b.x / W, (W - b.x - b.cx) / W, b.y / H, (H - b.y - b.cy) / H]);
      }
    return out;
  };
  // the refit used to fill the whole new height, so a footer or slide number ended flush with
  // the edge, and a title band kept its thickness (from a tenth of a poster to 43% of a slide)
  it.each([
    ['custom-sizes-portrait-4x5', '16:9'],
    ['custom-sizes-a4-portrait', '16:9'],
    ['real-world-patterns-academic-poster', '4:3'],
    ['real-world-patterns-academic-poster', '16:9'],
  ] as const)('%s to %s: no shape ends nearer a slide edge than before', async (id, to) => {
    const input = await deckBytes(id);
    const before = margins(input);
    const after = margins(convertSlideSize(input, { to }).bytes);
    const tighter: string[] = [];
    for (const [sid, m] of before) {
      const n = after.get(sid);
      if (!n || m.some((v) => v < 0)) continue;
      // shapes near an edge (titles, footers, slide numbers, bands): the margin to that edge
      for (const [a, b, axis] of [
        [0, 1, 'x'],
        [2, 3, 'y'],
      ] as const) {
        const i = m[a]! <= m[b]! ? a : b;
        if (m[i]! < 0.1 && n[i]! < m[i]! - 0.005)
          tighter.push(`${sid} ${axis} ${m[i]!.toFixed(3)} -> ${n[i]!.toFixed(3)}`);
      }
      // nor takes a much larger share of the slide (a band keeping its thickness)
      const share = (v: number[]) => (1 - v[0]! - v[1]!) * (1 - v[2]! - v[3]!);
      if (share(n) > share(m) * 1.5 + 0.01) tighter.push(`${sid} grows`);
    }
    expect(tighter).toEqual([]);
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
