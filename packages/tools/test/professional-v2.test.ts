import { describe, expect, it } from 'vitest';
import { beginEdit } from '@slidecraft/pptx-core';
import type { Deck, Operation } from '@slidecraft/pptx-core';
import {
  analyseFontSizes,
  estimateFit,
  fitRegressions,
  fitSnapshotOf,
  fixConsistency,
  fixFontSizes,
  closeFixes,
  fixTypos,
  makeProfessional,
  PRO_STEPS,
  stepAbove,
} from '../src/index.js';
import { enUS } from './helpers/speller.js';
import { judgeProvider } from './helpers/judge.js';

const keepAll = () => judgeProvider(() => ({ decision: 'keep', reason: 'A product term' }));
import { buildLookalikeDeck, LOOKALIKE_TITLES, LOOKALIKE_TYPO } from './helpers/lookalike-deck.js';
import { bytesOf, para, reopen, run, runIdOf, tbox, words } from './helpers.js';

const PT = 12700;
const shapeOf = (deck: Deck, text: string): string => runIdOf(deck, text).split('/')[0]!;

/** Every text run of a shape set to `size` (a hand-made "old tool" output). */
function resized(input: Uint8Array, text: string, size: number): Uint8Array {
  const deck = reopen(input);
  const id = shapeOf(deck, text);
  const ops: Operation[] = [];
  for (const p of deck.getShape(id).paragraphs)
    for (const r of p.runs)
      if (r.kind !== 'break')
        ops.push({ op: 'setFontSize', target: { kind: 'run', id: r.id }, size });
  const edit = beginEdit(deck);
  edit.apply(ops);
  return edit.write();
}

/** Text shapes whose estimated ink leaves the slide. */
function offSlide(bytes: Uint8Array): string[] {
  const deck = reopen(bytes);
  const w = deck.slideSize.cx / PT;
  const h = deck.slideSize.cy / PT;
  const out: string[] = [];
  for (const slide of deck.slides)
    for (const s of slide.shapes) {
      const e = estimateFit(deck, s.id);
      if (!e) continue;
      const k = e.ink;
      if (k.x < -0.5 || k.y < -0.5 || k.x + k.w > w + 0.5 || k.y + k.h > h + 0.5)
        out.push(`${slide.index}:${s.id}`);
    }
  return out;
}

/** Sizes per kind (bold lead-in or item) and level of each list shape on content slides. */
function listSizes(bytes: Uint8Array, slide: number): Map<string, Set<number>> {
  const deck = reopen(bytes);
  const out = new Map<string, Set<number>>();
  for (const s of deck.slides[slide - 1]!.shapes)
    for (const p of s.paragraphs) {
      const runs = p.runs.filter((r) => r.kind !== 'break' && r.text.trim());
      if (!runs.length || s.paragraphs.length < 4) continue;
      const bold = runs.every((r) => deck.resolveRun(r.id).bold.value);
      const k = `${s.id}|${p.level}|${bold ? 'lead' : 'item'}`;
      const set = out.get(k) ?? new Set<number>();
      for (const r of runs) set.add(deck.resolveRun(r.id).size.value!);
      out.set(k, set);
    }
  return out;
}

describe('fit guard: the slide edges', () => {
  const input = buildLookalikeDeck();

  it('the look-alike deck itself has all its text inside the slides', () => {
    expect(offSlide(input)).toEqual([]);
  });

  it('text of a box that does not wrap growing past the left edge is a regression', () => {
    const out = resized(input, 'Club Name: Riverbend Makers Guild', 32);
    const regs = fitRegressions(fitSnapshotOf(input), fitSnapshotOf(out));
    const id = shapeOf(reopen(input), 'Club Name: Riverbend Makers Guild');
    expect(regs).toContainEqual(expect.objectContaining({ shapeId: id, kind: 'offSlide' }));
  });

  it('a wide box that does not wrap growing past the right edge is a regression', () => {
    const out = resized(input, 'Shared Tool Library Platform:', 32);
    const id = shapeOf(reopen(input), 'Shared Tool Library Platform:');
    expect(fitRegressions(fitSnapshotOf(input), fitSnapshotOf(out))).toContainEqual(
      expect.objectContaining({ shapeId: id, kind: 'offSlide' }),
    );
  });

  it('a box that grows with its text past the slide bottom is a regression', () => {
    const deck = reopen(input);
    const text = deck.slides[2]!.shapes[1]!.paragraphs[0]!.runs[0]!.text;
    const out = resized(input, text, 22);
    expect(fitRegressions(fitSnapshotOf(input), fitSnapshotOf(out))).toContainEqual(
      expect.objectContaining({ slide: 3, kind: 'offSlide' }),
    );
  });

  it('smaller text, or text that stays well inside, is not a regression', () => {
    const out = resized(input, 'Club Name: Riverbend Makers Guild', 18);
    expect(fitRegressions(fitSnapshotOf(input), fitSnapshotOf(out))).toEqual([]);
  });
});

describe('Font sizes on the look-alike deck', () => {
  const input = buildLookalikeDeck();

  it('keeps every text inside its slide', () => {
    const r = fixFontSizes(input);
    expect(offSlide(r.bytes)).toEqual([]);
    expect(r.verify.ok).toBe(true);
  });

  it('gives every list one size per level (lead-ins and items each alike)', () => {
    const r = fixFontSizes(input);
    for (const slide of [4, 5, 6, 7])
      for (const [k, sizes] of listSizes(r.bytes, slide))
        expect([k, [...sizes]]).toEqual([k, [[...sizes][0]]]);
    // lead-ins drawn at the size of their items stay at the size of their items
    for (const slide of [4, 5, 6, 7]) {
      const m = listSizes(r.bytes, slide);
      const shape = [...m.keys()][0]!.split('|')[0]!;
      const lead = [...m.get(`${shape}|0|lead`)!][0];
      const item = [...m.get(`${shape}|0|item`)!][0];
      expect(lead).toBe(item);
    }
  });

  it('does not class list items as headings or leave them unsure', () => {
    const a = analyseFontSizes(reopen(input));
    const slide5 = a.paragraphs.filter((p) => p.slide === 5 && !LOOKALIKE_TITLES.includes(p.text));
    expect(slide5.every((p) => p.role === 'body1')).toBe(true);
  });
});

describe('Make it professional on the look-alike deck (rules only)', () => {
  it('leaves no text past a slide edge, and every list alike', async () => {
    const input = buildLookalikeDeck();
    const r = await makeProfessional(input);
    expect(r.fit.regressions).toEqual([]);
    expect(offSlide(r.bytes)).toEqual([]);
    for (const slide of [4, 5, 6, 7])
      for (const [k, sizes] of listSizes(r.bytes, slide)) expect([k, sizes.size]).toEqual([k, 1]);
    expect(r.verify.ok).toBe(true);
  }, 60_000);
});

describe('Font sizes: long text that runs past its slide', () => {
  const long = (n: number, pt: number) =>
    Array.from({ length: n }, (_, i) =>
      para(run(`${words(40, i % 2 ? 'people' : 'records')}.`, ` sz="${pt * 100}"`)),
    ).join('');
  const deckWith = (n: number, pt: number) =>
    bytesOf([
      tbox(5, { x: 40, y: 80, w: 860, h: 300 }, long(n, pt), 'wrap="square"', '<a:spAutoFit/>'),
    ]);

  it('shrinks it to the largest size that fits, never below 14 pt', () => {
    const input = deckWith(5, 22);
    expect(offSlide(input).length).toBe(1);
    const r = fixFontSizes(input);
    expect(offSlide(r.bytes)).toEqual([]);
    const deck = reopen(r.bytes);
    const sizes = new Set(
      deck.slides[0]!.shapes[0]!.paragraphs.map((p) => deck.resolveRun(p.runs[0]!.id).size.value),
    );
    expect(sizes.size).toBe(1);
    const size = [...sizes][0]!;
    expect(size).toBeGreaterThanOrEqual(14);
    expect(size).toBeLessThan(22);
    expect(r.report.fixed[0]!.detail).toMatch(/so the text fits its slide/);
  });

  it('leaves it and lists it when even 14 pt does not fit', () => {
    const r = fixFontSizes(deckWith(14, 20));
    expect(r.changes).toEqual([]);
    expect(r.report.unsure.some((u) => u.reason === 'tooMuchText')).toBe(true);
  });
});

describe('Font sizes: text it cannot place', () => {
  it('never grows rotated text', () => {
    const input = bytesOf([
      tbox(
        6,
        { x: 300, y: 200, w: 200, h: 60 },
        para(run(`Rotated ${words(14, 'note')}`, ' sz="1600"')),
        'wrap="square"',
        '',
        ' rot="5400000"',
      ),
    ]);
    const r = fixFontSizes(input);
    const deck = reopen(r.bytes);
    expect(deck.resolveRun(runIdOf(deck, `Rotated ${words(14, 'note')}`)).size.value).toBe(16);
  });

  it('steps a bigger lead-in one size above its items', () => {
    expect(stepAbove(20)).toBe(24);
    expect(stepAbove(28)).toBe(32);
    expect(stepAbove(100)).toBe(120);
  });
});

describe('Spelling step', () => {
  it('finds close fixes, also for a letter typed in the wrong place across runs', () => {
    expect(closeFixes('andistributedd', enUS)).toEqual(['and distributed']);
    expect(closeFixes('definately', enUS)).toEqual(['definitely']);
    expect(closeFixes('teh', enUS).length).not.toBe(1);
  });

  it('fixes only clear typos, keeps formatting, lists the rest, verified', async () => {
    const input = bytesOf([
      tbox(
        5,
        { x: 40, y: 80, w: 860, h: 200 },
        para(
          run('Lower cost ') +
            run('an', ' b="1"') +
            run('distributed') +
            run('d') +
            run(' storage'),
        ) + para(run('We will definately ship the Zomtrix app.')),
      ),
    ]);
    const r = await fixTypos(input, { speller: enUS });
    expect(r.verify.ok).toBe(true);
    const deck = reopen(r.bytes);
    const text = deck.slides[0]!.shapes[0]!.paragraphs.map((p) =>
      p.runs.map((x) => x.text).join(''),
    );
    expect(text).toEqual([
      'Lower cost and distributed storage',
      'We will definitely ship the Zomtrix app.',
    ]);
    expect(r.report.fixed.map((f) => f.detail)).toEqual([
      '"andistributedd" → "and distributed"',
      '"definately" → "definitely"',
    ]);
    // a capitalised word mid-sentence is a name: not even listed
    expect(r.report.unsure.map((u) => u.text)).not.toContain('Zomtrix');
  });

  it('keeps a word the AI calls a term, and changes nothing without a dictionary', async () => {
    const input = bytesOf([
      tbox(5, { x: 40, y: 80, w: 860, h: 200 }, para(run('We will definately ship.'))),
    ]);
    const kept = await fixTypos(input, { speller: enUS, provider: keepAll() });
    expect(kept.changes).toEqual([]);
    expect(kept.report.kept[0]!.reason).toBe('aiKept');
    const off = await fixTypos(input, {});
    expect(off.changes).toEqual([]);
    expect(off.report.notes[0]).toMatch(/No dictionary/);
  });

  it('runs inside Make it professional after Fonts and fixes the look-alike typo', async () => {
    expect(PRO_STEPS.indexOf('spelling')).toBe(PRO_STEPS.indexOf('fonts') + 1);
    const r = await makeProfessional(buildLookalikeDeck(), { speller: enUS, variant: 'en-US' });
    const deck = reopen(r.bytes);
    const all = deck.slides.flatMap((s) =>
      s.shapes.flatMap((sh) => sh.paragraphs.map((p) => p.runs.map((x) => x.text).join(''))),
    );
    expect(all.join(' ')).not.toContain(LOOKALIKE_TYPO.wrong);
    expect(all.join(' ')).toContain(LOOKALIKE_TYPO.right);
    expect(r.verify.ok).toBe(true);
    expect(r.fit.regressions).toEqual([]);
  }, 60_000);
});

describe('Spelling step: cautious', () => {
  it('does not split a compound the dictionary lacks', () => {
    expect(closeFixes('rollout', enUS)).toEqual([]);
  });
});

describe('Spelling step with the other steps', () => {
  it('verifies a typo fix in text that Fonts and Font sizes also change', async () => {
    const input = bytesOf([
      tbox(
        5,
        { x: 40, y: 80, w: 860, h: 300 },
        para(
          run('We will ', ' sz="2800"') +
            run('definately', ' sz="2800" b="1"') +
            run(` ship ${words(12, 'value')}.`, ' sz="2800"'),
        ),
        'wrap="square"',
        '<a:spAutoFit/>',
      ),
    ]);
    const p = judgeProvider((it) => ({
      decision: 'apply',
      reason: 'A typo',
      ...(it.choices ? { choice: it.choices[0]! } : {}),
    }));
    const r = await makeProfessional(input, { speller: enUS, provider: p });
    expect(r.verify.ok).toBe(true);
    const spelling = r.report.steps.find((s) => s.tool === 'spelling')!;
    expect(spelling.fixed[0]!.detail).toMatch(/"definately" → "definitely" \(AI: A typo\)/);
    const sizes = r.report.steps.find((s) => s.tool === 'fontSizes')!;
    expect(sizes.changes).toBeGreaterThan(0);
  }, 60_000);
});

describe('Consistency', () => {
  const input = buildLookalikeDeck();
  const titleBoxes = (bytes: Uint8Array) => {
    const deck = reopen(bytes);
    return LOOKALIKE_TITLES.map((t) => {
      const b = deck.resolveShape(shapeOf(deck, t)).bounds.value!;
      return `${Math.round(b.x / PT)},${Math.round(b.y / PT)}`;
    });
  };

  it('lines up titles that nearly agree, and body boxes on one left edge', () => {
    expect(new Set(titleBoxes(input)).size).toBeGreaterThan(1);
    const r = fixConsistency(input);
    expect(r.verify.ok).toBe(true);
    expect(new Set(titleBoxes(r.bytes)).size).toBe(1);
    const deck = reopen(r.bytes);
    // the wide slide 4 box (far left) and the slide 7 box (far right) stay where they were
    const lefts = deck.slides
      .slice(1, 7)
      .map((s) => Math.round(deck.resolveShape(s.shapes[1]!.id).bounds.value!.x / PT));
    expect(lefts[2]).toBe(39);
    expect(lefts[5]).toBe(100);
    expect(new Set([lefts[0], lefts[1], lefts[3], lefts[4]]).size).toBe(1);
    // the closing slide is not a title slide of the content: left alone
    const thanks = deck.resolveShape(shapeOf(deck, 'Thank You')).bounds.value!;
    expect(Math.round(thanks.x / PT)).toBe(486);
    expect(r.fit?.regressions).toEqual([]);
  });

  it('left aligns justified text only when the deck justifies most of its body text', () => {
    const r = fixConsistency(input);
    const deck = reopen(r.bytes);
    const aligns = deck.slides[2]!.shapes[1]!.paragraphs.map(
      (p) => deck.resolveParagraph(p.id).alignment.value,
    );
    expect(aligns.every((a) => a === 'l')).toBe(true);
    expect(r.report.fixed.some((f) => f.reason === 'justified')).toBe(true);
    const off = fixConsistency(input, { justifiedToLeft: false });
    const d2 = reopen(off.bytes);
    expect(d2.resolveParagraph(d2.slides[2]!.shapes[1]!.paragraphs[0]!.id).alignment.value).toBe(
      'just',
    );
  });

  it('is idempotent and runs in Make it professional', async () => {
    const once = fixConsistency(input);
    expect(fixConsistency(once.bytes).changes).toEqual([]);
    const r = await makeProfessional(input);
    expect(r.report.steps.find((s) => s.tool === 'consistency')!.fixed.length).toBeGreaterThan(0);
    expect(new Set(titleBoxes(r.bytes)).size).toBe(1);
    expect(r.verify.ok).toBe(true);
  }, 60_000);
});
