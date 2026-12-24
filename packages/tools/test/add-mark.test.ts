import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import { ToolError } from '../src/index.js';
import { addMark, fallbackOrder, placeAt } from '../src/branding/add-mark.js';
import { buildDeck, slideXml, tbox, titlePh, bodyPh, para, run } from './helpers.js';
import { PNG } from './helpers/convert-deck.js';

const LOGO = { bytes: PNG, contentType: 'image/png' as const };
const deck = (bytes: Uint8Array) => loadDeck(openPackage(bytes));
const W = 12192000;
const H = 6858000;
const body = (extra = '') =>
  titlePh(para(run('Plan'))) + bodyPh(para(run('A point worth making'))) + extra;
// text in the bottom right corner of the slide (pt)
const cornerText = tbox(900, { x: 860, y: 500, w: 90, h: 30 }, para(run('Page 2 of 9')));
const input = (...slides: string[]) =>
  buildDeck({ slides: slides.map((s) => ({ xml: slideXml(s) })) });

const shapesOf = (bytes: Uint8Array, slide: number, name: string) =>
  deck(bytes).slides[slide - 1]!.shapes.filter((s) => s.name === name);
const boundsOf = (bytes: Uint8Array, id: string) => deck(bytes).resolveShape(id).bounds.value!;

describe('placeAt and fallbackOrder', () => {
  it('computes the nine places with a margin', () => {
    const s = { cx: 1000, cy: 600 };
    const m = { cx: 100, cy: 50 };
    expect(placeAt('tl', s, m, 10)).toEqual({ x: 10, y: 10 });
    expect(placeAt('br', s, m, 10)).toEqual({ x: 890, y: 540 });
    expect(placeAt('c', s, m, 10)).toEqual({ x: 450, y: 275 });
    expect(placeAt('tc', s, m, 10)).toEqual({ x: 450, y: 10 });
    expect(placeAt('mr', s, m, 10)).toEqual({ x: 890, y: 275 });
  });
  it('tries the nearest other places first, corners before edge middles', () => {
    expect(fallbackOrder('br')).toEqual(['bl', 'tr', 'tl', 'bc', 'mr', 'ml', 'tc']);
    expect(fallbackOrder('c')).not.toContain('c');
  });
});

describe('addMark: logo', () => {
  const src = input(body(), body(), body());
  const copy = src.slice();
  const r = addMark(src, { logo: LOGO, fileName: 'x.pptx' });

  it('puts a native picture with alt text at the bottom right of every slide, once in the file', () => {
    expect(src).toEqual(copy);
    expect(r.report).toMatchObject({
      kind: 'logo',
      place: 'slides',
      position: 'br',
      slides: [1, 2, 3],
      moved: [],
      skipped: [],
    });
    for (const i of [1, 2, 3]) {
      const [logo] = shapesOf(r.bytes, i, 'Logo');
      expect(logo!.kind).toBe('picture');
      expect(logo!.altText).toBe('Logo');
      const b = boundsOf(r.bytes, logo!.id);
      expect(b.x + b.cx).toBe(W - Math.round(0.3 * 914400));
      expect(b.y + b.cy).toBe(H - Math.round(0.3 * 914400));
      expect(b.cx).toBe(Math.round(W * 0.12));
    }
    const media = openPackage(r.bytes)
      .listParts()
      .filter((p) => p.startsWith('/ppt/media/'));
    expect(media).toHaveLength(1);
    expect(r.verify.ok).toBe(true);
  });

  it('honours position, size, opacity, margin and custom alt text', () => {
    const o = addMark(src, {
      logo: LOGO,
      position: 'tl',
      size: 15,
      opacity: 50,
      margin: 1,
      altText: 'Acme logo',
      avoidOverlap: false,
    });
    const [logo] = shapesOf(o.bytes, 1, 'Logo');
    const b = boundsOf(o.bytes, logo!.id);
    expect([b.x, b.y, b.cx]).toEqual([914400, 914400, Math.round(W * 0.15)]);
    expect(logo!.altText).toBe('Acme logo');
    expect(
      new TextDecoder().decode(openPackage(o.bytes).getBytes('/ppt/slides/slide1.xml')),
    ).toContain('alphaModFix amt="50000"');
  });

  it('marks all but the first slide, or a range', () => {
    expect(addMark(src, { logo: LOGO, slides: { mode: 'allButFirst' } }).report.slides).toEqual([
      2, 3,
    ]);
    const range = addMark(src, { logo: LOGO, slides: { mode: 'range', ranges: '1, 3' } });
    expect(range.report.slides).toEqual([1, 3]);
    expect(shapesOf(range.bytes, 2, 'Logo')).toHaveLength(0);
    expect(() => addMark(src, { logo: LOGO, slides: { mode: 'range', ranges: '9' } })).toThrow(
      ToolError,
    );
  });

  it('moves to the next free corner on slides where the corner is taken, never touching content', () => {
    const s = input(body(), body(cornerText), body());
    const r2 = addMark(s, { logo: LOGO });
    expect(r2.report.position).toBe('br');
    expect(r2.report.moved).toEqual([{ slide: 2, from: 'br', to: 'bl' }]);
    const [logo] = shapesOf(r2.bytes, 2, 'Logo');
    expect(boundsOf(r2.bytes, logo!.id).x).toBe(Math.round(0.3 * 914400));
    // the page text did not move
    const t = (b: Uint8Array) =>
      boundsOf(b, deck(b).slides[1]!.shapes.find((x) => x.name === 'Box 900')!.id);
    expect(t(r2.bytes)).toEqual(t(s));
    expect(r2.verify.ok).toBe(true);
  });

  it('chooses the place that is free on most slides and says so', () => {
    const s = input(body(cornerText), body(cornerText), body());
    const r2 = addMark(s, { logo: LOGO });
    expect(r2.report.position).toBe('bl');
    expect(r2.report.moved).toEqual([{ slide: 3, from: 'bl', to: 'bl' }].slice(0, 0));
    expect(r2.report.notes.join(' ')).toMatch(/Bottom right is taken on most slides/);
  });

  it('can be told to ignore overlap', () => {
    const s = input(body(cornerText));
    const r2 = addMark(s, { logo: LOGO, avoidOverlap: false });
    expect(r2.report.position).toBe('br');
    expect(r2.report.moved).toEqual([]);
  });

  it('skips a slide with no free place and refuses when no slide can take the mark', () => {
    const everywhere = [
      cornerText,
      tbox(901, { x: 10, y: 500, w: 90, h: 30 }, para(run('Left foot'))),
      tbox(902, { x: 860, y: 8, w: 90, h: 30 }, para(run('Top right'))),
      tbox(903, { x: 10, y: 8, w: 90, h: 30 }, para(run('Top left'))),
      tbox(904, { x: 430, y: 500, w: 90, h: 30 }, para(run('Bottom mid'))),
      tbox(905, { x: 860, y: 260, w: 90, h: 30 }, para(run('Right mid'))),
      tbox(906, { x: 10, y: 260, w: 90, h: 30 }, para(run('Left mid'))),
      tbox(907, { x: 430, y: 8, w: 90, h: 30 }, para(run('Top mid'))),
    ].join('');
    const r2 = addMark(input(body(), body(everywhere)), { logo: LOGO });
    expect(r2.report.slides).toEqual([1]);
    expect(r2.report.skipped).toEqual([
      { slide: 2, reason: expect.stringMatching(/No free corner/) },
    ]);
    expect(() => addMark(input(body(everywhere)), { logo: LOGO })).toThrow(/no free place/);
  });
});

describe('addMark: text watermark', () => {
  const src = input(body(), body());
  it('draws a faint turned text box in a theme font across the centre', () => {
    const r = addMark(src, { text: 'DRAFT' });
    expect(r.report).toMatchObject({ kind: 'text', position: 'c', slides: [1, 2] });
    const [w] = shapesOf(r.bytes, 1, 'Watermark');
    expect(w!.kind).toBe('shape');
    expect(w!.paragraphs[0]!.runs[0]!.text).toBe('DRAFT');
    const xml = new TextDecoder().decode(openPackage(r.bytes).getBytes('/ppt/slides/slide1.xml'));
    expect(xml).toContain('rot="-1800000"');
    expect(xml).toContain('<a:schemeClr val="tx1"><a:alpha val="20000"/>');
    expect(xml).toContain('typeface="+mn-lt"');
    expect(r.verify.ok).toBe(true);
    expect(r.report.notes.join(' ')).toMatch(/across the slide on purpose/);
  });

  it('puts corner text (not turned) in the next free corner', () => {
    const s = input(body(cornerText));
    const r = addMark(s, { text: 'CONFIDENTIAL', position: 'br', opacity: 60 });
    expect(r.report.position).toBe('bl');
    const xml = new TextDecoder().decode(openPackage(r.bytes).getBytes('/ppt/slides/slide1.xml'));
    expect(xml).not.toContain('rot=');
    expect(xml).toContain('alpha val="60000"');
  });

  it('scales the font with the size option and keeps long text inside the slide', () => {
    const small = addMark(src, { text: 'DRAFT', size: 20 });
    const big = addMark(src, { text: 'DRAFT', size: 70 });
    const w = (r: typeof small) => boundsOf(r.bytes, shapesOf(r.bytes, 1, 'Watermark')[0]!.id).cx;
    expect(w(big)).toBeGreaterThan(w(small));
    const long = addMark(src, { text: 'FOR INTERNAL USE ONLY - DO NOT FORWARD OUTSIDE', size: 90 });
    const b = boundsOf(long.bytes, shapesOf(long.bytes, 1, 'Watermark')[0]!.id);
    expect(b.cx).toBeLessThan(W);
  });
});

describe('addMark: on the master', () => {
  it('adds one shape to the master and reports slides that hide it', () => {
    const s = input(body(), body(cornerText));
    const r = addMark(s, { logo: LOGO, place: 'master' });
    expect(r.report).toMatchObject({ place: 'master', slides: [1, 2], overlapping: [2] });
    const d = deck(r.bytes);
    const xml = new TextDecoder().decode(openPackage(r.bytes).getBytes(d.masterParts[0]!));
    expect(xml).toContain('name="Logo"');
    expect(shapesOf(r.bytes, 1, 'Logo')).toHaveLength(0);
    expect(r.verify.ok).toBe(true);
  });
});

describe('addMark: options', () => {
  const src = input(body());
  it('needs a logo or text and valid numbers', () => {
    expect(() => addMark(src, {})).toThrow(ToolError);
    expect(() => addMark(src, { text: '   ' })).toThrow(ToolError);
    expect(() => addMark(src, { text: 'x'.repeat(61) })).toThrow(/60/);
    expect(() => addMark(src, { logo: LOGO, size: 1 })).toThrow(/size/);
    expect(() => addMark(src, { logo: LOGO, opacity: 1 })).toThrow(/opacity/);
    expect(() => addMark(src, { logo: LOGO, margin: -1 })).toThrow(/margin/);
    expect(() => addMark(src, { logo: LOGO, position: 'x' as never })).toThrow(/place/);
    expect(() =>
      addMark(src, { logo: { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' } }),
    ).toThrow(/readable/);
  });
});

describe('addMark: scope', () => {
  it('only adds the mark (and the picture file), moving at most the shapes in its way', async () => {
    const { checkScope, diffDecks, SCOPES } = await import('../src/index.js');
    const src = input(body(cornerText), body());
    const r = addMark(src, { logo: LOGO, fileName: 'x.pptx' });
    const diff = diffDecks(src, r.bytes);
    expect(checkScope(diff, SCOPES.addMark!).ok).toBe(true);
    expect(Object.keys(diff.byFacet).sort()).toEqual(
      ['part.added.media', 'slide.relation', 'slide.shape.added', 'slide.shape.move'].filter(
        (f) => f in diff.byFacet,
      ),
    );
    expect(diff.byFacet['slide.shape.added']).toBe(2);
  });
});
