import type { FontSpec } from './types.js';

/** Measures the advance width of text in points. */
export interface TextMeasurer {
  width(text: string, font: FontSpec): number;
}

/**
 * Advance widths of Calibri (and its metric twin Carlito) in 1/2048 em, for the characters
 * that matter most in running text. Other faces scale this table by `FACE_SCALE`. This is an
 * estimate for Node and tests; in a browser `canvasMeasurer` uses the real fonts instead.
 */
const CALIBRI: Readonly<Record<string, number>> = Object.freeze({
  ' ': 463,
  a: 981,
  b: 1076,
  c: 866,
  d: 1076,
  e: 1019,
  f: 625,
  g: 964,
  h: 1076,
  i: 470,
  j: 490,
  k: 931,
  l: 470,
  m: 1636,
  n: 1076,
  o: 1080,
  p: 1076,
  q: 1076,
  r: 714,
  s: 801,
  t: 686,
  u: 1076,
  v: 925,
  w: 1464,
  x: 887,
  y: 927,
  z: 809,
  A: 1185,
  B: 1114,
  C: 1092,
  D: 1260,
  E: 1000,
  F: 941,
  G: 1292,
  H: 1276,
  I: 516,
  J: 653,
  K: 1064,
  L: 861,
  M: 1751,
  N: 1322,
  O: 1356,
  P: 1058,
  Q: 1378,
  R: 1112,
  S: 941,
  T: 998,
  U: 1314,
  V: 1162,
  W: 1822,
  X: 1063,
  Y: 998,
  Z: 959,
  '.': 517,
  ',': 511,
  ':': 548,
  ';': 548,
  '-': 627,
  '(': 621,
  ')': 621,
  "'": 452,
  '"': 821,
  '!': 544,
  '?': 941,
  '/': 791,
  '&': 1395,
  '%': 1464,
  $: 1038,
  '+': 1038,
  '=': 1038,
  '*': 1019,
  '#': 1038,
  '@': 1823,
  '|': 940,
  _: 1019,
  '[': 621,
  ']': 621,
});
const CALIBRI_DIGIT = 1038;
const CALIBRI_OTHER = 1000;

/** Width of a face relative to Calibri for running text (regular, bold). */
const FACE_SCALE: Readonly<Record<string, readonly [number, number]>> = Object.freeze({
  calibri: [1, 1.03],
  carlito: [1, 1.03],
  'calibri light': [0.98, 1.01],
  cambria: [1.01, 1.12],
  caladea: [1.01, 1.12],
  arial: [1.07, 1.17],
  helvetica: [1.07, 1.17],
  'liberation sans': [1.07, 1.17],
  'times new roman': [0.98, 1.05],
  'liberation serif': [0.98, 1.05],
  georgia: [1.12, 1.23],
  verdana: [1.25, 1.38],
  tahoma: [1.07, 1.16],
  'segoe ui': [1.07, 1.14],
  'trebuchet ms': [1.05, 1.12],
  inter: [1.16, 1.22],
  'open sans': [1.16, 1.23],
  lato: [1.03, 1.07],
  roboto: [1.05, 1.12],
  montserrat: [1.25, 1.34],
  aptos: [1.05, 1.12],
  'aptos display': [1.0, 1.07],
  'century gothic': [1.23, 1.27],
  garamond: [0.89, 0.96],
  'arial black': [1.38, 1.38],
});
const MONO_FACES = new Set(['courier new', 'liberation mono', 'consolas', 'courier', 'monospace']);
const UNKNOWN_SCALE: readonly [number, number] = [1.15, 1.22];

/** First family of a CSS font-family list, lower case and unquoted. */
export function primaryFace(family: string): string {
  return (family.split(',')[0] ?? '').trim().replace(/^"|"$/g, '').toLowerCase();
}

function isWide(c: number): boolean {
  return (
    (c >= 0x1100 && c <= 0x11ff) ||
    (c >= 0x2e80 && c <= 0x9fff) ||
    (c >= 0xac00 && c <= 0xd7af) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xff00 && c <= 0xffef)
  );
}

/** Estimated widths from the table above: no fonts needed, deterministic, never exact. */
export const approxMeasurer: TextMeasurer = {
  width(text: string, font: FontSpec): number {
    const face = primaryFace(font.family);
    if (MONO_FACES.has(face)) return [...text].length * 0.6 * font.size;
    const scale = (FACE_SCALE[face] ?? UNKNOWN_SCALE)[font.bold ? 1 : 0];
    let units = 0;
    for (const ch of text) {
      const c = ch.codePointAt(0)!;
      if (isWide(c)) {
        units += 2048 / scale; // full-width glyphs are one em whatever the Latin face
        continue;
      }
      if (/\p{M}/u.test(ch)) continue; // combining signs sit on the letter before
      const w = CALIBRI[ch];
      if (w !== undefined) units += w;
      else if (ch >= '0' && ch <= '9') units += CALIBRI_DIGIT;
      else if (ch === '\t') units += 4 * 463;
      else if (/\p{Script=Devanagari}/u.test(ch)) units += 1180;
      else if (/\p{Script=Arabic}|\p{Script=Hebrew}/u.test(ch)) units += 900;
      else if (/\p{Lu}/u.test(ch)) units += 1200;
      else if (/\p{L}/u.test(ch)) units += 1000;
      else units += CALIBRI_OTHER;
    }
    return (units / 2048) * scale * font.size;
  },
};

/** CSS `font` shorthand for a font spec at `px` pixels. */
export function cssFont(font: FontSpec, px: number): string {
  return `${font.italic ? 'italic ' : ''}${font.bold ? 'bold ' : ''}${px}px ${font.family}`;
}

interface MeasureContext {
  font: string;
  measureText(text: string): { width: number };
}

/**
 * Real widths from a canvas 2-D context (browser main thread or worker with OffscreenCanvas):
 * measured at 100 px and scaled, cached per font and text.
 */
export function canvasMeasurer(ctx: MeasureContext): TextMeasurer {
  const cache = new Map<string, number>();
  return {
    width(text: string, font: FontSpec): number {
      const css = cssFont(font, 100);
      const key = `${css}\u0000${text}`;
      let w = cache.get(key);
      if (w === undefined) {
        if (ctx.font !== css) ctx.font = css;
        w = ctx.measureText(text).width / 100;
        if (cache.size > 20000) cache.clear();
        cache.set(key, w);
      }
      return w * font.size;
    },
  };
}

/** A canvas measurer when the runtime has OffscreenCanvas, otherwise the estimate. */
export function defaultMeasurer(): TextMeasurer {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const ctx = new OffscreenCanvas(1, 1).getContext('2d');
      if (ctx) return canvasMeasurer(ctx);
    } catch {
      /* fall through to the estimate */
    }
  }
  return approxMeasurer;
}
