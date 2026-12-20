import type { Bounds, Deck, Paragraph, Shape, Spacing } from '@slidecraft/pptx-core';
import { EMU_PER_PT } from '../fixers/common.js';

/**
 * Average advance width of a lowercase letter in ems, regular and bold, measured on running
 * English text (metric-compatible faces where the font itself is not free: Carlito for
 * Calibri, Caladea for Cambria, Liberation for Arial and Times New Roman). Keys are lower-case.
 */
export const FONT_WIDTHS: Readonly<Record<string, { regular: number; bold: number; mono?: true }>> =
  Object.freeze({
    calibri: { regular: 0.448, bold: 0.46 },
    'calibri light': { regular: 0.44, bold: 0.452 },
    cambria: { regular: 0.454, bold: 0.505 },
    arial: { regular: 0.48, bold: 0.526 },
    helvetica: { regular: 0.48, bold: 0.526 },
    'arial black': { regular: 0.62, bold: 0.62 },
    'times new roman': { regular: 0.441, bold: 0.473 },
    georgia: { regular: 0.5, bold: 0.55 },
    verdana: { regular: 0.56, bold: 0.62 },
    tahoma: { regular: 0.48, bold: 0.52 },
    'segoe ui': { regular: 0.48, bold: 0.51 },
    'trebuchet ms': { regular: 0.47, bold: 0.5 },
    trebuchet: { regular: 0.47, bold: 0.5 },
    'courier new': { regular: 0.6, bold: 0.6, mono: true },
    consolas: { regular: 0.55, bold: 0.55, mono: true },
    inter: { regular: 0.52, bold: 0.546 },
    'open sans': { regular: 0.52, bold: 0.55 },
    lato: { regular: 0.46, bold: 0.48 },
    roboto: { regular: 0.47, bold: 0.5 },
    montserrat: { regular: 0.56, bold: 0.6 },
    aptos: { regular: 0.47, bold: 0.5 },
    'aptos display': { regular: 0.45, bold: 0.48 },
    'century gothic': { regular: 0.55, bold: 0.57 },
    garamond: { regular: 0.4, bold: 0.43 },
  });

/** Unknown fonts: a conservative wide face. */
export const UNKNOWN_FONT_WIDTH = Object.freeze({ regular: 0.56, bold: 0.6 });
/** Line height as a multiple of the font size (single spacing). */
export const LINE_HEIGHT = 1.2;
/** Share of the box width and height kept free, so borderline text counts as not fitting. */
export const FIT_MARGIN = 0.08;
const DEFAULT_SIZE = 18;

/** Width of one character relative to a lowercase letter (proportional fonts). */
function charClass(ch: string): number {
  if (ch === ' ' || ch === ' ') return 0.52;
  if (ch === '\t') return 2;
  const c = ch.codePointAt(0)!;
  if (
    (c >= 0x1100 && c <= 0x11ff) ||
    (c >= 0x2e80 && c <= 0x9fff) ||
    (c >= 0xac00 && c <= 0xd7af) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xff00 && c <= 0xffef)
  )
    return -1; // full width: one em
  if (/\p{M}/u.test(ch)) return 0; // combining signs (Devanagari vowel signs, accents) sit on a letter
  if (/\p{Script=Devanagari}/u.test(ch)) return 1.25;
  if (ch >= '0' && ch <= '9') return 1.12;
  if (ch !== ch.toLowerCase()) return 1.33;
  if (/[.,;:'"!|()[\]{}\-/]/.test(ch)) return 0.63;
  if (/\p{L}/u.test(ch)) return 1;
  return 1.3; // symbols, arrows, bullets
}

/** Width in points of `text` in `font` at `size` pt. */
export function textWidthPt(
  text: string,
  font: string | undefined,
  bold: boolean,
  size: number,
  charSpacing = 0,
): number {
  let w = 0;
  for (const ch of text) w += charWidthPt(ch, font, bold, size) + charSpacing;
  return w;
}

function charWidthPt(ch: string, font: string | undefined, bold: boolean, size: number): number {
  const f = FONT_WIDTHS[(font ?? '').trim().toLowerCase()] ?? UNKNOWN_FONT_WIDTH;
  const em = bold ? f.bold : f.regular;
  const k = charClass(ch);
  if (k < 0) return size;
  if ('mono' in f && f.mono) return em * size * (ch === '\t' ? 4 : 1);
  return em * k * size;
}

/** Hypothetical settings for one run (nominal size before autofit scaling). */
export interface RunOverride {
  size?: number;
  font?: string;
  bold?: boolean;
}

export interface FitOverrides {
  runs?: ReadonlyMap<string, RunOverride>;
  /** The box at another position or size (EMU). */
  bounds?: Partial<Bounds>;
  /** Safety margin (default `FIT_MARGIN`). */
  margin?: number;
}

/** Text area of a shape in slide points. */
export interface FitArea {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FitEstimate {
  shapeId: string;
  /** Height the text needs (pt). */
  needPt: number;
  /** Height inside the box insets (pt), less the margin. */
  availablePt: number;
  /** Width lines wrap at (pt), less the margin. */
  widthPt: number;
  /** The text fits (with margin); boxes that grow with their text always fit. */
  fits: boolean;
  /** Lines over all paragraphs. */
  lines: number;
  /** Lines per paragraph. */
  paragraphLines: number[];
  /** Where the text is drawn (anchor applied; may reach outside the box). */
  area: FitArea;
  /**
   * Where each paragraph's text is drawn: its lines' height, and its widest line placed by its
   * alignment (a short left-aligned line covers only the left of the box).
   */
  rects: FitArea[];
  /**
   * Where the text may be drawn on the slide, whichever way a renderer places it (pt): the
   * paragraphs placed by their alignment, and for boxes that do not wrap also centred on the box
   * (LibreOffice grows such a box about its centre); for boxes that grow with their text also
   * grown from their anchor. Used to keep text inside the slide.
   */
  ink: FitArea;
}

interface Glyph {
  ch: string;
  w: number;
}

/** Lines of one paragraph wrapped greedily at spaces (`width` Infinity: no wrapping). */
function wrap(glyphs: readonly Glyph[], width: number): { lines: number; widest: number } {
  let lines = 1;
  let line = 0;
  let word = 0;
  let widest = 0;
  for (const g of glyphs) {
    if (g.ch === '\n') {
      widest = Math.max(widest, line);
      lines++;
      line = 0;
      word = 0;
      continue;
    }
    if (g.ch === ' ' || g.ch === '\t') {
      line += g.w;
      word = 0;
      continue;
    }
    line += g.w;
    word += g.w;
    if (line > width) {
      if (word === g.w || charClass(g.ch) < 0) {
        // full-width text breaks before any character
        widest = Math.max(widest, line - g.w);
        lines++;
        line = g.w;
        word = charClass(g.ch) < 0 ? 0 : g.w;
        continue;
      }
      widest = Math.max(widest, line - word);
      lines++;
      // the word moves to the next line; a word longer than a line breaks between letters
      if (word < line && word <= width) line = word;
      else {
        line = g.w;
        word = g.w;
      }
    } else if (charClass(g.ch) < 0) word = 0;
  }
  return { lines, widest: Math.max(widest, line) };
}

const spacingPt = (s: Spacing | undefined, size: number): number =>
  !s ? 0 : s.unit === 'pt' ? s.value : s.value * size;

/**
 * Estimates whether a text shape's text fits its box: each paragraph is wrapped into the box
 * width (less insets, indent and a safety margin) with per-font average character widths
 * (bold wider, capitals and digits wider, spaces narrower), lines are 1.2 × the size (line
 * spacing and `normAutofit` font scale / line reduction honoured), plus paragraph spacing.
 * `wrap="none"` text only wraps at line breaks and must fit the width too. Returns null for
 * shapes it cannot judge: no text, no position, rotated, vertical text, tables.
 */
export function estimateFit(
  deck: Deck,
  shapeId: string,
  overrides: FitOverrides = {},
): FitEstimate | null {
  const shape = deck.getShape(shapeId);
  if (shape.kind !== 'shape' || !hasText(shape)) return null;
  const r = deck.resolveShape(shapeId);
  const b0 = r.bounds.value;
  const rot = r.rotation.value ?? 0;
  if (!b0 || r.groupTransformed || rot % 180 !== 0) return null;
  const body = deck.textBodyProps(shapeId);
  if (body.vert !== 'horz') return null;
  const b = { ...b0, ...overrides.bounds };
  const margin = overrides.margin ?? FIT_MARGIN;
  const af = r.autofit.value;
  const scale = af?.type === 'normal' ? af.fontScale : 1;
  const reduction = af?.type === 'normal' ? af.lineSpacingReduction : 0;
  const innerW = (b.cx - body.insets.l - body.insets.r) / EMU_PER_PT;
  const innerH = (b.cy - body.insets.t - body.insets.b) / EMU_PER_PT;
  const width = Math.max(0, innerW * (1 - margin));

  let need = 0;
  let widest = 0;
  let lastSize = DEFAULT_SIZE;
  // left-aligned text only covers its widest line, so its area ends there
  let allLeft = true;
  const paragraphLines: number[] = [];
  // per paragraph: top offset (pt from the first line), height, left offset and width
  const spans: Array<{ top: number; h: number; left: number; w: number }> = [];
  // per paragraph: widest line, indent and alignment (for the no-wrap placement)
  const lineFacts: Array<{ wd: number; indent: number; align: string; rtl: boolean }> = [];
  shape.paragraphs.forEach((p, i) => {
    const pr = deck.resolveParagraph(p.id);
    const align = pr.alignment.value ?? 'l';
    if (align !== 'l' || pr.rtl.value) allLeft = false;
    const { glyphs, size } = glyphsOf(deck, p, overrides.runs, scale, lastSize);
    lastSize = size;
    const indent = Math.max(
      0,
      ((pr.marginLeft.value ?? 0) + Math.max(0, pr.indent.value ?? 0)) / EMU_PER_PT,
    );
    const w = body.wrap === 'none' ? Infinity : Math.max(1, width - indent);
    const { lines, widest: wd } = wrap(glyphs, w);
    widest = Math.max(widest, wd + indent);
    paragraphLines.push(lines);
    lineFacts.push({ wd, indent, align, rtl: !!pr.rtl.value });
    const ls = pr.lineSpacing.value;
    const lineH =
      ls?.unit === 'pt'
        ? ls.value
        : size * LINE_HEIGHT * Math.max(0.1, (ls?.value ?? 1) - reduction);
    need += spacingPt(pr.spaceBefore.value, size);
    // the paragraph's ink: its widest line (as the margin shrank the wrap width, widen it back)
    const room = Math.max(0, innerW - indent);
    const inkW = body.wrap === 'none' ? wd : Math.min(room, wd / (1 - margin));
    const left =
      align === 'ctr'
        ? indent + (room - inkW) / 2
        : (align === 'r') !== !!pr.rtl.value
          ? indent + room - inkW
          : indent;
    spans.push({
      top: need,
      h: lines * lineH,
      left,
      w: align === 'just' || align === 'dist' ? (lines > 1 ? room : inkW) : inkW,
    });
    need += lines * lineH;
    if (i < shape.paragraphs.length - 1) need += spacingPt(pr.spaceAfter.value, size);
  });

  const available = innerH * (1 - margin);
  const grows = af?.type === 'shape';
  const fits =
    grows || (need <= available && (body.wrap !== 'none' || widest <= innerW * (1 - margin)));
  const x = (b.x + body.insets.l) / EMU_PER_PT;
  const top = (b.y + body.insets.t) / EMU_PER_PT;
  const y =
    grows || body.anchor === 't'
      ? top
      : body.anchor === 'b'
        ? top + innerH - need
        : top + (innerH - need) / 2;
  const rects = spans.map((sp) => ({ x: x + sp.left, y: y + sp.top, w: sp.w, h: sp.h }));
  let left = Math.min(...rects.map((q) => q.x));
  let right = Math.max(...rects.map((q) => q.x + q.w));
  if (body.wrap === 'none') {
    // the box grown about its centre to the widest line, each paragraph placed by its alignment
    const room = Math.max(innerW, widest);
    const from = x + innerW / 2 - room / 2;
    for (const f of lineFacts) {
      const r0 = Math.max(0, room - f.indent);
      const l =
        f.align === 'ctr'
          ? f.indent + (r0 - f.wd) / 2
          : (f.align === 'r') !== f.rtl
            ? f.indent + r0 - f.wd
            : f.indent;
      left = Math.min(left, from + l);
      right = Math.max(right, from + l + f.wd);
    }
  }
  let low = y;
  let high = y + need;
  if (grows) {
    // a box that grows may grow from its anchor (centre or bottom) instead of its top
    const at =
      body.anchor === 'b'
        ? top + innerH - need
        : body.anchor === 't'
          ? top
          : top + (innerH - need) / 2;
    low = Math.min(low, at);
    high = Math.max(high, at + need);
  }
  return {
    shapeId,
    ink: { x: left, y: low, w: Math.max(0, right - left), h: Math.max(0, high - low) },
    needPt: need,
    availablePt: available,
    widthPt: width,
    fits,
    lines: paragraphLines.reduce((n, l) => n + l, 0),
    paragraphLines,
    rects,
    area: {
      x,
      y,
      w:
        body.wrap === 'none'
          ? Math.max(innerW, widest)
          : allLeft
            ? Math.min(innerW, widest / (1 - margin))
            : innerW,
      h: need,
    },
  };
}

const hasText = (s: Shape): boolean =>
  s.paragraphs.some((p) => p.runs.some((r) => r.kind !== 'break' && r.text.trim() !== ''));

function glyphsOf(
  deck: Deck,
  p: Paragraph,
  overrides: ReadonlyMap<string, RunOverride> | undefined,
  scale: number,
  fallbackSize: number,
): { glyphs: Glyph[]; size: number } {
  const glyphs: Glyph[] = [];
  let size = 0;
  for (const run of p.runs) {
    if (run.kind === 'break') {
      glyphs.push({ ch: '\n', w: 0 });
      continue;
    }
    const rr = deck.resolveRun(run.id);
    const o = overrides?.get(run.id);
    const nominal = o?.size ?? rr.size.value ?? fallbackSize;
    const s = nominal * scale * (rr.baseline.value ? 0.67 : 1);
    if (run.text.trim()) size = Math.max(size, nominal * scale);
    const font = o?.font ?? rr.effectiveFont.value;
    const bold = o?.bold ?? rr.bold.value ?? false;
    const caps = rr.caps.value === 'all' || rr.caps.value === 'small';
    const spc = rr.charSpacing.value ?? 0;
    for (const ch of caps ? run.text.toUpperCase() : run.text)
      glyphs.push({ ch, w: charWidthPt(ch, font, bold, s) + spc });
  }
  return { glyphs, size: size || fallbackSize * scale };
}

/** Full-width scripts break between any two characters. */
const FULL_WIDTH = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

/** A paragraph of plain text in one font, size and weight (see `measureText`). */
export interface PlainParagraph {
  text: string;
  /** Points. */
  size: number;
  bold: boolean;
  font: string | undefined;
  /** Space after the paragraph (pt). */
  spaceAfter?: number;
}

export interface PlainMeasure {
  /** The text fits the area (with the margin) and no word is wider than a line. */
  fits: boolean;
  /** Height the text needs (pt). */
  needPt: number;
  /** Lines per paragraph. */
  lines: number[];
  /** Widest line (pt). */
  widestPt: number;
}

/**
 * The fit estimate of plain paragraphs in an area of `widthPt` × `heightPt` (inside the insets),
 * with the same character widths, wrapping, line height and safety margin as `estimateFit`, so
 * text sized with it passes the fit guard. A word wider than a line counts as not fitting (it
 * would break between letters).
 */
export function measureText(
  paragraphs: readonly PlainParagraph[],
  widthPt: number,
  heightPt: number,
  margin = FIT_MARGIN,
): PlainMeasure {
  const width = Math.max(1, widthPt * (1 - margin));
  let need = 0;
  let widest = 0;
  let longWord = false;
  const lines: number[] = [];
  paragraphs.forEach((p, i) => {
    const glyphs = [...p.text].map((ch) => ({
      ch,
      w: ch === '\n' ? 0 : charWidthPt(ch, p.font, p.bold, p.size),
    }));
    for (const word of p.text.split(/[\s\n]+/))
      if (word && !FULL_WIDTH.test(word) && textWidthPt(word, p.font, p.bold, p.size) > width)
        longWord = true;
    const r = wrap(glyphs, width);
    lines.push(r.lines);
    widest = Math.max(widest, r.widest);
    need += r.lines * p.size * LINE_HEIGHT;
    if (i < paragraphs.length - 1) need += p.spaceAfter ?? 0;
  });
  return {
    fits: !longWord && need <= heightPt * (1 - margin),
    needPt: need,
    lines,
    widestPt: widest,
  };
}
