import type { DrawColour, DrawShape } from '@slidecraft/pptx-core';
import { EMU_PER_PT } from '../fixers/common.js';
import { FIT_MARGIN, measureText } from '../fit/estimate.js';
import {
  badge,
  box,
  card,
  CARD_INSETS,
  CARD_PAD,
  DARK,
  DARK_MUTED,
  ELLIPSE_TEXT,
  hexOf,
  IN,
  itemParas,
  largestFit,
  line,
  LINE_W,
  listRows,
  MAX_LEVEL,
  MIN_LEVEL,
  overlapping,
  paletteOf,
  pt,
  r,
  RULE,
  sizeOf,
  spread,
  TEXT,
  textBox,
  textOn,
  words,
} from './kit.js';
import type { Ctx, Para, Piece } from './kit.js';
import { contrastRatio } from '../scan/contrast.js';
import {
  agenda,
  checklist,
  chevronItems,
  featureGrid,
  numberedCards,
  quote,
  staircase,
  takeaways,
  vtimeline,
  zigzag,
} from './styles-a.js';
import {
  bars,
  beforeAfter,
  bigNumber,
  matrix,
  numberRow,
  org,
  pillars,
  progress,
  prosCons,
  stack,
  swot,
  target,
  venn,
} from './styles-b.js';
import { LAYOUTS } from './types.js';
import type { Frame, InfoItem, InfoStyle, LayoutId } from './types.js';

export { hexOf, MAX_LEVEL, MIN_LEVEL, sizeOf } from './kit.js';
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
  chevrons: (c) => roadmap({ ...c, items: chevronItems(c.items) }),
  staircase,
  zigzag,
  vtimeline,
  numberedCards,
  featureGrid,
  matrix,
  swot,
  venn,
  prosCons,
  beforeAfter,
  org,
  pillars,
  target,
  stack,
  bars,
  progress,
  bigNumber,
  numberRow,
  checklist,
  agenda,
  takeaways,
  quote,
};

// ── sizing ───────────────────────────────────────────────────────────────────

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
      ...(s.text.insets
        ? { insets: { ...s.text.insets, l: s.text.insets.r, r: s.text.insets.l } }
        : {}),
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
