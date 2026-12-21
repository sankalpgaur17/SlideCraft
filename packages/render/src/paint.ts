import type { Fill, Outline, ResolvedColour } from '@slidecraft/pptx-core';
import type { Paint, Stroke } from './types.js';

export const EMU_PER_PT = 12700;
export const pt = (emu: number): number => emu / EMU_PER_PT;

export const solid = (rgb: string, alpha = 1): Paint => ({ type: 'solid', rgb, alpha });
export const paintOf = (c: ResolvedColour): Paint => solid(c.rgb, c.alpha);

const hex = (rgb: string): [number, number, number] => [
  parseInt(rgb.slice(0, 2), 16),
  parseInt(rgb.slice(2, 4), 16),
  parseInt(rgb.slice(4, 6), 16),
];
const toHex = (c: readonly number[]): string =>
  c
    .map((x) =>
      Math.round(Math.min(255, Math.max(0, x)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();

/** Mix of two colours (`t` share of `b`). */
export function mix(a: string, b: string, t: number): string {
  const x = hex(a);
  const y = hex(b);
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
}

/** Box a gradient spans (pt, in the item's own coordinates). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The paint of a fill, or null for none. Picture fills are drawn as images by the caller
 * (`null` here); pattern fills are drawn as the mix of their two colours (an approximation).
 */
export function fillPaint(fill: Fill | undefined, box: Box): Paint | null {
  if (!fill) return null;
  switch (fill.type) {
    case 'solid':
      return paintOf(fill.colour);
    case 'gradient': {
      const stops = fill.stops.map((s) => ({
        offset: Math.min(1, Math.max(0, s.pos)),
        rgb: s.colour.rgb,
        alpha: s.colour.alpha,
      }));
      if (stops.length === 0) return null;
      if (stops.length === 1) return solid(stops[0]!.rgb, stops[0]!.alpha);
      return { type: 'linear', angle: fill.angle ?? 90, stops, box };
    }
    case 'pattern': {
      const fg = fill.fg?.rgb ?? '000000';
      const bg = fill.bg?.rgb ?? 'FFFFFF';
      return solid(mix(bg, fg, 0.35), fill.bg?.alpha ?? 1);
    }
    default:
      return null;
  }
}

const DASHES: Readonly<Record<string, readonly number[]>> = Object.freeze({
  dash: [4, 3],
  sysDash: [3, 1],
  dot: [1, 1],
  sysDot: [1, 1],
  lgDash: [8, 3],
  dashDot: [4, 3, 1, 3],
  sysDashDot: [3, 1, 1, 1],
  lgDashDot: [8, 3, 1, 3],
  lgDashDotDot: [8, 3, 1, 3, 1, 3],
  sysDashDotDot: [3, 1, 1, 1, 1, 1],
});

/** Default line width when an outline gives none: 0.75 pt (PowerPoint's 9525 EMU). */
const DEFAULT_LINE_PT = 0.75;

/** The stroke of an outline, or null when it draws nothing. */
export function outlineStroke(outline: Outline | undefined, box: Box): Stroke | null {
  if (!outline) return null;
  const paint = fillPaint(outline.fill, box);
  if (!paint) return null;
  const width = outline.width === null ? DEFAULT_LINE_PT : pt(outline.width);
  if (width <= 0) return null;
  const pattern = outline.dash ? (DASHES[outline.dash] ?? []) : [];
  return { paint, width, dash: pattern.map((x) => x * width) };
}
