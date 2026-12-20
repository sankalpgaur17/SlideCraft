import type { Spacing } from '@slidecraft/pptx-core';
import type { TextMeasurer } from './metrics.js';
import type { DrawItem, FontSpec, Paint } from './types.js';

/** Line height as a multiple of the font size at single spacing (as the fit estimate). */
export const LINE_HEIGHT = 1.2;
/** Baseline of a line, as a share of its height from the top. */
const ASCENT = 0.8;

export interface LayoutRun {
  text: string;
  font: FontSpec;
  paint: Paint;
  underline: boolean;
  strike: boolean;
  /** Extra space after each letter (pt). */
  letterSpacing: number;
  /** Superscript (> 0) or subscript (< 0) shift as a share of the size. */
  baseline: number;
  highlight: Paint | null;
  rtl: boolean;
}

export interface LayoutBullet {
  text: string;
  font: FontSpec;
  paint: Paint;
}

export interface LayoutParagraph {
  /** `'\n'` runs are line breaks. */
  runs: LayoutRun[];
  align: string;
  /** Left margin and first-line indent (pt; indent < 0 hangs the bullet). */
  marL: number;
  indent: number;
  lineSpacing: Spacing | undefined;
  spaceBefore: Spacing | undefined;
  spaceAfter: Spacing | undefined;
  bullet: LayoutBullet | null;
  rtl: boolean;
  /** Size of an empty paragraph (pt). */
  emptySize: number;
}

export interface LayoutBox {
  /** Text area inside the insets (pt). */
  x: number;
  y: number;
  w: number;
  h: number;
  anchor: string;
  wrap: boolean;
  /** `normAutofit@lnSpcReduction` (0 to 1). */
  lineReduction: number;
}

export interface LayoutResult {
  items: DrawItem[];
  /** Box of the drawn lines (pt). */
  x: number;
  y: number;
  w: number;
  h: number;
  lines: number;
  text: string;
}

interface Piece {
  text: string;
  run: LayoutRun;
  width: number;
  space: boolean;
}

/** Full-width scripts break between any two characters. */
const FULL_WIDTH = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/u;
const TOKEN =
  /[ \t\u00a0]+|[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]|[^ \t\u00a0\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/gu;

const spacingPt = (s: Spacing | undefined, size: number): number =>
  !s ? 0 : s.unit === 'pt' ? s.value : s.value * size;

const pieceWidth = (m: TextMeasurer, text: string, run: LayoutRun): number =>
  m.width(text, run.font) + run.letterSpacing * [...text].length;

/** Pieces of one visual line run (between hard breaks), split into words, spaces and CJK letters. */
function piecesOf(runs: readonly LayoutRun[], m: TextMeasurer): Piece[] {
  const out: Piece[] = [];
  for (const run of runs)
    for (const t of run.text.match(TOKEN) ?? [])
      out.push({ text: t, run, width: pieceWidth(m, t, run), space: /^[ \t\u00a0]+$/.test(t) });
  return out;
}

/** Splits a word wider than a line between letters. */
function splitLong(p: Piece, width: number, m: TextMeasurer): Piece[] {
  const out: Piece[] = [];
  let cur = '';
  for (const ch of p.text) {
    if (cur && pieceWidth(m, cur + ch, p.run) > width) {
      out.push({ ...p, text: cur, width: pieceWidth(m, cur, p.run) });
      cur = ch;
    } else cur += ch;
  }
  if (cur) out.push({ ...p, text: cur, width: pieceWidth(m, cur, p.run) });
  return out;
}

/** Greedy line breaking at spaces (and between CJK letters); `width` Infinity: no wrapping. */
function wrapPieces(
  pieces: readonly Piece[],
  first: number,
  rest: number,
  m: TextMeasurer,
): Piece[][] {
  const lines: Piece[][] = [];
  let line: Piece[] = [];
  let used = 0;
  const avail = (): number => (lines.length === 0 ? first : rest);
  for (const p0 of pieces) {
    const parts = !p0.space && p0.width > avail() ? splitLong(p0, avail(), m) : [p0];
    for (const p of parts) {
      if (p.space) {
        line.push(p);
        used += p.width;
        continue;
      }
      // a word joins its neighbour without a space (two runs of one word) unless CJK
      const lastNonSpace = line.length > 0 && !line[line.length - 1]!.space;
      if (used + p.width > avail() && line.some((x) => !x.space)) {
        // move the trailing word fragments (no space between) to the next line with this piece
        const carry: Piece[] = [];
        if (lastNonSpace && parts.length === 1 && !FULL_WIDTH.test(p.text))
          while (
            line.length &&
            !line[line.length - 1]!.space &&
            !FULL_WIDTH.test(line[line.length - 1]!.text)
          )
            carry.unshift(line.pop()!);
        if (line.some((x) => !x.space)) {
          lines.push(line);
          line = carry;
          used = carry.reduce((s, x) => s + x.width, 0);
        } else {
          line = [...line, ...carry];
        }
      }
      line.push(p);
      used += p.width;
    }
  }
  lines.push(line);
  return lines;
}

/** Joins neighbouring pieces of the same run (words and the spaces between them). */
function mergeRuns(pieces: readonly Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const p of pieces) {
    const last = out[out.length - 1];
    if (last && last.run === p.run)
      out[out.length - 1] = {
        text: last.text + p.text,
        run: p.run,
        width: last.width + p.width,
        space: last.space && p.space,
      };
    else out.push({ ...p });
  }
  return out;
}

function lastContent(line: readonly Piece[]): number {
  let i = line.length - 1;
  while (i >= 0 && line[i]!.space) i--;
  return i;
}

const lineWidth = (line: readonly Piece[]): number => {
  let end = line.length;
  while (end > 0 && line[end - 1]!.space) end--;
  return line.slice(0, end).reduce((s, p) => s + p.width, 0);
};

/** Lays text out in a box: wraps, aligns and places every piece; returns draw items. */
export function layoutText(
  paras: readonly LayoutParagraph[],
  box: LayoutBox,
  m: TextMeasurer,
): LayoutResult {
  interface Line {
    pieces: Piece[];
    start: number;
    room: number;
    size: number;
    height: number;
    para: LayoutParagraph;
    first: boolean;
    last: boolean;
    bullet: { piece: Piece; x: number } | null;
    top: number;
  }
  const lines: Line[] = [];
  let y = 0;
  let prevSize = paras[0]?.emptySize ?? 18;
  paras.forEach((para, pi) => {
    const sizes = para.runs.filter((r) => r.text.trim()).map((r) => r.font.size);
    const size = sizes.length ? Math.max(...sizes) : para.emptySize || prevSize;
    prevSize = size;
    if (pi > 0) y += spacingPt(para.spaceBefore, size);
    const bulletPiece =
      para.bullet && para.runs.some((r) => r.text.trim())
        ? {
            text: para.bullet.text,
            run: {
              text: para.bullet.text,
              font: para.bullet.font,
              paint: para.bullet.paint,
              underline: false,
              strike: false,
              letterSpacing: 0,
              baseline: 0,
              highlight: null,
              rtl: para.rtl,
            },
            width: m.width(para.bullet.text, para.bullet.font),
            space: false,
          }
        : null;
    const firstX = para.marL + para.indent;
    let textFirst = firstX;
    if (bulletPiece) {
      const after = firstX + bulletPiece.width + bulletPiece.run.font.size * 0.25;
      textFirst = Math.max(para.marL > firstX ? para.marL : firstX, after);
    }
    const wrapW = (start: number): number =>
      box.wrap ? Math.max(1, box.w - start) : Number.POSITIVE_INFINITY;
    // hard line breaks split the paragraph into segments wrapped one by one
    const segments: LayoutRun[][] = [[]];
    for (const r of para.runs) {
      if (r.text === '\n') segments.push([]);
      else segments[segments.length - 1]!.push(r);
    }
    const ls = para.lineSpacing;
    const pctOf = ls?.unit === 'pct' ? ls.value : 1;
    let firstLine = true;
    segments.forEach((seg, si) => {
      const pieces = piecesOf(seg, m);
      const wrapped = wrapPieces(
        pieces,
        wrapW(firstLine ? textFirst : para.marL),
        wrapW(para.marL),
        m,
      );
      wrapped.forEach((pcs, li) => {
        const sz = pcs.filter((p) => !p.space).map((p) => p.run.font.size);
        const lineSize = sz.length ? Math.max(...sz) : size;
        const height =
          ls?.unit === 'pt'
            ? ls.value
            : lineSize * LINE_HEIGHT * Math.max(0.1, pctOf - box.lineReduction);
        const start = firstLine ? textFirst : para.marL;
        lines.push({
          pieces: pcs,
          start,
          room: box.wrap ? box.w - start : lineWidth(pcs),
          size: lineSize,
          height,
          para,
          first: firstLine,
          last: si === segments.length - 1 && li === wrapped.length - 1,
          bullet: firstLine && bulletPiece ? { piece: bulletPiece, x: firstX } : null,
          top: y,
        });
        y += height;
        firstLine = false;
      });
    });
    if (pi < paras.length - 1) y += spacingPt(para.spaceAfter, size);
  });

  const need = y;
  const top =
    box.anchor === 'b'
      ? box.y + box.h - need
      : box.anchor === 'ctr'
        ? box.y + (box.h - need) / 2
        : box.y;

  const items: DrawItem[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  const texts: string[] = [];
  for (const line of lines) {
    const w = lineWidth(line.pieces);
    const align = line.para.align;
    // alignment is visual (`r` is the right in either direction, as PowerPoint and LibreOffice
    // draw it); a right-to-left paragraph keeps its margin and bullet on the right
    const rtl = line.para.rtl;
    const justify = (align === 'just' && !line.last) || align === 'dist';
    const spaces = line.pieces.filter((p, i) => p.space && i < line.pieces.length - 1).length;
    let left: number;
    let spread = 0;
    if (!box.wrap) left = alignNoWrap(box, line.start, w, align, rtl);
    else {
      // the margin and indent sit on the start side: left in left-to-right text, else right
      const from = rtl ? box.x : box.x + line.start;
      const room = box.w - line.start;
      if (justify && spaces > 0) {
        spread = Math.max(0, room - w) / spaces;
        left = from;
      } else if (align === 'ctr') left = from + (room - w) / 2;
      else if (align === 'r' || ((align === 'just' || align === 'dist') && rtl))
        left = from + room - w;
      else left = from;
    }
    const full = w + spread * spaces;
    const baseline = top + line.top + line.height * ASCENT;
    // right-to-left lines draw their pieces from the right
    let cursor = rtl ? left + full : left;
    const lineTexts: string[] = [];
    const trimmed = line.pieces.slice(0, lastContent(line.pieces) + 1);
    // one text item per run on a line, so the renderer spaces the words with the real font
    const content = spread > 0 ? trimmed : mergeRuns(trimmed);
    for (const p of content) {
      const pw = p.width + (p.space ? spread : 0);
      const px = rtl ? cursor - pw : cursor;
      cursor = rtl ? cursor - pw : cursor + pw;
      lineTexts.push(spread > 0 && p.space ? ' ' : p.text);
      if (p.space) continue;
      const r = p.run;
      if (r.highlight)
        items.push({
          kind: 'path',
          d: `M${px} ${baseline - r.font.size * 0.85} h${p.width} v${r.font.size * 1.1} h${-p.width} Z`,
          fill: r.highlight,
          stroke: null,
        });
      items.push({
        kind: 'text',
        x: px,
        y: baseline - r.baseline * line.size,
        text: p.text,
        font: r.font,
        paint: r.paint,
        width: p.width,
        rtl: r.rtl,
        underline: r.underline,
        strike: r.strike,
        letterSpacing: r.letterSpacing,
      });
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px + p.width);
    }
    if (line.bullet) {
      const b = line.bullet.piece;
      // the bullet keeps its distance to the start of the text, wherever alignment puts it
      const gap = line.start - line.bullet.x;
      const bx = rtl ? left + full + gap - b.width : left - gap;
      items.push({
        kind: 'text',
        x: bx,
        y: baseline,
        text: b.text,
        font: b.run.font,
        paint: b.run.paint,
        width: b.width,
        rtl: false,
        underline: false,
        strike: false,
        letterSpacing: 0,
      });
      minX = Math.min(minX, bx);
      maxX = Math.max(maxX, bx + b.width);
    }
    texts.push(lineTexts.join('').trim());
  }
  const drawn = lines.filter((l) => l.pieces.some((p) => !p.space));
  return {
    items,
    x: Number.isFinite(minX) ? minX : box.x,
    y: top,
    w: Number.isFinite(minX) ? maxX - minX : 0,
    h: need,
    lines: drawn.length,
    text: texts.filter(Boolean).join('\n'),
  };
}

/** Left edge of a line that does not wrap: aligned within the box (it may spill out). */
function alignNoWrap(
  box: LayoutBox,
  start: number,
  w: number,
  align: string,
  rtl: boolean,
): number {
  const room = box.w - start;
  if (align === 'ctr') return box.x + start + (room - w) / 2;
  if (align === 'r') return box.x + start + room - w;
  return rtl ? box.x : box.x + start;
}
