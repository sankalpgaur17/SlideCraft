import type { DrawColour, DrawShape } from '@slidecraft/pptx-core';
import { EMU_PER_INCH, EMU_PER_PT } from '../fixers/common.js';
import { measureText } from '../fit/estimate.js';
import { contrastRatio } from '../scan/contrast.js';
import type { Frame, InfoItem, InfoStyle } from './types.js';

/**
 * The geometry of every infographic style: one function per layout turns a frame (the free area
 * of the slide, EMU) and the mapped items into native shapes. The same code draws the gallery
 * previews and the shapes written to the deck. Text sizes are chosen last: the largest level at
 * which every text fits its box (measured like the fit guard does), the same for every item.
 */

export type Role = 'value' | 'label' | 'detail' | 'head' | 'date' | 'centre';

export interface Para {
  /** A role (sized by the level) or a fixed size in points. */
  role: Role | number;
  text: string;
  bold?: boolean;
  colour: DrawColour;
  align?: 'l' | 'ctr' | 'r';
  font?: 'major' | 'minor';
  spaceAfter?: number;
  /** Largest size (pt), whatever the level (text in a small shape). */
  maxSize?: number;
}

export interface Piece {
  shape: Omit<DrawShape, 'text'>;
  text?: {
    paras: Para[];
    anchor: 't' | 'ctr' | 'b';
    insets: { l: number; t: number; r: number; b: number };
  };
}

/** Largest and smallest label size (pt); other roles follow `sizeOf`. */
export const MAX_LEVEL = 24;
export const MIN_LEVEL = 11;

/** Size of a role at a level (pt). */
export function sizeOf(role: Role, level: number): number {
  switch (role) {
    case 'value':
      return Math.min(40, Math.round(level * 1.8));
    case 'label':
    case 'head':
      return level;
    case 'date':
      return level;
    case 'detail':
      return Math.max(9, level - 2);
    case 'centre':
      return level + 2;
  }
}

export const IN = EMU_PER_INCH;
export const r = Math.round;
export const LINE_W = 19050;

export const MUTED: DrawColour = { scheme: 'tx1', lumMod: 75, lumOff: 25 };
export const TEXT: DrawColour = { scheme: 'tx1' };
export const RULE: DrawColour = { scheme: 'tx1', lumMod: 50, lumOff: 50 };
export const DARK: DrawColour = { scheme: 'dk1' };
export const DARK_MUTED: DrawColour = { scheme: 'dk1', lumMod: 75, lumOff: 25 };

export const BOX_INSETS = { l: r(0.05 * IN), t: r(0.03 * IN), r: r(0.05 * IN), b: r(0.03 * IN) };
export const CARD_PAD = r(0.12 * IN);
export const CARD_INSETS = { l: CARD_PAD, t: CARD_PAD, r: CARD_PAD, b: CARD_PAD };
/** Corner radius of every card (one value, so cards of any size look alike). */
export const CORNER = 0.08 * IN;

// ── colours ──────────────────────────────────────────────────────────────────

export const OFFICE: Record<string, string> = {
  dk1: '000000',
  lt1: 'FFFFFF',
  dk2: '44546A',
  lt2: 'E7E6E6',
  accent1: '4472C4',
  accent2: 'ED7D31',
  accent3: 'A5A5A5',
  accent4: 'FFC000',
  accent5: '5B9BD5',
  accent6: '70AD47',
};

/** Text and background colours as the usual colour map maps them. */
export const ALIAS: Record<string, string> = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };

export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex, 16);
  const [R, G, B] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === R
      ? ((G - B) / d + (G < B ? 6 : 0)) / 6
      : max === G
        ? ((B - R) / d + 2) / 6
        : ((R - G) / d + 4) / 6;
  return [h, s, l];
}

export function hslToHex([h, s, l]: [number, number, number]): string {
  const f = (p: number, q: number, t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let rgb: number[];
  if (s === 0) rgb = [l, l, l];
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    rgb = [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)];
  }
  return rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
}

/** RRGGBB of a draw colour under the theme (luminance changes applied as PowerPoint does). */
export function hexOf(c: DrawColour, colours: ReadonlyMap<string, string> | null): string {
  const key = ALIAS[c.scheme] ?? c.scheme;
  const base = colours?.get(key) ?? OFFICE[key] ?? '808080';
  if (c.lumMod === undefined && c.lumOff === undefined) return base.toUpperCase();
  const [h, s, l] = hexToHsl(base);
  const l2 = Math.min(1, Math.max(0, l * ((c.lumMod ?? 100) / 100) + (c.lumOff ?? 0) / 100));
  return hslToHex([h, s, l2]);
}

/** `lt1` or `dk1`, whichever reads better on `fill`. */
export function textOn(fill: DrawColour, style: InfoStyle): DrawColour {
  const bg = hexOf(fill, style.colours);
  const light = hexOf({ scheme: 'lt1' }, style.colours);
  const dark = hexOf({ scheme: 'dk1' }, style.colours);
  return contrastRatio(light, bg) >= contrastRatio(dark, bg)
    ? { scheme: 'lt1' }
    : { scheme: 'dk1' };
}

export interface Palette {
  /** Solid colour of item `i`. */
  solid(i: number): DrawColour;
  /** Sequential shade of item `i` of `n` (dark to light) for layers. */
  layer(i: number, n: number): DrawColour;
  /** Light tint of item `i` for cards. */
  tint(i: number): DrawColour;
}

export function paletteOf(style: InfoStyle): Palette {
  const accent = (i: number): string =>
    style.palette === 'accents' ? `accent${(i % 6) + 1}` : 'accent1';
  return {
    solid: (i) => ({ scheme: accent(i) }),
    layer: (i, n) => {
      if (style.palette === 'accents') return { scheme: accent(i) };
      const t = n <= 1 ? 0 : (i / (n - 1)) * 0.55;
      return t === 0
        ? { scheme: 'accent1', lumMod: 75 }
        : { scheme: 'accent1', lumMod: r((1 - t) * 100), lumOff: r(t * 100) };
    },
    tint: (i) => ({ scheme: accent(i), lumMod: 20, lumOff: 80 }),
  };
}

// ── pieces ───────────────────────────────────────────────────────────────────

export const box = (x: number, y: number, w: number, h: number) => ({
  x: r(x),
  y: r(y),
  cx: Math.max(0, r(w)),
  cy: Math.max(0, r(h)),
});

export function textBox(
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  paras: Para[],
  anchor: 't' | 'ctr' | 'b' = 't',
): Piece {
  return {
    shape: { name, geometry: 'textBox', bounds: box(x, y, w, h) },
    text: { paras, anchor, insets: BOX_INSETS },
  };
}

export function card(
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: DrawColour,
  paras: Para[],
  anchor: 't' | 'ctr' | 'b' = 'ctr',
  insets = CARD_INSETS,
): Piece {
  const adj = r((CORNER / Math.max(1, Math.min(w, h))) * 100000);
  return {
    shape: {
      name,
      geometry: 'roundRect',
      bounds: box(x, y, w, h),
      adjust: { adj: Math.min(50000, adj) },
      fill,
      line: null,
    },
    ...(paras.length ? { text: { paras, anchor, insets } } : {}),
  };
}

/** A filled circle with a number in it, centred on (cx, cy). */
export function badge(
  name: string,
  cx: number,
  cy: number,
  d: number,
  fill: DrawColour,
  text: string,
  style: InfoStyle,
): Piece {
  const ins = r(d * 0.15);
  const size = Math.max(
    9,
    Math.min(28, r(((d / EMU_PER_PT) * 0.4) / (text.length > 1 ? 1.25 : 1))),
  );
  return {
    shape: {
      name,
      geometry: 'ellipse',
      bounds: box(cx - d / 2, cy - d / 2, d, d),
      fill,
      line: null,
    },
    text: {
      paras: [
        { role: size, text, bold: true, colour: textOn(fill, style), align: 'ctr', font: 'major' },
      ],
      anchor: 'ctr',
      insets: { l: ins, t: 0, r: ins, b: 0 },
    },
  };
}

export function line(
  name: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  arrow = false,
  colour: DrawColour = RULE,
): Piece {
  return {
    shape: {
      name,
      geometry: 'line',
      bounds: box(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)),
      ...(x2 < x1 ? { flipH: true } : {}),
      ...(y2 < y1 ? { flipV: true } : {}),
      line: { colour, width: LINE_W, ...(arrow ? { tailEnd: 'triangle' as const } : {}) },
    },
  };
}

/** Label and detail paragraphs of an item (either may be empty). */
export function itemParas(
  label: string,
  detail: string,
  align: 'l' | 'ctr' | 'r',
  colours: { label: DrawColour; detail: DrawColour } = { label: TEXT, detail: MUTED },
): Para[] {
  const out: Para[] = [];
  if (label.trim())
    out.push({
      role: 'label',
      text: label,
      bold: true,
      colour: colours.label,
      align,
      font: 'major',
      spaceAfter: 3,
    });
  if (detail.trim()) out.push({ role: 'detail', text: detail, colour: colours.detail, align });
  return out;
}

export interface Ctx {
  items: readonly InfoItem[];
  f: Frame;
  /** A gap that scales with the frame. */
  g: number;
  wide: boolean;
  pal: Palette;
  style: InfoStyle;
  groupTitles: readonly [string, string];
  centre: string;
}

/** Places boxes of height `h` near their targets (centres), in order, without overlaps, inside [lo, hi]. */
export function spread(
  targets: number[],
  h: number,
  gap: number,
  lo: number,
  hi: number,
): number[] {
  const ys = targets.map((t) => t - h / 2);
  for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i]!, i ? ys[i - 1]! + h + gap : lo);
  for (let i = ys.length - 1; i >= 0; i--)
    ys[i] = Math.min(ys[i]!, i < ys.length - 1 ? ys[i + 1]! - h - gap : hi - h);
  return ys.map((y) => Math.max(lo, y));
}

/** Numbered rows (badge + text) in `cols` columns inside `area`. */
export function listRows(c: Ctx, area: Frame, cols: number, name: string): Piece[] {
  const { items, g, pal, style } = c;
  const n = items.length;
  const rows = Math.ceil(n / cols);
  const gy = g * 0.5;
  const rh = (area.h - (rows - 1) * gy) / rows;
  const colW = (area.w - (cols - 1) * g * 1.5) / cols;
  const d = Math.min(rh * 0.68, 0.62 * IN, colW * 0.2);
  const out: Piece[] = [];
  const texts: Piece[] = [];
  items.forEach((it, i) => {
    const col = Math.floor(i / rows);
    const row = i % rows;
    const x = area.x + col * (colW + g * 1.5);
    const y = area.y + row * (rh + gy);
    out.push(
      badge(`${name} ${i + 1}`, x + d / 2, y + rh / 2, d, pal.solid(i), String(i + 1), style),
    );
    texts.push(
      textBox(
        `${name} ${i + 1} text`,
        x + d + g * 0.5,
        y,
        colW - d - g * 0.5,
        rh,
        itemParas(it.label, it.detail, 'l'),
        'ctr',
      ),
    );
  });
  return [...out, ...texts];
}

export const overlapping = (a: Frame, b: Frame): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export const words = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

/** Share of an ellipse's width and height its text uses (the inscribed rectangle). */
export const ELLIPSE_TEXT = 0.62;

/** The largest bold heading size (pt, 9 to 28) at which `text` fits a square of side `side` (EMU). */
export function largestFit(text: string, side: number, style: InfoStyle): number {
  for (let size = 28; size > 9; size--)
    if (
      measureText(
        [{ text, size, bold: true, font: style.fonts.major, spaceAfter: 0 }],
        pt(side),
        pt(side),
      ).fits
    )
      return Math.max(9, size - 1);
  return 9;
}

export const pt = (emu: number): number => emu / EMU_PER_PT;
