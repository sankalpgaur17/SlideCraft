import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The design tokens straight from globals.css: every text/background pair the site uses must
 * reach WCAG AA (4.5:1 for text, 3:1 for large text and UI marks) in both themes.
 */
const css = readFileSync(
  fileURLToPath(new URL('../../src/app/globals.css', import.meta.url)),
  'utf8',
);

const block = (selector: string): Record<string, string> => {
  const start = css.indexOf(selector);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi))
    out[m[1]!] = m[2]!.toLowerCase();
  return out;
};

const LIGHT = block(':root {');
const DARK = block(":root[data-theme='dark'] {");
const SYSTEM_DARK = block(':root:not([data-theme]) {');

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** [foreground, background, minimum] */
const PAIRS: [string, string, number][] = [
  ['ink', 'bg', 4.5],
  ['ink', 'surface', 4.5],
  ['ink', 'surface-2', 4.5],
  ['ink', 'brand-soft', 4.5],
  ['muted', 'bg', 4.5],
  ['muted', 'surface', 4.5],
  ['muted', 'surface-2', 4.5],
  ['muted', 'brand-soft', 4.5],
  ['brand-text', 'bg', 4.5],
  ['brand-text', 'surface', 4.5],
  ['brand-text', 'brand-soft', 4.5],
  ['on-brand', 'brand', 4.5],
  ['on-brand', 'brand-hover', 4.5],
  ['bg', 'ink', 4.5],
  ['fixed', 'fixed-soft', 4.5],
  ['warn', 'warn-soft', 4.5],
  ['warn', 'bg', 4.5],
  ['danger', 'danger-soft', 4.5],
  ['danger', 'bg', 4.5],
  ['offer-ink', 'offer-bg', 4.5],
  ['offer-paper', 'offer-ink', 4.5],
  ['accent', 'bg', 3],
  ['accent', 'surface', 3],
  ['brand', 'bg', 3],
  ['focus', 'bg', 3],
];

describe('design tokens', () => {
  for (const [name, theme] of [
    ['light', LIGHT],
    ['dark', DARK],
  ] as const)
    for (const [fg, bg, min] of PAIRS)
      it(`${name}: ${fg} on ${bg} reaches ${min}:1`, () => {
        expect(theme[fg], fg).toBeDefined();
        expect(theme[bg], bg).toBeDefined();
        expect(contrast(theme[fg]!, theme[bg]!)).toBeGreaterThanOrEqual(min);
      });

  it('the no-JavaScript dark block repeats the dark theme', () => {
    expect(SYSTEM_DARK).toEqual(DARK);
  });

  it('uses the two brand colours: terracotta #D96846 and lavender-grey #CDCBD6', () => {
    expect(LIGHT.accent).toBe('#d96846');
    expect(DARK.accent).toBe('#d96846');
    expect(LIGHT['border-strong']).toBe('#cdcbd6');
    expect(LIGHT.lavender).toBe('#cdcbd6');
  });

  it('"fixed" states are ink, never green', () => {
    expect(LIGHT.fixed).toBe(LIGHT.ink);
    expect(DARK.fixed).toBe(DARK.ink);
  });

  it('white on the raw terracotta fails AA, which is why buttons use the deeper one', () => {
    expect(contrast('#ffffff', '#d96846')).toBeLessThan(4.5);
    expect(contrast(LIGHT['on-brand']!, LIGHT.brand!)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('no glow outside the pay elements (CSS source)', () => {
  it('has no radial or conic gradients and no blurred colour washes', () => {
    expect(css).not.toMatch(/radial-gradient|conic-gradient/);
    expect(css).not.toMatch(/text-shadow/);
  });

  it('only .pay-glow and .offer-sticker use a shadow blur above 12 px', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    for (const [, sel, body] of rules) {
      for (const m of body!.matchAll(/(?:box-shadow|--shadow-\w+):([^;]+);/g)) {
        for (const part of m[1]!.split(/,(?![^(]*\))/)) {
          const lengths = [...part.matchAll(/(-?\d+(?:\.\d+)?)px/g)].map((x) => Number(x[1]));
          const blur = lengths[2] ?? 0;
          if (blur > 12) expect(sel!.trim(), part).toMatch(/\.pay-glow|\.offer-sticker/);
        }
      }
    }
  });
});

describe('brand files', () => {
  const pub = (p: string) => fileURLToPath(new URL(`../../public/${p}`, import.meta.url));
  it('has the icons, logos and social exports', () => {
    for (const f of [
      'favicon.ico',
      'favicon.svg',
      'favicon-32.png',
      'icon-app-180.png',
      'icon-app-192.png',
      'icon-app-512.png',
      'logo-light.svg',
      'logo-dark.svg',
      'social-1200x630.png',
      'brand/logo-mark.svg',
      'brand/logo-mark-512.png',
      'brand/logo-wordmark-light.svg',
      'brand/logo-wordmark-dark.svg',
    ])
      expect(existsSync(pub(f)), f).toBe(true);
  });

  it('the mark is terracotta and lavender only, no old indigo', () => {
    for (const f of ['favicon.svg', 'logo-light.svg', 'logo-dark.svg', 'brand/logo-mark.svg']) {
      const svg = readFileSync(pub(f), 'utf8');
      expect(svg, f).toContain('#D96846');
      expect(svg, f).not.toMatch(/#3B4BDB|#7C88F2|#C9CEF6/i);
    }
  });
});
