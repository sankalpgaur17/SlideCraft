import type { XmlElement } from '../xml/tree.js';
import { NS } from './ns.js';
import type { NsView } from './ns.js';
import { presetColour } from './preset-colours.js';
import type {
  ColourMap,
  ColourRef,
  ColourTransform,
  DeckWarning,
  ResolvedColour,
  Theme,
} from './types.js';

export interface ColourContext {
  /** Namespace view of the document that holds the colour element. */
  ns: NsView;
  theme: Theme | null;
  map: ColourMap;
  /** Colour substituted for `schemeClr val="phClr"`. */
  phClr?: ResolvedColour;
}

type Rgb = [number, number, number];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const toLinear = (c: number): number =>
  c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
const fromLinear = (c: number): number =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;

function rgbToHsl([r, g, b]: Rgb): Rgb {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s, l];
}

function hslToRgb([h, s, l]: Rgb): Rgb {
  const hh = (((h % 360) + 360) % 360) / 60;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const m = l - c / 2;
  const [r, g, b]: Rgb =
    hh < 1
      ? [c, x, 0]
      : hh < 2
        ? [x, c, 0]
        : hh < 3
          ? [0, c, x]
          : hh < 4
            ? [0, x, c]
            : hh < 5
              ? [x, 0, c]
              : [c, 0, x];
  return [r + m, g + m, b + m];
}

function hexToRgb(hex: string): Rgb {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
}

function rgbToHex(rgb: Rgb): string {
  return rgb
    .map((c) =>
      Math.round(clamp01(c) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
}

const HEX6 = /^[0-9a-fA-F]{6}$/;
const SYSTEM_FALLBACK: Record<string, string> = {
  windowText: '000000',
  window: 'FFFFFF',
};

const KNOWN_TRANSFORMS = new Set([
  'tint',
  'shade',
  'comp',
  'inv',
  'gray',
  'alpha',
  'alphaOff',
  'alphaMod',
  'hue',
  'hueOff',
  'hueMod',
  'sat',
  'satOff',
  'satMod',
  'lum',
  'lumOff',
  'lumMod',
  'red',
  'redOff',
  'redMod',
  'green',
  'greenOff',
  'greenMod',
  'blue',
  'blueOff',
  'blueMod',
  'gamma',
  'invGamma',
]);

/** Transforms that take no `val` attribute. */
const VALUELESS = new Set(['comp', 'inv', 'gray', 'gamma', 'invGamma']);

function applyTransform(rgb: Rgb, alpha: number, t: ColourTransform): [Rgb, number] {
  const v = t.val ?? 0;
  const f = v / 100000;
  const hsl = (fn: (h: Rgb) => Rgb): [Rgb, number] => [hslToRgb(fn(rgbToHsl(rgb))), alpha];
  const chan = (i: 0 | 1 | 2, fn: (c: number) => number): [Rgb, number] => {
    const out: Rgb = [...rgb];
    out[i] = clamp01(fn(out[i]!));
    return [out, alpha];
  };
  switch (t.name) {
    case 'lumMod':
      return hsl(([h, s, l]) => [h, s, clamp01(l * f)]);
    case 'lumOff':
      return hsl(([h, s, l]) => [h, s, clamp01(l + f)]);
    case 'lum':
      return hsl(([h, s]) => [h, s, clamp01(f)]);
    case 'satMod':
      return hsl(([h, s, l]) => [h, clamp01(s * f), l]);
    case 'satOff':
      return hsl(([h, s, l]) => [h, clamp01(s + f), l]);
    case 'sat':
      return hsl(([h, , l]) => [h, clamp01(f), l]);
    case 'hueMod':
      return hsl(([h, s, l]) => [h * f, s, l]);
    case 'hueOff':
      return hsl(([h, s, l]) => [h + v / 60000, s, l]);
    case 'hue':
      return hsl(([, s, l]) => [v / 60000, s, l]);
    case 'shade':
      return [rgb.map((c) => fromLinear(toLinear(c) * f)) as Rgb, alpha];
    case 'tint':
      return [rgb.map((c) => fromLinear(1 - (1 - toLinear(c)) * f)) as Rgb, alpha];
    case 'comp':
      return hsl(([h, s, l]) => [h + 180, s, l]);
    case 'inv':
      return [rgb.map((c) => 1 - c) as Rgb, alpha];
    case 'gray': {
      const y = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2];
      return [[y, y, y], alpha];
    }
    case 'gamma':
      return [rgb.map((c) => fromLinear(c)) as Rgb, alpha];
    case 'invGamma':
      return [rgb.map((c) => toLinear(c)) as Rgb, alpha];
    case 'red':
      return chan(0, () => f);
    case 'redMod':
      return chan(0, (c) => c * f);
    case 'redOff':
      return chan(0, (c) => c + f);
    case 'green':
      return chan(1, () => f);
    case 'greenMod':
      return chan(1, (c) => c * f);
    case 'greenOff':
      return chan(1, (c) => c + f);
    case 'blue':
      return chan(2, () => f);
    case 'blueMod':
      return chan(2, (c) => c * f);
    case 'blueOff':
      return chan(2, (c) => c + f);
    case 'alpha':
      return [rgb, clamp01(f)];
    case 'alphaMod':
      return [rgb, clamp01(alpha * f)];
    default: // alphaOff
      return [rgb, clamp01(alpha + f)];
  }
}

const COLOUR_ELEMENTS = new Set([
  'srgbClr',
  'schemeClr',
  'sysClr',
  'prstClr',
  'scrgbClr',
  'hslClr',
]);

/** True when `el` is one of the six DrawingML colour elements. */
export function isColourElement(ns: NsView, el: XmlElement): boolean {
  return ns.uri(el) === NS.A && COLOUR_ELEMENTS.has(ns.local(el));
}

/**
 * Resolves one colour element (srgbClr, schemeClr, sysClr, prstClr, scrgbClr, hslClr) to RGB.
 * Returns undefined, with a warning, for unusable references or unknown transforms.
 */
export function resolveColour(
  el: XmlElement,
  ctx: ColourContext,
  warn: (w: DeckWarning) => void,
): ResolvedColour | undefined {
  const { ns } = ctx;
  const kind = ns.local(el);
  const part = ctx.theme?.part;
  const bad = (detail: string): undefined => {
    warn({ code: 'BAD_REFERENCE', ...(part ? { part } : {}), detail });
    return undefined;
  };
  if (ns.uri(el) !== NS.A) return bad(`Not a DrawingML colour element: ${el.name}`);
  const num = (name: string): number => {
    const n = Number(ns.attr(el, name));
    return Number.isFinite(n) ? n : 0;
  };

  let rgb: Rgb;
  let alpha = 1;
  let ref: ColourRef;
  switch (kind) {
    case 'srgbClr': {
      const val = ns.attr(el, 'val') ?? '';
      if (!HEX6.test(val)) return bad(`Invalid srgbClr value "${val}"`);
      rgb = hexToRgb(val);
      ref = { kind: 'srgb', value: val.toUpperCase() };
      break;
    }
    case 'sysClr': {
      const name = ns.attr(el, 'val') ?? '';
      const last = ns.attr(el, 'lastClr') ?? SYSTEM_FALLBACK[name];
      if (last === undefined || !HEX6.test(last))
        return bad(`System colour "${name}" has no usable lastClr`);
      rgb = hexToRgb(last);
      ref = { kind: 'system', name };
      break;
    }
    case 'prstClr': {
      const name = ns.attr(el, 'val') ?? '';
      const hex = presetColour(name);
      if (hex === undefined) return bad(`Unknown preset colour "${name}"`);
      rgb = hexToRgb(hex);
      ref = { kind: 'preset', name };
      break;
    }
    case 'scrgbClr':
      rgb = [num('r'), num('g'), num('b')].map((c) => fromLinear(clamp01(c / 100000))) as Rgb;
      ref = { kind: 'scrgb' };
      break;
    case 'hslClr':
      rgb = hslToRgb([
        num('hue') / 60000,
        clamp01(num('sat') / 100000),
        clamp01(num('lum') / 100000),
      ]);
      ref = { kind: 'hsl' };
      break;
    case 'schemeClr': {
      const name = ns.attr(el, 'val') ?? '';
      ref = { kind: 'scheme', name };
      if (name === 'phClr') {
        if (!ctx.phClr) return bad('phClr used without a placeholder colour');
        rgb = hexToRgb(ctx.phClr.rgb);
        alpha = ctx.phClr.alpha;
        break;
      }
      if (!ctx.theme) return undefined; // MISSING_THEME is already reported by the deck
      const hex = ctx.theme.colours.get(ctx.map.get(name) ?? name);
      if (hex === undefined) return bad(`Scheme colour "${name}" is not defined by the theme`);
      rgb = hexToRgb(hex);
      break;
    }
    default:
      return bad(`Not a colour element: ${kind}`);
  }

  const transforms: ColourTransform[] = [];
  for (const c of ns.children(el)) {
    const name = ns.local(c);
    const raw = ns.attr(c, 'val');
    const parsed = raw === undefined ? NaN : Number(raw);
    const t: ColourTransform = { name, val: Number.isFinite(parsed) ? parsed : null };
    if (ns.uri(c) !== NS.A || !KNOWN_TRANSFORMS.has(name)) {
      warn({
        code: 'UNKNOWN_COLOUR_TRANSFORM',
        ...(part ? { part } : {}),
        detail: `Unknown colour transform "${name}"`,
      });
      return undefined;
    }
    if (t.val === null && !VALUELESS.has(name)) {
      warn({
        code: 'UNKNOWN_COLOUR_TRANSFORM',
        ...(part ? { part } : {}),
        detail: `Colour transform "${name}" has no usable val; ignored`,
      });
      continue;
    }
    transforms.push(t);
    [rgb, alpha] = applyTransform(rgb, alpha, t);
  }
  return { rgb: rgbToHex(rgb), alpha, ref, transforms };
}
