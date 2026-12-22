import { imageUsage, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck, Paragraph, PptxPackage, Shape, Slide } from '@slidecraft/pptx-core';
import { checkSpelling, spellingVariants } from '../checks/spelling.js';
import type { EnglishVariant, Speller } from '../checks/spelling.js';
import type { AiReport } from '../ai/judged.js';
import { imageSize } from '../file-tools/image-info.js';
import { backdropOf } from './backdrop.js';
import { blend, contrastRatio } from './contrast.js';

/** A plain text box that holds only a page number ("3", "Page 3", "3 / 12"): small on purpose. */
const PAGE_NUMBER = /^(?:(?:slide|page)\s*)?\d{1,3}(?:\s*(?:\/|of)\s*\d{1,3})?$/i;
function isPageNumberBox(shape: Shape): boolean {
  const lines = shape.paragraphs.map((p) => paraText(p).trim()).filter(Boolean);
  return lines.length === 1 && PAGE_NUMBER.test(lines[0]!);
}

export type ScanCategory =
  'typography' | 'layout' | 'density' | 'colour' | 'consistency' | 'accessibility' | 'hygiene';

export type ScanSeverity = 'high' | 'medium' | 'low';

export type ScanRule =
  | 'too-many-fonts'
  | 'inconsistent-body-sizes'
  | 'small-text'
  | 'non-theme-font'
  | 'off-slide'
  | 'overlapping-text'
  | 'misaligned-edges'
  | 'empty-placeholder'
  | 'too-many-bullets'
  | 'long-bullets'
  | 'too-many-words'
  | 'low-contrast'
  | 'too-many-colours'
  | 'missing-title'
  | 'duplicate-title'
  | 'missing-alt-text'
  | 'missing-language'
  | 'large-file'
  | 'oversized-image'
  | 'hidden-slide'
  | 'notes-todo'
  | 'macros'
  | 'spelling';

export interface ScanRuleInfo {
  category: ScanCategory;
  severity: ScanSeverity;
  /** What the rule checks, in plain words. */
  title: string;
  /** Slug of the tool (apps/web tool catalogue) that fixes it. */
  fixTool?: string;
}

/** Every rule with its category, severity and fixing tool. */
export const SCAN_RULES: Readonly<Record<ScanRule, ScanRuleInfo>> = {
  'too-many-fonts': {
    category: 'typography',
    severity: 'medium',
    title: 'More than 3 font families',
    fixTool: 'fix-fonts',
  },
  'inconsistent-body-sizes': {
    category: 'typography',
    severity: 'low',
    title: 'Body text of the same level in different sizes',
    fixTool: 'font-sizes',
  },
  'small-text': {
    category: 'typography',
    severity: 'medium',
    title: 'Text under 12 pt',
    fixTool: 'font-sizes',
  },
  'non-theme-font': {
    category: 'typography',
    severity: 'low',
    title: 'Text in a font that is not in the theme',
    fixTool: 'fix-fonts',
  },
  'off-slide': {
    category: 'layout',
    severity: 'medium',
    title: 'Shapes off the slide',
    fixTool: 'alignment-and-spacing',
  },
  'overlapping-text': {
    category: 'layout',
    severity: 'medium',
    title: 'Overlapping text boxes',
    fixTool: 'alignment-and-spacing',
  },
  'misaligned-edges': {
    category: 'layout',
    severity: 'low',
    title: 'Left edges that almost line up',
    fixTool: 'alignment-and-spacing',
  },
  'empty-placeholder': { category: 'layout', severity: 'low', title: 'Empty placeholders' },
  'too-many-bullets': {
    category: 'density',
    severity: 'medium',
    title: 'More than 6 bullets on a slide',
    fixTool: 'tighten-text',
  },
  'long-bullets': {
    category: 'density',
    severity: 'low',
    title: 'More than 12 words per bullet on average',
    fixTool: 'tighten-text',
  },
  'too-many-words': {
    category: 'density',
    severity: 'medium',
    title: 'More than 90 words on a slide',
    fixTool: 'tighten-text',
  },
  'low-contrast': {
    category: 'colour',
    severity: 'high',
    title: 'Text contrast too low',
    fixTool: 'colours-and-theme',
  },
  'too-many-colours': {
    category: 'colour',
    severity: 'low',
    title: 'More than 6 text colours outside the theme',
    fixTool: 'colours-and-theme',
  },
  'missing-title': {
    category: 'consistency',
    severity: 'medium',
    title: 'Slides without a title',
    fixTool: 'fix-canva-google-exports',
  },
  'duplicate-title': {
    category: 'consistency',
    severity: 'low',
    title: 'Slides with the same title',
  },
  'missing-alt-text': {
    category: 'accessibility',
    severity: 'medium',
    title: 'Pictures without alt text',
  },
  'missing-language': {
    category: 'accessibility',
    severity: 'low',
    title: 'Text without a language',
  },
  'large-file': {
    category: 'hygiene',
    severity: 'medium',
    title: 'File larger than 25 MB',
    fixTool: 'compress',
  },
  'oversized-image': {
    category: 'hygiene',
    severity: 'low',
    title: 'Images much larger than shown',
    fixTool: 'compress',
  },
  'hidden-slide': {
    category: 'hygiene',
    severity: 'low',
    title: 'Hidden slides',
    fixTool: 'clean-file',
  },
  'notes-todo': {
    category: 'hygiene',
    severity: 'medium',
    title: 'Speaker notes with TODO or FIXME',
    fixTool: 'clean-file',
  },
  macros: {
    category: 'hygiene',
    severity: 'high',
    title: 'Macros in the file',
    fixTool: 'clean-file',
  },
  spelling: {
    category: 'consistency',
    severity: 'low',
    title: 'Possible misspellings',
    fixTool: 'spelling-and-consistency',
  },
};

export const SEVERITY_WEIGHT: Readonly<Record<ScanSeverity, number>> = {
  high: 6,
  medium: 3,
  low: 1,
};
/** Occurrences of one rule that count towards the score. */
export const MAX_COUNTED = 3;

export interface ScanIssue {
  rule: ScanRule;
  category: ScanCategory;
  severity: ScanSeverity;
  /** 1-based slide, or null for the whole deck. */
  slide: number | null;
  shapeId?: string;
  message: string;
  fixTool?: string;
  /** Spelling: the flagged word. */
  text?: string;
  /** Spelling: every slide the word is on. */
  slides?: number[];
  /** Spelling: corrections to choose from, closest first (the AI's pick first once checked). */
  suggestions?: string[];
}

/** A finding the AI judged not to be a problem (removed from the issues and the score). */
export interface ScanDismissal {
  issue: ScanIssue;
  /** The AI's one-line reason. */
  reason: string;
}

/** What the AI check of a scan did (`ScanResult.ai`). */
export interface ScanAiReport extends AiReport {
  /** Findings the AI gave an answer for. */
  looked: number;
  /** Findings it dismissed (listed in `ScanResult.dismissed`). */
  dismissed: number;
}

export interface ScanCounts {
  high: number;
  medium: number;
  low: number;
  total: number;
  byCategory: Record<ScanCategory, number>;
}

export interface ScanResult {
  /** 0…100: 100 − weighted penalties (each rule counted at most 3 times). */
  score: number;
  issues: ScanIssue[];
  counts: ScanCounts;
  /** One plain sentence, e.g. "Score 82/100 - 5 issues (1 high, 2 medium, 2 low)." */
  summary: string;
  slides: number;
  fileSize: number;
  /** Findings the AI dismissed (only after `judgeScan`). */
  dismissed?: ScanDismissal[];
  /** What the AI check did (only after `judgeScan`). */
  ai?: ScanAiReport;
}

export interface ScanOptions {
  /** Dictionary for the spelling rule; without one the scan has no spelling findings. */
  speller?: Speller | null;
  /** English variant of the dictionary (default en-US). */
  variant?: EnglishVariant;
}

/** Most flagged words the scan lists (one finding per word, with every slide it is on). */
export const MAX_SCAN_SPELLING = 40;

// thresholds (§3)
const MAX_FONTS = 3;
const MIN_PT = 12;
const NEAR_MISS = 45720; // 0.05 in
const OFF_TOLERANCE = 18288; // 0.02 in
const OVERLAP_SHARE = 0.1;
/** Overlapping pairs listed one by one per slide (the rest are counted in one issue). */
const MAX_OVERLAPS = 10;
const MAX_BULLETS = 6;
const MAX_BULLET_WORDS = 12;
const MAX_WORDS = 90;
const MAX_COLOURS = 6;
const LARGE_FILE = 25 * 1024 * 1024;
const IMAGE_PPI = 150;
const OVERSIZE_FACTOR = 2;
const OVERSIZE_MIN_BYTES = 50 * 1024;

const FOOTERS = new Set(['dt', 'ftr', 'sldNum', 'sldImg', 'hdr']);
const isFooter = (s: Shape): boolean => !!s.placeholder && FOOTERS.has(s.placeholder.type);
const isTitle = (s: Shape): boolean =>
  s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle';
const isBodyPh = (s: Shape): boolean =>
  s.placeholder?.type === 'body' || s.placeholder?.type === 'obj';

function flatten(shapes: readonly Shape[]): Shape[] {
  const out: Shape[] = [];
  for (const s of shapes) out.push(s, ...flatten(s.children));
  return out;
}

const paraText = (p: Paragraph): string => p.runs.map((r) => r.text).join('');
const wordCount = (t: string): number => t.split(/\s+/).filter((w) => w !== '').length;
const pt = (n: number): string => `${Math.round(n * 10) / 10} pt`;

/** Paragraphs of a shape and of its table cells, each with the cell it sits in. */
function paragraphsOf(s: Shape): Array<{ para: Paragraph; cellId: string | null }> {
  return [
    ...s.paragraphs.map((para) => ({ para, cellId: null })),
    ...(s.table?.cells.flatMap((c) => c.paragraphs.map((para) => ({ para, cellId: c.id }))) ?? []),
  ];
}

class Scanner {
  readonly issues: ScanIssue[] = [];
  private readonly size: { cx: number; cy: number };

  constructor(
    private readonly pkg: PptxPackage,
    private readonly deck: Deck,
    private readonly bytes: Uint8Array,
  ) {
    this.size = deck.slideSize;
  }

  add(rule: ScanRule, slide: number | null, message: string, shapeId?: string): void {
    const info = SCAN_RULES[rule];
    const issue: ScanIssue = {
      rule,
      category: info.category,
      severity: info.severity,
      slide,
      message,
    };
    if (shapeId !== undefined) issue.shapeId = shapeId;
    if (info.fixTool !== undefined) issue.fixTool = info.fixTool;
    this.issues.push(issue);
  }

  run(): void {
    const deck = this.deck;
    const fonts = new Set<string>();
    const colours = new Set<string>();
    /** level → size → slides */
    const bodySizes = new Map<number, Map<number, Set<number>>>();
    const titles = new Map<string, number>();

    for (const slide of deck.slides) {
      const all = flatten(slide.shapes);
      const themeFonts = new Set<string>();
      const scheme = slide.masterPart ? deck.themeFonts(slide.masterPart) : null;
      for (const f of scheme ? [scheme.major, scheme.minor] : [])
        for (const face of [f.latin, f.eastAsian, f.complexScript, ...f.scripts.values()])
          if (face) themeFonts.add(face);

      let words = 0;
      let smallest = Infinity;
      let smallShape: string | undefined;
      const foreign = new Set<string>();
      let noLang = 0;
      const bullets: number[] = [];
      let title = '';

      for (const shape of all) {
        const footer = isFooter(shape) || isPageNumberBox(shape);
        let lowest = Infinity;
        for (const { para, cellId } of paragraphsOf(shape)) {
          const text = paraText(para);
          if (text.trim() === '') continue;
          words += wordCount(text);
          if (isTitle(shape)) title += (title ? ' ' : '') + text.trim();
          else if (!footer) {
            const bullet = deck.resolveParagraph(para.id).bullet.value;
            if (bullet && bullet.type !== 'none') bullets.push(wordCount(text));
          }
          for (const r of para.runs) {
            if (r.kind === 'break' || r.text.trim() === '') continue;
            const rr = deck.resolveRun(r.id);
            const font = rr.effectiveFont.value;
            if (font) {
              fonts.add(font);
              if (scheme && !themeFonts.has(font)) foreign.add(font);
            }
            const c = rr.colour.value;
            if (c && c.ref.kind !== 'scheme') colours.add(c.rgb);
            if (!rr.lang.value) noLang++;
            const size = rr.renderedSize ?? rr.size.value;
            if (size !== undefined && !footer && size < MIN_PT && size < smallest) {
              smallest = size;
              smallShape = shape.id;
            }
            if (isBodyPh(shape) && rr.size.value !== undefined) {
              const lv = bodySizes.get(para.level) ?? new Map<number, Set<number>>();
              const set = lv.get(rr.size.value) ?? new Set<number>();
              set.add(slide.index);
              lv.set(rr.size.value, set);
              bodySizes.set(para.level, lv);
            }
            if (c && size !== undefined) {
              const behind = rr.highlight.value
                ? [rr.highlight.value.rgb]
                : backdropOf(deck, slide, all, shape, cellId);
              if (behind) {
                const ratio = Math.min(
                  ...behind.map((bg) => contrastRatio(blend(c.rgb, c.alpha, bg), bg)),
                );
                const large = size >= 18 || (rr.bold.value === true && size >= 14);
                if (ratio < (large ? 3 : 4.5)) lowest = Math.min(lowest, ratio);
              }
            }
          }
        }
        if (lowest < Infinity)
          this.add(
            'low-contrast',
            slide.index,
            `Text contrast ${lowest.toFixed(1)}:1 is below the ${lowest < 3 ? '3:1' : '4.5:1'} minimum`,
            shape.id,
          );
      }

      if (smallest < Infinity)
        this.add('small-text', slide.index, `Text as small as ${pt(smallest)}`, smallShape);
      if (foreign.size > 0)
        this.add(
          'non-theme-font',
          slide.index,
          `Text in ${[...foreign].sort().join(', ')}, not in the theme`,
        );
      if (noLang > 0)
        this.add(
          'missing-language',
          slide.index,
          `${noLang} piece${noLang === 1 ? '' : 's'} of text without a language`,
        );
      if (bullets.length > MAX_BULLETS)
        this.add('too-many-bullets', slide.index, `${bullets.length} bullets (keep it to 6)`);
      if (bullets.length > 0) {
        const avg = bullets.reduce((a, b) => a + b, 0) / bullets.length;
        if (avg > MAX_BULLET_WORDS)
          this.add('long-bullets', slide.index, `Bullets average ${Math.round(avg)} words`);
      }
      if (words > MAX_WORDS) this.add('too-many-words', slide.index, `${words} words on the slide`);

      // consistency
      if (title === '') this.add('missing-title', slide.index, 'The slide has no title');
      else {
        const key = title.toLowerCase().replace(/\s+/g, ' ');
        const first = titles.get(key);
        if (first !== undefined)
          this.add('duplicate-title', slide.index, `Same title as slide ${first}: "${title}"`);
        else titles.set(key, slide.index);
      }

      this.layout(slide, all);

      for (const s of all) {
        if (s.kind === 'picture' && !s.decorative && (s.altText ?? '').trim() === '')
          this.add('missing-alt-text', slide.index, `"${s.name}" has no alt text`, s.id);
      }
      if (slide.hidden) this.add('hidden-slide', slide.index, 'The slide is hidden');
      if (slide.notesText && /\b(TODO|FIXME)\b/.test(slide.notesText))
        this.add('notes-todo', slide.index, 'Speaker notes contain TODO or FIXME');
    }

    if (fonts.size > MAX_FONTS)
      this.add(
        'too-many-fonts',
        null,
        `${fonts.size} font families: ${[...fonts].sort().join(', ')}`,
      );
    if (colours.size > MAX_COLOURS)
      this.add('too-many-colours', null, `${colours.size} text colours outside the theme`);
    this.bodySizes(bodySizes);
    this.hygiene();
  }

  private layout(slide: Slide, all: Shape[]): void {
    const deck = this.deck;
    const { cx: W, cy: H } = this.size;
    const bounds = (s: Shape) => deck.resolveShape(s.id).bounds.value;
    for (const s of slide.shapes) {
      const b = bounds(s);
      if (s.hidden || !b) continue;
      if (
        b.x < -OFF_TOLERANCE ||
        b.y < -OFF_TOLERANCE ||
        b.x + b.cx > W + OFF_TOLERANCE ||
        b.y + b.cy > H + OFF_TOLERANCE
      )
        this.add('off-slide', slide.index, `"${s.name}" goes past the edge of the slide`, s.id);
    }
    const texty = all.filter(
      (s) =>
        s.kind === 'shape' &&
        !s.hidden &&
        !isFooter(s) &&
        s.paragraphs.some((p) => paraText(p).trim() !== ''),
    );
    // sweep by left edge: only boxes whose x ranges meet are compared; at most
    // MAX_OVERLAPS pairs are listed per slide, the rest are summed up in one line
    const boxes = texty
      .map((s) => ({ s, b: bounds(s) }))
      .filter((x): x is { s: Shape; b: NonNullable<typeof x.b> } => x.b !== undefined)
      .sort((p, q) => p.b.x - q.b.x);
    let listed = 0;
    let more = 0;
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i]!.b;
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j]!.b;
        if (b.x >= a.x + a.cx) break;
        const ix = Math.min(a.x + a.cx, b.x + b.cx) - Math.max(a.x, b.x);
        const iy = Math.min(a.y + a.cy, b.y + b.cy) - Math.max(a.y, b.y);
        if (ix <= 0 || iy <= 0) continue;
        if (ix * iy < OVERLAP_SHARE * Math.min(a.cx * a.cy, b.cx * b.cy)) continue;
        if (listed >= MAX_OVERLAPS) {
          more++;
          continue;
        }
        listed++;
        const [first, second] =
          texty.indexOf(boxes[i]!.s) < texty.indexOf(boxes[j]!.s)
            ? [boxes[i]!.s, boxes[j]!.s]
            : [boxes[j]!.s, boxes[i]!.s];
        this.add(
          'overlapping-text',
          slide.index,
          `"${first.name}" and "${second.name}" overlap`,
          first.id,
        );
      }
    }
    if (more > 0)
      this.add(
        'overlapping-text',
        slide.index,
        `${more} more pairs of text boxes overlap on this slide`,
      );
    const lefts = slide.shapes
      .filter((s) => !s.hidden && !isFooter(s))
      .map((s) => ({ s, b: bounds(s) }))
      .filter((x) => x.b !== undefined)
      .sort((p, q) => p.b!.x - q.b!.x);
    const near = new Set<string>();
    for (let i = 0; i < lefts.length; i++)
      for (let j = i + 1; j < lefts.length; j++) {
        const d = lefts[j]!.b!.x - lefts[i]!.b!.x;
        if (d > NEAR_MISS) break;
        if (d > 0) near.add(lefts[i]!.s.id).add(lefts[j]!.s.id);
      }
    if (near.size > 0)
      this.add(
        'misaligned-edges',
        slide.index,
        `${near.size} shapes almost line up on the left (off by less than 0.05 in)`,
        [...near][0],
      );
    for (const s of all) {
      if (!s.placeholder || isFooter(s) || s.kind !== 'shape') continue;
      if (s.paragraphs.every((p) => paraText(p).trim() === ''))
        this.add('empty-placeholder', slide.index, `Placeholder "${s.name}" is empty`, s.id);
    }
  }

  private bodySizes(levels: Map<number, Map<number, Set<number>>>): void {
    for (const [level, sizes] of [...levels].sort((a, b) => a[0] - b[0])) {
      if (sizes.size < 2) continue;
      const ranked = [...sizes].sort((a, b) => b[1].size - a[1].size || b[0] - a[0]);
      const common = ranked[0]![0];
      const flagged = new Map<number, number>();
      for (const [size, slides] of ranked.slice(1))
        for (const s of slides) if (!flagged.has(s)) flagged.set(s, size);
      for (const [s, size] of [...flagged].sort((a, b) => a[0] - b[0]))
        this.add(
          'inconsistent-body-sizes',
          s,
          `Level ${level + 1} body text is ${pt(size)} here; most slides use ${pt(common)}`,
        );
    }
  }

  private hygiene(): void {
    const pkg = this.pkg;
    if (this.bytes.length > LARGE_FILE)
      this.add(
        'large-file',
        null,
        `The file is ${(this.bytes.length / 1024 / 1024).toFixed(1)} MB`,
      );
    const slideOf = new Map(this.deck.slides.map((s) => [s.partName, s.index]));
    for (const [part, uses] of imageUsage(pkg)) {
      const ct = pkg.contentType(part);
      if (ct !== 'image/png' && ct !== 'image/jpeg') continue;
      const bytes = pkg.getBytes(part);
      const px = imageSize(bytes);
      if (!px || bytes.length < OVERSIZE_MIN_BYTES || uses.some((u) => u.tiled)) continue;
      const needW = (Math.max(...uses.map((u) => u.cx)) / 914400) * IMAGE_PPI;
      const needH = (Math.max(...uses.map((u) => u.cy)) / 914400) * IMAGE_PPI;
      if (px.width < OVERSIZE_FACTOR * needW || px.height < OVERSIZE_FACTOR * needH) continue;
      const slides = uses
        .map((u) => slideOf.get(u.part))
        .filter((n): n is number => n !== undefined)
        .sort((a, b) => a - b);
      this.add(
        'oversized-image',
        slides[0] ?? null,
        `${part.split('/').pop()} is ${px.width}×${px.height} px but shown at about ${Math.round(needW)}×${Math.round(needH)} px`,
      );
    }
    const vba = pkg
      .relationships(pkg.mainPart)
      .some((r) => r.type === 'http://schemas.microsoft.com/office/2006/relationships/vbaProject');
    if (pkg.kind === 'pptm' || vba) this.add('macros', null, 'The file contains macros');
  }
}

const SEVERITY_ORDER: Record<ScanSeverity, number> = { high: 0, medium: 1, low: 2 };

/** Score from issues: 100 − Σ weight × min(occurrences, 3) per rule, never below 0. */
export function scoreOf(issues: readonly ScanIssue[]): number {
  const perRule = new Map<ScanRule, number>();
  for (const i of issues) perRule.set(i.rule, (perRule.get(i.rule) ?? 0) + 1);
  let penalty = 0;
  for (const [rule, n] of perRule)
    penalty += SEVERITY_WEIGHT[SCAN_RULES[rule].severity] * Math.min(n, MAX_COUNTED);
  return Math.max(0, 100 - penalty);
}

/** Issues sorted, counted and scored: the result of a scan (also after the AI check). */
export function scanResultOf(
  found: readonly ScanIssue[],
  slides: number,
  fileSize: number,
): ScanResult {
  const issues = [...found].sort(
    (a, b) =>
      (a.slide ?? 0) - (b.slide ?? 0) || SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
  );
  const byCategory: Record<ScanCategory, number> = {
    typography: 0,
    layout: 0,
    density: 0,
    colour: 0,
    consistency: 0,
    accessibility: 0,
    hygiene: 0,
  };
  const counts: ScanCounts = { high: 0, medium: 0, low: 0, total: issues.length, byCategory };
  for (const i of issues) {
    counts[i.severity]++;
    byCategory[i.category]++;
  }
  const score = scoreOf(issues);
  const summary =
    issues.length === 0
      ? `Score ${score}/100 - no issues found.`
      : `Score ${score}/100 - ${issues.length} issue${issues.length === 1 ? '' : 's'} (${counts.high} high, ${counts.medium} medium, ${counts.low} low).`;
  return { score, issues, counts, summary, slides, fileSize };
}

const quoteList = (xs: readonly string[]): string => xs.map((x) => `"${x}"`).join(' or ');

/** One finding per word the dictionary does not know (at most `MAX_SCAN_SPELLING`). */
function spellingIssues(bytes: Uint8Array, options: ScanOptions): ScanIssue[] {
  if (!options.speller) return [];
  const found = checkSpelling(bytes, {
    speller: options.speller,
    variant: options.variant ?? 'en-US',
  });
  const info = SCAN_RULES.spelling;
  const speller = options.speller;
  // British or American spelling of a known word ("colours" with an American dictionary) is
  // not a misspelling (mixing them is the Spelling & consistency tool's business)
  const otherVariant = (w: string): boolean => spellingVariants(w).some((v) => speller.correct(v));
  return found.items
    .filter((i) => i.rule === 'spelling' && !otherVariant(i.text))
    .slice(0, MAX_SCAN_SPELLING)
    .map((i) => {
      const slides = [...new Set(i.slides)].sort((a, b) => a - b);
      const suggestions = i.suggestions.map((s) => s.label);
      const where = slides.length > 1 ? ` (slides ${slides.join(', ')})` : '';
      const hint = suggestions.length ? `; did you mean ${quoteList(suggestions)}?` : '';
      return {
        rule: 'spelling',
        category: info.category,
        severity: info.severity,
        slide: slides[0] ?? i.slide,
        message: `"${i.text}" is not in the dictionary${where}${hint}`,
        fixTool: info.fixTool!,
        text: i.text,
        slides,
        suggestions,
      } satisfies ScanIssue;
    });
}

/** British-style English when most text that has a language says so; else American (en-US). */
export function scanDictionaryFor(bytes: Uint8Array): 'en-US' | 'en-GB' {
  const deck = loadDeck(openPackage(bytes));
  let gb = 0;
  let us = 0;
  for (const slide of deck.slides)
    for (const shape of flatten(slide.shapes))
      for (const { para } of paragraphsOf(shape))
        for (const r of para.runs) {
          if (r.kind === 'break' || r.text.trim() === '') continue;
          const lang = deck.resolveRun(r.id).lang.value?.toLowerCase();
          if (!lang?.startsWith('en')) continue;
          if (/^en-(gb|in|au|nz|ie|za)\b/.test(lang)) gb++;
          else us++;
        }
  return gb > us ? 'en-GB' : 'en-US';
}

/**
 * Checks a deck against the quality rules (Quality scan tool), plus spelling when a dictionary
 * is given. Read-only: the file is opened, never changed. `judgeScan` adds the AI check.
 */
export function scanDeck(bytes: Uint8Array, options: ScanOptions = {}): ScanResult {
  const pkg = openPackage(bytes);
  const deck = loadDeck(pkg);
  const scanner = new Scanner(pkg, deck, bytes);
  scanner.run();
  return scanResultOf(
    [...scanner.issues, ...spellingIssues(bytes, options)],
    deck.slides.length,
    bytes.length,
  );
}
