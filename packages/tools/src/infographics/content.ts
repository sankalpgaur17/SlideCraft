import type { Bounds, Deck, Shape } from '@slidecraft/pptx-core';
import { EMU_PER_INCH } from '../fixers/common.js';
import { protectedTokens } from '../ai-tools/validate.js';
import { LAYOUT_IDS, LAYOUTS } from './types.js';
import type { Frame, InfoItem, LayoutId } from './types.js';

/** One paragraph of the slide's content, as the tool reads it. */
export interface SourceParagraph {
  id: string;
  shapeId: string;
  level: number;
  text: string;
}

/** What a slide holds for an infographic. */
export interface SlideContent {
  slide: number;
  title: string;
  /** Shape ids kept on a new slide (title and footers). */
  keepShapes: string[];
  /** Content paragraphs in reading order (title and footers left out). */
  paragraphs: SourceParagraph[];
  /** Top-level shapes the paragraphs come from, a group of text boxes as one (removed when the slide is replaced). */
  sourceShapes: string[];
  /** Two groups for a comparison (paragraph ids, headings first), or null. */
  groups: [string[], string[]] | null;
  /** Right-to-left text (Arabic, Hebrew). */
  rtl: boolean;
  /** Language tag of the text (first run that has one, else `en-US`). */
  lang: string;
}

const FOOTERS = new Set(['dt', 'ftr', 'sldNum', 'hdr']);
const TITLES = new Set(['title', 'ctrTitle']);
const RTL_SCRIPT = /[\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\ufb1d-\ufdff\ufe70-\ufeff]/;

const textOf = (s: Shape): string =>
  s.paragraphs
    .map((p) => p.runs.map((r) => r.text).join(''))
    .join('\n')
    .trim();

/** The text boxes of a group made only of shapes (no pictures, tables or charts), else null. */
function textLeaves(g: Shape): Shape[] | null {
  const out: Shape[] = [];
  for (const c of g.children) {
    if (c.hidden) continue;
    if (c.kind === 'group') {
      const inner = textLeaves(c);
      if (!inner) return null;
      out.push(...inner);
    } else if (c.kind !== 'shape') return null;
    else if (textOf(c)) out.push(c);
  }
  return out;
}

/** Reads the title, the content paragraphs and their shapes of slide `slide` (1-based). */
export function readSlideContent(deck: Deck, slide: number): SlideContent {
  const s = deck.slides[slide - 1]!;
  let title = '';
  const keep: string[] = [];
  const sources: Shape[] = [];
  const tops: string[] = [];
  for (const sh of s.shapes) {
    const ph = sh.placeholder?.type;
    if (ph && TITLES.has(ph)) {
      keep.push(sh.id);
      if (!title)
        title = textOf(sh)
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .join(' ');
      continue;
    }
    if (ph && FOOTERS.has(ph)) {
      keep.push(sh.id);
      continue;
    }
    if (sh.hidden) continue;
    if (sh.kind === 'shape' && textOf(sh)) {
      sources.push(sh);
      tops.push(sh.id);
    } else if (sh.kind === 'group') {
      // a group of text boxes only: its boxes are read, the whole group is replaced
      const leaves = textLeaves(sh);
      if (!leaves?.length) continue;
      sources.push(...leaves);
      tops.push(sh.id);
    }
  }
  // reading order: top to bottom, then left to right
  const pos = (sh: Shape): Bounds =>
    deck.resolveShape(sh.id).bounds.value ?? { x: 0, y: 0, cx: 0, cy: 0 };
  sources.sort((a, b) => {
    const pa = pos(a);
    const pb = pos(b);
    const sameRow = Math.abs(pa.y - pb.y) < Math.min(pa.cy, pb.cy) / 2;
    return sameRow ? pa.x - pb.x : pa.y - pb.y;
  });
  const paragraphs: SourceParagraph[] = [];
  let rtl = false;
  let lang = '';
  for (const sh of sources)
    for (const p of sh.paragraphs) {
      const text = p.runs
        .map((r) => r.text)
        .join('')
        .trim();
      if (!text) continue;
      paragraphs.push({ id: p.id, shapeId: sh.id, level: p.level, text });
      if (deck.resolveParagraph(p.id).rtl.value || RTL_SCRIPT.test(text)) rtl = true;
      const run = p.runs.find((r) => r.kind === 'text' && r.text.trim());
      if (!lang && run) lang = deck.resolveRun(run.id).lang.value ?? '';
    }
  return {
    slide,
    title,
    keepShapes: keep,
    paragraphs,
    sourceShapes: tops,
    groups: groupsOf(deck, sources, paragraphs),
    rtl,
    lang: lang || 'en-US',
  };
}

/** Two text boxes side by side, or two headings each with points under them. */
function groupsOf(
  deck: Deck,
  sources: readonly Shape[],
  paragraphs: readonly SourceParagraph[],
): [string[], string[]] | null {
  if (sources.length === 2) {
    const [a, b] = sources.map((s) => deck.resolveShape(s.id).bounds.value);
    if (a && b && a.y < b.y + b.cy && b.y < a.y + a.cy && Math.abs(a.x - b.x) > a.cx / 2) {
      const ids = (s: Shape) => paragraphs.filter((p) => p.shapeId === s.id).map((p) => p.id);
      return [ids(sources[0]!), ids(sources[1]!)];
    }
  }
  const tops = paragraphs.filter((p) => p.level === 0);
  const minLevel = Math.min(...paragraphs.map((p) => p.level));
  if (tops.length === 2 && minLevel === 0 && paragraphs.length >= 4) {
    const second = paragraphs.indexOf(tops[1]!);
    if (second >= 2 && second < paragraphs.length - 1)
      return [
        paragraphs.slice(0, second).map((p) => p.id),
        paragraphs.slice(second).map((p) => p.id),
      ];
  }
  return null;
}

// ── tokens ───────────────────────────────────────────────────────────────────

const MONTHS =
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?,?)?(?:\s+\d{4})?/;
const DATE_LIKE = new RegExp(
  [
    MONTHS.source,
    String.raw`\b(?:Q[1-4]|H[12]|FY)\s?'?\d{2,4}\b`,
    String.raw`\bQ[1-4]\b`,
    String.raw`\b(?:19|20)\d{2}(?:\s?[-/]\s?(?:19|20)?\d{2})?\b`,
    String.raw`\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b`,
  ].join('|'),
  'i',
);

/** The first date-like text (a year, a quarter, a month or a date), or ''. */
export function dateIn(text: string): string {
  const m = DATE_LIKE.exec(text);
  return m ? m[0].trim() : '';
}

/** The first number with its unit (`$1.2m`, `45%`, `₹ 500`), or ''. */
export function numberIn(text: string): string {
  const t = protectedTokens(text).find((x) => x.kind === 'number' && /\d/.test(x.text));
  if (!t) return '';
  // the token as written in the text (protectedTokens squashes spaces)
  const at = text.indexOf(t.text);
  return at >= 0
    ? t.text
    : (text.match(
        new RegExp(t.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')),
      )?.[0] ?? t.text);
}

/** A figure worth a KPI card: has a unit or separators, or is not a bare counter or a year. */
export function isMetric(token: string): boolean {
  if (!token) return false;
  if (/[%$€£¥₹]|[a-z]/i.test(token)) return true; // 45%, $5, 3x, 2m
  if (/[.,]\d/.test(token)) return true; // 1,200 and 3.1
  const digits = token.replace(/\D/g, '');
  if (digits.length < 2) return false; // "Step 2"
  const year = Number(digits);
  return !(digits.length === 4 && year >= 1900 && year <= 2100);
}

// ── rules mapping ────────────────────────────────────────────────────────────

const words = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;
const WS = /\s/;
const DASHES = '-\u2013\u2014';

/** End of a separator (`:` or a spaced dash) starting at `i`, or -1. */
function separatorEnd(text: string, i: number): number {
  if (text[i] === ':') return i + 1;
  if (WS.test(text[i] ?? '') && DASHES.includes(text[i + 1] ?? '\0') && WS.test(text[i + 2] ?? ''))
    return i + 3;
  return -1;
}

/**
 * `Label: detail` or `Label - detail` with a label of at most 60 characters,
 * split at the first separator. A plain scan (no regex backtracking).
 */
function splitAtSeparator(text: string): [string, string] | null {
  for (let len = 1; len <= Math.min(60, text.length); len++) {
    let ws = len;
    while (ws < text.length && WS.test(text[ws]!)) ws++;
    for (let q = ws; q >= len; q--) {
      const end = separatorEnd(text, q);
      if (end < 0 || end >= text.length) continue;
      return [text.slice(0, len), text.slice(end).trimStart() || text.slice(end)];
    }
  }
  return null;
}

interface RawItem {
  head: SourceParagraph;
  rest: SourceParagraph[];
}

/** Level-0 paragraphs with the deeper ones under them (or every paragraph when all are level 0). */
function rawItems(paragraphs: readonly SourceParagraph[]): RawItem[] {
  const out: RawItem[] = [];
  const min = Math.min(...paragraphs.map((p) => p.level));
  for (const p of paragraphs)
    if (p.level === min || out.length === 0) out.push({ head: p, rest: [] });
    else out[out.length - 1]!.rest.push(p);
  return out;
}

/** Label and detail of a paragraph: `Label: detail`, a short heading, or plain text. */
export function splitLabel(text: string, hasMore: boolean): { label: string; detail: string } {
  const m = splitAtSeparator(text);
  if (m && words(m[0]) <= 6 && m[1].trim()) return { label: m[0].trim(), detail: m[1].trim() };
  if (hasMore && words(text) <= 8) return { label: text, detail: '' };
  return { label: '', detail: text };
}

function itemOf(raw: RawItem, layout: LayoutId): InfoItem {
  const extra = raw.rest.map((p) => p.text).join('\n');
  const { label, detail: d } = splitLabel(raw.head.text, raw.rest.length > 0);
  let detail = [d, extra].filter(Boolean).join('\n');
  let lab = label;
  let value = '';
  const use = LAYOUTS[layout].uses.value;
  if (use) {
    const all = `${lab}\n${detail}`;
    value = use === 'date' ? dateIn(all) : numberIn(all);
    if (value && lab.trim() === value) lab = '';
    if (value && detail.trim() === value) detail = '';
    // a KPI card shows its number once: `Revenue grew 42%` → 42% over `Revenue grew`
    if (use === 'number' && value && !lab) {
      const t = detail.trim();
      const rest = t.startsWith(value)
        ? t.slice(value.length)
        : t.endsWith(value)
          ? t.slice(0, t.length - value.length)
          : null;
      const clean = rest?.replace(/^[\s:,.-]+|[\s:,.-]+$/g, '') ?? '';
      if (
        clean &&
        !/\b(to|by|of|at|in|from|for|with|and|is|was|are)$/i.test(clean) &&
        !clean.includes('\n')
      )
        detail = clean;
    }
  }
  return {
    label: lab,
    detail,
    value,
    group: 0,
    source: [raw.head.id, ...raw.rest.map((p) => p.id)],
  };
}

export interface Mapping {
  items: InfoItem[];
  groupTitles: [string, string];
  centre: string;
  /** Paragraph ids not shown (more items than the style holds). */
  left: string[];
}

/**
 * Maps the slide's text into a style's slots by rules only: one item per top-level paragraph
 * (deeper ones become its detail), `Label: detail` split, the first date or number as the value
 * where the style shows one, two groups for a comparison, the title in a hub's centre. At most
 * `maxItems` (and the style's maximum) items; the rest are listed in `left`.
 */
export function rulesMapping(content: SlideContent, layout: LayoutId, maxItems?: number): Mapping {
  const def = LAYOUTS[layout];
  const cap = Math.min(def.max, maxItems ?? def.max);
  const byId = new Map(content.paragraphs.map((p) => [p.id, p]));
  if (def.uses.groups && content.groups) {
    const items: InfoItem[] = [];
    const titles: [string, string] = ['', ''];
    const left: string[] = [];
    content.groups.forEach((ids, k) => {
      const ps = ids.map((id) => byId.get(id)!).filter(Boolean);
      // a short first paragraph followed by more is the column heading
      let start = 0;
      const first = ps[0];
      if (first && ps.length > 1 && words(first.text) <= 5) {
        titles[k] = first.text;
        start = 1;
      }
      const raws = rawItems(ps.slice(start));
      const per = Math.max(1, Math.floor(cap / 2));
      raws.forEach((r, i) => {
        if (i < per) items.push({ ...itemOf(r, layout), group: k as 0 | 1 });
        else left.push(r.head.id, ...r.rest.map((p) => p.id));
      });
    });
    return { items, groupTitles: titles, centre: '', left };
  }
  const raws = content.paragraphs.length ? rawItems(content.paragraphs) : [];
  const items = raws.slice(0, cap).map((r) => itemOf(r, layout));
  const left = raws.slice(cap).flatMap((r) => [r.head.id, ...r.rest.map((p) => p.id)]);
  return { items, groupTitles: ['', ''], centre: def.uses.centre ? content.title : '', left };
}

// ── ranking ──────────────────────────────────────────────────────────────────

export interface LayoutFit {
  layout: LayoutId;
  fits: boolean;
  /** Higher is a better match. */
  score: number;
  /** One plain line: why it fits, or why not. */
  why: string;
  /** Text size (pt) the style ends at on this slide (set by the readability-aware ranking). */
  level?: number;
  /** Smallest text size (pt) of the drawing (same ranking). */
  smallest?: number;
}

const KEYWORDS: Partial<Record<LayoutId, RegExp>> = {
  process: /\b(step|steps|first|then|next|finally|stage|process|how)\b/i,
  timeline: /\b(history|timeline|founded|launched|milestone|since)\b/i,
  roadmap: /\b(roadmap|phase|phases|plan|next|future|launch|milestone|quarter)\b/i,
  comparison: /\b(vs\.?|versus|pros?|cons?|before|after|compare|comparison|old|new)\b/i,
  kpi: /\b(revenue|growth|users|customers|kpi|metric|metrics|results|sales|profit)\b/i,
  cycle: /\b(cycle|loop|repeat|again|continuous|iterate|ongoing|feedback)\b/i,
  funnel: /\b(funnel|leads?|prospects?|conversion|awareness|interest|decision|pipeline)\b/i,
  pyramid: /\b(pyramid|foundation|base|levels?|hierarchy|needs|top)\b/i,
  hub: /\b(pillars?|parts|components|areas|around|core|centre|center)\b/i,
};

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/**
 * How well each style fits the slide's content, best first: the item count must be within the
 * style's range (more items show the first ones), a timeline or roadmap wants a date on each
 * point, KPI cards a number, a comparison two groups. Words of the slide (step, phase, funnel,
 * cycle …) raise the matching style.
 */
export function rankLayouts(content: SlideContent): LayoutFit[] {
  const all = `${content.title}\n${content.paragraphs.map((p) => p.text).join('\n')}`;
  const raws = content.paragraphs.length ? rawItems(content.paragraphs) : [];
  const n = raws.length;
  const textOfRaw = (r: RawItem) => [r.head.text, ...r.rest.map((p) => p.text)].join(' ');
  const dated = n > 0 && raws.every((r) => dateIn(textOfRaw(r)) !== '');
  // a KPI card needs a real figure (45%, $1.2m, 1,200), not a year or a counter ("Step 2")
  const numbered = n > 0 && raws.every((r) => isMetric(numberIn(textOfRaw(r))));
  const avgWords = n > 0 ? raws.reduce((s, r) => s + words(textOfRaw(r)), 0) / n : 0;
  // styles that give each point a small box read badly when every point is a sentence or two
  const wordy = avgWords > 14 ? (avgWords > 24 ? -3 : -2) : 0;
  const out = LAYOUT_IDS.map((id): LayoutFit => {
    const def = LAYOUTS[id];
    const kw = KEYWORDS[id]?.test(all) ? 2 : 0;
    const range = `${def.min} to ${def.max}`;
    if (id === 'comparison') {
      if (!content.groups)
        return {
          layout: id,
          fits: false,
          score: 0,
          why: 'Needs two groups: two text boxes side by side, or two headings with points',
        };
      return { layout: id, fits: true, score: 6 + kw, why: 'Two groups side by side' };
    }
    if (n < def.min)
      return {
        layout: id,
        fits: false,
        score: 0,
        why: `Needs ${range} points (this slide has ${n})`,
      };
    const trimmed = n > def.max;
    const shown = Math.min(n, def.max);
    const tail = trimmed ? ` (shows the first ${def.max} of ${n})` : '';
    // showing only the first points of a dated or numbered series loses data
    const penalty = trimmed
      ? -Math.min(
          6,
          (n - shown) * (id === 'timeline' || id === 'kpi' || id === 'roadmap' ? 1 : 0.5),
        )
      : 0;
    switch (id) {
      case 'timeline':
        return dated
          ? {
              layout: id,
              fits: true,
              score: 6 + kw + penalty,
              why: `${plural(shown, 'point')}, each with a date${tail}`,
            }
          : { layout: id, fits: false, score: 0, why: 'Needs a date on each point' };
      case 'roadmap':
        return dated
          ? {
              layout: id,
              fits: true,
              score: 5 + kw + penalty,
              why: `${plural(shown, 'phase')} with dates${tail}`,
            }
          : { layout: id, fits: false, score: 0, why: 'Needs a date or quarter on each phase' };
      case 'kpi':
        return numbered
          ? {
              layout: id,
              fits: true,
              score: 6 + kw + penalty + wordy,
              why: `${plural(shown, 'point')}, each with a number${tail}`,
            }
          : { layout: id, fits: false, score: 0, why: 'Needs a number on each point' };
      case 'process':
        return {
          layout: id,
          fits: true,
          score: 3 + kw + penalty,
          why: `${plural(shown, 'step')} in order${tail}`,
        };
      case 'cycle':
        return {
          layout: id,
          fits: true,
          score: 1.5 + kw + penalty + wordy,
          why: `${plural(shown, 'step')} in a loop${tail}`,
        };
      case 'funnel':
        return {
          layout: id,
          fits: true,
          score: 1.5 + kw + penalty + wordy,
          why: `${plural(shown, 'stage')}, widest first${tail}`,
        };
      case 'pyramid':
        return {
          layout: id,
          fits: true,
          score: 1.5 + kw + penalty + wordy,
          why: `${plural(shown, 'level')}, base at the bottom${tail}`,
        };
      case 'hub':
        return {
          layout: id,
          fits: true,
          score: 2 + kw + penalty + wordy,
          why: `${content.title ? 'The title' : 'One idea'} with ${plural(shown, 'part')} around it${tail}`,
        };
      default:
        return {
          layout: id,
          fits: true,
          score: 2.5 + penalty,
          why: `Works for any ${plural(shown, 'point')}${tail}`,
        };
    }
  });
  return out.sort((a, b) => Number(b.fits) - Number(a.fits) || b.score - a.score);
}

// ── frame ────────────────────────────────────────────────────────────────────

const intersects = (a: Bounds, b: Frame): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.cx && a.y < b.y + b.h && b.y < a.y + a.cy;

/**
 * The area the infographic may use on the slide (EMU): under the title, above the footers,
 * inside the slide margins. When replacing, shapes that stay (pictures, charts …) in that area
 * shrink it to the old text's area; null when no free area of a useful size is left.
 */
export function frameFor(deck: Deck, content: SlideContent, mode: 'add' | 'replace'): Frame | null {
  const size = deck.slideSize;
  const slide = deck.slides[content.slide - 1]!;
  const min = Math.min(size.cx, size.cy);
  const gap = min * 0.035;
  const bounds = (id: string) => deck.resolveShape(id).bounds.value;
  let left = size.cx * 0.06;
  let top = size.cy * 0.07;
  let bottom = size.cy - size.cy * 0.06;
  for (const id of content.keepShapes) {
    const sh = deck.getShape(id);
    const b = bounds(id);
    if (!b) continue;
    const ph = sh.placeholder?.type ?? '';
    if (TITLES.has(ph) && b.y < size.cy * 0.5) {
      top = Math.max(top, b.y + b.cy + gap);
      if (b.x > size.cx * 0.02 && b.x < size.cx * 0.15) left = b.x;
    } else if (FOOTERS.has(ph) && b.y > size.cy * 0.7) bottom = Math.min(bottom, b.y - gap * 0.6);
  }
  let frame: Frame = { x: left, y: top, w: size.cx - 2 * left, h: bottom - top };
  if (mode === 'replace') {
    const gone = new Set([...content.sourceShapes, ...content.keepShapes]);
    const others = slide.shapes
      .filter((s) => !gone.has(s.id) && !s.hidden)
      .map((s) => bounds(s.id))
      .filter((b): b is Bounds => !!b);
    if (others.some((b) => intersects(b, frame))) {
      const own = content.sourceShapes.map(bounds).filter((b): b is Bounds => !!b);
      if (!own.length) return null;
      const x = Math.max(frame.x, Math.min(...own.map((b) => b.x)));
      const y = Math.max(frame.y, Math.min(...own.map((b) => b.y)));
      const r = Math.min(frame.x + frame.w, Math.max(...own.map((b) => b.x + b.cx)));
      const bt = Math.min(frame.y + frame.h, Math.max(...own.map((b) => b.y + b.cy)));
      frame = { x, y, w: r - x, h: bt - y };
      if (others.some((b) => intersects(b, frame))) return null;
    }
  }
  const round = (f: Frame): Frame => ({
    x: Math.round(f.x),
    y: Math.round(f.y),
    w: Math.round(f.w),
    h: Math.round(f.h),
  });
  if (frame.w < 2 * EMU_PER_INCH || frame.h < 1.2 * EMU_PER_INCH) return null;
  return round(frame);
}
