import { describe, expect, it } from 'vitest';
import {
  analyseFooter,
  checkAccessibility,
  checkBrand,
  brandKitFromDeck,
  checkSpelling,
  convertSlideSize,
  FakeProvider,
  fixAlignment,
  fixCanvaExport,
  fixColours,
  fixFonts,
  fixFontSizes,
  fixFooter,
  fixStretchedImages,
  makeProfessional,
} from '../src/index.js';
import type { AiRequest } from '../src/index.js';
import { buildMessyDeck } from './helpers/messy-deck.js';
import {
  buildDeck,
  DEFAULT_LAYOUT,
  sp,
  txBody,
} from '../../pptx-core/test/helpers/deck-builder.js';
import {
  FOOTER_LAYOUT,
  slideNumberPh,
  TITLE_LAYOUT,
} from '../../pptx-core/test/helpers/edit-decks.js';
import { makePng } from '../../pptx-core/test/helpers/images.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { REL } from '../../pptx-core/test/helpers/structure-decks.js';
import { buildA11yDeck } from './helpers/a11y-deck.js';
import { buildOffBrandDeck, buildReferenceDeck } from './helpers/brand-deck.js';
import { buildCanvaDeck, canvaBox } from './helpers/canva-deck.js';
import { judged, judgeProvider } from './helpers/judge.js';
import { rect } from './helpers/slide-size-deck.js';
import { buildSpellingDeck } from './helpers/spelling-deck.js';
import { enGB } from './helpers/speller.js';
import {
  box,
  bodyPh,
  bytesOf,
  para,
  reopen,
  run,
  runIdOf,
  shapeAt,
  slideXml,
  titlePh,
  words,
} from './helpers.js';

const sz = (pt: number): string => ` sz="${pt * 100}"`;
const keepAll = () => judgeProvider(() => ({ decision: 'keep', reason: 'Looks deliberate' }));
const failing = () => new FakeProvider(() => new Error('vendor down'));
const sizeIn = (bytes: Uint8Array, text: string) => {
  const deck = reopen(bytes);
  return deck.resolveRun(runIdOf(deck, text)).size.value;
};

describe('Font sizes with AI', () => {
  const input = bytesOf([
    titlePh(para(run('Plan'))) +
      bodyPh(para(run(`${words(14, 'revenue')}.`))) +
      box(
        para(run('Short line here', sz(28))) + para(run(`${words(14, 'margin')}.`, sz(28))),
        3500000,
      ),
  ]);

  it('applies the role the AI picks and reports it', async () => {
    const p = judgeProvider((it) =>
      it.kind === 'sizeRole'
        ? { decision: 'apply', choice: 'subtitle', reason: 'A subheading' }
        : null,
    );
    const r = await fixFontSizes(input, { provider: p, sensitive: true });
    expect(r.verify.ok).toBe(true);
    expect(sizeIn(r.bytes, 'Short line here')).toBe(24);
    const fixed = r.report.fixed.find((f) => f.text === 'Short line here')!;
    expect(fixed.detail).toMatch(/Subtitle: 28 pt → 24 pt \(AI: A subheading\)/);
    expect(r.report.unsure.some((u) => u.reason === 'role')).toBe(false);
    expect(r.report.ai).toMatchObject({ used: true, providers: ['fake'], failed: false });
    expect(r.report.ai!.usage.inputTokens).toBeGreaterThan(0);
    expect(r.report.ai!.decisions[0]).toMatchObject({
      kind: 'sizeRole',
      outcome: 'fixed',
      choice: 'subtitle',
    });
    expect(p.requests[0]!.sensitive).toBe(true);
    expect(judged(p)[0]!.choices).toEqual(['title', 'subtitle', 'body', 'caption']);
  });

  it('keeps the size when the AI says keep, and stays rules-only on failure or bad choices', async () => {
    const kept = await fixFontSizes(input, { provider: keepAll() });
    expect(sizeIn(kept.bytes, 'Short line here')).toBe(28);
    expect(kept.report.kept.find((k) => k.text === 'Short line here')).toMatchObject({
      reason: 'aiKept',
      detail: 'Kept: Looks deliberate',
    });
    const rules = fixFontSizes(input);
    const down = await fixFontSizes(input, { provider: failing() });
    expect(down.report.ai!.failed).toBe(true);
    expect(down.report.unsure).toEqual(rules.report.unsure);
    const bad = await fixFontSizes(input, {
      provider: judgeProvider(() => ({ decision: 'apply', choice: 'huge' })),
    });
    expect(sizeIn(bad.bytes, 'Short line here')).toBe(28);
    expect(bad.report.ai!.decisions[0]!.source).toBe('default');
  });

  it('sets mixed sizes to the role size when the AI approves', async () => {
    const mixed = bytesOf([
      titlePh(para(run('Plan'))) +
        bodyPh(para(run('Big', sz(28)) + run(` ${words(14, 'x')}.`, sz(20)))),
    ]);
    expect(fixFontSizes(mixed).report.unsure.map((u) => u.reason)).toEqual(['mixedSizes']);
    const r = await fixFontSizes(mixed, {
      provider: judgeProvider(() => ({ decision: 'apply', reason: 'No emphasis intended' })),
    });
    expect(sizeIn(r.bytes, 'Big')).toBe(20);
    expect(r.report.unsure).toEqual([]);
  });

  it('makes no call when nothing is open', async () => {
    const p = keepAll();
    const r = await fixFontSizes(bytesOf([titlePh(para(run('Plan')))]), { provider: p });
    expect(p.requests).toHaveLength(0);
    expect(r.report.ai).toMatchObject({ used: false, calls: 0, decisions: [] });
  });
});

describe('Colours with AI', () => {
  const fill = (hex: string) => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
  const input = bytesOf([
    titlePh(para(run('Results'))) +
      shapeAt(
        21,
        { x: 0, y: 2000000, cx: 3000000, cy: 600000 },
        {
          paras: para(run('Magenta words', '', fill('600060'))),
        },
      ) +
      '<p:grpSp><p:nvGrpSpPr><p:cNvPr id="90" name="Logo group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
      shapeAt(91, { x: 0, y: 6000000, cx: 100000, cy: 100000 }, { extra: fill('4472C5') }) +
      '</p:grpSp>',
  ]);

  it('maps an accent the AI calls an error and keeps one it calls deliberate', async () => {
    const p = judgeProvider((it) =>
      it.facts.inGroup
        ? { decision: 'keep', reason: 'Part of the logo' }
        : { decision: 'apply', reason: 'Stray colour' },
    );
    const r = await fixColours(input, { provider: p });
    expect(r.verify.ok).toBe(true);
    const deck = reopen(r.bytes);
    expect(deck.resolveRun(runIdOf(deck, 'Magenta words')).colour.value!.ref.kind).toBe('scheme');
    expect(r.report.fixed.map((f) => f.detail)).toEqual([
      expect.stringMatching(/\(AI: Stray colour\)$/),
    ]);
    expect(r.report.kept.find((k) => k.reason === 'aiKept')!.detail).toBe('Kept: Part of the logo');
    expect(r.report.unsure).toEqual([]);
    expect(judged(p).map((i) => i.kind)).toEqual(['colourAccent', 'colourAccent']);
  });

  it('asks nothing when mapping is off and is rules-only on failure', async () => {
    const p = keepAll();
    await fixColours(input, { provider: p, map: false, palette: 'ocean' }).catch(() => undefined);
    expect(p.requests).toHaveLength(0);
    const down = await fixColours(input, { provider: failing() });
    expect(down.report.unsure).toEqual(fixColours(input).report.unsure);
  });
});

describe('Alignment with AI', () => {
  const at = (id: number, x: number, y: number, cx = 2000000, cy = 1000000) =>
    shapeAt(id, { x, y, cx, cy });
  const input = bytesOf([
    at(50, 9500000, 5800000, 1000000, 500000) +
      at(51, 9570000, 6400000, 1000000, 400000) +
      at(30, 1000000, 3000000, 1500000) +
      at(31, 3000000, 3000000, 1500000) +
      at(32, 5300000, 3000000, 1500000),
  ]);

  it('lines up a near miss and evens out gaps the AI approves', async () => {
    const r = await fixAlignment(input, {
      provider: judgeProvider(() => ({ decision: 'apply', reason: 'Sloppy placement' })),
    });
    expect(r.verify.ok).toBe(true);
    const deck = reopen(r.bytes);
    expect(deck.resolveShape('s1-50').bounds.value!.x).toBe(
      deck.resolveShape('s1-51').bounds.value!.x,
    );
    const g = [30, 31, 32].map((n) => deck.resolveShape(`s1-${n}`).bounds.value!);
    expect(g[1]!.x - (g[0]!.x + g[0]!.cx)).toBe(g[2]!.x - (g[1]!.x + g[1]!.cx));
    expect(r.report.unsure).toEqual([]);
    expect(r.report.ai!.decisions.map((d) => [d.kind, d.outcome])).toEqual([
      ['alignGaps', 'fixed'],
      ['alignNearMiss', 'fixed'],
    ]);
  });

  it('keeps both in place when the AI says keep', async () => {
    const r = await fixAlignment(input, { provider: keepAll() });
    expect(r.changes).toEqual([]);
    expect(r.report.kept.map((k) => k.reason)).toEqual(['aiKept', 'aiKept']);
  });
});

describe('Stretched images, Slide numbers, 4:3 to 16:9 with AI', () => {
  it('restores a heavy stretch the AI calls an error', async () => {
    const tree =
      '<p:pic><p:nvPicPr><p:cNvPr id="14" name="Band"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>' +
      '<p:blipFill><a:blip r:embed="rIdTiny"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
      '<p:spPr><a:xfrm><a:off x="0" y="1000000"/><a:ext cx="4000000" cy="600000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';
    const input = patch(buildDeck({ slides: [{ xml: slideXml(tree) }] }))
      .add('ppt/media/image2.png', makePng(1200, 1200, { noise: false }))
      .defaultType('png', 'image/png')
      .rel('ppt/slides/slide1.xml', 'rIdTiny', REL.image, '../media/image2.png')
      .bytes();
    expect(fixStretchedImages(input).report.unsure.map((u) => u.reason)).toEqual(['heavyStretch']);
    const p = judgeProvider(() => ({ decision: 'apply', reason: 'A photo, not a band' }));
    const r = await fixStretchedImages(input, { provider: p });
    expect(r.verify.ok).toBe(true);
    const b = reopen(r.bytes).resolveShape('s1-14').bounds.value!;
    expect(b.cx).toBe(b.cy);
    expect(r.report.fixed[0]!.detail).toMatch(/AI: A photo, not a band/);
    expect(judged(p)[0]!.facts.stretchedBy).toBeGreaterThan(0.5);
    const kept = await fixStretchedImages(input, { provider: keepAll() });
    expect(kept.changes).toEqual([]);
    expect(kept.report.kept[0]!.reason).toBe('aiKept');
  });

  it('skips slides the AI judges title or section slides', async () => {
    const t = (text: string) =>
      sp({ id: 2, name: 'Title', ph: { type: 'title' }, inner: txBody(para(run(text))) });
    const body = bodyPh(para(run(words(20, 'detail'))));
    const input = buildDeck({
      layouts: [FOOTER_LAYOUT, TITLE_LAYOUT, DEFAULT_LAYOUT],
      slides: [
        { xml: slideXml(t('Welcome') + body + slideNumberPh(3, 1)), layout: 0 },
        { xml: slideXml(t('Part two')), layout: 0 },
        { xml: slideXml(t('Numbers') + body), layout: 0 },
        { xml: slideXml(t('Thank you')), layout: 0 },
      ],
    });
    const p = judgeProvider((it) =>
      it.facts.title === 'Part two'
        ? { decision: 'apply', reason: 'A section divider' }
        : { decision: 'keep', reason: 'A content slide' },
    );
    const r = await fixFooter(input, { slideNumber: true, provider: p });
    expect(r.verify.ok).toBe(true);
    expect(judged(p).map((i) => i.slide)).toEqual([2, 4]);
    expect(analyseFooter(reopen(r.bytes)).slides.map((s) => s.slideNumber)).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect(r.report.kept.find((k) => k.slide === 2)!.detail).toMatch(
      /Title slide.*\(AI: A section divider\)/,
    );
    const rules = fixFooter(input, { slideNumber: true });
    expect(analyseFooter(reopen(rules.bytes)).slides.map((s) => s.slideNumber)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    // nothing asked when title slides are not skipped
    const q = keepAll();
    await fixFooter(input, { slideNumber: true, skipTitleSlides: false, provider: q });
    expect(q.requests).toHaveLength(0);
  });

  it('moves a shape pushed off the slide back inside when the AI approves', async () => {
    const input = buildDeck({
      slides: [{ xml: slideXml(rect(4, 11000000, 1000000, 1000000, 500000)) }],
    });
    expect(convertSlideSize(input, { to: '4:3' }).report.unsure.map((u) => u.reason)).toEqual([
      'offSlide',
    ]);
    const r = await convertSlideSize(input, {
      to: '4:3',
      provider: judgeProvider(() => ({ decision: 'apply', reason: 'Should be visible' })),
    });
    expect(r.verify.ok).toBe(true);
    const b = reopen(r.bytes).resolveShape('s1-4').bounds.value!;
    expect(b.x + b.cx).toBeLessThanOrEqual(9144000);
    expect(b.cx).toBe(1000000);
    expect(r.report.fixed.find((f) => f.reason === 'movedInside')!.detail).toMatch(
      /AI: Should be visible/,
    );
    expect(r.report.unsure).toEqual([]);
    const kept = await convertSlideSize(input, { to: '4:3', provider: keepAll() });
    expect(kept.report.kept.map((k) => k.reason)).toEqual(['aiKept']);
  });
});

describe('Canva/Google exports with AI', () => {
  const line = (id: number, y: number, text: string, o: Parameters<typeof canvaBox>[6] = {}) =>
    canvaBox(id, 600000, y, [text], 'Open Sans', 1800, { cy: 300000, ...o });

  it('merges lines of different widths when the AI says they belong together', async () => {
    const input = buildDeck({
      slides: [
        { xml: slideXml(line(2, 1000000, 'Line one') + line(3, 1300000, 'Two', { cx: 3000000 })) },
      ],
    });
    const opts = { fontNames: false, titles: false } as const;
    expect(fixCanvaExport(input, opts).report.unsure.map((u) => u.reason)).toEqual(['mergeWidths']);
    const r = await fixCanvaExport(input, {
      ...opts,
      provider: judgeProvider(() => ({ decision: 'apply', reason: 'One sentence' })),
    });
    expect(r.verify.ok).toBe(true);
    expect(reopen(r.bytes).slides[0]!.shapes).toHaveLength(1);
    expect(r.report.fixed[0]).toMatchObject({ reason: 'linesMerged' });
    expect(r.report.fixed[0]!.detail).toMatch(/AI: One sentence/);
    const kept = await fixCanvaExport(input, { ...opts, provider: keepAll() });
    expect(reopen(kept.bytes).slides[0]!.shapes).toHaveLength(2);
    expect(kept.report.kept.map((k) => k.reason)).toEqual(['aiKept']);
    expect(kept.offThemeFonts).toEqual(r.offThemeFonts);
  });
  it('makes low text the title when the AI says it is the title', async () => {
    const input = buildCanvaDeck();
    const p = judgeProvider((it) =>
      it.kind === 'canvaTitle' ? { decision: 'apply', reason: 'It names the slide' } : null,
    );
    const r = await fixCanvaExport(input, { provider: p });
    expect(r.verify.ok).toBe(true);
    expect(reopen(r.bytes).getShape('s2-8').placeholder?.type).toBe('title');
    expect(r.report.fixed.find((f) => f.id === 's2-8')).toMatchObject({ reason: 'titleSet' });
    expect(r.report.unsure.some((u) => u.reason === 'lowOnSlide')).toBe(false);
  });
});

describe('Accessibility with AI', () => {
  it('explains link text and moves a fine reading order to kept, never rewriting', async () => {
    const input = buildA11yDeck();
    const rules = checkAccessibility(input);
    const p = judgeProvider((it) =>
      it.kind === 'readingOrder'
        ? { decision: 'keep', reason: 'The title still reads first in practice' }
        : { decision: 'apply', reason: 'Say where the link goes' },
    );
    const r = await checkAccessibility(input, { provider: p });
    expect(r.bytes).toEqual(rules.bytes);
    expect(
      judged(p)
        .map((i) => i.kind)
        .sort(),
    ).toEqual(['linkText', 'readingOrder']);
    expect(r.issues.some((i) => i.rule === 'reading-order')).toBe(false);
    expect(r.report.kept.find((k) => k.reason === 'aiKept')!.detail).toMatch(/title still reads/);
    const link = r.issues.find((i) => i.rule === 'link-text')!;
    expect(link.detail).toMatch(/\(AI: Say where the link goes\)$/);
    expect(r.issues.length).toBe(rules.issues.length - 1);
  });
});

describe('Spelling and Brand with AI (report only)', () => {
  it('marks names to keep and puts the AI pick first', async () => {
    const input = buildSpellingDeck();
    const p = judgeProvider((it) =>
      it.facts.word === 'Teh'
        ? { decision: 'keep', reason: 'A product name' }
        : { decision: 'apply', choice: it.choices![it.choices!.length - 1]!, reason: 'Typo' },
    );
    const r = await checkSpelling(input, { speller: enGB, provider: p });
    const teh = r.items.find((i) => i.text === 'Teh')!;
    expect(teh.ai).toEqual({ decision: 'keep', reason: 'A product name' });
    const rec = r.items.find((i) => i.text === 'recieve')!;
    expect(rec.ai!.decision).toBe('apply');
    expect(rec.suggestions[0]!.label).toBe(rec.ai!.choice);
    expect(r.ai!.decisions.map((d) => d.outcome).sort()).toEqual(['fixed', 'kept']);
    expect(judged(p).every((i) => i.kind === 'spelling')).toBe(true);
    const down = await checkSpelling(input, { speller: enGB, provider: failing() });
    expect(down.items.every((i) => !i.ai)).toBe(true);
    expect(down.ai!.failed).toBe(true);
  });

  it('adds the AI view to brand deviations', async () => {
    const kit = brandKitFromDeck(buildReferenceDeck());
    const input = buildOffBrandDeck();
    const rules = checkBrand(input, kit);
    const r = await checkBrand(input, kit, {
      provider: judgeProvider((it) =>
        it.facts.rule === 'font'
          ? { decision: 'keep', reason: 'A quote style' }
          : { decision: 'apply', reason: 'Off brand' },
      ),
    });
    expect(r.deviations.map((d) => d.detail)).toEqual(rules.deviations.map((d) => d.detail));
    expect(r.deviations.find((d) => d.rule === 'font')!.ai).toEqual({
      decision: 'keep',
      reason: 'A quote style',
    });
    expect(r.ai!.decisions).toHaveLength(rules.deviations.length);
  });
});

describe('Fix fonts with the provider option', () => {
  it('accepts provider (same name as the other tools) and reports ai', async () => {
    const input = bytesOf([titlePh(para(run('Plan'))) + bodyPh(para(run(words(12, 'body'))))]);
    const p = judgeProvider(
      () => null,
      (req) => (req.task === 'reviewFontFix' ? { findings: [] } : { items: [] }),
    );
    const r = await fixFonts(input, { provider: p, sensitive: false });
    expect(r.report.ai).toMatchObject({ used: true, providers: ['fake'] });
    expect(p.requests.every((q) => q.sensitive === false)).toBe(true);
    const noReview = judgeProvider(() => null);
    await fixFonts(input, { provider: noReview, review: false });
    expect(noReview.requests.some((q) => q.task === 'reviewFontFix')).toBe(false);
    expect((await fixFonts(input)).report.ai).toBeUndefined();
  });
});

describe('Make it professional with AI', { timeout: 60_000 }, () => {
  const review = (out: unknown) => (req: AiRequest) =>
    req.task === 'reviewFix'
      ? out
      : req.task === 'reviewFontFix'
        ? { findings: [] }
        : { items: [] };

  it('passes the provider to the steps and makes one final review call', async () => {
    const input = buildMessyDeck();
    const p = judgeProvider(
      () => ({ decision: 'keep', reason: 'Looks deliberate' }),
      review({ summary: 'Fonts and sizes are now consistent.', revert: [] }),
    );
    const r = await makeProfessional(input, { provider: p, sensitive: false });
    expect(r.verify.ok).toBe(true);
    expect(p.requests.filter((q) => q.task === 'reviewFix')).toHaveLength(1);
    expect(p.requests.some((q) => q.task === 'reviewFontFix')).toBe(false);
    expect(p.requests.every((q) => q.sensitive === false)).toBe(true);
    const ai = r.report.ai!;
    expect(ai.summary).toBe('Fonts and sizes are now consistent.');
    expect(ai.reverted).toEqual([]);
    expect(ai.calls).toBe(p.requests.length);
    expect(ai.providers).toEqual(['fake']);
    expect(ai.decisions.length).toBeGreaterThan(0);
    const brief = p.requests.find((q) => q.task === 'reviewFix')!.input as { steps: unknown[] };
    expect(brief.steps.length).toBe(8);
    expect((await makeProfessional(input)).report.ai).toBeUndefined();
  });

  it('reverts a step the review rejects by re-running without it, with no new calls', async () => {
    const input = buildMessyDeck();
    const p = judgeProvider(
      () => ({ decision: 'keep' }),
      review({
        summary: 'Mostly good.',
        revert: [
          { step: 'alignment', reason: 'The moves broke a deliberate layout' },
          { step: 'offSlide', reason: 'no changes there' },
        ],
      }),
    );
    const base = await makeProfessional(input);
    const r = await makeProfessional(input, { provider: p });
    const calls = p.requests.length;
    expect(r.verify.ok).toBe(true);
    expect(r.report.ai!.reverted).toEqual([
      { step: 'alignment', reason: 'The moves broke a deliberate layout' },
    ]);
    expect(r.report.ai!.calls).toBe(calls);
    expect(r.report.ai!.notes.join(' ')).toMatch(/ignored/);
    const align = r.report.steps.find((s) => s.tool === 'alignment')!;
    expect(align.status).toBe('off');
    expect(align.notes[0]).toMatch(/Undone after the AI review/);
    const moved = base.report.steps.find((s) => s.tool === 'alignment')!.fixed[0]!.id;
    expect(reopen(r.bytes).resolveShape(moved).bounds.value).toEqual(
      reopen(input).resolveShape(moved).bounds.value,
    );
  });

  it('past the run deadline asks nothing more and skips the final review', async () => {
    const input = buildMessyDeck();
    const p = Object.assign(
      judgeProvider(() => ({ decision: 'apply' }), review({ summary: 'x', revert: [] })),
      { deadline: { at: 0, now: () => 1 } },
    );
    const r = await makeProfessional(input, { provider: p });
    expect(r.verify.ok).toBe(true);
    expect(p.requests.filter((q) => q.task === 'judgeItems' || q.task === 'reviewFix')).toEqual([]);
    expect(r.report.ai!.notes.join(' ')).toMatch(/review: skipped, the run ran out of time/);
    expect(r.report.ai!.failed).toBe(false);
  });

  it('keeps the steps when the review fails or answers badly', async () => {
    const input = buildMessyDeck();
    for (const out of [{ summary: 1 }, new Error('down')]) {
      const p = judgeProvider(
        () => ({ decision: 'keep' }),
        (req) => {
          if (req.task === 'reviewFix' && out instanceof Error) throw out;
          return review(out)(req);
        },
      );
      const r = await makeProfessional(input, { provider: p });
      expect(r.verify.ok).toBe(true);
      expect(r.report.ai!.summary).toBe('');
      expect(r.report.ai!.reverted).toEqual([]);
      expect(r.report.ai!.notes.join(' ')).toMatch(/review: AI (output invalid|provider failed)/);
    }
  });
});
