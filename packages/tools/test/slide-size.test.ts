import { describe, expect, it } from 'vitest';
import { verifyPackage } from '@slidecraft/pptx-core';
import {
  analyseSlideSize,
  aspectOf,
  convertSlideSize,
  SLIDE_SIZES,
  ToolError,
} from '../src/index.js';
import {
  buildDeck,
  DEFAULT_LAYOUT,
  DEFAULT_MASTER,
  DEFAULT_THEME,
  sp,
  txBody,
} from '../../pptx-core/test/helpers/deck-builder.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { PNG, REL } from '../../pptx-core/test/helpers/structure-decks.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { para, reopen, run } from './helpers.js';
import { estimateFit } from '../src/index.js';
import { deck43, presentation, rect } from './helpers/slide-size-deck.js';

describe('aspectOf and options', () => {
  it('names the two slide shapes and refuses other targets', () => {
    expect(aspectOf(SLIDE_SIZES['16:9'])).toBe('16:9');
    expect(aspectOf({ cx: 9144000, cy: 5143500 })).toBe('16:9');
    expect(aspectOf(SLIDE_SIZES['4:3'])).toBe('4:3');
    expect(aspectOf({ cx: 7560000, cy: 10692000 })).toBe('other');
    expect(() => convertSlideSize(deck43(), { to: '21:9' as never })).toThrow(ToolError);
    expect(() => analyseSlideSize(reopen(deck43()), undefined as never)).toThrow(/16:9/);
  });
});

describe('convertSlideSize 4:3 → 16:9', () => {
  const input = deck43();
  const result = convertSlideSize(input, { to: '16:9' });
  const out = reopen(result.bytes);
  const b = (id: string) => out.resolveShape(id).bounds.value;
  const dx = (12192000 - 9144000) / 2;

  it('changes the size and moves every shape by the rules; verified', () => {
    expect(verifyPackage(result.bytes).ok).toBe(true);
    expect(result.verify.ok).toBe(true);
    expect(out.slideSize).toEqual({ cx: 12192000, cy: 6858000 });
    // placeholders stretch with the layout (inherited and own)
    expect(b('s1-2')).toEqual({ x: 1117600, y: 365125, cx: 14020800, cy: 1325563 });
    expect(b('s1-3')).toEqual({ x: 609600, y: 1600200, cx: 10972800, cy: 4525963 });
    // text box, picture and group keep their size and are re-centred
    expect(b('s1-4')).toEqual({ x: 500000 + dx, y: 2000000, cx: 4000000, cy: 400000 });
    expect(b('s1-6')).toEqual({ x: 7000000 + dx, y: 3000000, cx: 2000000, cy: 1000000 });
    expect(b('s1-7')!.x).toBe(1000000 + dx);
    expect(b('s1-8')).toEqual({ x: 1200000 + dx, y: 5200000, cx: 400000, cy: 200000 });
    // the full-width bar stretches; a rotated one does not
    expect(b('s1-5')).toEqual({ x: 0, y: 6400000, cx: 12192000, cy: 200000 });
    expect(b('s1-11')!.cx).toBe(9144000);
    // the line between two moved boxes moves with them
    expect(b('s1-9')).toEqual({ x: 4500000 + dx, y: 2200000, cx: 1000000, cy: 0 });
    // the picture placeholder keeps its proportions inside its stretched box
    const pic = b('s1-12')!;
    expect(pic.cx / pic.cy).toBeCloseTo(1, 5);
    expect(pic.cx).toBe(2000000);
    expect(Math.abs(pic.x + pic.cx / 2 - (7000000 * 4) / 3)).toBeLessThan(2);
  });

  it('reports the slides, crops the background picture and no shape off the slide', () => {
    const r = result.report;
    expect(r.fixed.map((f) => f.text)).toEqual(['10.00 × 7.50 in → 13.33 × 7.50 in', 'Slide 1']);
    expect(r.fixed[1]!.detail).toBe(
      '2 shapes stretched with the layout, 6 shapes re-centred, 1 shape stretched, 1 shape fitted at its proportions',
    );
    expect(r.unsure).toEqual([]);
    expect(r.notes).toEqual([
      'Background pictures were trimmed evenly at the edges to fit the new slide shape, so they are not stretched.',
    ]);
    expect(out.resolveBackground(2).value).toMatchObject({
      type: 'picture',
      crop: { l: 0, t: 12500, r: 0, b: 12500 },
    });
    expect(r.kept).toEqual([]);
  });
});

describe('convertSlideSize 16:9 → 4:3', () => {
  it('keeps shapes the new size would push off on the slide and keeps unknown positions', () => {
    const input = buildDeck({
      slides: [
        {
          xml: slideXml(
            rect(4, 11000000, 1000000, 1000000, 500000) +
              rect(5, 0, 0, 12192000, 300000) +
              sp({ id: 6, name: 'Floating', inner: txBody(para(run('x'))) }),
          ),
        },
      ],
    });
    const r = convertSlideSize(input, { to: '4:3' });
    expect(r.verify.ok).toBe(true);
    const out = reopen(r.bytes);
    expect(out.slideSize).toEqual(SLIDE_SIZES['4:3']);
    // same size; its margin to the near (right) edge keeps its share of the slide
    const b = out.resolveShape('s1-4').bounds.value!;
    expect(b).toEqual({
      x: 9144000 - 1000000 - Math.round((192000 / 12192000) * 9144000),
      y: 1000000,
      cx: 1000000,
      cy: 500000,
    });
    expect(out.resolveShape('s1-5').bounds.value!.cx).toBe(9144000);
    expect(r.report.unsure).toEqual([]);
    expect(r.report.kept.map((k) => [k.id, k.reason])).toEqual([['s1-6', 'unknownPosition']]);
  });

  it('scales the free shapes of a portrait slide (and their text) so none ends off the slide', () => {
    const tall = { cx: 6858000, cy: 9906000 }; // A4-ish portrait
    const input = buildDeck({
      presentation: presentation(tall.cx, tall.cy),
      slides: [
        {
          xml: slideXml(
            sp({
              id: 4,
              name: 'Title',
              xfrm: { x: 457200, y: 457200, cx: 5943600, cy: 914400 },
              inner: txBody(para(run('Title', ' sz="3200"'))),
            }) +
              rect(5, 457200, 2000000, 5943600, 4000000) +
              sp({
                id: 6,
                name: 'Footer',
                xfrm: { x: 457200, y: 9144000, cx: 3000000, cy: 300000 },
                inner: txBody(para(run('Page 1', ' sz="1000"'))),
              }),
          ),
        },
      ],
    });
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.verify.ok).toBe(true);
    const out = reopen(r.bytes);
    const to = SLIDE_SIZES['16:9'];
    // the title's top and the footer's bottom margins keep their share of the slide height
    const margins = ((457200 + (9906000 - 9444000)) / 9906000) * to.cy;
    const k = (to.cy - margins) / (9444000 - 457200);
    for (const id of ['s1-4', 's1-5', 's1-6']) {
      const b = out.resolveShape(id).bounds.value!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.cx).toBeLessThanOrEqual(to.cx);
      expect(b.y + b.cy).toBeLessThanOrEqual(to.cy + 1);
    }
    // gaps and proportions kept: the title stays above the body, the footer at the bottom
    expect(out.resolveShape('s1-4').bounds.value!.cx).toBe(Math.round(5943600 * k));
    // text scales with its box (a little more, as the insets stay)
    const t = out.resolveRun('s1-4/p0/r0').size.value!;
    const f = out.resolveRun('s1-6/p0/r0').size.value!;
    expect(t).toBeLessThanOrEqual(Math.floor(32 * k * 2) / 2);
    expect(t).toBeGreaterThan(32 * k * 0.9);
    expect(f).toBeLessThanOrEqual(Math.floor(10 * k * 2) / 2);
    expect(f).toBeGreaterThanOrEqual(Math.floor(10 * k * 0.8 * 2) / 2);
    expect(r.report.unsure).toEqual([]);
    expect(r.report.fixed[1]!.detail).toMatch(/3 shapes moved and scaled/);
  });

  it('shrinks text that does not wrap so it stays on the narrower slide', () => {
    const long = 'Bookings with deposits, reminders, reviews and a quick condition check today';
    const input = buildDeck({
      slides: [
        {
          xml: slideXml(
            sp({
              id: 4,
              name: 'Points',
              xfrm: { x: 500000, y: 1500000, cx: 11000000, cy: 1200000 },
              inner: txBody(para(run(long, ' sz="2800"')), { bodyPr: 'wrap="none"' }),
            }),
          ),
        },
      ],
    });
    const r = convertSlideSize(input, { to: '4:3' });
    expect(r.verify.ok).toBe(true);
    const out = reopen(r.bytes);
    const size = out.resolveRun('s1-4/p0/r0').size.value!;
    expect(size).toBeLessThan(28);
    const e = estimateFit(out, 's1-4')!;
    expect(e.ink.x).toBeGreaterThanOrEqual(0);
    expect(e.ink.x + e.ink.w).toBeLessThanOrEqual(SLIDE_SIZES['4:3'].cx / 12700);
  });

  it('keeps a footer from being pushed against the bottom edge by the new height', () => {
    const letter = { cx: 10058400, cy: 7772400 };
    const input = buildDeck({
      presentation: presentation(letter.cx, letter.cy),
      slides: [
        {
          xml: slideXml(
            sp({
              id: 4,
              name: 'Title',
              xfrm: { x: 457200, y: 457200, cx: 9000000, cy: 800000 },
              inner: txBody(para(run('Title', ' sz="3200"'))),
            }) +
              sp({
                id: 5,
                name: 'Footer',
                xfrm: { x: 457200, y: 7000000, cx: 3000000, cy: 274320 },
                inner: txBody(para(run('Page 1', ' sz="1000"'))),
              }),
          ),
        },
      ],
    });
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.verify.ok).toBe(true);
    const b = reopen(r.bytes).resolveShape('s1-5').bounds.value!;
    expect(SLIDE_SIZES['16:9'].cy - (b.y + b.cy)).toBeGreaterThanOrEqual(
      0.02 * SLIDE_SIZES['16:9'].cy - 1,
    );
  });

  it('leaves an old 16:9 deck (10 × 5.63 in) unchanged when asked for 16:9', () => {
    const input = buildDeck({
      presentation: presentation(9144000, 5143500),
      slides: [{ xml: slideXml(rect(4, 0, 0, 8229600, 1000000)) }],
    });
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.changes).toEqual([]);
    expect(Buffer.from(r.bytes).equals(Buffer.from(input))).toBe(true);
    expect(r.report.notes).toEqual([
      'The slides are already 16:9 (10.00 × 5.63 in); nothing changed.',
    ]);
    expect(analyseSlideSize(reopen(input), { to: '16:9' }).unchanged).toBe(true);
  });

  it('leaves a deck that already has the size unchanged', () => {
    const input = buildDeck({
      layouts: [DEFAULT_LAYOUT],
      slides: [{ xml: slideXml(rect(4, 0, 0, 10, 10)) }],
    });
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.changes).toEqual([]);
    expect(r.report.notes).toEqual([
      'The slides are already 16:9 (13.33 × 7.50 in); nothing changed.',
    ]);
    expect(r.report.fixed).toEqual([]);
  });
});

describe('convertSlideSize never distorts picture fills', () => {
  const STRETCH =
    '<a:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>';
  const TILE = '<a:blipFill><a:blip r:embed="rIdImg"/><a:tile/></a:blipFill>';
  const filled = (id: number, x: number, y: number, cx: number, cy: number, fill = STRETCH) =>
    rect(id, x, y, cx, cy).replace('</a:prstGeom></p:spPr>', `</a:prstGeom>${fill}</p:spPr>`);
  const withImage = (bytes: Uint8Array, parts: string[]) => {
    let p = patch(bytes).add('ppt/media/image1.png', PNG).defaultType('png', 'image/png');
    for (const part of parts) p = p.rel(part, 'rIdImg', REL.image, '../media/image1.png');
    return p.bytes();
  };
  const T = { l: 0, t: 12500, r: 0, b: 12500 };

  it('stretches a picture-filled banner and trims its picture evenly; verified', () => {
    const input = withImage(
      buildDeck({
        presentation: presentation(9144000, 6858000),
        slides: [
          {
            xml: slideXml(
              filled(4, 0, 0, 9144000, 2000000) +
                filled(5, 0, 4000000, 9144000, 500000, TILE) +
                filled(6, 1000000, 3000000, 2000000, 500000),
            ),
          },
        ],
      }),
      ['ppt/slides/slide1.xml'],
    );
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.verify.ok).toBe(true);
    const out = reopen(r.bytes);
    expect(out.resolveShape('s1-4').bounds.value).toEqual({
      x: 0,
      y: 0,
      cx: 12192000,
      cy: 2000000,
    });
    expect(out.pictureInfo('s1-4')!.srcRect).toEqual(T);
    // a tiled fill repeats, so it stretches as it is; a small box only moves
    expect(out.resolveShape('s1-5').bounds.value!.cx).toBe(12192000);
    expect(out.pictureInfo('s1-5')!.srcRect).toEqual({ l: 0, t: 0, r: 0, b: 0 });
    expect(out.pictureInfo('s1-6')!.srcRect).toEqual({ l: 0, t: 0, r: 0, b: 0 });
    expect(r.report.unsure).toEqual([]);
    expect(r.report.notes[0]).toBe(
      '1 shape filled with a picture was resized; its picture was trimmed evenly at the edges so it is not stretched.',
    );
    // 16:9 → 4:3 trims left and right
    const back = convertSlideSize(r.bytes, { to: '4:3' });
    expect(back.verify.ok).toBe(true);
    const crop = reopen(back.bytes).pictureInfo('s1-4')!.srcRect;
    expect(crop.t).toBe(12500);
    expect(crop.l).toBe(crop.r);
    expect(crop.l).toBeGreaterThan(0);
  });

  it('crops placeholders filled with a picture: their own fill, or the layout’s', () => {
    const layout = DEFAULT_LAYOUT.replace(
      '<p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>',
      `<p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="1600200"/><a:ext cx="8229600" cy="4525963"/></a:xfrm>${STRETCH}</p:spPr>`,
    );
    const master = DEFAULT_MASTER.replace(
      '</p:spTree>',
      `${filled(40, 0, 0, 9144000, 1000000)}</p:spTree>`,
    );
    const input = withImage(
      buildDeck({
        presentation: presentation(9144000, 6858000),
        master,
        layouts: [layout],
        slides: [
          {
            xml: slideXml(
              `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="274638"/><a:ext cx="8229600" cy="1143000"/></a:xfrm>${STRETCH}</p:spPr>${txBody(para(run('Plan')))}</p:sp>` +
                sp({ id: 3, name: 'Content 2', ph: { idx: 1 }, inner: txBody(para(run('Point'))) }),
            ),
          },
        ],
      }),
      [
        'ppt/slides/slide1.xml',
        'ppt/slideLayouts/slideLayout1.xml',
        'ppt/slideMasters/slideMaster1.xml',
      ],
    );
    const before = reopen(input);
    expect(before.resolveShape('s1-2').fill.value).toMatchObject({ type: 'picture' });
    expect(before.resolveShape('s1-3').fill.value).toMatchObject({ type: 'picture' });
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.verify.ok).toBe(true);
    const out = reopen(r.bytes);
    for (const id of ['s1-2', 's1-3'])
      expect(out.resolveShape(id).fill.value).toMatchObject({ type: 'picture', crop: T });
    expect(r.expectations.expectedCrops).toEqual(
      new Map([
        ['s1-2', T],
        ['s1-3', T],
      ]),
    );
    // the master's picture-filled bar is cropped as it stretches
    const m = out.pkg.getXml('/ppt/slideMasters/slideMaster1.xml');
    expect(JSON.stringify(m)).toContain('12500');
  });

  it('lists a theme background picture for review (it cannot be trimmed)', () => {
    const input = buildDeck({
      presentation: presentation(9144000, 6858000),
      theme: DEFAULT_THEME.replace(
        /<a:bgFillStyleLst>[^]*?<\/a:bgFillStyleLst>/,
        '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:blipFill><a:blip/><a:stretch/></a:blipFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>',
      ),
      slides: [
        {
          xml: slideXml(
            rect(4, 0, 0, 10, 10),
            '<p:bg><p:bgRef idx="1002"><a:schemeClr val="bg1"/></p:bgRef></p:bg>',
          ),
        },
      ],
    });
    expect(reopen(input).resolveBackground(1).value).toMatchObject({ type: 'picture' });
    const r = convertSlideSize(input, { to: '16:9' });
    expect(r.verify.ok).toBe(true);
    expect(r.report.unsure.map((u) => [u.id, u.reason])).toEqual([
      ['slide:1', 'backgroundStretched'],
    ]);
  });
});
