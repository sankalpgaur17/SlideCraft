import { describe, expect, it } from 'vitest';
import type { Deck } from '@slidecraft/pptx-core';
import {
  analyseFontSizes,
  estimateFit,
  fitRegressions,
  fitSnapshotOf,
  fixAlignment,
  fixCanvaExport,
  fixFonts,
  fixFontSizes,
  limitSizesToFit,
  makeProfessional,
} from '../src/index.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { buildCanvaDeck } from './helpers/canva-deck.js';
import {
  buildLongTitleDeck,
  buildRoomyDeck,
  buildTightDeck,
  TIGHT_HEADINGS,
} from './helpers/fit-deck.js';
import { buildMessyDeck } from './helpers/messy-deck.js';
import { bytesOf, para, reopen, run, runIdOf, tbox, words } from './helpers.js';

const regressed = (input: Uint8Array, output: Uint8Array) =>
  fitRegressions(fitSnapshotOf(input), fitSnapshotOf(output));

const runOf = (deck: Deck, text: string) => deck.resolveRun(runIdOf(deck, text));

describe('fit guard: Make it professional on a deck with tight boxes', () => {
  it('makes no text overflow, wrap or overlap, and keeps the card grid alike', async () => {
    const input = buildTightDeck();
    const r = await makeProfessional(input);
    expect(r.fit.regressions).toEqual([]);
    expect(regressed(input, r.bytes)).toEqual([]);
    const before = reopen(input);
    const after = reopen(r.bytes);
    // no heading grew past what its box holds, and none wraps
    for (const h of TIGHT_HEADINGS) {
      const id = runIdOf(after, h).split('/')[0]!;
      const e = estimateFit(after, id)!;
      const was = estimateFit(before, id)!;
      if (was.fits) expect(e.fits).toBe(true);
      if (was.lines === 1) expect(e.lines).toBe(1);
    }
    // the eight headings still look alike (one size, one font)
    const looks = new Set(
      TIGHT_HEADINGS.map((h) => {
        const x = runOf(after, h);
        return `${x.size.value}|${x.effectiveFont.value}`;
      }),
    );
    expect(looks.size).toBe(1);
    // text the type scale wanted bigger, but that would not fit, is listed for review
    const sizes = r.report.steps.find((s) => s.tool === 'fontSizes')!;
    const left = sizes.unsure.filter((u) => u.reason === 'wouldNotFit');
    expect(left.length).toBeGreaterThan(0);
    expect(left[0]!.detail).toMatch(/would not fit its box/);
    expect(r.verify.ok).toBe(true);
  });

  it('still normalises sizes where there is room', async () => {
    const input = buildRoomyDeck();
    const r = await makeProfessional(input);
    expect(r.fit.regressions).toEqual([]);
    expect(regressed(input, r.bytes)).toEqual([]);
    const after = reopen(r.bytes);
    expect(runOf(after, 'Quarterly review').size.value).toBe(32);
    expect(
      runOf(
        after,
        'Margins held steady while we kept investing in the products our customers ask for',
      ).size.value,
    ).toBe(20);
    const sizes = r.report.steps.find((s) => s.tool === 'fontSizes')!;
    expect(sizes.unsure.filter((u) => u.reason === 'wouldNotFit')).toEqual([]);
    expect(sizes.fixed.length).toBeGreaterThan(0);
  });

  it('grows a long title only as far as its one-line box allows', async () => {
    const input = buildLongTitleDeck();
    const r = await makeProfessional(input);
    expect(regressed(input, r.bytes)).toEqual([]);
    const title = 'Built inside Databricks, around limits we know';
    const after = reopen(r.bytes);
    expect(runOf(after, title).size.value).toBeLessThan(32);
    expect(estimateFit(after, runIdOf(after, title).split('/')[0]!)!.lines).toBe(1);
  });
});

describe('fit guard: Font sizes', () => {
  it('grows text part of the way when the full size would not fit', () => {
    // 12 pt body text in a box that holds it up to about 19 pt
    const input = bytesOf([
      tbox(
        5,
        { x: 40, y: 300, w: 500, h: 80 },
        para(run(`${words(20, 'revenue')}.`, ' sz="1200"')),
      ),
    ]);
    const deck = reopen(input);
    const a = analyseFontSizes(deck);
    limitSizesToFit(deck, a);
    const p = a.paragraphs[0]!;
    expect(p.status).toBe('fix');
    expect(p.target).toBeGreaterThan(12);
    expect(p.target).toBeLessThan(20);
    expect(p.wanted).toBe(20);
    const r = fixFontSizes(input);
    expect(r.report.fixed[0]!.detail).toMatch(/the largest that fits; 20 pt would not/);
    expect(regressed(input, r.bytes)).toEqual([]);
  });

  it('leaves out shapes it is asked to, and keeps boxes drawn like them alike', () => {
    const input = buildRoomyDeck();
    const r = fixFontSizes(input, { exclude: new Set(['s1-2']) });
    const after = reopen(r.bytes);
    // the excluded title stays, and so does the other slide's title in the same kind of box
    expect(runOf(after, 'Quarterly review').size.value).toBe(20);
    expect(runOf(after, 'Next steps').size.value).toBe(20);
    expect(r.report.fixed.some((f) => f.text === 'Quarterly review')).toBe(false);
    expect(r.report.kept.find((k) => k.text === 'Next steps')).toMatchObject({ reason: 'alike' });
    // body text is still sized
    expect(
      runOf(
        after,
        'Margins held steady while we kept investing in the products our customers ask for',
      ).size.value,
    ).toBe(20);
  });

  it('gives alike boxes one size even when their roles differ', () => {
    const tight = 'wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"';
    const card = (id: number, x: number, t: string) =>
      tbox(id, { x, y: 200, w: 122, h: 115 }, para(run(t, ' sz="1300"')), tight);
    const input = bytesOf([
      card(
        5,
        40,
        'Excel to notebook to SOP Phases A to D. Month-end freeze dates typed into code.',
      ) + card(6, 200, 'Requests come to the team. Excel breaks above ten lakh rows.'),
    ]);
    const after = reopen(fixFontSizes(input).bytes);
    const a = after.resolveRun('s1-5/p0/r0').size.value;
    expect(after.resolveRun('s1-6/p0/r0').size.value).toBe(a);
  });
});

describe('fit guard: Fix fonts', () => {
  it('gives card headings the narrower body font instead of a wider heading font', async () => {
    const input = buildTightDeck();
    const r = await fixFonts(input, { choice: { heading: 'Verdana', body: 'Calibri' } });
    expect(regressed(input, r.bytes)).toEqual([]);
    expect(r.fit.regressions).toEqual([]);
    expect(r.fit.excluded.length).toBeGreaterThan(0);
    const after = reopen(r.bytes);
    expect(runOf(after, '4  SOP Run Center').effectiveFont.value).toBe('Calibri');
  });

  it('keeps the old font when no suggested font fits, and lists it', async () => {
    const input = buildTightDeck();
    const r = await fixFonts(input, { choice: { heading: 'Verdana', body: 'Verdana' } });
    expect(regressed(input, r.bytes)).toEqual([]);
    const kept = r.report.unsure.filter((u) => u.reason === 'wouldNotFit');
    expect(kept.length).toBeGreaterThan(0);
    expect(runOf(reopen(r.bytes), '4  SOP Run Center').effectiveFont.value).toBe('Calibri');
    // excluded shapes are left alone without a report item of their own
    const ex = await fixFonts(input, {
      choice: { heading: 'Verdana', body: 'Verdana' },
      exclude: new Set(['s1-11']),
    });
    expect(ex.report.kept.filter((k) => k.reason === 'excluded').length).toBeGreaterThan(0);
  });
});

describe('fit guard: Alignment & spacing', () => {
  it('does not move a box onto other text', () => {
    const tight = 'wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"';
    const t = (s: string) => para(run(s, ' sz="1200"'));
    const input = bytesOf([
      tbox(5, { x: 100, y: 100, w: 200, h: 30 }, t('Top box'), tight) +
        tbox(6, { x: 103, y: 200, w: 200, h: 30 }, t('Second box'), tight) +
        tbox(
          7,
          { x: 0, y: 200, w: 102.5, h: 30 },
          para(run('Right-aligned label', ' sz="1200"'), '<a:pPr algn="r"/>'),
          tight,
        ),
    ]);
    const r = fixAlignment(input);
    expect(regressed(input, r.bytes)).toEqual([]);
    expect(r.report.unsure.map((u) => [u.id, u.reason])).toContainEqual(['s1-6', 'wouldOverlap']);
    expect(r.fit!.excluded.map((x) => x.shapeId)).toContain('s1-6');
  });
});

describe('fit guard: every tool on generated decks', () => {
  const decks: Array<[string, () => Uint8Array]> = [
    ['tight', buildTightDeck],
    ['roomy', buildRoomyDeck],
    ['long title', buildLongTitleDeck],
    ['messy', () => buildMessyDeck()],
    ['canva', buildCanvaDeck],
  ];
  const tools: Array<[string, (b: Uint8Array) => Promise<Uint8Array>]> = [
    ['font sizes', async (b) => fixFontSizes(b).bytes],
    ['fonts', async (b) => (await fixFonts(b)).bytes],
    ['alignment', async (b) => fixAlignment(b).bytes],
    ['canva', async (b) => fixCanvaExport(b).bytes],
    ['make it professional', async (b) => (await makeProfessional(b)).bytes],
  ];
  for (const [deckName, build] of decks)
    it(`${deckName}: no tool makes text overflow, wrap or overlap`, async () => {
      const input = build();
      for (const [toolName, tool] of tools) {
        const out = await tool(input);
        expect({ tool: toolName, regressions: regressed(input, out) }).toEqual({
          tool: toolName,
          regressions: [],
        });
      }
    });

  it('Fix Canva exports leaves excluded boxes unmerged', () => {
    const input = buildCanvaDeck();
    const all = fixCanvaExport(input);
    expect(all.report.fixed.some((f) => f.reason === 'linesMerged')).toBe(true);
    const r = fixCanvaExport(input, { exclude: new Set(['s1-3', 's1-2']) });
    expect(r.report.fixed.some((f) => f.reason === 'linesMerged')).toBe(false);
    expect(r.report.fixed.some((f) => f.reason === 'titleSet' && f.slide === 1)).toBe(false);
  });
});

describe('fit gate in Make it professional', () => {
  it('leaves out a slide number that would cover text, and keeps the rest of the step', async () => {
    // slide 2 has a note where the master puts the slide number
    const note = tbox(
      30,
      { x: 680, y: 502, w: 200, h: 24 },
      para(run('Source: finance team', ' sz="1200"')),
    );
    const input = patch(buildMessyDeck())
      .replace('ppt/slides/slide2.xml', '</p:spTree>', `${note}</p:spTree>`)
      .bytes();
    const r = await makeProfessional(input);
    const step = r.report.steps.find((s) => s.tool === 'slideNumbers')!;
    expect(step.status).toBe('done');
    expect(step.unsure).toContainEqual(
      expect.objectContaining({ id: 'slide:2', reason: 'wouldOverlap' }),
    );
    expect(regressed(input, r.bytes)).toEqual([]);
    expect(r.fit.regressions).toEqual([]);
  });
});
