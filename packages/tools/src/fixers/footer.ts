import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck, Operation, Shape } from '@slidecraft/pptx-core';
import { ToolError, ToolErrorCode } from '../errors.js';
import { animatedShapeIds, clip, emptyReport, finish, partSet } from './common.js';
import type { FixItem, FixResult } from './common.js';
import { runJudged } from '../ai/judged.js';
import type {
  AiOptions,
  JudgeCandidate,
  MaybeProvider,
  NoProvider,
  WithProvider,
} from '../ai/judged.js';

export interface FooterOptions extends AiOptions {
  /** true adds slide numbers where missing, false removes them; omitted leaves them. */
  slideNumber?: boolean;
  /** A string sets the footer text (adding footers where missing); null removes footers. */
  footerText?: string | null;
  /** true adds a date where missing, false removes it. */
  date?: boolean;
  /** Add nothing to title slides (removals still apply); default true. */
  skipTitleSlides?: boolean;
  /** 1-based slides to change; default all. */
  slides?: number[];
}

/** Footer elements of one slide. */
export interface FooterState {
  slide: number;
  title: boolean;
  slideNumber: boolean;
  /** Footer text, or null without a footer placeholder. */
  footer: string | null;
  date: boolean;
  /** The slide's layout has these placeholders (else new ones go to the master position). */
  layoutHas: { slideNumber: boolean; footer: boolean; date: boolean };
}

export interface FooterAnalysis {
  slides: FooterState[];
  /** Slides showing a slide number / footer / date. */
  counts: { slideNumber: number; footer: number; date: number };
}

const top = (shapes: readonly Shape[], t: string): Shape | undefined =>
  shapes.find((s) => s.placeholder?.type === t);
const textOf = (s: Shape): string =>
  s.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n');

/** What every slide shows: slide number, footer (and its text) and date placeholders. */
export function analyseFooter(deck: Deck): FooterAnalysis {
  const slides = deck.slides.map((slide): FooterState => {
    const layout = new Set(deck.layoutPlaceholderTypes(slide.index));
    const ftr = top(slide.shapes, 'ftr');
    return {
      slide: slide.index,
      title: deck.isTitleSlide(slide.index),
      slideNumber: !!top(slide.shapes, 'sldNum'),
      footer: ftr ? textOf(ftr) : null,
      date: !!top(slide.shapes, 'dt'),
      layoutHas: {
        slideNumber: layout.has('sldNum'),
        footer: layout.has('ftr'),
        date: layout.has('dt'),
      },
    };
  });
  const count = (f: (s: FooterState) => boolean): number => slides.filter(f).length;
  return {
    slides,
    counts: {
      slideNumber: count((s) => s.slideNumber),
      footer: count((s) => s.footer !== null),
      date: count((s) => s.date),
    },
  };
}

function checkOptions(deck: Deck, o: FooterOptions): number[] {
  if (o.slideNumber === undefined && o.footerText === undefined && o.date === undefined)
    throw new ToolError(
      ToolErrorCode.INVALID_OPTION,
      'Choose at least one of slide numbers, footer text or date',
    );
  if (
    typeof o.footerText === 'string' &&
    (o.footerText.length > 500 || /[\n\r]/.test(o.footerText))
  )
    throw new ToolError(
      ToolErrorCode.INVALID_OPTION,
      'Footer text must be one line of at most 500 characters',
      { footerText: o.footerText },
    );
  const slides = o.slides ?? deck.slides.map((s) => s.index);
  if (!slides.length || slides.some((n) => !Number.isInteger(n) || n < 1 || n > deck.slides.length))
    throw new ToolError(ToolErrorCode.INVALID_OPTION, 'Slides must be existing slide numbers', {
      slides,
    });
  return [...new Set(slides)].sort((a, b) => a - b);
}

export function planFooter(deck: Deck, options: FooterOptions): Operation[] {
  const slides = checkOptions(deck, options);
  const op: Operation = {
    op: 'setFooterElements',
    slides,
    skipTitleSlides: options.skipTitleSlides ?? true,
  };
  if (options.slideNumber !== undefined) op.slideNumber = options.slideNumber;
  if (options.footerText !== undefined) op.footerText = options.footerText;
  if (options.date !== undefined) op.date = options.date;
  return [op];
}

const LABEL = { slideNumber: 'Slide number', footer: 'Footer', date: 'Date' } as const;

/**
 * Slide numbers & footer: adds, removes or sets slide numbers, footer text and date using the
 * layout's placeholders (the master position, else a default one, when the layout lacks one;
 * reported in `notes`), optionally skipping title slides. Re-checks every chosen slide and
 * verifies the output (only the footer placeholder kinds asked for and master header/footer
 * flags change).
 */
export function fixFooter(
  input: Uint8Array,
  options: FooterOptions & WithProvider,
): Promise<FixResult>;
export function fixFooter(
  input: Uint8Array,
  options: FooterOptions & MaybeProvider,
): FixResult | Promise<FixResult>;
export function fixFooter(input: Uint8Array, options: FooterOptions & NoProvider): FixResult;
export function fixFooter(
  input: Uint8Array,
  options: FooterOptions,
): FixResult | Promise<FixResult> {
  if (!options?.provider) return footerCore(input, options);
  const deck = loadDeck(openPackage(input));
  const slides = new Set((planFooter(deck, options)[0] as { slides: number[] }).slides);
  const candidates: JudgeCandidate[] = [];
  if (options.skipTitleSlides ?? true)
    for (const st of analyseFooter(deck).slides) {
      if (!slides.has(st.slide) || st.title) continue;
      const adds =
        (options.slideNumber === true && !st.slideNumber) ||
        (typeof options.footerText === 'string' && st.footer === null) ||
        (options.date === true && !st.date);
      if (!adds) continue;
      const facts = slideFacts(deck, st.slide);
      // only slides that could be title, section or closing slides: little text
      if (Number(facts.words) > TITLE_SLIDE_WORDS) continue;
      candidates.push({
        id: `slide:${st.slide}`,
        kind: 'titleSlide',
        slide: st.slide,
        text: `Slide ${st.slide}`,
        facts,
        match: (item: FixItem) => item.id === `slide:${st.slide}`,
      });
    }
  return runJudged(options as FooterOptions & WithProvider, candidates, (approved) =>
    footerCore(
      input,
      options,
      new Set([...approved.keys()].map((k) => Number(k.slice('slide:'.length)))),
    ),
  );
}

/** Slides with at most this many words (outside footers) may be title or section slides. */
export const TITLE_SLIDE_WORDS = 15;
const FOOTER_TYPES = new Set(['sldNum', 'ftr', 'dt', 'hdr']);

/** Small facts about a slide for the title-slide judgement. */
function slideFacts(deck: Deck, n: number): Record<string, string | number | boolean> {
  const slide = deck.slides[n - 1]!;
  const texts: string[] = [];
  let title = '';
  let pictures = 0;
  for (const s of slide.shapes) {
    if (s.kind === 'picture') pictures++;
    if (s.placeholder && FOOTER_TYPES.has(s.placeholder.type)) continue;
    const t = textOf(s).trim();
    if (!t) continue;
    if (s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle') title = t;
    else texts.push(t);
  }
  const all = [title, ...texts].join(' ');
  return {
    position: n === 1 ? 'first' : n === deck.slides.length ? 'last' : 'middle',
    slides: deck.slides.length,
    title: clip(title, 120),
    otherText: clip(texts.join(' / '), 160),
    words: all.split(/\s+/).filter(Boolean).length,
    pictures,
    layoutPlaceholders: deck.layoutPlaceholderTypes(n).join(','),
  };
}

function footerCore(
  input: Uint8Array,
  options: FooterOptions,
  aiTitle: ReadonlySet<number> = new Set(),
): FixResult {
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const planned = planFooter(deck, options);
  const chosen = new Set((planned[0] as { slides: number[] }).slides);
  const before = analyseFooter(deck);
  // this tool never removes animations: slides whose removed placeholders are animated keep
  // them (found by a quick scan, else by the engine's note on a first try) and go to review
  const removing = new Set<string>([
    ...(options.slideNumber === false ? ['sldNum'] : []),
    ...(options.footerText === null ? ['ftr'] : []),
    ...(options.date === false ? ['dt'] : []),
  ]);
  const guarded = new Set<number>();
  if (removing.size)
    for (const slide of deck.slides) {
      if (!chosen.has(slide.index)) continue;
      const animated = animatedShapeIds(deck, slide.partName);
      if (
        slide.shapes.some(
          (s) => s.placeholder && removing.has(s.placeholder.type) && animated.has(s.nvId),
        )
      )
        guarded.add(slide.index);
    }
  const skipTitles = options.skipTitleSlides ?? true;
  // slides the AI judged title slides get nothing added (like title slides); removals apply
  const asTitle = (n: number): boolean => skipTitles && aiTitle.has(n);
  const opsFor = (): Operation[] => {
    const base = planned[0] as Extract<Operation, { op: 'setFooterElements' }>;
    const groups = new Map<string, Extract<Operation, { op: 'setFooterElements' }>>();
    for (const n of base.slides) {
      const add: Extract<Operation, { op: 'setFooterElements' }> = { ...base, slides: [] };
      if (guarded.has(n)) {
        if (options.slideNumber === false) delete add.slideNumber;
        if (options.footerText === null) delete add.footerText;
        if (options.date === false) delete add.date;
      }
      if (asTitle(n)) {
        const st = before.slides[n - 1]!;
        if (options.slideNumber === true && !st.slideNumber) delete add.slideNumber;
        if (typeof options.footerText === 'string' && st.footer === null) delete add.footerText;
        if (options.date === true && !st.date) delete add.date;
      }
      if (!('slideNumber' in add || 'footerText' in add || 'date' in add)) continue;
      const key = ['slideNumber', 'footerText', 'date'].filter((k) => k in add).join();
      const g = groups.get(key) ?? add;
      g.slides.push(n);
      groups.set(key, g);
    }
    return [...groups.values()];
  };
  const LOST = /animations removed/i;
  let edit = beginEdit(deck);
  let records = edit.apply(opsFor());
  const lost = records.filter((r) => r.notes.some((n) => LOST.test(n)));
  if (lost.length) {
    for (const r of lost) {
      const slide = deck.slides.find((s) => s.partName === r.part);
      if (slide) guarded.add(slide.index);
    }
    edit = beginEdit(loadDeck(openPackage(input)));
    records = edit.apply(opsFor());
  }
  const done = finish(input, edit, {
    allowedParts: partSet([...deck.slides.map((s) => s.partName), ...deck.masterParts]),
    footerMayChange: (i) => chosen.has(i),
    footerTypes: new Set([
      ...(options.slideNumber !== undefined ? (['sldNum'] as const) : []),
      ...(options.footerText !== undefined ? (['ftr'] as const) : []),
      ...(options.date !== undefined ? (['dt'] as const) : []),
    ]),
  });
  const after = analyseFooter(loadDeck(openPackage(done.bytes)));
  const skip = options.skipTitleSlides ?? true;
  const report = emptyReport();
  for (const r of records) report.notes.push(...r.notes);
  for (const n of guarded)
    report.kept.push({
      id: `slide:${n}`,
      slide: n,
      text: 'Footer elements',
      reason: 'animated',
      detail: 'Animated footer placeholder kept: removing it would remove the slide animations',
    });
  const fail = (slide: number, what: string): never => {
    throw new ToolError(
      ToolErrorCode.RECHECK_FAILED,
      `Slide ${slide}: the ${what} was not applied as asked`,
      { slide },
    );
  };
  for (const a of after.slides) {
    if (!chosen.has(a.slide)) continue;
    const b = before.slides[a.slide - 1]!;
    const removal = (k: 'slideNumber' | 'date' | 'footer'): boolean =>
      guarded.has(a.slide) &&
      (k === 'slideNumber'
        ? options.slideNumber === false
        : k === 'date'
          ? options.date === false
          : options.footerText === null);
    const base = { id: `slide:${a.slide}`, slide: a.slide };
    const element = (
      key: 'slideNumber' | 'date' | 'footer',
      want: boolean | undefined,
      has: (s: FooterState) => boolean,
    ): void => {
      if (want === undefined || removal(key)) return;
      if (want && !has(a) && (b.title || asTitle(a.slide)) && skip) {
        report.kept.push({
          ...base,
          text: LABEL[key],
          reason: 'titleSlide',
          detail: `Title slide: no ${LABEL[key].toLowerCase()} added`,
        });
        return;
      }
      if (has(a) !== want) fail(a.slide, LABEL[key].toLowerCase());
      if (has(b) !== has(a))
        report.fixed.push({
          ...base,
          text: LABEL[key],
          reason: want ? 'added' : 'removed',
          detail: `${LABEL[key]} ${want ? 'added' : 'removed'}`,
        });
    };
    element('slideNumber', options.slideNumber, (s) => s.slideNumber);
    element('date', options.date, (s) => s.date);
    const ft = options.footerText;
    element('footer', ft === undefined ? undefined : ft !== null, (s) => s.footer !== null);
    if (typeof ft === 'string' && a.footer !== null) {
      if (a.footer !== ft) fail(a.slide, 'footer text');
      if (b.footer !== null && b.footer !== ft)
        report.fixed.push({
          ...base,
          text: clip(ft),
          reason: 'footerText',
          detail: `Footer text "${clip(b.footer)}" → "${clip(ft)}"`,
        });
    }
  }
  return { ...done, report };
}
