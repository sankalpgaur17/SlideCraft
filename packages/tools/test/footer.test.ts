import { describe, expect, it } from 'vitest';
import { analyseFooter, fixFooter, planFooter, ToolError } from '../src/index.js';
import {
  buildDeck,
  DEFAULT_LAYOUT,
  DEFAULT_MASTER,
  sp,
  txBody,
} from '../../pptx-core/test/helpers/deck-builder.js';
import {
  FOOTER_LAYOUT,
  footerPh,
  slideNumberPh,
  TITLE_LAYOUT,
} from '../../pptx-core/test/helpers/edit-decks.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { timing } from '../../pptx-core/test/helpers/structure-decks.js';
import { para, reopen, run } from './helpers.js';

const title = (type = 'title') =>
  sp({ id: 2, name: 'Title', ph: { type }, inner: txBody(para(run('Heading'))) });

/** 1: title slide; 2: number + footer "Old"; 3: nothing; 4: layout without footer placeholders. */
const deckBytes = (): Uint8Array =>
  buildDeck({
    layouts: [FOOTER_LAYOUT, TITLE_LAYOUT, DEFAULT_LAYOUT],
    slides: [
      { xml: slideXml(title('ctrTitle')), layout: 1 },
      { xml: slideXml(title() + slideNumberPh(3, 2) + footerPh(4, 'Old')), layout: 0 },
      { xml: slideXml(title()), layout: 0 },
      { xml: slideXml(title()), layout: 2 },
    ],
  });

describe('analyseFooter', () => {
  it('reads footer elements, title slides and layout placeholders', () => {
    const a = analyseFooter(reopen(deckBytes()));
    expect(a.counts).toEqual({ slideNumber: 1, footer: 1, date: 0 });
    expect(a.slides.map((s) => [s.slide, s.title, s.slideNumber, s.footer])).toEqual([
      [1, true, false, null],
      [2, false, true, 'Old'],
      [3, false, false, null],
      [4, false, false, null],
    ]);
    expect(a.slides[2]!.layoutHas).toEqual({ slideNumber: true, footer: true, date: true });
    expect(a.slides[3]!.layoutHas).toEqual({ slideNumber: false, footer: false, date: false });
  });

  it('validates options', () => {
    const deck = reopen(deckBytes());
    expect(() => planFooter(deck, {})).toThrow(ToolError);
    expect(() => planFooter(deck, { date: true, slides: [9] })).toThrow(/existing slide/);
    expect(() => planFooter(deck, { footerText: 'a\nb' })).toThrow(/one line/);
    expect(planFooter(deck, { date: true, slides: [3, 2, 3], skipTitleSlides: false })).toEqual([
      { op: 'setFooterElements', slides: [2, 3], skipTitleSlides: false, date: true },
    ]);
  });
});

describe('fixFooter', () => {
  it('adds slide numbers and footer text, skipping the title slide, and verifies', () => {
    const input = deckBytes();
    const copy = input.slice();
    const result = fixFooter(input, { slideNumber: true, footerText: 'Acme confidential' });
    expect(input).toEqual(copy);
    expect(result.verify.ok).toBe(true);
    const after = analyseFooter(reopen(result.bytes));
    expect(after.slides.map((s) => [s.slideNumber, s.footer])).toEqual([
      [false, null],
      [true, 'Acme confidential'],
      [true, 'Acme confidential'],
      [true, 'Acme confidential'],
    ]);
    const r = result.report;
    expect(r.fixed.map((f) => [f.slide, f.reason, f.text])).toEqual([
      [2, 'footerText', 'Acme confidential'],
      [3, 'added', 'Slide number'],
      [3, 'added', 'Footer'],
      [4, 'added', 'Slide number'],
      [4, 'added', 'Footer'],
    ]);
    expect(r.kept.map((k) => [k.slide, k.reason, k.text])).toEqual([
      [1, 'titleSlide', 'Slide number'],
      [1, 'titleSlide', 'Footer'],
    ]);
    expect(r.notes).toEqual([
      'Slide 4: the layout has no slide number placeholder; placed at the master position',
      'Slide 4: the layout has no footer placeholder; placed at the master position',
    ]);
  });

  it('is idempotent and removes elements', () => {
    const first = fixFooter(deckBytes(), { slideNumber: true, date: true });
    const second = fixFooter(first.bytes, { slideNumber: true, date: true });
    expect(second.changes).toEqual([]);
    expect(second.report.fixed).toEqual([]);
    const removed = fixFooter(first.bytes, {
      slideNumber: false,
      footerText: null,
      slides: [2, 3],
    });
    expect(removed.verify.ok).toBe(true);
    expect(removed.report.fixed.map((f) => [f.slide, f.reason, f.text])).toEqual([
      [2, 'removed', 'Slide number'],
      [2, 'removed', 'Footer'],
      [3, 'removed', 'Slide number'],
    ]);
    expect(analyseFooter(reopen(removed.bytes)).counts).toEqual({
      slideNumber: 1,
      footer: 0,
      date: 3,
    });
  });

  it('declares only the placeholder kinds it changes and edits only p:hf on masters', () => {
    const conf =
      '<p:sp><p:nvSpPr><p:cNvPr id="40" name="Confidential"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr>' +
      '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Confidential</a:t></a:r></a:p></p:txBody></p:sp>';
    const input = buildDeck({
      master: DEFAULT_MASTER.replace('<p:sp>', `${conf}<p:sp>`),
      layouts: [FOOTER_LAYOUT],
      slides: [{ xml: slideXml(title()), layout: 0 }],
    });
    const result = fixFooter(input, { slideNumber: true });
    expect(result.verify.ok).toBe(true);
    expect(result.expectations.footerTypes).toEqual(new Set(['sldNum']));
    expect(fixFooter(input, { footerText: 'x', date: false }).expectations.footerTypes).toEqual(
      new Set(['ftr', 'dt']),
    );
    // the master changes only in its header/footer flags (the part is re-serialised)
    const MASTER = '/ppt/slideMasters/slideMaster1.xml';
    const withoutHf = (b: Uint8Array): string =>
      new TextDecoder()
        .decode(reopen(b).pkg.getBytes(MASTER))
        .replace(/<p:hf\b[^>]*\/>|<p:hf\b[^>]*>.*?<\/p:hf>/, '')
        .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)));
    expect(withoutHf(result.bytes)).toBe(withoutHf(input));
  });

  it.each([
    ['scanned', 'spid="3"'],
    ['unusual form, caught by the engine note', 'spid="&#51;"'],
  ])('never removes an animated footer placeholder (%s)', (_, target) => {
    const animated = (n: number) =>
      slideXml(title() + slideNumberPh(3, n) + footerPh(4, 'Old')).replace(
        '</p:sld>',
        `${timing([3]).replace('spid="3"', target)}</p:sld>`,
      );
    const bytes = buildDeck({
      layouts: [FOOTER_LAYOUT],
      slides: [
        { xml: animated(1), layout: 0 },
        { xml: slideXml(title() + slideNumberPh(3, 2) + footerPh(4, 'Old')), layout: 0 },
      ],
    });
    const out = fixFooter(bytes, { slideNumber: false, footerText: null });
    expect(out.verify.ok).toBe(true);
    const deck = reopen(out.bytes);
    expect(new TextDecoder().decode(deck.partBytes(deck.slides[0]!.partName))).toMatch(/timing/);
    expect(analyseFooter(deck).slides.map((s) => [s.slideNumber, s.footer])).toEqual([
      [true, 'Old'],
      [false, null],
    ]);
    expect(out.report.kept.map((k) => [k.slide, k.reason])).toEqual([[1, 'animated']]);
    expect(out.report.fixed.map((f) => [f.slide, f.reason])).toEqual([
      [2, 'removed'],
      [2, 'removed'],
    ]);
  });
});

describe('fixFooter: hand-typed numbers, covered text and empty decks', () => {
  const box = (id: number, text: string, x: number, y: number, cx: number, cy: number) =>
    sp({ id, name: `Text ${id}`, xfrm: { x, y, cx, cy }, inner: txBody(para(run(text))) });
  const one = (extra: string) =>
    buildDeck({ layouts: [FOOTER_LAYOUT], slides: [{ xml: slideXml(title() + extra) }] });

  it('adds no second number to a slide that shows a hand-typed one', () => {
    const r = fixFooter(one(box(9, '1', 8229600, 6400800, 548640, 365760)), {
      slideNumber: true,
      skipTitleSlides: false,
    });
    expect(analyseFooter(reopen(r.bytes)).counts.slideNumber).toBe(0);
    expect(r.report.kept.map((k) => [k.id, k.reason])).toEqual([['s1-9', 'handTypedNumber']]);
    // a number elsewhere on the slide (e.g. "1" in the body) is not a slide number
    const mid = fixFooter(one(box(9, '1', 3000000, 3000000, 548640, 365760)), {
      slideNumber: true,
      skipTitleSlides: false,
    });
    expect(analyseFooter(reopen(mid.bytes)).counts.slideNumber).toBe(1);
  });

  it('leaves a footer out where it would cover text already on the slide', () => {
    const plain = fixFooter(one(''), { footerText: 'Confidential', skipTitleSlides: false });
    const out = reopen(plain.bytes);
    const placed = out.slides[0]!.shapes.find((s) => s.placeholder?.type === 'ftr')!;
    const b = out.resolveShape(placed.id).bounds.value!;
    const covered = one(
      box(9, 'Source: audited accounts for the year to 31 March 2026', 0, b.y, 9144000, b.cy),
    );
    const r = fixFooter(covered, { footerText: 'Confidential', skipTitleSlides: false });
    expect(analyseFooter(reopen(r.bytes)).counts.footer).toBe(0);
    expect(r.report.unsure.map((u) => [u.id, u.reason])).toEqual([['slide:1', 'wouldOverlap']]);
  });

  it('accepts a deck without slides and changes nothing', () => {
    const empty = buildDeck({ slides: [] });
    const r = fixFooter(empty, { slideNumber: true });
    expect(r.report.fixed).toEqual([]);
    expect(r.report.notes).toContain('The deck has no slides, so there was nothing to change');
  });
});
