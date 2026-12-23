import type { DrawColour } from '@slidecraft/pptx-core';
import { measureText } from '../fit/estimate.js';
import { contrastRatio } from '../scan/contrast.js';
import {
  badge,
  box,
  card,
  CARD_INSETS,
  CARD_PAD,
  DARK,
  DARK_MUTED,
  hexOf,
  IN,
  itemParas,
  line,
  LINE_W,
  listRows,
  MUTED,
  pt,
  r,
  RULE,
  textBox,
  textOn,
} from './kit.js';
import type { Ctx, Para, Piece } from './kit.js';
import type { InfoItem, InfoStyle } from './types.js';

/** Process, time and list styles. */

const WHITE: DrawColour = { scheme: 'lt1' };

/** A dark accent for numbers on a tint, falling back to dark text when it reads poorly. */
export function inkOn(solid: DrawColour, bgFill: DrawColour, style: InfoStyle): DrawColour {
  const dark = { ...solid, lumMod: 75 };
  return contrastRatio(hexOf(dark, style.colours), hexOf(bgFill, style.colours)) >= 3 ? dark : DARK;
}

/** The largest bold size (pt) up to `max` at which `text` is one line of `widthEmu`. */
export function oneLineSize(text: string, widthEmu: number, max: number, style: InfoStyle): number {
  for (let s = max; s > 10; s--) {
    const m = measureText(
      [{ text, size: s, bold: true, font: style.fonts.major, spaceAfter: 0 }],
      pt(widthEmu),
      s * 1.5,
    );
    if (m.fits && m.lines[0] === 1) return s;
  }
  return 10;
}

/** A tick made of two lines inside a circle of diameter `d` centred on (cx, cy). */
export function tick(name: string, cx: number, cy: number, d: number, colour = WHITE): Piece[] {
  return [
    line(
      `${name} tick 1`,
      cx - 0.22 * d,
      cy + 0.0 * d,
      cx - 0.06 * d,
      cy + 0.17 * d,
      false,
      colour,
    ),
    line(
      `${name} tick 2`,
      cx - 0.06 * d,
      cy + 0.17 * d,
      cx + 0.24 * d,
      cy - 0.17 * d,
      false,
      colour,
    ),
  ];
}

/** A cross made of two lines inside a circle of diameter `d` centred on (cx, cy). */
export function cross(name: string, cx: number, cy: number, d: number, colour = WHITE): Piece[] {
  const k = 0.17 * d;
  return [
    line(`${name} cross 1`, cx - k, cy - k, cx + k, cy + k, false, colour),
    line(`${name} cross 2`, cx - k, cy + k, cx + k, cy - k, false, colour),
  ];
}

const dot = (name: string, cx: number, cy: number, d: number, fill: DrawColour): Piece => ({
  shape: { name, geometry: 'ellipse', bounds: box(cx - d / 2, cy - d / 2, d, d), fill, line: null },
});

const rectPiece = (
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: DrawColour,
): Piece => ({ shape: { name, geometry: 'rect', bounds: box(x, y, w, h), fill, line: null } });

/** Number text of a card ("01"). */
const numText = (i: number): string => String(i + 1).padStart(2, '0');

// ── chevrons ─────────────────────────────────────────────────────────────────

/** Like the roadmap, with the step number in an arrow when a step has no heading. */
export function chevronItems(items: readonly InfoItem[]): InfoItem[] {
  return items.map((it, i) =>
    it.label.trim() || it.value.trim() ? it : { ...it, value: String(i + 1) },
  );
}

// ── staircase ────────────────────────────────────────────────────────────────

export function staircase(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  if (c.wide) {
    const cw = (f.w - (n - 1) * g * 0.4) / n;
    const lo = f.h * 0.14;
    const hi = f.h * 0.4;
    items.forEach((it, i) => {
      const h = n === 1 ? hi : lo + ((hi - lo) * i) / (n - 1);
      const x = f.x + i * (cw + g * 0.4);
      const y = f.y + f.h - h;
      const fill = pal.layer(i, n);
      const size = Math.max(10, Math.min(22, Math.round((lo / 12700) * 0.3)));
      out.push({
        shape: {
          name: `Step ${i + 1}`,
          geometry: 'rect',
          bounds: box(x, y, cw, h),
          fill,
          line: null,
        },
        text: {
          paras: [
            {
              role: size,
              text: String(i + 1),
              bold: true,
              colour: textOn(fill, style),
              align: 'l',
              font: 'major',
            },
          ],
          anchor: 't',
          insets: { l: CARD_PAD, t: r(CARD_PAD * 0.6), r: CARD_PAD, b: 0 },
        },
      });
      texts.push(
        textBox(
          `Step ${i + 1} text`,
          x,
          f.y,
          cw,
          y - g * 0.4 - f.y,
          itemParas(it.label, it.detail, 'l'),
          'b',
        ),
      );
    });
  } else {
    const off = Math.min(f.w * 0.1, 0.7 * IN);
    const rh = (f.h - (n - 1) * g * 0.5) / n;
    items.forEach((it, i) => {
      const y = f.y + i * (rh + g * 0.5);
      const x = f.x + i * off;
      const d = Math.min(rh * 0.8, 0.7 * IN);
      out.push(
        badge(`Step ${i + 1}`, x + d / 2, y + rh / 2, d, pal.layer(i, n), String(i + 1), style),
      );
      texts.push(
        textBox(
          `Step ${i + 1} text`,
          x + d + g * 0.5,
          y,
          f.x + f.w - (x + d + g * 0.5),
          rh,
          itemParas(it.label, it.detail, 'l'),
          'ctr',
        ),
      );
    });
  }
  return [...out, ...texts];
}

// ── zigzag and vertical timelines ────────────────────────────────────────────

function datedParas(it: InfoItem, align: 'l' | 'ctr' | 'r'): Para[] {
  const head = it.value.trim() ? it.value : '';
  const out: Para[] = [];
  if (head)
    out.push({
      role: 'date',
      text: head,
      bold: true,
      colour: TEXT_INK,
      align,
      font: 'major',
      spaceAfter: 2,
    });
  out.push(...itemParas(it.label, it.detail, align));
  return out;
}
const TEXT_INK: DrawColour = { scheme: 'tx1' };

export function zigzag(c: Ctx): Piece[] {
  if (!c.wide) return vtimeline(c);
  const { items, f, g, pal } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const axisY = f.y + f.h / 2;
  const step = f.w / n;
  const d = Math.min(0.22 * IN, step * 0.2);
  out.push(line('Axis', f.x, axisY, f.x + f.w, axisY, true));
  items.forEach((it, i) => {
    const cx = f.x + (i + 0.5) * step;
    const up = i % 2 === 0;
    const tw = Math.min(2 * step - g, f.w * 0.5, 2 * (cx - f.x), 2 * (f.x + f.w - cx));
    const stem = 0.18 * IN;
    const tx = Math.max(f.x, Math.min(f.x + f.w - tw, cx - tw / 2));
    const room = f.h / 2 - d / 2 - stem - g * 0.3;
    out.push(
      line(
        `Stem ${i + 1}`,
        cx,
        up ? axisY - d / 2 : axisY + d / 2,
        cx,
        up ? axisY - d / 2 - stem : axisY + d / 2 + stem,
      ),
    );
    out.push(dot(`Point ${i + 1}`, cx, axisY, d, pal.solid(i)));
    texts.push(
      textBox(
        `Point ${i + 1} text`,
        tx,
        up ? f.y : axisY + d / 2 + stem + g * 0.3,
        tw,
        room,
        datedParas(it, 'ctr'),
        up ? 'b' : 't',
      ),
    );
  });
  return [...out, ...texts];
}

export function vtimeline(c: Ctx): Piece[] {
  const { items, f, g, pal } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const axisX = f.x + f.w / 2;
  const rh = f.h / n;
  const d = Math.min(0.22 * IN, rh * 0.3);
  out.push(line('Axis', axisX, f.y, axisX, f.y + f.h, true));
  items.forEach((it, i) => {
    const cy = f.y + (i + 0.5) * rh;
    const left = i % 2 === 0;
    const tw = f.w / 2 - d / 2 - g * 0.6;
    const th = Math.min(2 * rh - g * 0.5, 2 * (cy - f.y), 2 * (f.y + f.h - cy));
    const ty = cy - th / 2;
    out.push(dot(`Point ${i + 1}`, axisX, cy, d, pal.solid(i)));
    out.push(
      line(
        `Branch ${i + 1}`,
        left ? axisX - d / 2 : axisX + d / 2,
        cy,
        left ? axisX - d / 2 - g * 0.4 : axisX + d / 2 + g * 0.4,
        cy,
      ),
    );
    texts.push(
      textBox(
        `Point ${i + 1} text`,
        left ? f.x : axisX + d / 2 + g * 0.6,
        ty,
        tw,
        th,
        datedParas(it, left ? 'r' : 'l'),
        'ctr',
      ),
    );
  });
  return [...out, ...texts];
}

// ── cards ────────────────────────────────────────────────────────────────────

function cardGrid(c: Ctx, numbered: boolean): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const cols = c.wide ? (n <= 3 ? n : n === 4 ? 2 : 3) : n <= 3 ? 1 : 2;
  const rows = Math.ceil(n / cols);
  const cw = (f.w - (cols - 1) * g) / cols;
  const chMax = (f.h - (rows - 1) * g) / rows;
  const ch = Math.min(chMax, Math.max(1.9 * IN, cw * 0.8));
  const y0 = f.y + (f.h - (rows * ch + (rows - 1) * g)) / 2;
  const out: Piece[] = [];
  const marks: Piece[] = [];
  items.forEach((it, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols;
    const rowW = inRow * cw + (inRow - 1) * g;
    const x = f.x + (f.w - rowW) / 2 + col * (cw + g);
    const y = y0 + row * (ch + g);
    const tint = pal.tint(i);
    const solid = pal.solid(i);
    const paras: Para[] = [];
    let top = CARD_PAD;
    if (numbered) {
      paras.push({
        role: 26,
        text: numText(i),
        bold: true,
        colour: inkOn(solid, tint, style),
        align: 'l',
        font: 'major',
        spaceAfter: 4,
      });
    } else {
      top = r(CARD_PAD + 0.14 * IN);
      marks.push(
        rectPiece(`Card ${i + 1} bar`, x + CARD_PAD, y + CARD_PAD, 0.45 * IN, 0.06 * IN, solid),
      );
    }
    paras.push(...itemParas(it.label, it.detail, 'l', { label: DARK, detail: DARK_MUTED }));
    out.push(
      card(`Card ${i + 1}`, x, y, cw, ch, tint, paras, numbered ? 't' : 'ctr', {
        ...CARD_INSETS,
        t: top,
      }),
    );
  });
  return [...out, ...marks];
}

export const numberedCards = (c: Ctx): Piece[] => cardGrid(c, true);
export const featureGrid = (c: Ctx): Piece[] => cardGrid(c, false);

// ── checklist, agenda, takeaways, quote ──────────────────────────────────────

export function checklist(c: Ctx): Piece[] {
  const { items, f, g, pal } = c;
  const n = items.length;
  const cols = n > 4 && c.wide ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const gy = g * 0.5;
  const rh = Math.min((f.h - (rows - 1) * gy) / rows, 1.2 * IN);
  const colW = (f.w - (cols - 1) * g * 1.5) / cols;
  const d = Math.min(rh * 0.6, 0.5 * IN, colW * 0.15);
  const out: Piece[] = [];
  const texts: Piece[] = [];
  items.forEach((it, i) => {
    const col = Math.floor(i / rows);
    const row = i % rows;
    const x = f.x + col * (colW + g * 1.5);
    const y = f.y + row * (rh + gy);
    const cx = x + d / 2;
    const cy = y + rh / 2;
    out.push(dot(`Check ${i + 1}`, cx, cy, d, pal.solid(i)));
    out.push(...tick(`Check ${i + 1}`, cx, cy, d));
    texts.push(
      textBox(
        `Check ${i + 1} text`,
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

export function agenda(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const rh = Math.min(f.h / n, 1.1 * IN);
  const y0 = f.y + (f.h - rh * n) / 2;
  const numW = Math.min(f.w * 0.14, 1.1 * IN);
  const out: Piece[] = [];
  const texts: Piece[] = [];
  items.forEach((it, i) => {
    const y = y0 + i * rh;
    const solid = pal.solid(i);
    texts.push(
      textBox(
        `Topic ${i + 1} number`,
        f.x,
        y,
        numW,
        rh,
        [
          {
            role: 24,
            text: numText(i),
            bold: true,
            colour: inkOn(solid, { scheme: 'lt1' }, style),
            align: 'l',
            font: 'major',
          },
        ],
        'ctr',
      ),
    );
    texts.push(
      textBox(
        `Topic ${i + 1} text`,
        f.x + numW + g * 0.4,
        y,
        f.w - numW - g * 0.4,
        rh,
        itemParas(it.label, it.detail, 'l'),
        'ctr',
      ),
    );
    if (i < n - 1) out.push(line(`Rule ${i + 1}`, f.x, y + rh, f.x + f.w, y + rh));
  });
  return [...out, ...texts];
}

export function takeaways(c: Ctx): Piece[] {
  const { items, f, g, pal } = c;
  const n = items.length;
  const gy = g * 0.6;
  const ch = Math.min((f.h - (n - 1) * gy) / n, 1.5 * IN);
  const y0 = f.y + (f.h - (n * ch + (n - 1) * gy)) / 2;
  const barW = 0.08 * IN;
  const out: Piece[] = [];
  const bars: Piece[] = [];
  items.forEach((it, i) => {
    const y = y0 + i * (ch + gy);
    out.push({
      shape: {
        name: `Takeaway ${i + 1}`,
        geometry: 'rect',
        bounds: box(f.x, y, f.w, ch),
        fill: pal.tint(i),
        line: null,
      },
      text: {
        paras: itemParas(it.label, it.detail, 'l', { label: DARK, detail: DARK_MUTED }),
        anchor: 'ctr',
        insets: { ...CARD_INSETS, l: r(barW + CARD_PAD * 1.5) },
      },
    });
    bars.push(rectPiece(`Takeaway ${i + 1} bar`, f.x, y, barW, ch, pal.solid(i)));
  });
  return [...out, ...bars];
}

export function quote(c: Ctx): Piece[] {
  const { items, f, g, pal } = c;
  const it = items[0]!;
  const text = it.detail.trim() || it.label.trim();
  const by = it.detail.trim() ? it.label.trim() : '';
  const barW = 0.1 * IN;
  const w = Math.min(f.w, 10 * IN);
  const x = f.x + (f.w - w) / 2;
  const paras: Para[] = [
    { role: 'value', text, colour: { scheme: 'tx1' }, align: 'l', font: 'major' },
  ];
  if (by) paras.push({ role: 'detail', text: by, bold: true, colour: MUTED, align: 'l' });
  return [
    rectPiece('Quote bar', x, f.y + f.h * 0.1, barW, f.h * 0.8, pal.solid(0)),
    {
      shape: {
        name: 'Quote text',
        geometry: 'textBox',
        bounds: box(x + barW + g, f.y, w - barW - g, f.h),
      },
      text: { paras: spaced(paras), anchor: 'ctr', insets: { l: 0, t: 0, r: 0, b: 0 } },
    },
  ];
}

function spaced(paras: Para[]): Para[] {
  return paras.map((p, i) => (i < paras.length - 1 ? { ...p, spaceAfter: 10 } : p));
}

export { listRows, RULE, LINE_W };
