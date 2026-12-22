import type { DrawColour, DrawShape } from '@slidecraft/pptx-core';
import { EMU_PER_INCH, EMU_PER_PT } from '../fixers/common.js';
import { FIT_MARGIN, measureText } from '../fit/estimate.js';
import { contrastRatio } from '../scan/contrast.js';
import { LAYOUTS } from './types.js';
import type { Frame, InfoItem, InfoStyle, LayoutId } from './types.js';

/**
 * The geometry of every infographic style: one function per layout turns a frame (the free area
 * of the slide, EMU) and the mapped items into native shapes. The same code draws the gallery
 * previews and the shapes written to the deck. Text sizes are chosen last: the largest level at
 * which every text fits its box (measured like the fit guard does), the same for every item.
 */

type Role = 'value' | 'label' | 'detail' | 'head' | 'date' | 'centre';

interface Para {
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

interface Piece {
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

const IN = EMU_PER_INCH;
const r = Math.round;
const LINE_W = 19050;

const MUTED: DrawColour = { scheme: 'tx1', lumMod: 75, lumOff: 25 };
const TEXT: DrawColour = { scheme: 'tx1' };
const RULE: DrawColour = { scheme: 'tx1', lumMod: 50, lumOff: 50 };
const DARK: DrawColour = { scheme: 'dk1' };
const DARK_MUTED: DrawColour = { scheme: 'dk1', lumMod: 75, lumOff: 25 };

const BOX_INSETS = { l: r(0.05 * IN), t: r(0.03 * IN), r: r(0.05 * IN), b: r(0.03 * IN) };
const CARD_PAD = r(0.12 * IN);
const CARD_INSETS = { l: CARD_PAD, t: CARD_PAD, r: CARD_PAD, b: CARD_PAD };
/** Corner radius of every card (one value, so cards of any size look alike). */
const CORNER = 0.08 * IN;

// ── colours ──────────────────────────────────────────────────────────────────

const OFFICE: Record<string, string> = {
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
const ALIAS: Record<string, string> = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };

function hexToHsl(hex: string): [number, number, number] {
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

function hslToHex([h, s, l]: [number, number, number]): string {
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
function textOn(fill: DrawColour, style: InfoStyle): DrawColour {
  const bg = hexOf(fill, style.colours);
  const light = hexOf({ scheme: 'lt1' }, style.colours);
  const dark = hexOf({ scheme: 'dk1' }, style.colours);
  return contrastRatio(light, bg) >= contrastRatio(dark, bg)
    ? { scheme: 'lt1' }
    : { scheme: 'dk1' };
}

interface Palette {
  /** Solid colour of item `i`. */
  solid(i: number): DrawColour;
  /** Sequential shade of item `i` of `n` (dark to light) for layers. */
  layer(i: number, n: number): DrawColour;
  /** Light tint of item `i` for cards. */
  tint(i: number): DrawColour;
}

function paletteOf(style: InfoStyle): Palette {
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

const box = (x: number, y: number, w: number, h: number) => ({
  x: r(x),
  y: r(y),
  cx: Math.max(0, r(w)),
  cy: Math.max(0, r(h)),
});

function textBox(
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

function card(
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
function badge(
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

function line(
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
function itemParas(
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

interface Ctx {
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

// ── layouts ──────────────────────────────────────────────────────────────────

function process(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  if (c.wide) {
    const cw = (f.w - (n - 1) * g) / n;
    const d = Math.min(cw * 0.36, f.h * 0.24, 0.85 * IN);
    const cy = f.y + d / 2;
    items.forEach((it, i) => {
      const x = f.x + i * (cw + g);
      const cx = x + cw / 2;
      if (i < n - 1) {
        const pad = d * 0.18;
        out.push(line(`Arrow ${i + 1}`, cx + d / 2 + pad, cy, cx + cw + g - d / 2 - pad, cy, true));
      }
      out.push(badge(`Step ${i + 1}`, cx, cy, d, pal.solid(i), String(i + 1), style));
      const ty = f.y + d + g * 0.6;
      texts.push(
        textBox(
          `Step ${i + 1} text`,
          x,
          ty,
          cw,
          f.y + f.h - ty,
          itemParas(it.label, it.detail, 'ctr'),
        ),
      );
    });
  } else {
    const rh = (f.h - (n - 1) * g) / n;
    const d = Math.min(rh * 0.75, f.w * 0.16, 0.85 * IN);
    items.forEach((it, i) => {
      const y = f.y + i * (rh + g);
      const cy = y + rh / 2;
      const cx = f.x + d / 2;
      if (i < n - 1) {
        const pad = d * 0.12;
        const y1 = cy + d / 2 + pad;
        const y2 = cy + rh + g - d / 2 - pad;
        if (y2 - y1 > 0.08 * IN) out.push(line(`Arrow ${i + 1}`, cx, y1, cx, y2, true));
      }
      out.push(badge(`Step ${i + 1}`, cx, cy, d, pal.solid(i), String(i + 1), style));
      texts.push(
        textBox(
          `Step ${i + 1} text`,
          f.x + d + g,
          y,
          f.w - d - g,
          rh,
          itemParas(it.label, it.detail, 'l'),
          'ctr',
        ),
      );
    });
  }
  return [...out, ...texts];
}

function timeline(c: Ctx): Piece[] {
  const { items, f, g, pal } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const top = (it: InfoItem) => (it.value.trim() ? it.value : it.label);
  const rest = (it: InfoItem) => (it.value.trim() ? it.label : '');
  const dateParas = (it: InfoItem, align: 'l' | 'ctr' | 'r'): Para[] =>
    top(it).trim()
      ? [{ role: 'date', text: top(it), bold: true, colour: TEXT, align, font: 'major' }]
      : [];
  if (c.wide) {
    const cw = f.w / n;
    const axisY = f.y + f.h * 0.3;
    const d = Math.min(0.24 * IN, cw * 0.2);
    out.push(line('Axis', f.x, axisY, f.x + f.w, axisY, true));
    items.forEach((it, i) => {
      const x = f.x + i * cw;
      const cx = x + cw / 2;
      out.push({
        shape: {
          name: `Point ${i + 1}`,
          geometry: 'ellipse',
          bounds: box(cx - d / 2, axisY - d / 2, d, d),
          fill: pal.solid(i),
          line: null,
        },
      });
      texts.push(
        textBox(
          `Date ${i + 1}`,
          x + g / 4,
          f.y,
          cw - g / 2,
          axisY - d / 2 - g * 0.4 - f.y,
          dateParas(it, 'ctr'),
          'b',
        ),
      );
      const ty = axisY + d / 2 + g * 0.4;
      texts.push(
        textBox(
          `Point ${i + 1} text`,
          x + g / 4,
          ty,
          cw - g / 2,
          f.y + f.h - ty,
          itemParas(rest(it), it.detail, 'ctr'),
        ),
      );
    });
  } else {
    const rh = f.h / n;
    const axisX = f.x + f.w * 0.3;
    const d = Math.min(0.24 * IN, rh * 0.3);
    out.push(line('Axis', axisX, f.y, axisX, f.y + f.h, true));
    items.forEach((it, i) => {
      const y = f.y + i * rh;
      const cy = y + rh / 2;
      out.push({
        shape: {
          name: `Point ${i + 1}`,
          geometry: 'ellipse',
          bounds: box(axisX - d / 2, cy - d / 2, d, d),
          fill: pal.solid(i),
          line: null,
        },
      });
      texts.push(
        textBox(
          `Date ${i + 1}`,
          f.x,
          y + g / 4,
          axisX - d / 2 - g * 0.4 - f.x,
          rh - g / 2,
          dateParas(it, 'r'),
          'ctr',
        ),
      );
      const tx = axisX + d / 2 + g * 0.4;
      texts.push(
        textBox(
          `Point ${i + 1} text`,
          tx,
          y + g / 4,
          f.x + f.w - tx,
          rh - g / 2,
          itemParas(rest(it), it.detail, 'l'),
          'ctr',
        ),
      );
    });
  }
  return [...out, ...texts];
}

function comparison(c: Ctx): Piece[] {
  const { items, f, g, style } = c;
  const out: Piece[] = [];
  const colW = (f.w - g) / 2;
  const titled = c.groupTitles.some((t) => t.trim());
  // no column headings: the cards start at the top instead of under two empty bars
  const hh = titled ? Math.min(Math.max(f.h * 0.13, 0.4 * IN), 0.75 * IN) : 0;
  const groups = [items.filter((x) => x.group === 0), items.filter((x) => x.group === 1)];
  const rows = Math.max(1, groups[0]!.length, groups[1]!.length);
  const g2 = g * 0.45;
  const top = titled ? f.y + hh + g * 0.6 : f.y;
  const ch = Math.min((f.y + f.h - top - (rows - 1) * g2) / rows, Math.max(0.9 * IN, f.h * 0.24));
  const bottom = top + rows * ch + (rows - 1) * g2;
  out.push(line('Divider', f.x + f.w / 2, top, f.x + f.w / 2, bottom));
  groups.forEach((list, k) => {
    const x = f.x + k * (colW + g);
    const fill: DrawColour = { scheme: k === 0 ? 'accent1' : 'accent2' };
    const head = c.groupTitles[k] ?? '';
    if (titled)
      out.push(
        card(
          `Heading ${k + 1}`,
          x,
          f.y,
          colW,
          hh,
          fill,
          head.trim()
            ? [
                {
                  role: 'head',
                  text: head,
                  bold: true,
                  colour: textOn(fill, style),
                  align: 'ctr',
                  font: 'major',
                },
              ]
            : [],
        ),
      );
    list.forEach((it, i) => {
      const tint: DrawColour = { scheme: k === 0 ? 'accent1' : 'accent2', lumMod: 20, lumOff: 80 };
      out.push(
        card(
          `${k === 0 ? 'Left' : 'Right'} ${i + 1}`,
          x,
          top + i * (ch + g2),
          colW,
          ch,
          tint,
          itemParas(it.label, it.detail, 'l', { label: DARK, detail: DARK_MUTED }),
        ),
      );
    });
  });
  return out;
}

function kpi(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const cols = c.wide ? n : n <= 2 ? 1 : 2;
  const rows = Math.ceil(n / cols);
  const cw = (f.w - (cols - 1) * g) / cols;
  const chMax = (f.h - (rows - 1) * g) / rows;
  const ch = Math.min(chMax, Math.max(cw * 0.9, chMax * 0.6));
  const y0 = f.y + (f.h - (rows * ch + (rows - 1) * g)) / 2;
  const out: Piece[] = [];
  const bars: Piece[] = [];
  items.forEach((it, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    // the last row of an odd grid is centred
    const inRow = row === rows - 1 ? n - row * cols : cols;
    const rowW = inRow * cw + (inRow - 1) * g;
    const x = f.x + (f.w - rowW) / 2 + col * (cw + g);
    const y = y0 + row * (ch + g);
    const tint = pal.tint(i);
    const solid = pal.solid(i);
    const bg = hexOf(tint, style.colours);
    const valueColour: DrawColour =
      contrastRatio(hexOf({ ...solid, lumMod: 75 }, style.colours), bg) >= 3
        ? { ...solid, lumMod: 75 }
        : DARK;
    const barH = 0.06 * IN;
    const paras: Para[] = [];
    if (it.value.trim())
      paras.push({
        role: 'value',
        text: it.value,
        bold: true,
        colour: valueColour,
        align: 'l',
        font: 'major',
        spaceAfter: 2,
      });
    paras.push(...itemParas(it.label, it.detail, 'l', { label: DARK, detail: DARK_MUTED }));
    out.push(
      card(`KPI ${i + 1}`, x, y, cw, ch, tint, paras, 'ctr', {
        ...CARD_INSETS,
        t: r(CARD_PAD + barH + 0.08 * IN),
      }),
    );
    bars.push({
      shape: {
        name: `KPI ${i + 1} bar`,
        geometry: 'rect',
        bounds: box(x + CARD_PAD, y + CARD_PAD, 0.45 * IN, barH),
        fill: solid,
        line: null,
      },
    });
  });
  return [...out, ...bars];
}

/** Places boxes of height `h` near their targets (centres), in order, without overlaps, inside [lo, hi]. */
function spread(targets: number[], h: number, gap: number, lo: number, hi: number): number[] {
  const ys = targets.map((t) => t - h / 2);
  for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i]!, i ? ys[i - 1]! + h + gap : lo);
  for (let i = ys.length - 1; i >= 0; i--)
    ys[i] = Math.min(ys[i]!, i < ys.length - 1 ? ys[i + 1]! - h - gap : hi - h);
  return ys.map((y) => Math.max(lo, y));
}

function cycle(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const ring = (cx: number, cy: number, R: number, d: number): void => {
    out.push({
      shape: {
        name: 'Ring',
        geometry: 'ellipse',
        bounds: box(cx - R, cy - R, 2 * R, 2 * R),
        fill: null,
        line: { colour: RULE, width: LINE_W },
      },
    });
    const ah = Math.min(0.14 * IN, d * 0.3);
    for (let i = 0; i < n; i++) {
      const phi = -90 + (360 * (i + 0.5)) / n;
      const rad = (phi * Math.PI) / 180;
      out.push({
        shape: {
          name: `Turn ${i + 1}`,
          geometry: 'triangle',
          bounds: box(cx + R * Math.cos(rad) - ah / 2, cy + R * Math.sin(rad) - ah / 2, ah, ah),
          rotation: (((phi + 180) % 360) + 360) % 360,
          fill: RULE,
          line: null,
        },
      });
    }
  };
  if (c.wide) {
    const D = Math.min(f.h * 0.8, f.w * 0.34);
    const R = D / 2;
    const cx = f.x + f.w / 2;
    const cy = f.y + f.h / 2;
    const d = Math.min(D * 0.26, 0.75 * IN);
    ring(cx, cy, R, d);
    const right: Array<{ i: number; y: number }> = [];
    const left: Array<{ i: number; y: number }> = [];
    items.forEach((_, i) => {
      const rad = ((-90 + (360 * i) / n) * Math.PI) / 180;
      const bx = cx + R * Math.cos(rad);
      const by = cy + R * Math.sin(rad);
      out.push(badge(`Step ${i + 1}`, bx, by, d, pal.solid(i), String(i + 1), style));
      const cos = Math.cos(rad);
      (cos > 1e-6 || (Math.abs(cos) <= 1e-6 && Math.sin(rad) < 0) ? right : left).push({
        i,
        y: by,
      });
    });
    const place = (list: Array<{ i: number; y: number }>, side: 'l' | 'r'): void => {
      list.sort((a, b) => a.y - b.y);
      const k = list.length;
      if (!k) return;
      const h = Math.min((f.h - (k - 1) * g * 0.4) / k, f.h * 0.5);
      const ys = spread(
        list.map((x) => x.y),
        h,
        g * 0.4,
        f.y,
        f.y + f.h,
      );
      const x0 = side === 'r' ? cx + R + d / 2 + g * 0.6 : f.x;
      const w = side === 'r' ? f.x + f.w - x0 : cx - R - d / 2 - g * 0.6 - f.x;
      list.forEach((x, j) => {
        const it = items[x.i]!;
        texts.push(
          textBox(
            `Step ${x.i + 1} text`,
            x0,
            ys[j]!,
            w,
            h,
            itemParas(it.label, it.detail, side),
            'ctr',
          ),
        );
      });
    };
    place(right, 'l');
    place(left, 'r');
  } else {
    const D = Math.min(f.w * 0.55, f.h * 0.4);
    const R = D / 2;
    const d = Math.min(D * 0.28, 0.6 * IN);
    const cx = f.x + f.w / 2;
    const cy = f.y + R + d / 2;
    ring(cx, cy, R, d);
    items.forEach((_, i) => {
      const rad = ((-90 + (360 * i) / n) * Math.PI) / 180;
      out.push(
        badge(
          `Step ${i + 1}`,
          cx + R * Math.cos(rad),
          cy + R * Math.sin(rad),
          d,
          pal.solid(i),
          String(i + 1),
          style,
        ),
      );
    });
    const top = cy + R + d / 2 + g;
    texts.push(...listRows(c, { x: f.x, y: top, w: f.w, h: f.y + f.h - top }, 1, 'Step'));
  }
  return [...out, ...texts];
}

/** Numbered rows (badge + text) in `cols` columns inside `area`. */
function listRows(c: Ctx, area: Frame, cols: number, name: string): Piece[] {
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

function list(c: Ctx): Piece[] {
  const cols = c.items.length > 4 && c.wide ? 2 : 1;
  return listRows(c, c.f, cols, 'Point');
}

/** Funnel (narrowing) or pyramid (widening) layers with the text beside them. */
function layers(c: Ctx, kind: 'funnel' | 'pyramid'): Piece[] {
  const { items, f, g, pal } = c;
  const n = items.length;
  const W = f.w * (c.wide ? 0.44 : 0.5);
  const g2 = g * 0.3;
  const lh = (f.h - (n - 1) * g2) / n;
  const cx = f.x + W / 2;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const widthAt = (y: number): number =>
    kind === 'pyramid' ? (W * (y - f.y)) / f.h : W * (1 - (0.62 * (y - f.y)) / f.h);
  items.forEach((it, i) => {
    const y = f.y + i * (lh + g2);
    const tw = widthAt(y);
    const bw = widthAt(y + lh);
    const wide = Math.max(tw, bw);
    const inset = Math.abs(tw - bw) / 2;
    const ss = Math.min(wide, lh);
    const fill = pal.layer(i, n);
    const shape: Omit<DrawShape, 'text'> =
      kind === 'pyramid' && i === 0
        ? {
            name: `Level ${i + 1}`,
            geometry: 'triangle',
            bounds: box(cx - bw / 2, y, bw, lh),
            fill,
            line: null,
          }
        : {
            name: kind === 'pyramid' ? `Level ${i + 1}` : `Stage ${i + 1}`,
            geometry: 'trapezoid',
            bounds: box(cx - wide / 2, y, wide, lh),
            adjust: { adj: r((inset / Math.max(1, ss)) * 100000) },
            ...(kind === 'funnel' ? { flipV: true } : {}),
            fill,
            line: null,
          };
    out.push({ shape });
    const tx = f.x + W + g;
    texts.push(
      textBox(
        `${kind === 'pyramid' ? 'Level' : 'Stage'} ${i + 1} text`,
        tx,
        y,
        f.x + f.w - tx,
        lh,
        itemParas(it.label, it.detail, 'l'),
        'ctr',
      ),
    );
  });
  return [...out, ...texts];
}

const overlapping = (a: Frame, b: Frame): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const words = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

/** Share of an ellipse's width and height its text uses (the inscribed rectangle). */
const ELLIPSE_TEXT = 0.62;

/** The largest bold heading size (pt, 9 to 28) at which `text` fits a square of side `side` (EMU). */
function largestFit(text: string, side: number, style: InfoStyle): number {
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

function hub(c: Ctx): Piece[] {
  const { items, f, g, style } = c;
  const n = items.length;
  const dc = Math.min(f.w, f.h) * (words(c.centre) > 3 ? 0.36 : 0.3);
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  let cw = f.w * (n <= 4 ? 0.3 : 0.27);
  let ch = f.h * (n <= 4 ? 0.28 : 0.24);
  let rects: Frame[] = [];
  for (let k = 0; k < 8; k++) {
    const rx = (f.w - cw) / 2;
    const ry = (f.h - ch) / 2;
    rects = items.map((_, i) => {
      const rad = ((-90 + (360 * i) / n) * Math.PI) / 180;
      return {
        x: cx + rx * Math.cos(rad) - cw / 2,
        y: cy + ry * Math.sin(rad) - ch / 2,
        w: cw,
        h: ch,
      };
    });
    const centre = { x: cx - dc / 2 - g / 2, y: cy - dc / 2 - g / 2, w: dc + g, h: dc + g };
    const clash = rects.some(
      (a, i) =>
        overlapping(a, centre) ||
        rects.some((b, j) => j > i && overlapping({ ...a, w: a.w + g / 2, h: a.h + g / 2 }, b)),
    );
    if (!clash) break;
    cw *= 0.92;
    ch *= 0.92;
  }
  const out: Piece[] = [];
  const cards: Piece[] = [];
  rects.forEach((b, i) => {
    const it = items[i]!;
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    const dx = bx - cx;
    const dy = by - cy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const t = Math.min(
      Math.abs(dx) > 1 ? b.w / 2 / Math.abs(dx) : Infinity,
      Math.abs(dy) > 1 ? b.h / 2 / Math.abs(dy) : Infinity,
    );
    const ex = bx - dx * t;
    const ey = by - dy * t;
    out.push(line(`Spoke ${i + 1}`, cx + (ux * dc) / 2, cy + (uy * dc) / 2, ex, ey));
    cards.push(
      card(
        `Part ${i + 1}`,
        b.x,
        b.y,
        b.w,
        b.h,
        c.pal.tint(i),
        itemParas(it.label, it.detail, 'ctr', { label: DARK, detail: DARK_MUTED }),
      ),
    );
  });
  const fill: DrawColour = { scheme: 'accent1' };
  const centre: Piece = {
    shape: {
      name: 'Centre',
      geometry: 'ellipse',
      bounds: box(cx - dc / 2, cy - dc / 2, dc, dc),
      fill,
      line: null,
    },
    ...(c.centre.trim()
      ? {
          text: {
            paras: [
              {
                role: 'centre' as const,
                text: c.centre,
                bold: true,
                colour: textOn(fill, style),
                align: 'ctr' as const,
                font: 'major' as const,
                maxSize: largestFit(c.centre, dc * ELLIPSE_TEXT - 2 * r(dc * 0.04), style),
              },
            ],
            anchor: 'ctr' as const,
            insets: { l: r(dc * 0.04), t: r(dc * 0.04), r: r(dc * 0.04), b: r(dc * 0.04) },
          },
        }
      : {}),
  };
  return [...out, centre, ...cards];
}

function roadmap(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const inArrow = (it: InfoItem) => (it.value.trim() ? it.value : it.label);
  const under = (it: InfoItem) => (it.value.trim() ? it.label : '');
  if (c.wide) {
    const bh = Math.min(Math.max(f.h * 0.2, 0.45 * IN), 0.9 * IN);
    const depth = bh * 0.35;
    const s = 0.04 * IN;
    const aw = (f.w + (n - 1) * (depth - s)) / n;
    const colW = f.w / n;
    items.forEach((it, i) => {
      const x = f.x + i * (aw - depth + s);
      const fill = pal.layer(i, n);
      out.push({
        shape: {
          name: `Phase ${i + 1}`,
          geometry: i === 0 ? 'homePlate' : 'chevron',
          bounds: box(x, f.y, aw, bh),
          adjust: { adj: r((depth / Math.min(aw, bh)) * 100000) },
          fill,
          line: null,
        },
      });
      const tx = x + (i === 0 ? CARD_PAD : depth);
      const head = inArrow(it);
      texts.push(
        textBox(
          `Phase ${i + 1} name`,
          tx,
          f.y,
          x + aw - depth - tx,
          bh,
          head.trim()
            ? [
                {
                  role: 'head',
                  text: head,
                  bold: true,
                  colour: textOn(fill, style),
                  align: 'ctr',
                  font: 'major',
                },
              ]
            : [],
          'ctr',
        ),
      );
      const ty = f.y + bh + g * 0.6;
      texts.push(
        textBox(
          `Phase ${i + 1} text`,
          f.x + i * colW + g / 4,
          ty,
          colW - g / 2,
          f.y + f.h - ty,
          itemParas(under(it), it.detail, 'l'),
        ),
      );
    });
  } else {
    const rh = (f.h - (n - 1) * g * 0.5) / n;
    const ah = Math.min(rh, 0.9 * IN);
    const aw = f.w * 0.4;
    const depth = ah * 0.35;
    items.forEach((it, i) => {
      const y = f.y + i * (rh + g * 0.5) + (rh - ah) / 2;
      const fill = pal.layer(i, n);
      out.push({
        shape: {
          name: `Phase ${i + 1}`,
          geometry: 'homePlate',
          bounds: box(f.x, y, aw, ah),
          adjust: { adj: r((depth / Math.min(aw, ah)) * 100000) },
          fill,
          line: null,
        },
      });
      const head = inArrow(it);
      texts.push(
        textBox(
          `Phase ${i + 1} name`,
          f.x + CARD_PAD,
          y,
          aw - depth - CARD_PAD,
          ah,
          head.trim()
            ? [
                {
                  role: 'head',
                  text: head,
                  bold: true,
                  colour: textOn(fill, style),
                  align: 'ctr',
                  font: 'major',
                },
              ]
            : [],
          'ctr',
        ),
      );
      const tx = f.x + aw + g * 0.6;
      texts.push(
        textBox(
          `Phase ${i + 1} text`,
          tx,
          f.y + i * (rh + g * 0.5),
          f.x + f.w - tx,
          rh,
          itemParas(under(it), it.detail, 'l'),
          'ctr',
        ),
      );
    });
  }
  return [...out, ...texts];
}

const BUILDERS: Record<LayoutId, (c: Ctx) => Piece[]> = {
  process,
  timeline,
  comparison,
  kpi,
  cycle,
  funnel: (c) => layers(c, 'funnel'),
  pyramid: (c) => layers(c, 'pyramid'),
  hub,
  roadmap,
  list,
};

// ── sizing ───────────────────────────────────────────────────────────────────

const pt = (emu: number): number => emu / EMU_PER_PT;

function sizeOfPara(p: Para, level: number): number {
  const s = typeof p.role === 'number' ? p.role : sizeOf(p.role, level);
  return p.maxSize ? Math.min(s, p.maxSize) : s;
}

const measureOf = (pc: Piece, level: number, style: InfoStyle, height?: number) => {
  const b = pc.shape.bounds;
  const ins = pc.text!.insets;
  const k = pc.shape.geometry === 'ellipse' ? ELLIPSE_TEXT : 1;
  return measureText(
    pc.text!.paras.map((p) => ({
      text: p.text,
      size: sizeOfPara(p, level),
      bold: p.bold ?? false,
      font: p.font === 'major' ? style.fonts.major : style.fonts.minor,
      spaceAfter: p.spaceAfter ?? 0,
    })),
    pt(b.cx * k - ins.l - ins.r),
    pt((height ?? b.cy) * k - ins.t - ins.b),
  );
};

/**
 * Top-anchored text boxes shrink to their text, and the drawing is centred in the frame's height
 * when it does not fill it (a row of steps does not hang under the title).
 */
function compact(pieces: Piece[], level: number, style: InfoStyle, f: Frame): Piece[] {
  const out = pieces.map((pc): Piece => {
    if (
      !pc.text ||
      pc.text.anchor !== 't' ||
      pc.shape.geometry !== 'textBox' ||
      !pc.text.paras.length
    )
      return pc;
    const ins = pc.text.insets;
    const need = measureOf(pc, level, style).needPt;
    const h = r((need / (1 - FIT_MARGIN) + 6) * EMU_PER_PT + ins.t + ins.b);
    const b = pc.shape.bounds;
    return h < b.cy ? { ...pc, shape: { ...pc.shape, bounds: { ...b, cy: h } } } : pc;
  });
  const top = Math.min(...out.map((p) => p.shape.bounds.y));
  const bottom = Math.max(...out.map((p) => p.shape.bounds.y + p.shape.bounds.cy));
  const dy = r(f.y + (f.h - (bottom - top)) / 2 - top);
  if (dy <= 0) return out;
  return out.map((p) => ({
    ...p,
    shape: { ...p.shape, bounds: { ...p.shape.bounds, y: p.shape.bounds.y + dy } },
  }));
}

function fitsAt(pieces: readonly Piece[], level: number, style: InfoStyle): boolean {
  for (const pc of pieces) {
    if (!pc.text || pc.text.paras.length === 0) continue;
    if (!measureOf(pc, level, style).fits) return false;
  }
  return true;
}

/** Mirrors a shape left to right inside the frame (RTL decks). */
function mirror(s: DrawShape, f: Frame): DrawShape {
  const b = s.bounds;
  const flip = s.geometry === 'line' || s.geometry === 'chevron' || s.geometry === 'homePlate';
  const out: DrawShape = { ...s, bounds: { ...b, x: r(2 * f.x + f.w - b.x - b.cx) } };
  if (flip) {
    if (s.flipH) delete out.flipH;
    else out.flipH = true;
  }
  if (s.rotation) out.rotation = (360 - s.rotation) % 360;
  if (s.text)
    out.text = {
      ...s.text,
      paragraphs: s.text.paragraphs.map((p) => ({
        ...p,
        rtl: true,
        align: p.align === 'l' || p.align === undefined ? 'r' : p.align === 'r' ? 'l' : p.align,
      })),
    };
  return out;
}

export interface DrawInput {
  layout: LayoutId;
  items: readonly InfoItem[];
  groupTitles?: readonly [string, string];
  centre?: string;
  frame: Frame;
  style: InfoStyle;
  /** Largest label size to try (pt); lower it to step down after a failed fit check. */
  maxLevel?: number;
}

export interface Drawn {
  shapes: DrawShape[];
  /** The label size used (pt). */
  level: number;
}

/** A frame is wide enough for the row layouts. */
export const isWide = (f: Frame): boolean => f.w >= f.h * 1.15;

/**
 * The shapes of an infographic in `frame`, text at the largest level (label size, pt) where
 * every text fits its box; null when the text does not fit even at `MIN_LEVEL`.
 */
export function drawInfographic(input: DrawInput): Drawn | null {
  const f = input.frame;
  const style = input.style;
  const ctx: Ctx = {
    items: input.items,
    f,
    g: Math.round(Math.min(f.w, f.h) * 0.045),
    wide: isWide(f),
    pal: paletteOf(style),
    style,
    groupTitles: input.groupTitles ?? ['', ''],
    centre: input.centre ?? '',
  };
  const def = LAYOUTS[input.layout];
  if (input.items.length < (def.uses.groups ? 2 : def.min) || input.items.length > def.max)
    return null;
  const build = Object.hasOwn(BUILDERS, input.layout) ? BUILDERS[input.layout] : undefined;
  if (!build) return null;
  const pieces = build(ctx);
  const top = Math.min(MAX_LEVEL, input.maxLevel ?? MAX_LEVEL, Math.max(MIN_LEVEL, r(pt(f.h) / 9)));
  for (let level = top; level >= MIN_LEVEL; level--) {
    if (!fitsAt(pieces, level, style)) continue;
    const shapes = compact(pieces, level, style, f).map((pc): DrawShape => {
      const s: DrawShape = { ...pc.shape };
      if (pc.text && pc.text.paras.length)
        s.text = {
          anchor: pc.text.anchor,
          insets: pc.text.insets,
          lang: style.lang,
          paragraphs: pc.text.paras.map((p) => ({
            text: p.text,
            size: sizeOfPara(p, level),
            bold: p.bold ?? false,
            colour: p.colour,
            align: p.align ?? 'l',
            font: p.font ?? 'minor',
            ...(p.spaceAfter ? { spaceAfter: p.spaceAfter } : {}),
          })),
        };
      return style.rtl ? mirror(s, f) : s;
    });
    return { shapes, level };
  }
  return null;
}
