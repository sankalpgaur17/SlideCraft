import type { DrawColour } from '@slidecraft/pptx-core';
import { measureText } from '../fit/estimate.js';
import {
  badge,
  box,
  card,
  CARD_INSETS,
  CARD_PAD,
  DARK,
  DARK_MUTED,
  IN,
  itemParas,
  line,
  listRows,
  MUTED,
  pt,
  r,
  RULE,
  textBox,
  textOn,
} from './kit.js';
import type { Ctx, Para, Piece } from './kit.js';
import { cross, inkOn, oneLineSize, tick } from './styles-a.js';
import type { InfoItem } from './types.js';

/** Compare, hierarchy and number styles. */

const WHITE: DrawColour = { scheme: 'lt1' };

const rectPiece = (
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: DrawColour,
  geometry: 'rect' | 'roundRect' = 'rect',
): Piece => ({ shape: { name, geometry, bounds: box(x, y, w, h), fill, line: null } });

// ── numbers in text ──────────────────────────────────────────────────────────

/** The number of a value text ("42%", "$1.2m", "1,200") and its unit (what is left), or null. */
export function numericOf(value: string): { n: number; unit: string } | null {
  const m = /(\d[\d,]*(?:\.\d+)?)/.exec(value);
  if (!m) return null;
  let n = Number(m[1]!.replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const rest = value.replace(m[0], '#');
  const mult = /#\s*(k|m|mn|b|bn|cr|lakh|lakhs)\b/i.exec(rest)?.[1]?.toLowerCase();
  if (mult)
    n *= { k: 1e3, m: 1e6, mn: 1e6, b: 1e9, bn: 1e9, cr: 1e7, lakh: 1e5, lakhs: 1e5 }[mult] ?? 1;
  return { n, unit: rest.replace(/[\s.,]/g, '').toLowerCase() };
}

// ── 2 x 2 matrix and SWOT ────────────────────────────────────────────────────

function quadrants(c: Ctx, swot: boolean): Piece[] {
  const { items, f, g, pal, style } = c;
  const cw = (f.w - g) / 2;
  const ch = (f.h - g) / 2;
  const out: Piece[] = [];
  const over: Piece[] = [];
  if (!swot) {
    out.push(line('Axis x', f.x + f.w / 2, f.y, f.x + f.w / 2, f.y + f.h));
    out.push(line('Axis y', f.x, f.y + f.h / 2, f.x + f.w, f.y + f.h / 2));
  }
  items.forEach((it, i) => {
    const x = f.x + (i % 2) * (cw + g);
    const y = f.y + Math.floor(i / 2) * (ch + g);
    if (swot) {
      const solid = pal.layer(i, 4);
      const letter = ([...it.label.trim()][0] ?? 'SWOT'[i]!).toUpperCase();
      const d = Math.min(ch * 0.3, 0.5 * IN);
      out.push(
        card(
          `Quadrant ${i + 1}`,
          x,
          y,
          cw,
          ch,
          pal.tint(i),
          itemParas(it.label, it.detail, 'l', { label: DARK, detail: DARK_MUTED }),
          't',
          {
            ...CARD_INSETS,
            t: r(CARD_PAD * 1.6 + d),
          },
        ),
      );
      over.push(
        badge(
          `Quadrant ${i + 1} letter`,
          x + CARD_PAD + d / 2,
          y + CARD_PAD + d / 2,
          d,
          solid,
          letter,
          style,
        ),
      );
    } else {
      out.push(
        card(
          `Quadrant ${i + 1}`,
          x,
          y,
          cw,
          ch,
          pal.tint(i),
          itemParas(it.label, it.detail, 'l', { label: DARK, detail: DARK_MUTED }),
          'ctr',
        ),
      );
    }
  });
  return [...out, ...over];
}

export const matrix = (c: Ctx): Piece[] => quadrants(c, false);
export const swot = (c: Ctx): Piece[] => quadrants(c, true);

// ── Venn ─────────────────────────────────────────────────────────────────────

export function venn(c: Ctx): Piece[] {
  const { items, f, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const area = c.wide
    ? { x: f.x, y: f.y, w: f.w * 0.46, h: f.h }
    : { x: f.x, y: f.y, w: f.w, h: f.h * 0.46 };
  const R = n === 2 ? Math.min(area.h * 0.5, area.w * 0.3) : Math.min(area.h * 0.32, area.w * 0.27);
  const pos: Array<[number, number]> =
    n === 2
      ? [
          [-0.6 * R, 0],
          [0.6 * R, 0],
        ]
      : [
          [-0.6 * R, -0.52 * R],
          [0.6 * R, -0.52 * R],
          [0, 0.52 * R],
        ];
  const mx = area.x + area.w / 2;
  const my = area.y + area.h / 2;
  const mark = Math.min(R * 0.3, 0.5 * IN);
  items.forEach((_, i) => {
    const [dx, dy] = pos[i]!;
    const fill: DrawColour = { ...pal.solid(i), alpha: 55 };
    out.push({
      shape: {
        name: `Circle ${i + 1}`,
        geometry: 'ellipse',
        bounds: box(mx + dx - R, my + dy - R, 2 * R, 2 * R),
        fill,
        line: { colour: pal.solid(i), width: 19050 },
      },
    });
  });
  const marks: Piece[] = items.map((_, i) => {
    const [dx, dy] = pos[i]!;
    // the number sits in the part of the circle that no other circle covers
    const k = n === 2 ? 0.52 : 0.44;
    const ox = (dx === 0 ? 0 : Math.sign(dx)) * R * k;
    const oy = n === 2 ? 0 : Math.sign(dy) * R * k;
    return badge(
      `Circle ${i + 1} number`,
      mx + dx + ox,
      my + dy + oy,
      mark,
      pal.layer(i, n),
      String(i + 1),
      style,
    );
  });
  const rest = c.wide
    ? { x: f.x + f.w * 0.5, y: f.y, w: f.w * 0.5, h: f.h }
    : { x: f.x, y: f.y + f.h * 0.5, w: f.w, h: f.h * 0.5 };
  return [...out, ...marks, ...listRows(c, rest, 1, 'Part')].map((p) => p);
}

// ── pros and cons, before and after ──────────────────────────────────────────

function groupsOf(c: Ctx): [InfoItem[], InfoItem[]] {
  return [c.items.filter((x) => x.group === 0), c.items.filter((x) => x.group === 1)];
}

export function prosCons(c: Ctx): Piece[] {
  const { f, g, style, pal } = c;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const marks: Piece[] = [];
  const colW = c.wide ? (f.w - g * 1.5) / 2 : f.w;
  const groups = groupsOf(c);
  const titled = c.groupTitles.some((t) => t.trim());
  const blocks = c.wide ? [0, 1] : [0, 1];
  const rows = Math.max(1, groups[0].length, groups[1].length);
  const hh = titled ? Math.min(Math.max(f.h * 0.12, 0.4 * IN), 0.65 * IN) : 0;
  blocks.forEach((k) => {
    const list = groups[k]!;
    const x = c.wide ? f.x + k * (colW + g * 1.5) : f.x;
    const colH = c.wide ? f.h : (f.h - g) / 2;
    const y0 = c.wide ? f.y : f.y + k * (colH + g);
    const fill: DrawColour = { scheme: k === 0 ? 'accent1' : 'accent2' };
    const head = c.groupTitles[k] ?? '';
    if (titled)
      out.push(
        card(
          `Heading ${k + 1}`,
          x,
          y0,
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
    const top = y0 + (titled ? hh + g * 0.5 : 0);
    const n = Math.max(1, c.wide ? rows : list.length);
    const gy = g * 0.35;
    const rh = Math.min((y0 + colH - top - (n - 1) * gy) / n, 1.1 * IN);
    const d = Math.min(rh * 0.6, 0.46 * IN);
    list.forEach((it, i) => {
      const y = top + i * (rh + gy);
      const cx = x + d / 2;
      const cy = y + rh / 2;
      out.push({
        shape: {
          name: `${k === 0 ? 'Pro' : 'Con'} ${i + 1}`,
          geometry: 'ellipse',
          bounds: box(cx - d / 2, cy - d / 2, d, d),
          fill,
          line: null,
        },
      });
      marks.push(...(k === 0 ? tick(`Pro ${i + 1}`, cx, cy, d) : cross(`Con ${i + 1}`, cx, cy, d)));
      texts.push(
        textBox(
          `${k === 0 ? 'Pro' : 'Con'} ${i + 1} text`,
          x + d + g * 0.5,
          y,
          colW - d - g * 0.5,
          rh,
          itemParas(it.label, it.detail, 'l'),
          'ctr',
        ),
      );
    });
  });
  void pal;
  if (c.wide) {
    const top = f.y + (titled ? hh + g * 0.5 : 0);
    const bottom = top + Math.min(rows * 1.1 * IN, f.y + f.h - top);
    out.unshift(line('Divider', f.x + f.w / 2, top, f.x + f.w / 2, Math.min(bottom, f.y + f.h)));
  }
  return [...out, ...marks, ...texts];
}

export function beforeAfter(c: Ctx): Piece[] {
  const { f, g, style } = c;
  const groups = groupsOf(c);
  const out: Piece[] = [];
  const ah = Math.min(f.h * 0.22, 0.9 * IN);
  const aw = Math.min(f.w * 0.09, 0.8 * IN);
  const pw = c.wide ? (f.w - aw - 2 * g * 0.6) / 2 : f.w;
  const ph = c.wide ? f.h : (f.h - aw - 2 * g * 0.6) / 2;
  const fills: DrawColour[] = [{ scheme: 'lt2' }, { scheme: 'accent1', lumMod: 20, lumOff: 80 }];
  [0, 1].forEach((k) => {
    const list = groups[k]!;
    const head = c.groupTitles[k] ?? '';
    const x = c.wide ? f.x + k * (pw + aw + 2 * g * 0.6) : f.x;
    const y = c.wide ? f.y : f.y + k * (ph + aw + 2 * g * 0.6);
    const paras: Para[] = [];
    if (head.trim())
      paras.push({
        role: 'centre',
        text: head,
        bold: true,
        colour:
          k === 0 ? { scheme: 'dk1', lumMod: 65, lumOff: 35 } : { scheme: 'accent1', lumMod: 75 },
        align: 'l',
        font: 'major',
        spaceAfter: 10,
      });
    list.forEach((it, i) => {
      const ip = itemParas(it.label, it.detail, 'l', { label: DARK, detail: DARK_MUTED });
      if (i < list.length - 1 && ip.length)
        ip[ip.length - 1] = { ...ip[ip.length - 1]!, spaceAfter: 8 };
      paras.push(...ip);
    });
    out.push(card(`Panel ${k + 1}`, x, y, pw, ph, fills[k]!, paras, 'ctr'));
  });
  const solid: DrawColour = { scheme: 'accent1' };
  if (c.wide)
    out.push({
      shape: {
        name: 'Arrow',
        geometry: 'homePlate',
        bounds: box(f.x + pw + g * 0.6, f.y + f.h / 2 - ah / 2, aw, ah),
        adjust: { adj: 50000 },
        fill: solid,
        line: null,
      },
    });
  else
    out.push({
      shape: {
        name: 'Arrow',
        geometry: 'triangle',
        bounds: box(f.x + f.w / 2 - ah / 2, f.y + ph + g * 0.6, ah, aw),
        rotation: 180,
        fill: solid,
        line: null,
      },
    });
  void style;
  return out;
}

// ── hierarchy ────────────────────────────────────────────────────────────────

export function org(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const cards: Piece[] = [];
  const rootFill: DrawColour = { scheme: 'accent1' };
  const hasRoot = c.centre.trim().length > 0;
  const rootPara = (): Para[] => [
    {
      role: 'head',
      text: c.centre,
      bold: true,
      colour: textOn(rootFill, style),
      align: 'ctr',
      font: 'major',
    },
  ];
  if (c.wide) {
    const rw = Math.min(f.w * 0.36, 4.2 * IN);
    const rh = hasRoot ? Math.min(f.h * 0.18, 0.9 * IN) : 0;
    const cw = (f.w - (n - 1) * g) / n;
    const top = f.y + rh + (hasRoot ? g * 1.6 : 0);
    const ch = Math.min(f.y + f.h - top, 2.6 * IN);
    const busY = f.y + rh + g * 0.8;
    if (hasRoot) {
      out.push(card('Root', f.x + (f.w - rw) / 2, f.y, rw, rh, rootFill, rootPara()));
      out.push(line('Stem', f.x + f.w / 2, f.y + rh, f.x + f.w / 2, busY));
      if (n > 1) out.push(line('Bus', f.x + cw / 2, busY, f.x + f.w - cw / 2, busY));
    }
    items.forEach((it, i) => {
      const x = f.x + i * (cw + g);
      if (hasRoot) out.push(line(`Drop ${i + 1}`, x + cw / 2, busY, x + cw / 2, top));
      cards.push(
        card(
          `Branch ${i + 1}`,
          x,
          top,
          cw,
          ch,
          pal.tint(i),
          itemParas(it.label, it.detail, 'ctr', { label: DARK, detail: DARK_MUTED }),
          'ctr',
        ),
      );
    });
  } else {
    const rh = hasRoot ? Math.min(f.h * 0.1, 0.8 * IN) : 0;
    const spineX = f.x + g * 0.8;
    const top = f.y + rh + (hasRoot ? g * 0.8 : 0);
    const gy = g * 0.5;
    const ch = Math.min((f.y + f.h - top - (n - 1) * gy) / n, 1.4 * IN);
    if (hasRoot) {
      out.push(card('Root', f.x, f.y, f.w, rh, rootFill, rootPara()));
      out.push(line('Spine', spineX, f.y + rh, spineX, top + (n - 1) * (ch + gy) + ch / 2));
    }
    items.forEach((it, i) => {
      const y = top + i * (ch + gy);
      if (hasRoot)
        out.push(line(`Branch line ${i + 1}`, spineX, y + ch / 2, f.x + g * 1.6, y + ch / 2));
      cards.push(
        card(
          `Branch ${i + 1}`,
          f.x + g * 1.6,
          y,
          f.w - g * 1.6,
          ch,
          pal.tint(i),
          itemParas(it.label, it.detail, 'l', { label: DARK, detail: DARK_MUTED }),
          'ctr',
        ),
      );
    });
  }
  return [...out, ...cards];
}

export function pillars(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const roofH = Math.min(f.h * 0.2, 1.0 * IN);
  const baseH = Math.min(f.h * 0.06, 0.3 * IN);
  const roofFill: DrawColour = { scheme: 'accent1' };
  const pad = g * 0.5;
  const cw = (f.w - 2 * pad - (n - 1) * g * 0.8) / n;
  const colTop = f.y + roofH + g * 0.5;
  const colH = f.y + f.h - baseH - g * 0.3 - colTop;
  const inset = (roofH * 0.6) / 1;
  out.push({
    shape: {
      name: 'Roof',
      geometry: 'trapezoid',
      bounds: box(f.x, f.y, f.w, roofH),
      adjust: { adj: r((inset / Math.min(f.w, roofH)) * 100000) },
      fill: roofFill,
      line: null,
    },
  });
  if (c.centre.trim())
    texts.push(
      textBox(
        'Roof text',
        f.x + inset + g,
        f.y,
        f.w - 2 * inset - 2 * g,
        roofH,
        [
          {
            role: 'head',
            text: c.centre,
            bold: true,
            colour: textOn(roofFill, style),
            align: 'ctr',
            font: 'major',
          },
        ],
        'ctr',
      ),
    );
  out.push(rectPiece('Base', f.x, f.y + f.h - baseH, f.w, baseH, roofFill));
  items.forEach((it, i) => {
    const x = f.x + pad + i * (cw + g * 0.8);
    out.push(
      card(
        `Pillar ${i + 1}`,
        x,
        colTop,
        cw,
        colH,
        pal.tint(i),
        itemParas(it.label, it.detail, 'ctr', { label: DARK, detail: DARK_MUTED }),
        'ctr',
      ),
    );
  });
  return [...out, ...texts];
}

export function target(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const wide = c.wide;
  const D = wide ? Math.min(f.h, f.w * 0.4) : Math.min(f.w * 0.75, f.h * 0.42);
  const cx = wide ? f.x + D / 2 : f.x + f.w / 2;
  const bottom = wide ? f.y + (f.h + D) / 2 : f.y + D;
  items.forEach((_, i) => {
    const d = (D * (n - i)) / n;
    out.push({
      shape: {
        name: `Ring ${i + 1}`,
        geometry: 'ellipse',
        bounds: box(cx - d / 2, bottom - d, d, d),
        fill: pal.layer(i, n),
        line: { colour: WHITE, width: 19050 },
      },
    });
  });
  if (wide) {
    const lh = D / n;
    const tx = f.x + D + g;
    items.forEach((it, i) => {
      const y = bottom - D + i * lh;
      const cy = y + lh / 2;
      out.push(line(`Leader ${i + 1}`, cx, cy, tx - g * 0.2, cy));
      out.push({
        shape: {
          name: `Dot ${i + 1}`,
          geometry: 'ellipse',
          bounds: box(cx - 0.05 * IN, cy - 0.05 * IN, 0.1 * IN, 0.1 * IN),
          fill: WHITE,
          line: null,
        },
      });
      texts.push(
        textBox(
          `Ring ${i + 1} text`,
          tx,
          y,
          f.x + f.w - tx,
          lh,
          itemParas(it.label, it.detail, 'l'),
          'ctr',
        ),
      );
    });
  } else {
    const lh = D / n;
    items.forEach((_, i) => {
      const y = bottom - D + i * lh;
      out.push(
        badge(
          `Ring ${i + 1} number`,
          cx,
          y + lh / 2,
          Math.min(lh * 0.7, 0.4 * IN),
          { scheme: 'lt1' },
          String(i + 1),
          style,
        ),
      );
    });
    const top = bottom + g;
    texts.push(...listRows(c, { x: f.x, y: top, w: f.w, h: f.y + f.h - top }, 1, 'Ring'));
  }
  return [...out, ...texts];
}

export function stack(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const gy = g * 0.3;
  const lh = Math.min((f.h - (n - 1) * gy) / n, 1.4 * IN);
  const y0 = f.y + (f.h - (n * lh + (n - 1) * gy)) / 2;
  const hasDetail = items.some((it) => it.detail.trim());
  const bw = hasDetail ? f.w * (c.wide ? 0.3 : 0.38) : f.w;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  items.forEach((it, i) => {
    const y = y0 + i * (lh + gy);
    const fill = pal.layer(i, n);
    out.push(rectPiece(`Layer ${i + 1} band`, f.x, y, f.w, lh, pal.tint(i)));
    out.push({
      shape: {
        name: `Layer ${i + 1}`,
        geometry: 'rect',
        bounds: box(f.x, y, bw, lh),
        fill,
        line: null,
      },
      text: {
        paras: it.label.trim()
          ? [
              {
                role: 'head',
                text: it.label,
                bold: true,
                colour: textOn(fill, style),
                align: 'l',
                font: 'major',
              },
            ]
          : [],
        anchor: 'ctr',
        insets: CARD_INSETS,
      },
    });
    if (hasDetail)
      texts.push(
        textBox(
          `Layer ${i + 1} text`,
          f.x + bw + g * 0.4,
          y,
          f.w - bw - g * 0.8,
          lh,
          itemParas('', it.detail || (it.label.trim() ? '' : ''), 'l', {
            label: DARK,
            detail: DARK_MUTED,
          }),
          'ctr',
        ),
      );
  });
  return [...out, ...texts];
}

// ── numbers ──────────────────────────────────────────────────────────────────

export function bars(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const nums = items.map((it) => numericOf(it.value)?.n ?? 0);
  const max = Math.max(...nums, 1e-9);
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const gy = g * 0.5;
  const rh = Math.min((f.h - (n - 1) * gy) / n, 1.1 * IN);
  const y0 = f.y + (f.h - (n * rh + (n - 1) * gy)) / 2;
  const valW = Math.min(f.w * 0.17, 1.6 * IN);
  const labW = c.wide ? f.w * 0.3 : 0;
  const barX = f.x + labW + (c.wide ? g * 0.5 : 0);
  const barMax = f.x + f.w - valW - g * 0.4 - barX;
  items.forEach((it, i) => {
    const y = y0 + i * (rh + gy);
    const bh = c.wide ? rh * 0.5 : rh * 0.3;
    const by = c.wide ? y + (rh - bh) / 2 : y + rh - bh;
    const len = Math.max(barMax * 0.03, (barMax * nums[i]!) / max);
    out.push(rectPiece(`Bar ${i + 1}`, barX, by, len, bh, pal.solid(i)));
    const size = Math.max(12, Math.min(30, Math.round((bh / 12700) * 0.5)));
    texts.push(
      textBox(
        `Bar ${i + 1} value`,
        barX + len + g * 0.2,
        c.wide ? by - bh * 0.3 : by,
        valW,
        c.wide ? bh * 1.6 : bh,
        [
          {
            role: size,
            text: it.value,
            bold: true,
            colour: inkOn(pal.solid(i), { scheme: 'lt1' }, style),
            align: 'l',
            font: 'major',
          },
        ],
        'ctr',
      ),
    );
    texts.push(
      c.wide
        ? textBox(`Bar ${i + 1} text`, f.x, y, labW, rh, itemParas(it.label, it.detail, 'l'), 'ctr')
        : textBox(
            `Bar ${i + 1} text`,
            f.x,
            y,
            f.w,
            rh - bh - g * 0.15,
            itemParas(it.label, it.detail, 'l'),
            'b',
          ),
    );
  });
  return [...out, ...texts];
}

export function progress(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const gy = g * 0.5;
  const rh = Math.min((f.h - (n - 1) * gy) / n, 1.2 * IN);
  const y0 = f.y + (f.h - (n * rh + (n - 1) * gy)) / 2;
  const th = Math.min(rh * 0.2, 0.2 * IN);
  const valW = Math.min(f.w * 0.16, 1.5 * IN);
  const out: Piece[] = [];
  const texts: Piece[] = [];
  items.forEach((it, i) => {
    const y = y0 + i * (rh + gy);
    const pct = Math.max(0, Math.min(100, numericOf(it.value)?.n ?? 0));
    const ty = y + rh - th;
    out.push(rectPiece(`Track ${i + 1}`, f.x, ty, f.w, th, pal.tint(i), 'roundRect'));
    if (pct > 0)
      out.push(
        rectPiece(
          `Fill ${i + 1}`,
          f.x,
          ty,
          Math.max(th, (f.w * pct) / 100),
          th,
          pal.solid(i),
          'roundRect',
        ),
      );
    texts.push(
      textBox(
        `Bar ${i + 1} text`,
        f.x,
        y,
        f.w - valW,
        rh - th - g * 0.2,
        itemParas(it.label, it.detail, 'l'),
        'b',
      ),
    );
    texts.push(
      textBox(
        `Bar ${i + 1} value`,
        f.x + f.w - valW,
        y,
        valW,
        rh - th - g * 0.2,
        [
          {
            role: 'value',
            text: it.value,
            bold: true,
            colour: inkOn(pal.solid(i), { scheme: 'lt1' }, style),
            align: 'r',
            font: 'major',
            maxSize: 28,
          },
        ],
        'b',
      ),
    );
  });
  return [...out, ...texts];
}

export function bigNumber(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const hero = items[0]!;
  const rest = items.slice(1);
  const solid = pal.solid(0);
  const ink = inkOn(solid, { scheme: 'lt1' }, style);
  const heroW = rest.length ? (c.wide ? f.w * 0.5 : f.w) : f.w;
  const heroH = rest.length ? (c.wide ? f.h : f.h * 0.5) : f.h;
  const size = oneLineSize(
    hero.value,
    heroW - 2 * CARD_PAD,
    Math.min(96, Math.round(pt(heroH) * 0.45)),
    style,
  );
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const ctr = rest.length ? 'l' : 'ctr';
  texts.push(
    textBox(
      'Number',
      f.x,
      f.y,
      heroW,
      heroH,
      [
        {
          role: size,
          text: hero.value,
          bold: true,
          colour: ink,
          align: ctr,
          font: 'major',
          spaceAfter: 6,
        },
        ...itemParas(hero.label, hero.detail, ctr),
      ],
      'ctr',
    ),
  );
  if (rest.length) {
    const rx = c.wide ? f.x + f.w * 0.5 + g : f.x;
    const ry = c.wide ? f.y : f.y + f.h * 0.5 + g;
    const rw = c.wide ? f.w * 0.5 - g : f.w;
    const rhAll = c.wide ? f.h : f.h * 0.5 - g;
    const rh = rhAll / rest.length;
    out.push(
      c.wide
        ? line('Divider', f.x + f.w * 0.5 + g / 2, f.y + g, f.x + f.w * 0.5 + g / 2, f.y + f.h - g)
        : line('Divider', f.x + g, f.y + f.h * 0.5 + g / 2, f.x + f.w - g, f.y + f.h * 0.5 + g / 2),
    );
    rest.forEach((it, i) => {
      const paras: Para[] = [];
      if (it.value.trim())
        paras.push({
          role: 'value',
          text: it.value,
          bold: true,
          colour: inkOn(pal.solid(i + 1), { scheme: 'lt1' }, style),
          align: 'l',
          font: 'major',
          maxSize: 32,
          spaceAfter: 2,
        });
      paras.push(...itemParas(it.label, it.detail, 'l'));
      texts.push(textBox(`Number ${i + 2}`, rx, ry + i * rh, rw, rh, paras, 'ctr'));
    });
  }
  return [...out, ...texts];
}

export function numberRow(c: Ctx): Piece[] {
  const { items, f, g, pal, style } = c;
  const n = items.length;
  const out: Piece[] = [];
  const texts: Piece[] = [];
  const val = (it: InfoItem, i: number, align: 'l' | 'ctr'): Para[] => [
    {
      role: 'value',
      text: it.value,
      bold: true,
      colour: inkOn(pal.solid(i), { scheme: 'lt1' }, style),
      align,
      font: 'major',
      spaceAfter: 4,
    },
    ...itemParas(it.label, it.detail, align),
  ];
  if (c.wide) {
    const cw = f.w / n;
    items.forEach((it, i) => {
      const x = f.x + i * cw;
      if (i > 0) out.push(line(`Divider ${i}`, x, f.y + f.h * 0.15, x, f.y + f.h * 0.85));
      texts.push(
        textBox(`Number ${i + 1}`, x + g * 0.4, f.y, cw - g * 0.8, f.h, val(it, i, 'ctr'), 'ctr'),
      );
    });
  } else {
    const rh = f.h / n;
    items.forEach((it, i) => {
      const y = f.y + i * rh;
      if (i > 0) out.push(line(`Divider ${i}`, f.x, y, f.x + f.w, y));
      texts.push(
        textBox(`Number ${i + 1}`, f.x, y + g * 0.2, f.w, rh - g * 0.4, val(it, i, 'l'), 'ctr'),
      );
    });
  }
  return [...out, ...texts];
}

export { measureText, MUTED, RULE };
