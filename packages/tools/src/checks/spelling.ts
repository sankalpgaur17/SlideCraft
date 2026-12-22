import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { ChangeRecord, Deck, EditReport, Shape } from '@slidecraft/pptx-core';
import { ToolError, ToolErrorCode } from '../errors.js';
import { emptyReport, flatShapes, shapeLabel } from '../fixers/common.js';
import type { FixReport } from '../fixers/common.js';
import { findInDeck, locations, replaceMatches } from '../fixers/find-replace.js';
import type { FindQuery, FindScope, Location, ReplaceResult } from '../fixers/find-replace.js';
import { judgeItems } from '../ai/judge.js';
import type { JudgeItem } from '../ai/judge.js';
import { aiReportOf } from '../ai/judged.js';
import type { AiOptions, AiReport, MaybeProvider, NoProvider, WithProvider } from '../ai/judged.js';

/** A spelling dictionary (e.g. nspell with a Hunspell dictionary), injected by the caller. */
export interface Speller {
  correct(word: string): boolean;
  suggest(word: string): string[];
}

export type EnglishVariant = 'en-US' | 'en-GB' | 'en-IN';

export type SpellRule =
  | 'spelling'
  | 'repeated-word'
  | 'mixed-spelling'
  | 'capitalisation'
  | 'double-space'
  | 'number-format'
  | 'currency-format'
  | 'date-format'
  | 'bullet-punctuation';

export const SPELL_RULES: Readonly<Record<SpellRule, { title: string }>> = {
  spelling: { title: 'Possible misspellings' },
  'repeated-word': { title: 'Repeated words' },
  'mixed-spelling': { title: 'Mixed spellings' },
  capitalisation: { title: 'Inconsistent capitals' },
  'double-space': { title: 'Double spaces' },
  'number-format': { title: 'Number formats' },
  'currency-format': { title: 'Currency formats' },
  'date-format': { title: 'Date formats' },
  'bullet-punctuation': { title: 'Bullet punctuation' },
};
const RULE_ORDER = Object.keys(SPELL_RULES) as SpellRule[];

/** What `applySpellingFix` changes: Find & replace matches of a query. */
export interface SpellFix {
  query: FindQuery;
  /** Match ids from `findMatches` with the same query. */
  ids: string[];
}

export interface SpellSuggestion {
  /** What the user sees. */
  label: string;
  /** Replacement text (regex queries may use `$1`). */
  replacement: string;
}

export interface SpellItem {
  /** Stable within one check: `<rule>:<slide>:<text>`. */
  id: string;
  rule: SpellRule;
  /** First slide it occurs on (1-based). */
  slide: number;
  slides: number[];
  /** The word, number, date or shape name concerned. */
  text: string;
  detail: string;
  /** How many places one click changes (0 when report only). */
  occurrences: number;
  /** Replacements to choose from (first is the default); empty when report only. */
  suggestions: SpellSuggestion[];
  /** null: report only (formats and punctuation are left to you). */
  fix: SpellFix | null;
  /**
   * The AI's judgement (with a provider): `keep` = a name or term to keep (show it as kept on
   * purpose); `apply` = a misspelling, its pick is then the first suggestion.
   */
  ai?: { decision: 'apply' | 'keep'; reason: string; choice?: string };
}

export interface SpellingOptions extends AiOptions {
  /** Dictionary for spelling; without one only the consistency rules run. */
  speller?: Speller | null;
  /** Decides ties between British and American spellings (default en-GB). */
  variant?: EnglishVariant;
}

export interface SpellingResult {
  items: SpellItem[];
  /** A dictionary was used. */
  spelling: boolean;
  /** More than `MAX_SPELLING_ITEMS` unknown words: the list stops there. */
  truncated: boolean;
  /** Words looked at. */
  words: number;
  /** What the AI layer did; only present when a provider was given. */
  ai?: AiReport;
}

export const MAX_SPELLING_ITEMS = 150;
const MAX_SUGGEST_LENGTH = 24;
const SCOPES: Partial<Record<FindScope, boolean>> = { slides: true, tables: true, notes: true };
const SCOPE_SET = new Set<FindScope>(['slides', 'tables', 'notes']);
const W = '[\\p{L}\\p{M}\\p{N}_\\u200C\\u200D]';

const WORD = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;
const URLISH =
  /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?/giu;
const LATIN = /^[\p{Script=Latin}\p{M}'’]+$/u;
/** Words that are often right twice in a row ("that that", "had had"). */
const VALID_DOUBLES = new Set(['that', 'had', 'is', 'do', 'can', 'will', 'bye', 'so', 'very']);

// British ↔ American pairs: [British pattern, American replacement, American pattern, British replacement]
const VARIANT_RULES: Array<[RegExp, string, RegExp, string]> = [
  [
    /^(\w{3,})our(s|ed|ing|ful|ite|ites|able|ably|less)?$/,
    '$1or$2',
    /^(\w{3,})or(s|ed|ing|ful|ite|ites|able|ably|less)?$/,
    '$1our$2',
  ],
  [
    /^(\w{3,})is(e|es|ed|ing|ation|ations|er|ers)$/,
    '$1iz$2',
    /^(\w{3,})iz(e|es|ed|ing|ation|ations|er|ers)$/,
    '$1is$2',
  ],
  [/^(\w{2,})ys(e|es|ed|ing)$/, '$1yz$2', /^(\w{2,})yz(e|es|ed|ing)$/, '$1ys$2'],
  [/^(\w{2,})tre(s|d)?$/, '$1ter$2', /^(\w{2,})ter(s|ed)?$/, '$1tre$2'],
  [/^(\w{3,})ogue(s)?$/, '$1og$2', /^(\w{3,})og(s)?$/, '$1ogue$2'],
  [/^(\w{3,})ence(s)?$/, '$1ense$2', /^(\w{3,})ense(s)?$/, '$1ence$2'],
  [/^(\w{2,}[aeiou])ll(ed|ing|er|ers)$/, '$1l$2', /^(\w{2,}[aeiou])l(ed|ing|er|ers)$/, '$1ll$2'],
  [/^grey(s|ed|ing|ish)?$/, 'gray$1', /^gray(s|ed|ing|ish)?$/, 'grey$1'],
];

/** British and American spellings of a lower-case word, each marked British or not. */
function variantsOf(word: string): Array<{ word: string; british: boolean }> {
  const out: Array<{ word: string; british: boolean }> = [];
  for (const [gb, toUs, us, toGb] of VARIANT_RULES) {
    if (gb.test(word)) out.push({ word: word.replace(gb, toUs), british: false });
    if (us.test(word)) out.push({ word: word.replace(us, toGb), british: true });
  }
  return out.filter((v) => v.word !== word);
}

/** The other spellings (British/American) of a lower-case word. */
export const spellingVariants = (word: string): string[] =>
  variantsOf(word.toLowerCase()).map((v) => v.word);

/** Optimal string alignment distance (Damerau-Levenshtein with adjacent transpositions). */
export function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  return d[a.length]![b.length]!;
}

/** `word` written with the capitals of `like` (all caps, first capital, or as is). */
function caseLike(like: string, word: string): string {
  if (like.length > 1 && like === like.toUpperCase() && like !== like.toLowerCase())
    return word.toUpperCase();
  if (like[0] !== like[0]!.toLowerCase()) return word[0]!.toUpperCase() + word.slice(1);
  return word;
}

const sorted = (s: string) => [...s].sort().join('');

/**
 * Up to three suggestions, closest first: edit distance (a swap of two letters counts one),
 * then same letters, then length; written with the word's capitals.
 */
export function rankSuggestions(word: string, list: readonly string[]): string[] {
  const w = word.toLowerCase();
  const ranked = list
    .map((s, i) => {
      const l = s.toLowerCase();
      return {
        s,
        d: distance(w, l),
        same: sorted(w) === sorted(l) ? 0 : 1,
        len: Math.abs(l.length - w.length),
        i,
      };
    })
    .sort((a, b) => a.d - b.d || a.same - b.same || a.len - b.len || a.i - b.i);
  const out: string[] = [];
  for (const r of ranked) {
    const s = caseLike(word, r.s.toLowerCase() === r.s ? r.s : r.s);
    if (!out.includes(s)) out.push(s);
    if (out.length === 3) break;
  }
  return out;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const times = (n: number) => (n === 1 ? 'once' : `${n} times`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

interface Token {
  text: string;
  lower: string;
  loc: Location;
  start: number;
  sentenceStart: boolean;
  /** The paragraph reads like a heading (title case or all capitals). */
  heading: boolean;
}

function sentenceStart(text: string, at: number): boolean {
  for (let i = at - 1; i >= 0; i--) {
    const ch = text[i]!;
    if (/[\s"'“‘([•\-–—]/u.test(ch)) continue;
    return /[.!?…]/.test(ch);
  }
  return true;
}

const isHeading = (text: string): boolean => {
  const words = text.match(/\p{L}{4,}/gu) ?? [];
  if (words.length === 0) return false;
  if (text === text.toUpperCase()) return true;
  const caps = words.filter((w) => w[0] !== w[0]!.toLowerCase()).length;
  return words.length >= 2 && caps / words.length >= 0.6;
};

class SpellChecker {
  readonly items: SpellItem[] = [];
  readonly tokens: Token[] = [];
  private readonly locs: Location[];
  truncated = false;

  constructor(
    private readonly deck: Deck,
    private readonly options: SpellingOptions,
  ) {
    this.locs = locations(deck, SCOPE_SET);
  }

  english(loc: Location): boolean {
    if (loc.scope === 'notes' || loc.scope === 'chartTitles') return true;
    const para = this.deck.getParagraph(loc.id);
    const r = para.runs.find((x) => x.kind === 'text' && x.text.trim() !== '');
    const lang = r ? this.deck.resolveRun(r.id).lang.value : undefined;
    return !lang || /^en\b/i.test(lang);
  }

  private titleShape(loc: Location): boolean {
    if (!loc.shapeId) return false;
    const t = this.deck.getShape(loc.shapeId).placeholder?.type;
    return t === 'title' || t === 'ctrTitle';
  }

  tokenise(): void {
    for (const loc of this.locs) {
      if (!this.english(loc)) continue;
      const text = loc.text;
      const urls = [...text.matchAll(URLISH)].map((m) => [m.index, m.index + m[0].length]);
      const heading = this.titleShape(loc) || isHeading(text);
      for (const m of text.matchAll(WORD)) {
        const start = m.index;
        const end = start + m[0].length;
        if (urls.some(([s, e]) => start < e! && end > s!)) continue;
        if (/[\p{N}_]/u.test(text[start - 1] ?? '') || /[\p{N}_]/u.test(text[end] ?? '')) continue;
        this.tokens.push({
          text: m[0],
          lower: m[0].toLowerCase(),
          loc,
          start,
          sentenceStart: sentenceStart(text, start),
          heading,
        });
      }
    }
  }

  add(
    rule: SpellRule,
    text: string,
    slides: number[],
    detail: string,
    suggestions: SpellSuggestion[] = [],
    query: FindQuery | null = null,
    at: ReadonlyArray<{ loc: Location; start: number }> | null = null,
  ): void {
    let fix: SpellFix | null = null;
    if (query && suggestions.length) {
      // only the occurrences this item was built from (not every match in the deck)
      const keep = at && new Set(at.map((t) => `${t.loc.id}@${t.start}`));
      const ids = findInDeck(this.deck, query)
        .matches.filter((m) => !m.protected && (!keep || keep.has(`${m.location}@${m.start}`)))
        .map((m) => m.id);
      if (ids.length) fix = { query, ids };
    }
    const sl = [...new Set(slides)].sort((a, b) => a - b);
    this.items.push({
      id: `${rule}:${sl[0] ?? 0}:${text}`,
      rule,
      slide: sl[0] ?? 0,
      slides: sl,
      text,
      detail,
      occurrences: fix?.ids.length ?? 0,
      suggestions: fix ? suggestions : [],
      fix,
    });
  }

  private wordQuery = (text: string): FindQuery => ({
    text,
    matchCase: true,
    wholeWord: true,
    scopes: SCOPES,
  });

  /** Lower-case words whose spelling or capitals are reported as a consistency item. */
  readonly handled = new Set<string>();

  mixedSpellings(): void {
    const vocab = new Map<string, Token[]>();
    for (const t of this.tokens) vocab.set(t.lower, [...(vocab.get(t.lower) ?? []), t]);
    const preferBritish = (this.options.variant ?? 'en-GB') !== 'en-US';
    const done = new Set<string>();
    for (const [w, list] of vocab)
      for (const v of variantsOf(w)) {
        const other = vocab.get(v.word);
        const key = [w, v.word].sort().join('|');
        if (!other || done.has(key)) continue;
        done.add(key);
        this.handled.add(w).add(v.word);
        // `v.british`: the other word is the British one
        const wins =
          list.length !== other.length ? list.length > other.length : preferBritish !== v.british;
        const [major, minor, majorList, minorList] = wins
          ? [w, v.word, list, other]
          : [v.word, w, other, list];
        const forms = new Map<string, Token[]>();
        for (const t of minorList) forms.set(t.text, [...(forms.get(t.text) ?? []), t]);
        for (const [form, ts] of forms) {
          const to = caseLike(form, major);
          this.add(
            'mixed-spelling',
            form,
            ts.map((t) => t.loc.slide),
            `Spelled “${major}” ${times(majorList.length)} and “${minor}” ${times(minorList.length)} in this deck`,
            [{ label: to, replacement: to }],
            this.wordQuery(form),
            ts,
          );
        }
      }
  }

  capitals(): void {
    const groups = new Map<string, Map<string, Token[]>>();
    for (const t of this.tokens) {
      if (t.sentenceStart || t.heading || t.text.length < 3) continue;
      if (t.text.length > 1 && t.text === t.text.toUpperCase()) continue;
      const g = groups.get(t.lower) ?? new Map<string, Token[]>();
      g.set(t.text, [...(g.get(t.text) ?? []), t]);
      groups.set(t.lower, g);
    }
    const uppers = (s: string) => [...s].filter((c) => c !== c.toLowerCase()).length;
    for (const [lower, forms] of groups) {
      if (forms.size < 2) continue;
      this.handled.add(lower);
      const ranked = [...forms].sort(
        (a, b) => b[1].length - a[1].length || uppers(b[0]) - uppers(a[0]),
      );
      const [major, majorList] = ranked[0]!;
      for (const [form, ts] of ranked.slice(1))
        this.add(
          'capitalisation',
          form,
          ts.map((t) => t.loc.slide),
          `Written “${major}” ${times(majorList.length)} and “${form}” ${times(ts.length)}`,
          [{ label: major, replacement: major }],
          this.wordQuery(form),
          ts,
        );
    }
  }

  spelling(speller: Speller): void {
    const seen = new Map<string, Token[]>();
    for (const t of this.tokens) {
      const w = t.text;
      if (w.length < 3 || !LATIN.test(w) || this.handled.has(t.lower)) continue;
      // acronyms, product names (capitals inside) and names (capital mid-sentence)
      if ([...w.slice(1)].some((c) => c !== c.toLowerCase())) continue;
      const capital = w[0] !== w[0]!.toLowerCase();
      if (capital && !t.sentenceStart) continue;
      seen.set(w, [...(seen.get(w) ?? []), t]);
    }
    const known = new Map<string, boolean>();
    const ok = (w: string): boolean => {
      const plain = w.replace(/’/g, "'");
      let hit = known.get(plain);
      if (hit === undefined) {
        hit = speller.correct(plain) || speller.correct(plain.toLowerCase());
        known.set(plain, hit);
      }
      return hit;
    };
    let count = 0;
    for (const [w, ts] of seen) {
      if (ok(w)) continue;
      if (++count > MAX_SPELLING_ITEMS) {
        this.truncated = true;
        break;
      }
      const raw = w.length <= MAX_SUGGEST_LENGTH ? speller.suggest(w.replace(/’/g, "'")) : [];
      const suggestions = rankSuggestions(w, raw).map((s) => ({ label: s, replacement: s }));
      const notes = ts.every((t) => t.loc.scope === 'notes');
      this.add(
        'spelling',
        w,
        ts.map((t) => t.loc.slide),
        `Not in the dictionary${notes ? ' (in the speaker notes)' : ''}${suggestions.length ? '' : '; no suggestions'}`,
        suggestions,
        this.wordQuery(w),
        ts,
      );
    }
  }

  repeatedWords(): void {
    const groups = new Map<
      string,
      {
        word: string;
        text: string;
        slides: number[];
        at: Array<{ loc: Location; start: number }>;
        fix: boolean;
      }
    >();
    const re = new RegExp(`(?<!${W})([\\p{L}\\p{M}]+)\\s+\\1(?!${W})`, 'giu');
    for (const loc of this.locs) {
      if (!this.english(loc)) continue;
      for (const m of loc.text.matchAll(re)) {
        const [first, second] = m[0].split(/\s+/) as [string, string];
        // "that that", "had had" can be right; "Bora Bora" is a name: report only
        const fix =
          !VALID_DOUBLES.has(m[1]!.toLowerCase()) &&
          !(first === second && first[0] !== first[0]!.toLowerCase());
        const key = `${m[1]!.toLowerCase()}|${fix}`;
        const g = groups.get(key) ?? {
          word: m[1]!.toLowerCase(),
          text: m[0],
          slides: [],
          at: [],
          fix,
        };
        g.slides.push(loc.slide);
        g.at.push({ loc, start: m.index });
        groups.set(key, g);
      }
    }
    for (const g of groups.values())
      this.add(
        'repeated-word',
        g.text,
        g.slides,
        g.fix
          ? `“${g.word}” twice in a row`
          : `“${g.word}” twice in a row; this can be right, so check it`,
        g.fix ? [{ label: g.word, replacement: '$1' }] : [],
        g.fix
          ? {
              text: `(?<!${W})(${escapeRe(g.word)})\\s+\\1(?!${W})`,
              regex: true,
              scopes: SCOPES,
            }
          : null,
        g.at,
      );
  }

  doubleSpaces(): void {
    const query: FindQuery = { text: '(?<=\\S) {2,}(?=\\S)', regex: true, scopes: SCOPES };
    const found = findInDeck(this.deck, query).matches;
    if (found.length === 0) return;
    this.add(
      'double-space',
      plural(found.length, 'double space'),
      found.map((m) => m.slide),
      `${plural(found.length, 'place')} with more than one space between words`,
      [{ label: 'one space', replacement: ' ' }],
      query,
    );
  }

  /** Reports the less common styles of a family of formats (report only). */
  private styles(
    rule: SpellRule,
    found: Array<{ style: string; text: string; slide: number }>,
    describe: (minor: string, n: number, major: string, example: string) => string,
  ): void {
    const by = new Map<string, Array<{ text: string; slide: number }>>();
    for (const f of found) by.set(f.style, [...(by.get(f.style) ?? []), f]);
    if (by.size < 2) return;
    const ranked = [...by].sort((a, b) => b[1].length - a[1].length);
    const [major, majorList] = ranked[0]!;
    for (const [style, list] of ranked.slice(1))
      this.add(
        rule,
        list[0]!.text,
        list.map((x) => x.slide),
        describe(style, list.length, major, majorList[0]!.text),
      );
  }

  formats(): void {
    const numbers: Array<{ style: string; text: string; slide: number }> = [];
    const currency = new Map<string, Array<{ style: string; text: string; slide: number }>>();
    const dates: Array<{ style: string; text: string; slide: number }> = [];
    const MONTH =
      '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
    const DATES: Array<[string, RegExp]> = [
      ['iso', /(?<![\d-])\d{4}-\d{2}-\d{2}(?![\d-])/g],
      ['numeric', /(?<![\d/.-])\d{1,2}([/.-])\d{1,2}\1(?:\d{4}|\d{2})(?![\d/-]|\.\d)/g],
      [
        'dayMonth',
        new RegExp(`(?<!\\d)\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\.?,?\\s+\\d{4}\\b`, 'gi'),
      ],
      ['monthDay', new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b`, 'gi')],
    ];
    for (const loc of this.locs) {
      const text = loc.text;
      for (const m of text.matchAll(/(?<![\d,.])\d{1,3}(?:,\d{2,3})+(?![\d,])/g)) {
        const digits = m[0].replace(/,/g, '');
        if (digits.length < 6) continue;
        const style = /^\d{1,2}(?:,\d{2})+,\d{3}$/.test(m[0])
          ? 'indian'
          : /^\d{1,3}(?:,\d{3})+$/.test(m[0])
            ? 'international'
            : null;
        if (!style) continue;
        const sym = /[₹$€£¥]/.test(text[m.index - 1] ?? '') ? text[m.index - 1]! : '';
        numbers.push({ style, text: sym + m[0], slide: loc.slide });
      }
      for (const m of text.matchAll(/(₹|\bRs\.?|\bINR|US\$|\bUSD|\$)\s?\d[\d,]*(?:\.\d+)?/g)) {
        const sym = m[1]!;
        const family = /₹|Rs|INR/.test(sym) ? 'rupee' : 'dollar';
        const style = sym.startsWith('Rs') ? 'Rs.' : sym;
        const list = currency.get(family) ?? [];
        list.push({ style, text: m[0], slide: loc.slide });
        currency.set(family, list);
      }
      for (const [style, re] of DATES)
        for (const m of text.matchAll(re)) dates.push({ style, text: m[0], slide: loc.slide });
    }
    const NAMES: Record<string, string> = { indian: 'Indian', international: 'international' };
    this.styles(
      'number-format',
      numbers,
      (minor, n, major, example) =>
        `${plural(n, 'number')} grouped the ${NAMES[minor]} way; most use ${NAMES[major]} grouping, like ${example}`,
    );
    for (const [family, list] of currency)
      this.styles(
        'currency-format',
        list,
        (minor, n, major) =>
          `${family === 'rupee' ? 'Rupee' : 'Dollar'} amounts are written with ${major} most often and with “${minor}” ${times(n)}`,
      );
    this.styles(
      'date-format',
      dates,
      (_minor, n, _major, example) =>
        `${plural(n, 'date')} written this way; most dates are written like ${example}`,
    );
  }

  bullets(): void {
    for (const slide of this.deck.slides)
      for (const s of flatShapes(slide.shapes)) {
        if (s.placeholder?.type === 'title' || s.placeholder?.type === 'ctrTitle') continue;
        let stop = 0;
        let none = 0;
        for (const p of s.paragraphs) {
          const text = p.runs
            .map((r) => r.text)
            .join('')
            .trim();
          if (text === '') continue;
          const b = this.deck.resolveParagraph(p.id).bullet.value;
          if (!b || b.type === 'none') continue;
          if (/[.!?;:…]["'”’)]*$/u.test(text)) stop++;
          else none++;
        }
        if (stop && none && stop + none >= 3) this.bulletItem(s, slide.index, stop, none);
      }
  }

  private bulletItem(s: Shape, slide: number, stop: number, none: number): void {
    this.add(
      'bullet-punctuation',
      shapeLabel(s),
      [slide],
      `${plural(stop, 'bullet')} end${stop === 1 ? 's' : ''} with a full stop and ${none} ${none === 1 ? 'does' : 'do'} not`,
    );
  }
}

/**
 * Spelling & consistency: mixed British/American spellings, inconsistent capitals of
 * repeated words, number, currency and date formats, bullet punctuation, double spaces and
 * repeated words - plus spelling when a dictionary is given. Looks at slide text, tables and
 * speaker notes in English (or without a language). Read-only; each item that can be fixed
 * carries Find & replace matches for `applySpellingFix`.
 */
export function checkSpelling(
  input: Uint8Array,
  options: SpellingOptions & WithProvider,
): Promise<SpellingResult>;
export function checkSpelling(
  input: Uint8Array,
  options: SpellingOptions & MaybeProvider,
): SpellingResult | Promise<SpellingResult>;
export function checkSpelling(
  input: Uint8Array,
  options?: SpellingOptions & NoProvider,
): SpellingResult;
export function checkSpelling(
  input: Uint8Array,
  options: SpellingOptions = {},
): SpellingResult | Promise<SpellingResult> {
  if (!options.provider) return spellingCore(input, options);
  return judgeSpelling(
    input,
    spellingCore(input, options),
    options as SpellingOptions & WithProvider,
  );
}

/** Asks the AI whether each possible misspelling is a name or term to keep, or which fix fits. */
async function judgeSpelling(
  input: Uint8Array,
  result: SpellingResult,
  options: SpellingOptions & WithProvider,
): Promise<SpellingResult> {
  const deck = loadDeck(openPackage(input));
  const asked = result.items.filter((i) => i.rule === 'spelling' && i.fix && i.suggestions.length);
  const items: JudgeItem[] = asked.map((i) => ({
    id: i.id,
    kind: 'spelling',
    slide: i.slide,
    facts: { word: i.text, context: contextOf(deck, i.slide, i.text), occurrences: i.occurrences },
    choices: i.suggestions.map((s) => s.label),
  }));
  const { decisions, info } = await judgeItems(options.provider, items, {
    ...(options.sensitive !== undefined ? { sensitive: options.sensitive } : {}),
    ...(options.aiTimeoutMs !== undefined ? { timeoutMs: options.aiTimeoutMs } : {}),
  });
  const ai = aiReportOf(info);
  for (const i of asked) {
    const d = decisions.get(i.id)!;
    const outcome = d.source !== 'ai' ? 'unsure' : d.decision === 'keep' ? 'kept' : 'fixed';
    ai.decisions.push({
      id: i.id,
      kind: 'spelling',
      slide: i.slide,
      text: i.text,
      decision: d.decision,
      reason: d.reason,
      source: d.source,
      outcome,
      ...(d.choice ? { choice: d.choice } : {}),
    });
    if (d.source !== 'ai') continue;
    i.ai = { decision: d.decision, reason: d.reason, ...(d.choice ? { choice: d.choice } : {}) };
    if (d.choice) {
      const at = i.suggestions.findIndex((s) => s.label === d.choice);
      i.suggestions.unshift(...i.suggestions.splice(at, 1));
    }
  }
  return { ...result, ai };
}

/** About 60 characters either side of the word's first use on the slide (or in its notes). */
export function contextOf(deck: Deck, slide: number, word: string): string {
  const s = deck.slides[slide - 1];
  if (!s) return '';
  const texts = flatShapes(s.shapes).flatMap((sh) =>
    [...sh.paragraphs, ...(sh.table?.cells.flatMap((c) => c.paragraphs) ?? [])].map((p) =>
      p.runs.map((r) => r.text).join(''),
    ),
  );
  const all = texts.join(' / ');
  const at = all.indexOf(word);
  if (at < 0) return '';
  return all.slice(Math.max(0, at - 60), at + word.length + 60);
}

function spellingCore(input: Uint8Array, options: SpellingOptions): SpellingResult {
  const deck = loadDeck(openPackage(input));
  const c = new SpellChecker(deck, options);
  c.tokenise();
  c.repeatedWords();
  c.mixedSpellings();
  c.capitals();
  c.doubleSpaces();
  c.formats();
  c.bullets();
  if (options.speller) c.spelling(options.speller);
  const items = c.items.sort(
    (a, b) => a.slide - b.slide || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule),
  );
  return { items, spelling: !!options.speller, truncated: c.truncated, words: c.tokens.length };
}

/** Applies one item's fix (one click) with the Find & replace engine; verified. */
export function applySpellingFix(
  input: Uint8Array,
  fix: SpellFix,
  replacement: string,
): ReplaceResult {
  if (!fix || !Array.isArray(fix.ids) || fix.ids.length === 0)
    throw new ToolError(ToolErrorCode.INVALID_OPTION, 'There is nothing to change for this item');
  const r = replaceMatches(input, fix.query, fix.ids, replacement);
  if (replacement.trim() === '')
    for (const f of r.report.fixed) f.detail = 'Extra spaces between words removed';
  return r;
}

/** Rules whose one-click fix is safe on its own (see `isCautious`). */
const CAUTIOUS_RULES: ReadonlySet<SpellRule> = new Set([
  'double-space',
  'repeated-word',
  'mixed-spelling',
]);

/**
 * Is this item safe to fix without asking: extra spaces, an obvious repeated word, a mixed
 * British/American spelling (the dominant form wins), or a misspelling whose first suggestion is
 * one letter away and clearly the closest (or that the AI confirmed). Names and terms the AI
 * kept, capitals, formats and punctuation are never in it.
 */
/** Edit distance where swapping two neighbouring letters ("recieve") is a half slip: the usual typo. */
const slips = (a: string, b: string): number => {
  if (a.length === b.length) {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (
      i < a.length - 1 &&
      a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2)
    )
      return 0.5;
  }
  return distance(a, b);
};

export function isCautious(item: SpellItem, aiDecision?: SpellItem['ai']): boolean {
  if (!item.fix || item.suggestions.length === 0) return false;
  if (item.ai?.decision === 'keep' || aiDecision?.decision === 'keep') return false;
  if (CAUTIOUS_RULES.has(item.rule)) return true;
  if (item.rule !== 'spelling') return false;
  const best = item.suggestions[0]!.replacement;
  if ((item.ai ?? aiDecision)?.decision === 'apply' && /^[\p{L}\p{M}'-]+$/u.test(best)) return true;
  const word = item.text.toLowerCase();
  if (word.length < 4 || /\p{Lu}/u.test(item.text.slice(1))) return false;
  const d = slips(word, best.toLowerCase());
  if (d > 1) return false;
  const next = item.suggestions[1];
  return !next || slips(word, next.replacement.toLowerCase()) > d;
}

export interface CautiousFixed {
  rule: SpellRule;
  text: string;
  replacement: string;
  /** Places changed. */
  count: number;
}

export interface CautiousResult {
  bytes: Uint8Array;
  /** Fixes applied, in order. */
  applied: CautiousFixed[];
  /** What the check still lists after the cautious fixes (needs your call). */
  remaining: SpellItem[];
  changes: ChangeRecord[];
  /** The output was verified against the input (only the matched words changed). */
  verify: EditReport | null;
  report: FixReport;
}

/**
 * One click: applies only the cautious fixes (`isCautious`) and leaves every other item listed.
 * Fixes run one at a time with a fresh check in between (an earlier change moves the positions
 * of later ones); each is verified by the Find & replace engine. Pass the earlier `previous`
 * result (with AI decisions) to honour what the AI kept or confirmed. Never modifies `input`.
 */
export function applyCautiousFixes(
  input: Uint8Array,
  options: SpellingOptions & { previous?: SpellingResult } = {},
): CautiousResult {
  const { previous, ...opts } = options;
  const decided = new Map((previous?.items ?? []).filter((i) => i.ai).map((i) => [i.id, i.ai!]));
  const applied: CautiousFixed[] = [];
  const attempted = new Set<string>();
  const report = emptyReport();
  const changes: ChangeRecord[] = [];
  let bytes = input;
  let verify: EditReport | null = null;
  for (let round = 0; round < 80; round++) {
    const next = spellingCore(bytes, opts).items.find(
      (i) => !attempted.has(i.id) && isCautious(i, decided.get(i.id)),
    );
    if (!next) break;
    attempted.add(next.id);
    try {
      const r = applySpellingFix(bytes, next.fix!, next.suggestions[0]!.replacement);
      if (!r.verify.ok || r.replaced === 0) continue;
      bytes = r.bytes;
      verify = r.verify;
      changes.push(...r.changes);
      report.fixed.push(...r.report.fixed);
      applied.push({
        rule: next.rule,
        text: next.text,
        replacement: next.suggestions[0]!.replacement,
        count: r.replaced,
      });
    } catch (e) {
      if (!(e instanceof ToolError)) throw e;
    }
  }
  return {
    bytes: bytes === input ? input.slice() : bytes,
    applied,
    remaining: spellingCore(bytes, opts).items,
    changes,
    verify,
    report,
  };
}
