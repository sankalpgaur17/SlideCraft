import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import type { Bounds, Deck } from '@slidecraft/pptx-core';
import {
  addImagesToDeck,
  coverCrop,
  creditLine,
  FakeProvider,
  findCandidates,
  findImageRoom,
  orientationOf,
  planImages,
  queryProblem,
  slideObstacles,
  tidyAlt,
} from '../src/index.js';
import type { AiRequest, ImageCandidate, ImagePlan, ImageSource } from '../src/index.js';
import { buildImagesDeck, IMAGE_TEXT, makeJpeg, SIZES } from './helpers/image-slides.js';
import type { SizeName } from './helpers/image-slides.js';
import { bytesOf, shapeAt } from './helpers.js';

const open = (b: Uint8Array): Deck => loadDeck(openPackage(b));
const meets = (a: Bounds, b: { x0: number; y0: number; x1: number; y1: number }) =>
  a.x < b.x1 && b.x0 < a.x + a.cx && a.y < b.y1 && b.y0 < a.y + a.cy;

type Item = { id: string; places: string[]; slide: number };

/** Answers every slide: a photo for slide 1 and 2, none for "Thank you". */
function provider(over: (item: Item) => Record<string, unknown> | null = () => null) {
  return new FakeProvider((req: AiRequest) => {
    const items = (req.input as { items: Item[] }).items;
    return {
      output: {
        items: items.map((i) => {
          const o = over(i);
          if (o) return { id: i.id, ...o };
          const no = i.slide === 3;
          return {
            id: i.id,
            useImage: !no,
            queries: no ? [] : ['solar panels on roof', 'rooftop solar'],
            placement: i.places[0],
            alt: no ? '' : 'an image of solar panels on a sunny roof',
            reason: no ? 'A closing slide' : 'Shows the product',
          };
        }),
      },
      usage: { inputTokens: 10, outputTokens: 5 },
      model: 'fake',
    };
  });
}

describe('findImageRoom', () => {
  for (const size of Object.keys(SIZES) as SizeName[])
    it(`finds room beside or below short text, inside the margins (${size})`, () => {
      const deck = open(buildImagesDeck(size));
      const { cx, cy } = deck.slideSize;
      const room = findImageRoom(deck, 1);
      expect(room.skip).toBeUndefined();
      const slots = Object.values(room.slots);
      expect(slots.length).toBeGreaterThan(0);
      const { obstacles } = slideObstacles(deck, 1);
      const short = Math.min(cx, cy);
      for (const b of slots) {
        expect(b.x).toBeGreaterThanOrEqual(Math.round(short * 0.02));
        expect(b.y).toBeGreaterThanOrEqual(Math.round(short * 0.02));
        expect(b.x + b.cx).toBeLessThanOrEqual(cx);
        expect(b.y + b.cy).toBeLessThanOrEqual(cy);
        expect(Math.min(b.cx, b.cy)).toBeGreaterThanOrEqual(short * 0.18 - 1);
        for (const o of obstacles) expect(meets(b, o)).toBe(false);
      }
      if (cy > cx) expect(room.slots.banner).toBeDefined();
      else {
        const right = room.slots.right!;
        expect(right.cx / right.cy).toBeGreaterThanOrEqual(0.6 - 1e-6);
        expect(right.cx / right.cy).toBeLessThanOrEqual(1.8 + 1e-6);
        // against the right margin (the title's right edge)
        const title = deck.resolveShape('s1-2').bounds.value!;
        expect(right.x + right.cx).toBe(title.x + title.cx);
      }
    });

  it('skips slides full of text and slides with a large picture', () => {
    const deck = open(buildImagesDeck());
    expect(findImageRoom(deck, 4).skip?.reason).toBe('noRoom');
    expect(findImageRoom(deck, 5).skip).toEqual({
      reason: 'hasPicture',
      detail: 'The slide already has a large picture',
    });
  });

  it('uses the empty part of a text box without fill, never the box of a filled card', () => {
    const IN = 914400;
    const text = '<a:p><a:r><a:rPr lang="en-US" sz="1800"/><a:t>Short line</a:t></a:r></a:p>';
    const wide = { x: IN / 2, y: IN * 1.5, cx: IN * 12, cy: IN * 5 };
    const plain = open(bytesOf([shapeAt(5, wide, { paras: text })]));
    expect(findImageRoom(plain, 1).slots.right).toBeDefined();
    const card = open(
      bytesOf([
        shapeAt(5, wide, {
          paras: text,
          extra: '<a:solidFill><a:srgbClr val="EEEEEE"/></a:solidFill>',
        }),
      ]),
    );
    expect(findImageRoom(card, 1).skip?.reason).toBe('noRoom');
  });

  it('keeps clear of pictures already planned', () => {
    const deck = open(buildImagesDeck());
    const first = findImageRoom(deck, 1).slots.right!;
    const again = findImageRoom(deck, 1, { taken: [first] });
    for (const b of Object.values(again.slots))
      expect(meets(b, { x0: first.x, y0: first.y, x1: first.x + first.cx, y1: first.y + first.cy })).toBe(false);
  });
});

describe('coverCrop and helpers', () => {
  it('crops evenly to fill the box', () => {
    expect(coverCrop(1600, 900, { cx: 1600, cy: 900 })).toEqual({ l: 0, t: 0, r: 0, b: 0 });
    // wide photo into a square: the sides go
    expect(coverCrop(2000, 1000, { cx: 100, cy: 100 })).toEqual({ l: 25000, t: 0, r: 25000, b: 0 });
    // square photo into a wide box: top and bottom go
    expect(coverCrop(1000, 1000, { cx: 200, cy: 100 })).toEqual({ l: 0, t: 25000, r: 0, b: 25000 });
    expect(orientationOf({ cx: 2, cy: 1 })).toBe('landscape');
    expect(orientationOf({ cx: 1, cy: 2 })).toBe('portrait');
    expect(orientationOf({ cx: 1, cy: 1 })).toBe('square');
    expect(tidyAlt('  an image of solar  panels ')).toBe('Solar panels');
    expect(creditLine({ photographer: ' Ann\u0000 Lee ', source: 'Pexels' })).toBe(
      'Photo: Ann Lee on Pexels',
    );
    expect(creditLine({ photographer: '', source: 'Pexels' })).toBe('Photo: Unknown on Pexels');
  });

  it('refuses search words that could leak the slide or are not plain words', () => {
    const words = new Set(['acme', 'iphone']);
    expect(queryProblem('solar panels on roof', words)).toBeNull();
    expect(queryProblem('ACME office', words)).toMatch(/copies "ACME"/);
    expect(queryProblem('sales 2026', words)).toMatch(/number/);
    expect(queryProblem('see www.x.com', words)).toMatch(/address/);
    expect(queryProblem('a b c d e f g', words)).toMatch(/more than 6 words/);
    expect(queryProblem('"quoted"', words)).toMatch(/plain words/);
    expect(queryProblem(' ', words)).toMatch(/empty/);
  });
});

describe('planImages', () => {
  it('plans pictures for slides with a topic and room; lists the rest with reasons', async () => {
    const p = provider();
    const r = await planImages({
      deck: buildImagesDeck(),
      provider: p,
      options: { context: '  solar   company, calm style ' },
    });
    expect(r.plans.map((x) => [x.id, x.slide, x.placement])).toEqual([
      ['img:1:1', 1, 'right'],
      ['img:2:1', 2, 'right'],
    ]);
    expect(r.plans[0]).toMatchObject({
      title: IMAGE_TEXT.solarTitle,
      queries: ['solar panels on roof', 'rooftop solar'],
      alt: 'Solar panels on a sunny roof',
      reason: 'Shows the product',
    });
    const kept = r.report.kept.map((k) => [k.slide, k.reason]);
    expect(kept).toEqual([
      [4, 'noRoom'],
      [5, 'hasPicture'],
      [3, 'notHelpful'],
    ]);
    expect(r.report.kept[2]!.detail).toBe(
      'The AI judged that a photo would not help this slide: A closing slide',
    );
    // one request, text only, the user's context as a setting, no picture of the deck
    expect(p.requests).toHaveLength(1);
    const req = p.requests[0]!;
    expect(req).toMatchObject({ task: 'addImages', tier: 'fast' });
    expect(req.images).toBeUndefined();
    const input = req.input as { settings: { context: string; perSlide: number }; items: Item[] };
    expect(input.settings).toEqual({ context: 'solar company, calm style', perSlide: 1 });
    expect(input.items.map((i) => i.slide)).toEqual([1, 2, 3]);
    expect(r.ai.usage.calls).toBe(1);
  });

  it('asks again when search words copy the slide, then lists the slide', async () => {
    const p = provider((i) =>
      i.slide === 2
        ? {
            useImage: true,
            queries: ['ACME engineers'],
            placement: i.places[0],
            alt: 'Engineers at work',
            reason: 'People',
          }
        : null,
    );
    const r = await planImages({ deck: buildImagesDeck(), provider: p });
    expect(p.requests).toHaveLength(2);
    expect(JSON.stringify(p.requests[1]!.input)).toContain('previousErrors');
    expect(r.plans.map((x) => x.slide)).toEqual([1]);
    expect(r.report.unsure).toMatchObject([
      { slide: 2, reason: 'badQuery', detail: expect.stringMatching(/^No picture added: .*ACME/) },
    ]);
  });

  it('takes a second free place with two pictures per slide (portrait)', async () => {
    const r = await planImages({
      deck: buildImagesDeck('portrait'),
      provider: provider(),
      options: { perSlide: 2, slides: [1] },
    });
    const ones = r.plans.filter((x) => x.slide === 1);
    expect(ones.length).toBeGreaterThanOrEqual(1);
    if (ones.length === 2) {
      const [a, b] = ones.map((x) => x.bounds);
      expect(meets(a!, { x0: b!.x, y0: b!.y, x1: b!.x + b!.cx, y1: b!.y + b!.cy })).toBe(false);
      expect(ones[1]!.queries[0]).toBe('rooftop solar');
    } else expect(r.report.kept.some((k) => k.id === 'img:1:2' && k.reason === 'noRoom')).toBe(true);
  });

  it('checks its options and keeps what was answered when the AI fails', async () => {
    const deck = buildImagesDeck();
    await expect(planImages({ deck, provider: provider(), options: { perSlide: 3 } })).rejects.toThrow(
      /perSlide/,
    );
    await expect(
      planImages({ deck, provider: provider(), options: { context: 5 as unknown as string } }),
    ).rejects.toThrow(/context/);
    const down = new FakeProvider(() => new Error('down'));
    const r = await planImages({ deck, provider: down });
    expect(r.plans).toEqual([]);
    expect(r.ai.failed).toBe(true);
    expect(r.report.unsure.map((u) => u.reason)).toEqual([
      'aiUnavailable',
      'aiUnavailable',
      'aiUnavailable',
    ]);
  });
});

const cand = (id: string, w = 1600, h = 1067): ImageCandidate => ({
  id,
  width: w,
  height: h,
  photographer: `Ann ${id}`,
  alt: `Photo ${id}`,
  thumb: 'data:image/jpeg;base64,AAAA',
  ref: `ref-${id}`,
});

describe('findCandidates', () => {
  it('tries the queries in order and searches with the box orientation', async () => {
    const asked: Array<[string, string | undefined]> = [];
    const source: ImageSource = {
      name: 'Test',
      search: (q, o) => {
        asked.push([q, o?.orientation]);
        return Promise.resolve(q === 'b' ? [cand('1'), cand('2')] : []);
      },
      fetch: () => Promise.reject(new Error('unused')),
    };
    const plan = (id: string, queries: string[]): ImagePlan => ({
      id,
      slide: 1,
      title: '',
      placement: 'right',
      bounds: { x: 0, y: 0, cx: 100, cy: 200 },
      queries,
      alt: 'x',
      reason: '',
    });
    const progress: number[] = [];
    const found = await findCandidates([plan('p1', ['a', 'b', 'c']), plan('p2', ['z'])], source, {
      onProgress: (d) => progress.push(d),
    });
    expect(found.get('p1')).toEqual({ query: 'b', candidates: [cand('1'), cand('2')] });
    expect(found.get('p2')).toEqual({ query: 'z', candidates: [] });
    expect(asked).toEqual([
      ['a', 'portrait'],
      ['b', 'portrait'],
      ['z', 'portrait'],
    ]);
    expect(progress).toEqual([0, 1, 2]);
  });
});

describe('addImagesToDeck', () => {
  const deckBytes = buildImagesDeck();
  const deck = open(deckBytes);
  const slot = (n: number) => findImageRoom(deck, n).slots.right!;
  const photo = makeJpeg(160, 90);

  it('adds cropped pictures with alt text and a credit line, verified, notes kept', () => {
    const r = addImagesToDeck(deckBytes, [
      {
        id: 'img:1:1',
        slide: 1,
        bounds: slot(1),
        bytes: photo,
        alt: 'Solar panels on a roof',
        credit: { photographer: 'Ann Lee', source: 'Pexels' },
      },
      {
        id: 'img:2:1',
        slide: 2,
        bounds: slot(2),
        bytes: photo,
        alt: 'Team at work',
        credit: { photographer: 'Raj Rao', source: 'Pexels' },
      },
    ]);
    expect(r.verify.ok).toBe(true);
    expect(r.added).toEqual(['img:1:1', 'img:2:1']);
    expect(r.report.fixed.map((f) => f.detail)).toEqual([
      'Picture added (Photo: Ann Lee on Pexels), cropped to fit without covering text',
      'Picture added (Photo: Raj Rao on Pexels), cropped to fit without covering text',
    ]);
    expect(verifyPackage(r.bytes).problems).toEqual([]);
    const out = open(r.bytes);
    const pic = out.slides[0]!.shapes.find((s) => s.kind === 'picture')!;
    expect(pic.altText).toBe('Solar panels on a roof');
    expect(out.resolveShape(pic.id).bounds.value).toEqual(slot(1));
    const crop = out.pictureInfo(pic.id)!.srcRect;
    expect(crop).toEqual(coverCrop(160, 90, slot(1)));
    expect(out.notesParagraphs(1).map((p) => p.text)).toEqual(['Photo: Ann Lee on Pexels']);
    expect(out.notesParagraphs(2).map((p) => p.text)).toEqual([
      'Introduce the team',
      'Photo: Raj Rao on Pexels',
    ]);
    // the input is never changed
    expect(open(deckBytes).slides[0]!.shapes.some((s) => s.kind === 'picture')).toBe(false);
  });

  it('refuses picks that would cover text, are outside the slide or are not images', () => {
    const body = deck.resolveShape('s1-3').bounds.value!;
    const r = addImagesToDeck(deckBytes, [
      { id: 'a', slide: 1, bounds: body, bytes: photo, alt: 'x' },
      { id: 'b', slide: 1, bounds: { ...slot(1), x: -1 }, bytes: photo, alt: 'x' },
      { id: 'c', slide: 1, bounds: slot(1), bytes: new Uint8Array([1, 2, 3]), alt: 'x' },
      { id: 'd', slide: 9, bounds: slot(1), bytes: photo, alt: 'x' },
      { id: 'e', slide: 1, bounds: slot(1), bytes: photo, alt: '' },
      { id: 'f', slide: 1, bounds: slot(1), bytes: photo, alt: 'x' },
    ]);
    expect(r.report.unsure.map((u) => [u.id, u.reason])).toEqual([
      ['a', 'wouldOverlap'],
      ['b', 'wouldOverlap'],
      ['c', 'badImage'],
      ['d', 'wouldOverlap'],
      ['f', 'wouldOverlap'],
    ]);
    expect(r.added).toEqual(['e']);
    const out = open(r.bytes);
    // an empty alt text still gets a description
    expect(out.slides[0]!.shapes.find((s) => s.kind === 'picture')!.altText).toBe('Photo');
    expect(out.notesParagraphs(1)).toEqual([]);
  });

  it('returns the input unchanged when nothing can be added', () => {
    const r = addImagesToDeck(deckBytes, []);
    expect(r.added).toEqual([]);
    expect(r.bytes).toEqual(deckBytes);
    expect(r.verify.ok).toBe(true);
  });
});
