import type { Bounds, Deck, Shape } from '@slidecraft/pptx-core';
import { EMU_PER_PT } from '../fixers/common.js';
import { estimateFit } from '../fit/estimate.js';

/** Where a picture can go on a slide. */
export const IMAGE_PLACEMENTS = ['right', 'left', 'banner'] as const;
export type ImagePlacement = (typeof IMAGE_PLACEMENTS)[number];

/** Why a slide gets no picture (rules, before any AI). */
export type NoRoomReason = 'noRoom' | 'hasPicture' | 'busy';

export interface SlideRoom {
  slide: number;
  /** The free box of each placement that fits a picture (in order of preference). */
  slots: Partial<Record<ImagePlacement, Bounds>>;
  /** Set when no placement fits. */
  skip?: { reason: NoRoomReason; detail: string };
}

/** Tuning of the placement rules (shares of the slide's short side or area). */
export const PLACEMENT = {
  /** Gap kept around every shape and text. */
  gap: 0.02,
  /** Margin from the slide edges when the title gives none. */
  margin: 0.05,
  /** A title edge this far in (share of the width) sets the side margins. */
  titleMargin: [0.02, 0.12] as const,
  /** Smallest side of a picture. */
  minSide: 0.18,
  /** Smallest picture area (share of the slide area). */
  minArea: 0.06,
  /** Widest a side picture may be (share of the slide width). */
  maxSideWidth: 0.45,
  /** Aspect (width / height) of side pictures, and of banners. */
  sideAspect: [0.6, 1.8] as const,
  bannerAspect: [2.2, 5] as const,
  /** A picture already on the slide larger than this share of it: no picture added. */
  largePicture: 0.15,
  /** More shapes than this: the slide is too busy to judge. */
  maxObstacles: 30,
  /** Template shapes larger than this share of the slide are backgrounds, not obstacles. */
  background: 0.5,
} as const;

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const toRect = (b: Bounds): Rect => ({ x0: b.x, y0: b.y, x1: b.x + b.cx, y1: b.y + b.cy });
const toBounds = (r: Rect): Bounds => ({
  x: Math.round(r.x0),
  y: Math.round(r.y0),
  cx: Math.round(r.x1 - r.x0),
  cy: Math.round(r.y1 - r.y0),
});
const grow = (r: Rect, d: number): Rect => ({
  x0: r.x0 - d,
  y0: r.y0 - d,
  x1: r.x1 + d,
  y1: r.y1 + d,
});
const meets = (a: Rect, b: Rect): boolean =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const areaOf = (r: Rect): number => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);

/** The axis-aligned box of a rotated box. */
function rotated(b: Bounds, deg: number): Bounds {
  const a = ((deg % 180) + 180) % 180;
  if (a === 0) return b;
  const t = (a * Math.PI) / 180;
  const w = Math.abs(b.cx * Math.cos(t)) + Math.abs(b.cy * Math.sin(t));
  const h = Math.abs(b.cx * Math.sin(t)) + Math.abs(b.cy * Math.cos(t));
  return { x: b.x + b.cx / 2 - w / 2, y: b.y + b.cy / 2 - h / 2, cx: w, cy: h };
}

const ptRect = (a: { x: number; y: number; w: number; h: number }): Rect => ({
  x0: a.x * EMU_PER_PT,
  y0: a.y * EMU_PER_PT,
  x1: (a.x + a.w) * EMU_PER_PT,
  y1: (a.y + a.h) * EMU_PER_PT,
});

/** A picture on the slide (or a shape filled with one) covering more than `share` of it. */
function largePicture(deck: Deck, shapes: readonly Shape[], share: number): Shape | null {
  const slideArea = deck.slideSize.cx * deck.slideSize.cy;
  for (const s of shapes) {
    if (s.hidden) continue;
    const isPicture =
      s.kind === 'picture' || (s.kind === 'shape' && deck.pictureInfo(s.id)?.imagePart);
    if (!isPicture && s.kind !== 'group') continue;
    if (s.kind === 'group') {
      const inner = largePicture(deck, s.children, share);
      if (inner) return inner;
      continue;
    }
    const b = deck.resolveShape(s.id).bounds.value;
    if (b && b.cx * b.cy > share * slideArea) return s;
  }
  return null;
}

const visible = (f: { type: string } | null | undefined): boolean => !!f && f.type !== 'none';
/** The shape draws a fill or an outline of its own. */
const shows = (
  fill: { type: string } | null | undefined,
  outline: { fill: { type: string } } | null | undefined,
): boolean => visible(fill) || visible(outline?.fill);

/** Everything a picture must keep clear of on a slide (EMU), and the content margins. */
export function slideObstacles(
  deck: Deck,
  slide: number,
  invisible: ReadonlySet<string> = new Set(),
): { obstacles: Rect[]; margins: { l: number; t: number; r: number; b: number } } {
  const { cx, cy } = deck.slideSize;
  const short = Math.min(cx, cy);
  const s = deck.slides[slide - 1]!;
  const out: Rect[] = [];
  let title: Bounds | null = null;
  const visit = (list: readonly Shape[], top: boolean): void => {
    for (const sh of list) {
      if (sh.hidden || invisible.has(sh.id)) continue;
      const r = deck.resolveShape(sh.id);
      const b = r.bounds.value;
      if (
        top &&
        b &&
        !title &&
        (sh.placeholder?.type === 'title' || sh.placeholder?.type === 'ctrTitle')
      )
        title = b;
      // a text box without fill or outline covers only the text drawn in it (overflow
      // included); every other shape covers its whole box
      let drawn: Rect[] | null = null;
      if (sh.kind === 'shape' && sh.paragraphs.length && !shows(r.fill.value, r.outline.value)) {
        try {
          const e = estimateFit(deck, sh.id);
          if (e) drawn = e.rects.map(ptRect).filter((x) => areaOf(x) > 0);
        } catch {
          drawn = null;
        }
      }
      if (drawn) out.push(...drawn);
      else if (top && b && b.cx * b.cy > 0) out.push(toRect(rotated(b, r.rotation.value ?? 0)));
      visit(sh.children, false);
    }
  };
  visit(s.shapes, true);
  const slideArea = cx * cy;
  for (const b of deck.templateShapeBounds(slide))
    if (b.cx * b.cy <= PLACEMENT.background * slideArea) out.push(toRect(b));
  const base = Math.round(short * PLACEMENT.margin);
  const [lo, hi] = PLACEMENT.titleMargin;
  const t = title as Bounds | null;
  const inside = (v: number): boolean => v >= lo * cx && v <= hi * cx;
  const l = t && inside(t.x) ? t.x : base;
  const r = t && inside(cx - t.x - t.cx) ? cx - t.x - t.cx : base;
  return { obstacles: out, margins: { l, t: base, r, b: base } };
}

/**
 * The largest rectangle inside `region` that meets no obstacle, keeping the edges `pin` asks
 * for (searched over the obstacles' edges); null when none.
 */
function largestFree(
  region: Rect,
  obstacles: readonly Rect[],
  pin: { left?: boolean; right?: boolean },
  ok: (r: Rect) => number,
): Rect | null {
  const inside = obstacles.filter((o) => meets(o, region));
  const xs = new Set([region.x0, region.x1]);
  const ys = new Set([region.y0, region.y1]);
  for (const o of inside) {
    for (const x of [o.x0, o.x1]) if (x > region.x0 && x < region.x1) xs.add(x);
    for (const y of [o.y0, o.y1]) if (y > region.y0 && y < region.y1) ys.add(y);
  }
  const X = [...xs].sort((a, b) => a - b);
  const Y = [...ys].sort((a, b) => a - b);
  let best: Rect | null = null;
  let bestScore = 0;
  for (let i = 0; i < X.length; i++) {
    if (pin.left && X[i] !== region.x0) continue;
    for (let j = i + 1; j < X.length; j++) {
      if (pin.right && X[j] !== region.x1) continue;
      for (let k = 0; k < Y.length; k++)
        for (let m = Y.length - 1; m > k; m--) {
          const r = { x0: X[i]!, x1: X[j]!, y0: Y[k]!, y1: Y[m]! };
          if (inside.some((o) => meets(o, r))) continue;
          const score = ok(r);
          if (score > bestScore) {
            best = r;
            bestScore = score;
          }
          // a taller rectangle from the same top was free: shorter ones score less
          break;
        }
    }
  }
  return best;
}

/** The picture box of a side placement inside a free rectangle (clamped, against the margin). */
function sideBox(free: Rect, side: 'left' | 'right', maxW: number): Rect {
  const [minA, maxA] = PLACEMENT.sideAspect;
  let w = Math.min(free.x1 - free.x0, maxW);
  let h = free.y1 - free.y0;
  if (w / h > maxA) w = h * maxA;
  if (w / h < minA) h = w / minA;
  const x0 = side === 'right' ? free.x1 - w : free.x0;
  return { x0, y0: free.y0, x1: x0 + w, y1: free.y0 + h };
}

/** The banner box inside a full-width free rectangle (height clamped, against its outer edge). */
function bannerBox(free: Rect, bottom: boolean): Rect {
  const [minA, maxA] = PLACEMENT.bannerAspect;
  const w = free.x1 - free.x0;
  const h = Math.min(free.y1 - free.y0, w / minA);
  if (w / h > maxA) return { ...free, y1: free.y0 };
  return bottom ? { ...free, y0: free.y1 - h } : { ...free, y1: free.y0 + h };
}

/**
 * Where a picture can go on one slide without covering any shape, text (as drawn, overflow
 * included) or template shape, inside the content margins: the right or left side (picture
 * against the margin, as tall as the free space, aspect 0.6 to 1.8, at most 45% of the width)
 * or a full-width banner (aspect 2.2 to 5). `taken` holds pictures already planned here. Text is
 * never moved or resized: a slide without room is skipped with the reason.
 */
export function findImageRoom(
  deck: Deck,
  slide: number,
  o: { invisible?: ReadonlySet<string>; taken?: readonly Bounds[] } = {},
): SlideRoom {
  const s = deck.slides[slide - 1]!;
  const { cx, cy } = deck.slideSize;
  const short = Math.min(cx, cy);
  const big = largePicture(deck, s.shapes, PLACEMENT.largePicture);
  if (big)
    return {
      slide,
      slots: {},
      skip: { reason: 'hasPicture', detail: 'The slide already has a large picture' },
    };
  const { obstacles, margins } = slideObstacles(deck, slide, o.invisible);
  if (obstacles.length > PLACEMENT.maxObstacles * 3)
    return {
      slide,
      slots: {},
      skip: { reason: 'busy', detail: 'The slide is too busy for a picture' },
    };
  const gap = Math.round(short * PLACEMENT.gap);
  const blocked = [...obstacles, ...(o.taken ?? []).map(toRect)].map((r) => grow(r, gap));
  const content: Rect = { x0: margins.l, y0: margins.t, x1: cx - margins.r, y1: cy - margins.b };
  const minSide = short * PLACEMENT.minSide;
  const minArea = cx * cy * PLACEMENT.minArea;
  const fits = (r: Rect): boolean =>
    r.x1 - r.x0 >= minSide && r.y1 - r.y0 >= minSide && areaOf(r) >= minArea;
  const maxW = cx * PLACEMENT.maxSideWidth;
  const slots: SlideRoom['slots'] = {};
  for (const side of ['right', 'left'] as const) {
    const free = largestFree(content, blocked, { [side]: true }, (r) => {
      const b = sideBox(r, side, maxW);
      return fits(b) ? areaOf(b) : 0;
    });
    if (free) slots[side] = toBounds(sideBox(free, side, maxW));
  }
  const band = largestFree(content, blocked, { left: true, right: true }, (r) => {
    const b = bannerBox(r, false);
    return fits(b) ? areaOf(b) : 0;
  });
  if (band) {
    const bottom = band.y1 >= content.y1 - 1 && band.y0 > content.y0 + 1;
    slots.banner = toBounds(bannerBox(band, bottom));
  }
  if (!Object.keys(slots).length)
    return {
      slide,
      slots,
      skip: {
        reason: 'noRoom',
        detail: 'No free space for a picture without covering text or shapes',
      },
    };
  return { slide, slots };
}

/**
 * The crop (`srcRect`, 1/1000 %) that makes an image of `w` × `h` pixels fill `box` without
 * distortion: the overflow is cut evenly from both sides (centred cover).
 */
export function coverCrop(
  w: number,
  h: number,
  box: Pick<Bounds, 'cx' | 'cy'>,
): { l: number; t: number; r: number; b: number } {
  const img = w / h;
  const target = box.cx / box.cy;
  if (Math.abs(img - target) / target < 0.001) return { l: 0, t: 0, r: 0, b: 0 };
  if (img > target) {
    const cut = Math.round(((1 - target / img) * 100000) / 2);
    return { l: cut, t: 0, r: cut, b: 0 };
  }
  const cut = Math.round(((1 - img / target) * 100000) / 2);
  return { l: 0, t: cut, r: 0, b: cut };
}
