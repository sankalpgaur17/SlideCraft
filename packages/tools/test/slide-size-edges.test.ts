import { strFromU8, unzipSync } from 'fflate';
import type { Bounds } from '@slidecraft/pptx-core';
import { describe, expect, it } from 'vitest';
import {
  buildDeck,
  DEFAULT_MASTER,
  sp,
  txBody,
} from '../../pptx-core/test/helpers/deck-builder.js';
import { picture } from '../../pptx-core/test/helpers/edit-decks.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { PNG, REL } from '../../pptx-core/test/helpers/structure-decks.js';
import { convertSlideSize, estimateFit, SLIDE_SIZES } from '../src/index.js';
import { para, reopen, run } from './helpers.js';
import { presentation } from './helpers/slide-size-deck.js';

/** A master picture at the given place (id is a new `cNvPr` id). */
const masterPic = (id: number, x: number, y: number, cx: number, cy: number): string =>
  picture(id, 'rIdLogo').replace(
    '<a:off x="7000000" y="3000000"/><a:ext cx="2000000" cy="1000000"/>',
    `<a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/>`,
  );

/** A 16:9 deck whose master carries two logos at the top right (like a hackathon template). */
function deckWithLogos(w: number, h: number, logos: Array<[number, number, number, number]>) {
  const master = DEFAULT_MASTER.replace(
    '</p:spTree>',
    `${logos.map((l, i) => masterPic(20 + i, ...l)).join('')}</p:spTree>`,
  );
  const bytes = buildDeck({
    presentation: presentation(w, h),
    master,
    slides: [
      {
        xml: slideXml(
          sp({
            id: 4,
            name: 'Note',
            xfrm: { x: 900000, y: 2000000, cx: 3000000, cy: 400000 },
            inner: txBody(para(run('Hello'))),
          }),
        ),
      },
    ],
  });
  return patch(bytes)
    .add('ppt/media/logo.png', PNG)
    .defaultType('png', 'image/png')
    .rel('ppt/slideMasters/slideMaster1.xml', 'rIdLogo', REL.image, '../media/logo.png')
    .bytes();
}

const masterBounds = (bytes: Uint8Array): Bounds[] => {
  const xml = strFromU8(unzipSync(bytes)['ppt/slideMasters/slideMaster1.xml']!);
  return [
    ...xml.matchAll(/<p:pic>.*?<a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/gs),
  ].map((m) => ({ x: +m[1]!, y: +m[2]!, cx: +m[3]!, cy: +m[4]! }));
};

describe('master pictures at an edge', () => {
  const logos: Array<[number, number, number, number]> = [
    [11073467, 110009, 1041183, 400869],
    [9524810, 97222, 1548657, 400869],
  ];
  it('16:9 to 4:3: right-anchored logos keep their distance from the right edge and stay inside', () => {
    const r = convertSlideSize(deckWithLogos(12192000, 6858000, logos), { to: '4:3' });
    expect(r.verify.ok).toBe(true);
    const out = masterBounds(r.bytes);
    for (const b of out) expect(b.x + b.cx).toBeLessThanOrEqual(9144000);
    // the first logo kept its 77 350 EMU gap to the edge, the second its place next to it
    expect(9144000 - (out[0]!.x + out[0]!.cx)).toBe(12192000 - (11073467 + 1041183));
    expect(out[1]!.x + out[1]!.cx).toBe(out[0]!.x);
    expect(out.map((b) => [b.cx, b.cy])).toEqual([
      [1041183, 400869],
      [1548657, 400869],
    ]);
  });

  it('shrinks the logos proportionally when they no longer fit side by side', () => {
    // two wide logos, one at each edge: 3 M + 3 M wide cannot sit on a 5 M wide slide with their gap
    const wide: Array<[number, number, number, number]> = [
      [100000, 100000, 3000000, 600000],
      [9000000, 100000, 3000000, 600000],
    ];
    const r = convertSlideSize(deckWithLogos(12192000, 6858000, wide), { to: '4:3' });
    const [a, b] = masterBounds(r.bytes);
    expect(a!.x + a!.cx).toBeLessThanOrEqual(b!.x);
    expect(b!.x + b!.cx).toBeLessThanOrEqual(9144000);
    expect(a!.x).toBeGreaterThanOrEqual(0);
    expect(a!.cx / a!.cy).toBeCloseTo(5, 1);
  });

  it('4:3 to 16:9: the right logo keeps its distance from the right edge, nothing is cut', () => {
    const r = convertSlideSize(
      deckWithLogos(9144000, 6858000, [[7900000, 100000, 1000000, 400000]]),
      { to: '16:9' },
    );
    expect(r.verify.ok).toBe(true);
    const [b] = masterBounds(r.bytes);
    expect(12192000 - (b!.x + b!.cx)).toBe(9144000 - 8900000);
    expect(b!.cx).toBe(1000000);
  });

  it('a logo that was already off the slide stays where its distance puts it', () => {
    const r = convertSlideSize(
      deckWithLogos(12192000, 6858000, [[12000000, 100000, 600000, 300000]]),
      { to: '4:3' },
    );
    expect(r.verify.ok).toBe(true);
  });
});

describe('a box wider than the new slide', () => {
  // wrap square, spAutoFit, 83 % wide, taller than the slide because of the cached autofit height
  const long =
    'Accessing old health records is difficult due to fragmented healthcare systems. '.repeat(6);
  const deck = () =>
    buildDeck({
      slides: [
        {
          xml: slideXml(
            sp({
              id: 4,
              name: 'Heading',
              xfrm: { x: 337622, y: 134224, cx: 4319003, cy: 707886 },
              inner: txBody(para(run('Plan', ' sz="2400"'))),
            }) +
              sp({
                id: 5,
                name: 'Body',
                xfrm: { x: 1033601, y: 1223159, cx: 10124798, cy: 5724644 },
                inner: txBody(para(run(long, ' sz="2000"')), {
                  bodyPr: 'wrap="square"><a:spAutoFit/></a:bodyPr><!--',
                }).replace('<!--', ''),
              }),
          ),
        },
      ],
    });

  it('is narrowed to the new slide and its text re-fitted; nothing past the edges', () => {
    const r = convertSlideSize(deck(), { to: '4:3' });
    expect(r.verify.ok).toBe(true);
    const out = reopen(r.bytes);
    const b = out.resolveShape('s1-5').bounds.value!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.cx).toBeLessThanOrEqual(SLIDE_SIZES['4:3'].cx);
    // its margin ratio is kept (about 8 % at each side), the text got smaller, not cut
    expect(b.x / SLIDE_SIZES['4:3'].cx).toBeGreaterThan(0.02);
    const size = out.resolveRun('s1-5/p0/r0').size.value!;
    expect(size).toBeLessThan(20);
    expect(size).toBeGreaterThan(11);
    const e = estimateFit(out, 's1-5')!;
    expect(e.ink.x + e.ink.w).toBeLessThanOrEqual(SLIDE_SIZES['4:3'].cx / 12700);
  });

  it('16:9 and 4:3 round trip keep every box inside', () => {
    const there = convertSlideSize(deck(), { to: '4:3' });
    const back = convertSlideSize(there.bytes, { to: '16:9' });
    expect(back.verify.ok).toBe(true);
    const b = reopen(back.bytes).resolveShape('s1-5').bounds.value!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.cx).toBeLessThanOrEqual(SLIDE_SIZES['16:9'].cx);
  });
});
