import type { Bullet, Deck, Paragraph, ResolvedRun } from '@slidecraft/pptx-core';
import { fontStack } from './fonts.js';
import { paintOf, pt, solid } from './paint.js';
import type { LayoutParagraph, LayoutRun } from './text.js';
import type { Paint } from './types.js';

const DEFAULT_SIZE = 18;

/** Symbol-font bullet characters drawn with their Unicode look. */
const SYMBOL_BULLETS: Readonly<Record<string, string>> = Object.freeze({
  '\u00a7': '\u25aa', // Wingdings section sign: small square
  '\u00d8': '\u27a2', // arrowhead
  '\u00fc': '\u2713', // check mark
  '\u00fb': '\u2717',
  q: '\u274f',
  v: '\u2756',
  n: '\u25a0',
  l: '\u25cf',
  '\u00a8': '\u25fb',
  '\u009f': '\u2022',
  '\u00b7': '\u2022',
  '\uf0a7': '\u25aa',
  '\uf0b7': '\u2022',
  '\uf0d8': '\u27a2',
  '\uf0fc': '\u2713',
});

const ROMAN: ReadonlyArray<[number, string]> = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
];

function roman(n: number): string {
  let out = '';
  let x = Math.max(1, Math.min(3999, n));
  for (const [v, s] of ROMAN)
    while (x >= v) {
      out += s;
      x -= v;
    }
  return out;
}

function alpha(n: number): string {
  let out = '';
  let x = Math.max(1, n);
  while (x > 0) {
    x--;
    out = String.fromCharCode(97 + (x % 26)) + out;
    x = Math.floor(x / 26);
  }
  return out;
}

/** Label of number `n` in an auto-number scheme such as `arabicPeriod` or `romanUcParenR`. */
export function autoNumberLabel(scheme: string, n: number): string {
  const m = /^(arabic|alpha|roman)(Lc|Uc)?(Period|ParenR|ParenBoth|Plain|Minus)?/.exec(scheme);
  const kind = m?.[1] ?? 'arabic';
  let core = kind === 'alpha' ? alpha(n) : kind === 'roman' ? roman(n) : String(n);
  if (m?.[2] === 'Uc') core = core.toUpperCase();
  switch (m?.[3]) {
    case 'ParenR':
      return `${core})`;
    case 'ParenBoth':
      return `(${core})`;
    case 'Plain':
      return core;
    case 'Minus':
      return `${core} -`;
    default:
      return `${core}.`;
  }
}

export interface TextContext {
  slideIndex: number;
  /** Theme hyperlink colour (RRGGBB), if any. */
  hlink: string | undefined;
  /** `normAutofit@fontScale` already applied to `renderedSize`; kept for empty paragraphs. */
  fontScale: number;
}

function runOf(r: ResolvedRun, text: string, ctx: TextContext): LayoutRun {
  const caps = r.caps.value ?? 'none';
  const nominal = r.renderedSize ?? (r.size.value ?? DEFAULT_SIZE) * ctx.fontScale;
  const shift = r.baseline.value ?? 0;
  const size = (caps === 'small' ? 0.8 : 1) * (shift ? 0.67 : 1) * nominal;
  let paint: Paint = r.colour.value ? paintOf(r.colour.value) : solid('000000');
  let underline = (r.underline.value ?? 'none') !== 'none';
  // hyperlinks take the theme's link colour and an underline unless the run sets its own colour
  if (r.hyperlink && r.colour.source !== 'run' && ctx.hlink) {
    paint = solid(ctx.hlink);
    underline = true;
  }
  return {
    text: caps === 'none' ? text : text.toUpperCase(),
    font: {
      family: fontStack(r.effectiveFont.value, r.script),
      size,
      bold: r.bold.value ?? false,
      italic: r.italic.value ?? false,
    },
    paint,
    underline,
    strike: (r.strike.value ?? 'noStrike') !== 'noStrike',
    letterSpacing: r.charSpacing.value ?? 0,
    baseline: shift,
    highlight: r.highlight.value ? paintOf(r.highlight.value) : null,
    rtl: r.script === 'Arab' || r.script === 'Hebr',
  };
}

/**
 * Layout paragraphs of a slide shape's (or table cell's) paragraphs, with every property
 * resolved through the deck's inheritance chain. Auto-numbers count per level and restart
 * after a paragraph of that level without numbering.
 */
export function modelParagraphs(
  deck: Deck,
  paragraphs: readonly Paragraph[],
  ctx: TextContext,
): LayoutParagraph[] {
  const counters = new Map<number, { scheme: string; n: number }>();
  let lastSize = DEFAULT_SIZE * ctx.fontScale;
  return paragraphs.map((p) => {
    const pr = deck.resolveParagraph(p.id);
    const runs: LayoutRun[] = [];
    for (const run of p.runs) {
      if (run.kind === 'break') {
        runs.push({ ...(runs[runs.length - 1] ?? blankRun(lastSize)), text: '\n' });
        continue;
      }
      const rr = deck.resolveRun(run.id);
      const text =
        run.kind === 'field' && run.fieldType === 'slidenum' ? String(ctx.slideIndex) : run.text;
      const lr = runOf(rr, text.replace(/\t/g, '    '), ctx);
      if (text.trim()) lastSize = lr.font.size;
      runs.push(lr);
    }
    const end = deck.endParagraphSize(p.id).value;
    const emptySize = end !== undefined ? end * ctx.fontScale : lastSize;
    const hasText = runs.some((r) => r.text.trim() && r.text !== '\n');
    const bullet = pr.bullet.value ?? { type: 'none' };
    for (const lvl of [...counters.keys()]) if (lvl > p.level) counters.delete(lvl);
    let label: string | null = null;
    if (hasText && bullet.type === 'autoNumber') {
      const c = counters.get(p.level);
      const n = c && c.scheme === bullet.scheme ? c.n + 1 : bullet.startAt;
      counters.set(p.level, { scheme: bullet.scheme, n });
      label = autoNumberLabel(bullet.scheme, n);
    } else if (hasText) counters.delete(p.level);
    const firstRun = runs.find((r) => r.text.trim() && r.text !== '\n');
    return {
      runs,
      align: pr.alignment.value ?? 'l',
      marL: pt(pr.marginLeft.value ?? 0),
      indent: pt(pr.indent.value ?? 0),
      lineSpacing: pr.lineSpacing.value,
      spaceBefore: pr.spaceBefore.value,
      spaceAfter: pr.spaceAfter.value,
      bullet: bulletOf(bullet, label, firstRun),
      rtl: pr.rtl.value ?? false,
      emptySize,
    };
  });
}

function blankRun(size: number): LayoutRun {
  return {
    text: '',
    font: { family: fontStack('Calibri'), size, bold: false, italic: false },
    paint: solid('000000'),
    underline: false,
    strike: false,
    letterSpacing: 0,
    baseline: 0,
    highlight: null,
    rtl: false,
  };
}

function bulletOf(
  b: Bullet,
  label: string | null,
  first: LayoutRun | undefined,
): LayoutParagraph['bullet'] {
  if (!first) return null;
  if (b.type === 'char') {
    const ch = SYMBOL_BULLETS[b.char] ?? b.char;
    const symbolFont = b.font !== null && /wingdings|symbol|webdings/i.test(b.font);
    return {
      text: ch,
      font: {
        ...first.font,
        family: b.font && !symbolFont ? fontStack(b.font) : first.font.family,
        size: first.font.size * (b.sizePct ?? 1),
        bold: false,
        italic: false,
      },
      paint: b.colour ? paintOf(b.colour) : first.paint,
    };
  }
  if (b.type === 'autoNumber' && label)
    return { text: label, font: { ...first.font, italic: false }, paint: first.paint };
  if (b.type === 'picture') return { text: '\u2022', font: first.font, paint: first.paint };
  return null;
}
