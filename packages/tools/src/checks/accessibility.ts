import { beginEdit, fontView, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type {
  Deck,
  EditSession,
  Operation,
  Paragraph,
  RunPropsExpect,
  Script,
  Shape,
  Slide,
} from '@slidecraft/pptx-core';
import { backdropOf } from '../scan/backdrop.js';
import { blend, contrastRatio } from '../scan/contrast.js';
import {
  clip,
  emptyReport,
  finish,
  flatShapes,
  partSet,
  shapeLabel,
  shapeParagraphs,
} from '../fixers/common.js';
import type { FixItem, FixReport, FixResult } from '../fixers/common.js';
import { deltaE00, hexToLab } from '../colour/delta-e.js';
import type { Lab } from '../colour/delta-e.js';
import { runJudged } from '../ai/judged.js';
import type {
  AiOptions,
  JudgeCandidate,
  MaybeProvider,
  NoProvider,
  WithProvider,
} from '../ai/judged.js';

export type A11yRule =
  | 'alt-text'
  | 'missing-title'
  | 'duplicate-title'
  | 'reading-order'
  | 'low-contrast'
  | 'small-text'
  | 'table-header'
  | 'missing-language'
  | 'link-text';

export interface A11yRuleInfo {
  /** What the rule checks, in plain words. */
  title: string;
  /** Slug of the tool (apps/web catalogue) that fixes it. */
  fixTool?: string;
}

/** Every accessibility rule with its fixing tool. */
export const A11Y_RULES: Readonly<Record<A11yRule, A11yRuleInfo>> = {
  'alt-text': { title: 'Pictures and charts without alt text', fixTool: 'alt-text' },
  'missing-title': { title: 'Slides without a title', fixTool: 'fix-canva-google-exports' },
  'duplicate-title': { title: 'Slides with the same title', fixTool: 'better-titles' },
  'reading-order': { title: 'Reading order differs from what you see' },
  'low-contrast': { title: 'Text contrast too low', fixTool: 'colours-and-theme' },
  'small-text': { title: 'Text under 12 pt', fixTool: 'font-sizes' },
  'table-header': { title: 'Tables without a header row' },
  'missing-language': { title: 'Text without a language' },
  'link-text': { title: 'Links that only say “click here”', fixTool: 'find-and-replace' },
};

/** One problem found (and left in the file). */
export interface A11yIssue {
  rule: A11yRule;
  /** 1-based slide. */
  slide: number;
  /** Shape, run or slide (`slide:3`) id. */
  id: string;
  /** What the user recognises: the shape's name, the text … */
  text: string;
  /** One plain sentence. */
  detail: string;
  fixTool?: string;
}

export interface AccessibilityOptions extends AiOptions {
  /** Set a language on text without one, from its script (default true). */
  fixLanguage?: boolean;
  /** Switch the header-row flag on for tables whose first row is bold (default true). */
  fixTableHeaders?: boolean;
  /**
   * Give text below the contrast minimum (4.5:1, 3:1 for large text) the nearest theme or
   * neutral colour that reaches it, on a known backdrop (default true). Logos are left alone.
   */
  fixContrast?: boolean;
  /**
   * Language for Latin-script text without one; default: the language most Latin text in the
   * deck already has, else `en-US`.
   */
  latinLang?: string;
}

export interface AccessibilityResult extends FixResult {
  /** Problems left in the output, in slide order (also listed as `report.unsure`). */
  issues: A11yIssue[];
  slides: number;
}

export const MIN_TEXT_PT = 12;

/** Language for text of a script when the deck has no example of its own. */
export const SCRIPT_LANG: Readonly<Partial<Record<Script, string>>> = {
  Latn: 'en-US',
  Deva: 'hi-IN',
  Arab: 'ar-SA',
  Hebr: 'he-IL',
  Hans: 'zh-CN',
  Hant: 'zh-TW',
  Jpan: 'ja-JP',
  Hang: 'ko-KR',
  Thai: 'th-TH',
};

const VAGUE_LINK =
  /^(click here|click|here|link|this link|read more|more|learn more|go|this|details|more info|see here)$/i;
const FILE_NAME_ALT =
  /\.(png|jpe?g|gif|bmp|svg|emf|wmf|tiff?|webp)$|^(picture|image|graphic|chart|photo)\s*\d*$/i;

const FOOTERS = new Set(['dt', 'ftr', 'sldNum', 'sldImg', 'hdr']);
const isFooter = (s: Shape): boolean => !!s.placeholder && FOOTERS.has(s.placeholder.type);
const isTitle = (s: Shape): boolean =>
  s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle';
const paraText = (p: Paragraph): string => p.runs.map((r) => r.text).join('');
const hasText = (s: Shape): boolean =>
  shapeParagraphs(s).some(({ para }) => paraText(para).trim() !== '');
const pt = (n: number): string => `${Math.round(n * 10) / 10} pt`;

/** Most common explicit language per script in the deck. */
function deckLanguages(deck: Deck): Map<Script, string> {
  const counts = new Map<Script, Map<string, number>>();
  for (const slide of deck.slides)
    for (const s of flatShapes(slide.shapes))
      for (const { para } of shapeParagraphs(s))
        for (const r of para.runs) {
          if (r.kind !== 'text' || r.text.trim() === '') continue;
          const rr = deck.resolveRun(r.id);
          const lang = rr.lang.value;
          if (!lang || rr.mixedScript) continue;
          const m = counts.get(rr.script) ?? new Map<string, number>();
          m.set(lang, (m.get(lang) ?? 0) + 1);
          counts.set(rr.script, m);
        }
  const out = new Map<Script, string>();
  for (const [script, m] of counts)
    out.set(script, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0]);
  return out;
}

/** Runs of a paragraph grouped by consecutive hyperlink target. */
function links(deck: Deck, para: Paragraph): Array<{ target: string; text: string; id: string }> {
  const out: Array<{ target: string; text: string; id: string }> = [];
  let last: string | null = null;
  for (const r of para.runs) {
    const target = r.kind === 'text' ? deck.resolveRun(r.id).hyperlink : null;
    if (target && target === last) out[out.length - 1]!.text += r.text;
    else if (target) out.push({ target, text: r.text, id: r.id });
    last = target;
  }
  return out;
}

/** What a table's look depends on that the header flag can change: cell fills and run formatting. */
function tableLook(deck: Deck, s: Shape): string {
  const cells = s.table?.cells ?? [];
  return JSON.stringify(
    cells.map((c) => [
      deck.resolveCellFill(c.id).value,
      c.paragraphs.map((p) =>
        p.runs.map((r) => {
          const rr = deck.resolveRun(r.id);
          return [
            fontView(rr),
            rr.colour.value?.rgb,
            rr.bold.value,
            rr.italic.value,
            rr.underline.value,
            rr.highlight.value?.rgb,
            rr.size.value,
          ];
        }),
      ),
    ]),
  );
}

/** True when every text run of the table's first row is bold (and there is one). */
function firstRowBold(deck: Deck, s: Shape): boolean {
  const runs = (s.table?.cells ?? [])
    .filter((c) => c.row === 0)
    .flatMap((c) => c.paragraphs.flatMap((p) => p.runs))
    .filter((r) => r.kind === 'text' && r.text.trim() !== '');
  return runs.length > 0 && runs.every((r) => deck.resolveRun(r.id).bold.value === true);
}

const LOGO = /logo|brand|wordmark/i;

/** A shape that is (part of) a logo: named so, or grouped with a picture. */
function logoLike(deck: Deck, s: Shape): boolean {
  for (let x: Shape | null = s; x; x = x.parentId ? deck.getShape(x.parentId) : null) {
    if (LOGO.test(x.name ?? '')) return true;
    if (x !== s && x.kind === 'group' && flatShapes(x.children).some((c) => c.kind === 'picture'))
      return true;
  }
  return false;
}

/** Neutral greys, black to white. */
const GREYS = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, '0').repeat(3).toUpperCase(),
);

/**
 * Text below the contrast minimum on a known backdrop (opaque text, not a logo) gets the
 * nearest colour (ΔE00) among the slide's theme colours and neutral greys that reaches the
 * minimum on every colour behind it; only the text colour changes, each change is checked.
 */
function fixContrast(
  deck: Deck,
  edit: EditSession,
  slide: Slide,
  report: FixReport,
  expected: Map<string, string>,
): void {
  const all = flatShapes(slide.shapes);
  const theme = deck.themeColours({ slide: slide.index });
  const pool: Array<{ rgb: string; spec: { scheme: string } | { srgb: string } }> = [
    ...[...(theme ?? [])]
      .filter(([k]) => /^(dk|lt)[12]$|^accent[1-6]$/.test(k))
      .map(([k, rgb]) => ({ rgb: rgb.toUpperCase(), spec: { scheme: k } })),
    ...GREYS.map((g) => ({ rgb: g, spec: { srgb: g } })),
  ];
  const labs = new Map<string, Lab>();
  const lab = (rgb: string): Lab => {
    let v = labs.get(rgb);
    if (!v) labs.set(rgb, (v = hexToLab(rgb)));
    return v;
  };
  for (const s of all) {
    if (s.hidden || logoLike(deck, s)) continue;
    const changes: string[] = [];
    for (const { para, cellId } of shapeParagraphs(s))
      for (const r of para.runs) {
        if (r.kind === 'break' || r.text.trim() === '') continue;
        const rr = deck.resolveRun(r.id);
        const c = rr.colour.value;
        const size = rr.renderedSize ?? rr.size.value;
        if (!c || c.alpha < 1 || size === undefined || rr.highlight.value) continue;
        const behind = backdropOf(deck, slide, all, s, cellId);
        if (!behind?.length) continue;
        const need = size >= 18 || (rr.bold.value === true && size >= 14) ? 3 : 4.5;
        const ratio = (rgb: string) => Math.min(...behind.map((bg) => contrastRatio(rgb, bg)));
        const was = ratio(c.rgb);
        if (was >= need) continue;
        let best: (typeof pool)[number] | null = null;
        let bestD = Infinity;
        for (const p of pool) {
          if (ratio(p.rgb) < need) continue;
          const d = deltaE00(lab(c.rgb), lab(p.rgb));
          if (d < bestD) [best, bestD] = [p, d];
        }
        if (!best) continue;
        const want = best.rgb;
        if (
          !tryApply(
            edit,
            { op: 'setColour', target: { kind: 'runText', id: r.id }, colour: best.spec },
            () => deck.resolveRun(r.id).colour.value?.rgb.toUpperCase() === want,
          )
        )
          continue;
        expected.set(r.id, want);
        changes.push(
          `Text colour #${c.rgb.toUpperCase()} → #${want}: contrast ${was.toFixed(1)}:1 → ${ratio(want).toFixed(1)}:1`,
        );
      }
    if (changes.length)
      report.fixed.push({
        id: s.id,
        slide: slide.index,
        text: shapeLabel(s),
        reason: 'contrast',
        detail: [...new Set(changes)].join('; '),
      });
  }
}

/** Applies one operation and keeps it only when `same` holds afterwards. */
function tryApply(edit: EditSession, op: Operation, same: () => boolean): boolean {
  const [record] = edit.apply([op]);
  if (same()) return true;
  edit.undo(record!.id);
  return false;
}

class Checker {
  readonly issues: A11yIssue[] = [];
  readonly kept: FixItem[] = [];
  private readonly titles = new Map<string, number>();

  constructor(private readonly deck: Deck) {}

  add(rule: A11yRule, slide: number, id: string, text: string, detail: string): void {
    const fixTool = A11Y_RULES[rule].fixTool;
    this.issues.push({ rule, slide, id, text, detail, ...(fixTool ? { fixTool } : {}) });
  }

  slide(slide: Slide): void {
    const deck = this.deck;
    const all = flatShapes(slide.shapes);
    // titles
    const title = all
      .filter(isTitle)
      .flatMap((s) => s.paragraphs.map(paraText))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const sid = `slide:${slide.index}`;
    if (title === '') this.add('missing-title', slide.index, sid, '', 'The slide has no title');
    else {
      const key = title.toLowerCase();
      const first = this.titles.get(key);
      if (first !== undefined)
        this.add(
          'duplicate-title',
          slide.index,
          sid,
          clip(title),
          `Same title as slide ${first}; screen-reader users find slides by their titles`,
        );
      else this.titles.set(key, slide.index);
    }
    this.readingOrder(slide);

    let smallest = Infinity;
    let smallShape: Shape | null = null;
    for (const s of all) {
      if (s.hidden) continue;
      // alt text
      if (s.kind === 'picture' || s.kind === 'chart') {
        const alt = (s.altText ?? '').trim();
        const what = s.kind === 'chart' ? 'chart' : 'picture';
        if (s.decorative)
          this.kept.push({
            id: s.id,
            slide: slide.index,
            text: shapeLabel(s),
            reason: 'decorative',
            detail: `Marked decorative, so this ${what} needs no alt text`,
          });
        else if (alt === '')
          this.add('alt-text', slide.index, s.id, shapeLabel(s), `This ${what} has no alt text`);
        else if (FILE_NAME_ALT.test(alt))
          this.add(
            'alt-text',
            slide.index,
            s.id,
            shapeLabel(s),
            `The alt text “${clip(alt, 40)}” looks like a file name, not a description`,
          );
      }
      const footer = isFooter(s);
      let lowest = Infinity;
      for (const { para, cellId } of shapeParagraphs(s)) {
        for (const link of links(deck, para))
          if (VAGUE_LINK.test(link.text.trim()))
            this.add(
              'link-text',
              slide.index,
              link.id,
              clip(link.text),
              'The link text does not say where it goes; screen readers read links on their own',
            );
        for (const r of para.runs) {
          if (r.kind === 'break' || r.text.trim() === '') continue;
          const rr = deck.resolveRun(r.id);
          const size = rr.renderedSize ?? rr.size.value;
          if (size !== undefined && !footer && size < MIN_TEXT_PT && size < smallest) {
            smallest = size;
            smallShape = s;
          }
          const c = rr.colour.value;
          if (!c || size === undefined) continue;
          const behind = rr.highlight.value
            ? [rr.highlight.value.rgb]
            : backdropOf(deck, slide, all, s, cellId);
          if (!behind) continue;
          const ratio = Math.min(
            ...behind.map((bg) => contrastRatio(blend(c.rgb, c.alpha, bg), bg)),
          );
          const large = size >= 18 || (rr.bold.value === true && size >= 14);
          if (ratio < (large ? 3 : 4.5)) lowest = Math.min(lowest, ratio);
        }
      }
      if (lowest < Infinity)
        this.add(
          'low-contrast',
          slide.index,
          s.id,
          shapeLabel(s),
          `Text contrast ${lowest.toFixed(1)}:1 is below the ${lowest < 3 ? '3:1' : '4.5:1'} minimum`,
        );
    }
    if (smallShape)
      this.add(
        'small-text',
        slide.index,
        smallShape.id,
        shapeLabel(smallShape),
        `Text as small as ${pt(smallest)}; 12 pt or more is easier to read`,
      );
  }

  /**
   * Screen readers follow the document (z) order. Flags a title read after other objects, and
   * an object read before one that sits directly above it.
   */
  private readingOrder(slide: Slide): void {
    const deck = this.deck;
    const items = slide.shapes
      .filter(
        (s) =>
          !s.hidden &&
          !isFooter(s) &&
          s.kind !== 'connector' &&
          (hasText(s) || s.kind !== 'shape') &&
          !s.decorative,
      )
      .map((s) => ({ s, b: deck.resolveShape(s.id).bounds.value }))
      .filter((x) => x.b !== undefined);
    const t = items.findIndex((x) => isTitle(x.s));
    if (t > 0) {
      this.add(
        'reading-order',
        slide.index,
        items[t]!.s.id,
        shapeLabel(items[t]!.s),
        `The title is read after ${t === 1 ? '1 other object' : `${t} other objects`}`,
      );
      return;
    }
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i]!.b!;
        const b = items[j]!.b!;
        const above = b.y + b.cy <= a.y;
        const sideBySide = b.x < a.x + a.cx && a.x < b.x + b.cx;
        if (above && sideBySide) {
          this.add(
            'reading-order',
            slide.index,
            items[j]!.s.id,
            shapeLabel(items[j]!.s),
            `Read after “${clip(shapeLabel(items[i]!.s), 30)}”, which sits below it`,
          );
          return;
        }
      }
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Accessibility checker: alt text on pictures and charts (decorative ones allowed), slide
 * titles present and unique, reading order, contrast (4.5:1, 3:1 for large text), text under
 * 12 pt, table header rows, text language and vague link text. Two safe fixes are applied:
 * a language for text without one (from its script) and the header-row flag on tables whose
 * first row is bold (only when the table looks the same). Everything else is listed with the
 * tool that fixes it. Never mutates `input`; the output is verified.
 */
export function checkAccessibility(
  input: Uint8Array,
  options: AccessibilityOptions & WithProvider,
): Promise<AccessibilityResult>;
export function checkAccessibility(
  input: Uint8Array,
  options: AccessibilityOptions & MaybeProvider,
): AccessibilityResult | Promise<AccessibilityResult>;
export function checkAccessibility(
  input: Uint8Array,
  options?: AccessibilityOptions & NoProvider,
): AccessibilityResult;
export function checkAccessibility(
  input: Uint8Array,
  options: AccessibilityOptions = {},
): AccessibilityResult | Promise<AccessibilityResult> {
  if (!options.provider) return accessibilityCore(input, options);
  const result = accessibilityCore(input, options);
  const deck = loadDeck(openPackage(input));
  const candidates: JudgeCandidate[] = [];
  for (const i of result.issues) {
    const match = (item: FixItem, group: 'fixed' | 'unsure' | 'kept') =>
      group === 'unsure' && item.id === i.id && item.reason === i.rule;
    if (i.rule === 'reading-order')
      candidates.push({
        id: `order:${i.slide}`,
        kind: 'readingOrder',
        slide: i.slide,
        text: i.text,
        facts: { issue: i.detail, ...readingFacts(deck, i.slide) },
        match,
        ids: [i.id],
        onApply: 'note',
      });
    else if (i.rule === 'link-text') {
      const ctx = linkContext(deck, i.id);
      candidates.push({
        id: `link:${i.id}`,
        kind: 'linkText',
        slide: i.slide,
        text: i.text,
        facts: { linkText: i.text, target: ctx.target, paragraph: ctx.paragraph },
        match,
        ids: [i.id],
        onApply: 'note',
        onKeep: 'note',
      });
    }
  }
  return runJudged(options as AccessibilityOptions & WithProvider, candidates, () => result).then(
    (r) => {
      const left = new Set(r.report.unsure.map((u) => `${u.reason}|${u.id}`));
      r.issues = r.issues
        .filter((i) => left.has(`${i.rule}|${i.id}`))
        .map((i) => ({
          ...i,
          detail: r.report.unsure.find((u) => u.reason === i.rule && u.id === i.id)!.detail,
        }));
      return r;
    },
  );
}

/** The slide's objects in reading (z) order: name, position and text, for the AI. */
function readingFacts(deck: Deck, n: number): Record<string, string> {
  const shapes = deck.slides[n - 1]!.shapes.filter((s) => !s.hidden && !isFooter(s)).slice(0, 12);
  const order = shapes.map((s) => {
    const b = deck.resolveShape(s.id).bounds.value;
    const at = b ? `top ${(b.y / 914400).toFixed(1)} in, left ${(b.x / 914400).toFixed(1)} in` : '';
    const t = shapeParagraphs(s)
      .map(({ para }) => paraText(para))
      .join(' ')
      .trim();
    return `${isTitle(s) ? 'title' : s.kind} "${clip(shapeLabel(s), 30)}" (${at}): ${clip(t, 50)}`;
  });
  return { readingOrder: order.join(' | ') };
}

/** Target and paragraph text of a link run, for the AI. */
function linkContext(deck: Deck, runId: string): { target: string; paragraph: string } {
  for (const slide of deck.slides)
    for (const s of flatShapes(slide.shapes))
      for (const { para } of shapeParagraphs(s))
        if (para.runs.some((r) => r.id === runId))
          return {
            target: deck.resolveRun(runId).hyperlink ?? '',
            paragraph: clip(paraText(para), 160),
          };
  return { target: '', paragraph: '' };
}

function accessibilityCore(input: Uint8Array, options: AccessibilityOptions): AccessibilityResult {
  const deck = loadDeck(openPackage(input));
  const report = emptyReport();
  const checker = new Checker(deck);
  const edit = beginEdit(deck);
  const expectedRunColours = new Map<string, string>();
  // contrast first, so the checks below see the fixed colours
  if (options.fixContrast !== false)
    for (const slide of deck.slides) fixContrast(deck, edit, slide, report, expectedRunColours);
  for (const slide of deck.slides) checker.slide(slide);

  const expectedRunProps = new Map<string, RunPropsExpect>();
  const expectedTableHeaders = new Map<string, boolean>();
  const languages = deckLanguages(deck);
  const used = [...languages.values()];
  const japanese = used.find((l) => /^ja\b/i.test(l));
  const chinese = used.some((l) => /^zh\b/i.test(l));
  const langFor = (script: Script): string | undefined => {
    if (script === 'Latn' && options.latinLang) return options.latinLang;
    // Han-only text reads as Chinese, but in a Japanese deck it is kanji
    if ((script === 'Hans' || script === 'Hant') && japanese) return chinese ? undefined : japanese;
    return languages.get(script) ?? SCRIPT_LANG[script];
  };

  for (const slide of deck.slides) {
    const all = flatShapes(slide.shapes);
    // language
    const set = new Map<string, number>();
    let unknown = 0;
    let unknownId = '';
    let fontChange = 0;
    const wanted: Array<{ runId: string; lang: string; font: string }> = [];
    for (const s of all)
      for (const { para } of shapeParagraphs(s))
        for (const r of para.runs) {
          if (r.kind === 'break' || r.text.trim() === '') continue;
          const rr = deck.resolveRun(r.id);
          if (rr.lang.value) continue;
          const lang = rr.mixedScript ? undefined : langFor(rr.script);
          if (options.fixLanguage === false || !lang) {
            unknown++;
            unknownId ||= r.id;
            continue;
          }
          wanted.push({ runId: r.id, lang, font: JSON.stringify(fontView(rr)) });
        }
    // a language can pick another theme font for the text (e.g. Japanese): those stay as they are
    let safe = wanted;
    if (wanted.length) {
      const records = edit.apply(
        wanted.map((w) => ({ op: 'setLang', runId: w.runId, lang: w.lang })),
      );
      safe = wanted.filter((w) => JSON.stringify(fontView(deck.resolveRun(w.runId))) === w.font);
      if (safe.length < wanted.length) {
        for (const rec of [...records].reverse()) edit.undo(rec.id);
        if (safe.length)
          edit.apply(safe.map((w) => ({ op: 'setLang', runId: w.runId, lang: w.lang })));
      }
    }
    for (const w of wanted)
      if (safe.includes(w)) {
        expectedRunProps.set(w.runId, { lang: w.lang });
        set.set(w.lang, (set.get(w.lang) ?? 0) + 1);
      } else {
        fontChange++;
        unknownId ||= w.runId;
      }
    for (const [lang, n] of set)
      report.fixed.push({
        id: `slide:${slide.index}`,
        slide: slide.index,
        text: '',
        reason: 'language',
        detail: `Language set to ${lang} on ${plural(n, 'piece')} of text`,
      });
    if (unknown || fontChange)
      checker.add(
        'missing-language',
        slide.index,
        unknownId,
        '',
        [
          unknown
            ? options.fixLanguage === false
              ? `${plural(unknown, 'piece')} of text without a language`
              : `${plural(unknown, 'piece')} of text without a language, in mixed or unknown scripts`
            : '',
          fontChange
            ? `${plural(fontChange, 'piece')} of text without a language where setting it would change the font`
            : '',
        ]
          .filter(Boolean)
          .join('; '),
      );

    // tables
    for (const s of all) {
      if (s.kind !== 'table' || s.hidden || deck.tableHeaderRow(s.id) !== false) continue;
      const label = shapeLabel(s);
      if (options.fixTableHeaders !== false && firstRowBold(deck, s)) {
        const look = tableLook(deck, s);
        // header borders of the style are not modelled: only switch the flag without any
        if (
          deck.tableHeaderBorders(s.id) === 'none' &&
          tryApply(
            edit,
            { op: 'setTableHeader', id: s.id, firstRow: true },
            () => tableLook(deck, s) === look,
          )
        ) {
          expectedTableHeaders.set(s.id, true);
          report.fixed.push({
            id: s.id,
            slide: slide.index,
            text: label,
            reason: 'tableHeader',
            detail: 'The bold first row is now marked as the header row',
          });
          continue;
        }
        checker.add(
          'table-header',
          slide.index,
          s.id,
          label,
          'The first row looks like a header, but marking it would change the table’s look (its style formats header rows)',
        );
        continue;
      }
      checker.add(
        'table-header',
        slide.index,
        s.id,
        label,
        'No header row is marked, so screen readers cannot name the columns',
      );
    }
  }

  const issues = checker.issues.sort((a, b) => a.slide - b.slide);
  for (const x of checker.kept) report.kept.push(x);
  report.unsure.push(
    ...issues.map((i) => ({
      id: i.id,
      slide: i.slide,
      text: i.text,
      reason: i.rule,
      detail: i.detail,
    })),
  );
  const done = finish(input, edit, {
    allowedParts: partSet(deck.slides.map((s) => s.partName)),
    expectedRunProps,
    expectedTableHeaders,
    ...(expectedRunColours.size ? { expectedRunColours } : {}),
  });
  return { ...done, report, issues, slides: deck.slides.length };
}
