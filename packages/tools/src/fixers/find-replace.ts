import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Deck, Operation, PartRun, Run } from '@slidecraft/pptx-core';
import { ToolError, ToolErrorCode } from '../errors.js';
import { clip, emptyReport, finish, flatShapes, partSet } from './common.js';
import type { FixResult } from './common.js';

/** Where Find & replace looks. */
export type FindScope = 'slides' | 'tables' | 'notes' | 'chartTitles' | 'altText';
export const FIND_SCOPES: readonly FindScope[] = [
  'slides',
  'tables',
  'notes',
  'chartTitles',
  'altText',
];

export interface FindQuery {
  text: string;
  matchCase?: boolean;
  wholeWord?: boolean;
  /** `text` is a JavaScript regular expression. */
  regex?: boolean;
  /** Scopes to search; every scope when omitted, a scope left out of a given object is off. */
  scopes?: Partial<Record<FindScope, boolean>>;
}

export interface FindOptions {
  /** Milliseconds clock (tests); default `Date.now`. */
  clock?: () => number;
  /** Time budget for the whole search, ms; default 2000. */
  budgetMs?: number;
}

export interface FindMatch {
  /** Stable for the same deck and query: `<location>@<start>-<end>`. */
  id: string;
  scope: FindScope;
  slide: number;
  /** Paragraph id, notes/chart paragraph id (`part#path`) or shape id (alt text). */
  location: string;
  /** Shape the text belongs to (the chart frame for chart titles); null for notes. */
  shapeId: string | null;
  start: number;
  end: number;
  text: string;
  /** Up to 30 characters of context on each side. */
  before: string;
  after: string;
  /**
   * The match lies inside a number or a web address/e-mail without covering all of it; such
   * matches are never replaced.
   */
  protected: null | 'number' | 'url';
}

export interface FindResult {
  matches: FindMatch[];
  /** More than `MAX_MATCHES` matches: the list stops there. */
  truncated: boolean;
}

export const MAX_MATCHES = 5000;
export const SEARCH_BUDGET_MS = 2000;
/** Replace re-checks only the selected paragraphs, under a larger budget (it also writes). */
export const REPLACE_BUDGET_MS = 6000;
const MAX_QUERY = 1000;
const MAX_REPLACEMENT = 10000;
const CONTEXT = 30;

export interface Location {
  scope: FindScope;
  slide: number;
  id: string;
  shapeId: string | null;
  text: string;
  /** Runs (for paragraphs): matches may not touch breaks or fields. */
  runs: ReadonlyArray<Pick<Run | PartRun, 'kind' | 'text'>> | null;
  /** For notes/chart paragraphs. */
  part?: { part: string; path: number[] };
}

export function locations(deck: Deck, scopes: ReadonlySet<FindScope>): Location[] {
  const out: Location[] = [];
  const charts = new Set<string>();
  for (const slide of deck.slides) {
    for (const s of flatShapes(slide.shapes)) {
      const para = (scope: FindScope) => (p: { id: string; runs: readonly Run[] }) =>
        out.push({
          scope,
          slide: slide.index,
          id: p.id,
          shapeId: s.id,
          text: p.runs.map((r) => r.text).join(''),
          runs: p.runs,
        });
      if (scopes.has('slides')) s.paragraphs.forEach(para('slides'));
      if (scopes.has('tables'))
        for (const c of s.table?.cells ?? []) c.paragraphs.forEach(para('tables'));
      if (scopes.has('chartTitles') && s.chartPart && !charts.has(s.chartPart)) {
        charts.add(s.chartPart);
        for (const p of deck.chartTitleParagraphs(s.chartPart))
          out.push({
            scope: 'chartTitles',
            slide: slide.index,
            id: p.id,
            shapeId: s.id,
            text: p.text,
            runs: p.runs,
            part: { part: p.part, path: [...p.path] },
          });
      }
      if (scopes.has('altText') && s.altText)
        out.push({
          scope: 'altText',
          slide: slide.index,
          id: s.id,
          shapeId: s.id,
          text: s.altText,
          runs: null,
        });
    }
    if (scopes.has('notes'))
      for (const p of deck.notesParagraphs(slide.index))
        out.push({
          scope: 'notes',
          slide: slide.index,
          id: p.id,
          shapeId: null,
          text: p.text,
          runs: p.runs,
          part: { part: p.part, path: [...p.path] },
        });
  }
  return out;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The search as a global Unicode RegExp; a pattern that does not compile is INVALID_PATTERN. */
export function compileQuery(q: FindQuery): RegExp {
  if (typeof q.text !== 'string' || q.text === '' || q.text.length > MAX_QUERY)
    throw new ToolError(
      ToolErrorCode.INVALID_QUERY,
      `Search text must be 1 to ${MAX_QUERY} characters`,
    );
  const source = q.regex ? q.text : escapeRe(q.text);
  const flags = q.matchCase ? 'gu' : 'giu';
  // letters, combining marks (Indic vowel signs, Arabic harakat), digits, _ and ZWNJ/ZWJ
  const W = '[\\p{L}\\p{M}\\p{N}_\\u200C\\u200D]';
  try {
    return new RegExp(q.wholeWord ? `(?<!${W})(?:${source})(?!${W})` : source, flags);
  } catch (e) {
    throw new ToolError(
      ToolErrorCode.INVALID_PATTERN,
      `The pattern is not a valid regular expression: ${(e as Error).message}`,
      { pattern: q.text },
    );
  }
}

/** Decimal digits of every script (Devanagari, Arabic-Indic …). */
const NUMBER = /\p{Nd}+(?:[.,]\p{Nd}+)*/gu;
const URL =
  /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?/gi;

/** Numbers and web addresses in a text, as [start, end, kind]. */
function tokens(text: string): Array<[number, number, 'number' | 'url']> {
  const out: Array<[number, number, 'number' | 'url']> = [];
  for (const [re, kind] of [
    [URL, 'url'],
    [NUMBER, 'number'],
  ] as const)
    for (const m of text.matchAll(re)) out.push([m.index, m.index + m[0].length, kind]);
  return out;
}

function protectedKind(
  toks: ReadonlyArray<[number, number, 'number' | 'url']>,
  start: number,
  end: number,
): FindMatch['protected'] {
  for (const [s, e, kind] of toks) if (start < e && end > s && (start > s || end < e)) return kind;
  return null;
}

/** True when [start, end) only covers text runs. */
function textOnly(runs: Location['runs'], start: number, end: number): boolean {
  if (!runs) return true;
  let pos = 0;
  for (const r of runs) {
    const s = pos;
    pos += r.text.length;
    if (r.kind !== 'text' && start < pos && end > s) return false;
  }
  return true;
}

interface Found extends FindMatch {
  groups: RegExpExecArray;
  loc: Location;
}

/** Location id of a match id (`<location>@<start>-<end>`). */
const locationOf = (id: string): string => id.slice(0, id.lastIndexOf('@'));

function search(
  deck: Deck,
  query: FindQuery,
  options: FindOptions,
  only?: ReadonlySet<string>,
  defaultBudget = SEARCH_BUDGET_MS,
): { found: Found[]; truncated: boolean } {
  const re = compileQuery(query);
  const scopes = new Set(
    FIND_SCOPES.filter((s) => (query.scopes ? query.scopes[s] === true : true)),
  );
  const clock = options.clock ?? Date.now;
  const budget = options.budgetMs ?? defaultBudget;
  const t0 = clock();
  const check = (): void => {
    if (clock() - t0 > budget)
      throw new ToolError(
        ToolErrorCode.SEARCH_TIMEOUT,
        'The search took too long. Try a simpler pattern.',
        { budgetMs: budget },
      );
  };
  const found: Found[] = [];
  for (const loc of locations(deck, scopes)) {
    if (only && !only.has(loc.id)) continue;
    check();
    const toks = tokens(loc.text);
    re.lastIndex = 0;
    for (;;) {
      const m = re.exec(loc.text);
      check();
      if (!m) break;
      if (m[0] === '') {
        re.lastIndex++;
        continue;
      }
      const start = m.index;
      const end = start + m[0].length;
      if (!textOnly(loc.runs, start, end)) continue;
      if (found.length >= MAX_MATCHES) return { found, truncated: true };
      found.push({
        id: `${loc.id}@${start}-${end}`,
        scope: loc.scope,
        slide: loc.slide,
        location: loc.id,
        shapeId: loc.shapeId,
        start,
        end,
        text: m[0],
        before: loc.text.slice(Math.max(0, start - CONTEXT), start),
        after: loc.text.slice(end, end + CONTEXT),
        protected: protectedKind(toks, start, end),
        groups: m,
        loc,
      });
    }
  }
  return { found, truncated: false };
}

function publicMatch(f: Found): FindMatch {
  const m: Partial<Found> = { ...f };
  delete m.groups;
  delete m.loc;
  return m as FindMatch;
}
/**
 * Finds every match of the query in slide text, tables, notes, chart titles and alt text
 * (as chosen), with context. Matches never cross line breaks or fields. Regex searches run
 * under a 2-second budget (checked between matches) and stop at 5,000 matches.
 */
export function findMatches(
  input: Uint8Array,
  query: FindQuery,
  options: FindOptions = {},
): FindResult {
  return findInDeck(loadDeck(openPackage(input)), query, options);
}

/** `findMatches` on a deck that is already loaded (so a caller can time the search alone). */
export function findInDeck(deck: Deck, query: FindQuery, options: FindOptions = {}): FindResult {
  const { found, truncated } = search(deck, query, options);
  return { matches: found.map(publicMatch), truncated };
}

/** `$&`, `$1`…`$99`, `$<name>`, `` $` ``, `$'` and `$$` in a regex replacement. */
export function expandReplacement(template: string, m: RegExpExecArray): string {
  const input = m.input;
  return template.replace(/\$(\$|&|`|'|<([^>]*)>|\d{1,2})/g, (all, tok: string, name?: string) => {
    if (tok === '$') return '$';
    if (tok === '&') return m[0];
    if (tok === '`') return input.slice(0, m.index);
    if (tok === "'") return input.slice(m.index + m[0].length);
    if (name !== undefined) return m.groups?.[name] ?? '';
    const n = Number(tok);
    if (n >= 1 && n < m.length) return m[n] ?? '';
    if (tok.length === 2 && Number(tok[0]) >= 1 && Number(tok[0]) < m.length)
      return (m[Number(tok[0])] ?? '') + tok[1];
    return all;
  });
}

/** Control characters other than tab (a replacement must stay on one line). */
const hasControl = (s: string): boolean =>
  [...s].some((ch) => ch.charCodeAt(0) < 32 && ch !== '\t');

export interface ReplaceResult extends FixResult {
  replaced: number;
}

/**
 * Replaces the selected matches (ids from `findMatches` with the same query, re-found at the
 * same positions in their paragraphs only, under `REPLACE_BUDGET_MS`): each keeps the
 * formatting of its first run; protected matches (inside numbers or web addresses) are kept.
 * Regex replacements expand `$1`, `$&`, `$<name>`… Never mutates `input`; verified (only the
 * matched paragraphs' text and the alt texts change).
 */
export function replaceMatches(
  input: Uint8Array,
  query: FindQuery,
  selected: Iterable<string>,
  replacement: string,
  options: FindOptions = {},
): ReplaceResult {
  if (
    typeof replacement !== 'string' ||
    replacement.length > MAX_REPLACEMENT ||
    hasControl(replacement)
  )
    throw new ToolError(
      ToolErrorCode.INVALID_QUERY,
      `The replacement must be one line of at most ${MAX_REPLACEMENT} characters`,
    );
  const pkg = openPackage(input);
  const deck = loadDeck(pkg);
  const ids = new Set(selected);
  // re-run the pattern only where the selected matches were: a match counts only when it is
  // found again at the same position (same id), so text changed since Find is never replaced
  const { found } = search(
    deck,
    query,
    options,
    new Set([...ids].map(locationOf)),
    REPLACE_BUDGET_MS,
  );
  const report = emptyReport();
  const chosen: Array<Found & { with: string }> = [];
  for (const f of found) {
    if (!ids.has(f.id)) continue;
    ids.delete(f.id);
    const base = { id: f.id, slide: f.slide, text: clip(`${f.before}${f.text}${f.after}`) };
    if (f.protected) {
      report.kept.push({
        ...base,
        reason: f.protected === 'number' ? 'protectedNumber' : 'protectedUrl',
        detail: `"${f.text}" is part of a ${f.protected === 'number' ? 'number' : 'web address'}, which is never changed`,
      });
      continue;
    }
    const text = query.regex ? expandReplacement(replacement, f.groups) : replacement;
    if (hasControl(text))
      throw new ToolError(ToolErrorCode.INVALID_QUERY, 'The replacement would add a line break');
    if (text === f.text) continue;
    chosen.push({ ...f, with: text });
    report.fixed.push({ ...base, reason: f.scope, detail: `"${clip(f.text)}" → "${clip(text)}"` });
  }
  if (ids.size) report.notes.push(`${ids.size} selected match(es) were not found any more`);

  // per location, last match first so earlier offsets stay valid
  const byLoc = new Map<string, Array<Found & { with: string }>>();
  for (const c of chosen) byLoc.set(c.location, [...(byLoc.get(c.location) ?? []), c]);
  const ops: Operation[] = [];
  const expectedText = new Map<string, string>();
  const expectedPartText = new Map<string, string>();
  const expectedAltText = new Map<string, string | null>();
  for (const [id, list] of byLoc) {
    list.sort((a, b) => b.start - a.start);
    const loc = list[0]!.loc;
    let text = loc.text;
    for (const c of list) {
      text = text.slice(0, c.start) + c.with + text.slice(c.end);
      if (loc.scope === 'altText') continue;
      ops.push(
        loc.part
          ? { op: 'replaceInPartParagraph', ...loc.part, start: c.start, end: c.end, text: c.with }
          : { op: 'replaceInParagraph', paragraphId: id, start: c.start, end: c.end, text: c.with },
      );
    }
    if (loc.scope === 'altText') {
      ops.push({ op: 'setAltText', id, text });
      expectedAltText.set(id, text);
    } else (loc.part ? expectedPartText : expectedText).set(id, text);
  }
  const edit = beginEdit(deck);
  if (ops.length) edit.apply(ops);
  const done = finish(input, edit, {
    allowedParts: partSet(deck.slides.map((s) => s.partName)),
    expectedText,
    expectedPartText,
    expectedAltText,
  });
  return { ...done, report, replaced: chosen.length };
}
