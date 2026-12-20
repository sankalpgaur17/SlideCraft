import { loadDeck, openPackage, verifyEdit } from '@slidecraft/pptx-core';
import type { ChangeRecord, EditExpectations, EditReport } from '@slidecraft/pptx-core';
import { checkSpelling, distance } from '../checks/spelling.js';
import type { EnglishVariant, SpellItem, Speller } from '../checks/spelling.js';
import { findInDeck, replaceMatches } from './find-replace.js';
import type { FindMatch } from './find-replace.js';
import { judgeItems } from '../ai/judge.js';
import type { JudgeDecision, JudgeItem } from '../ai/judge.js';
import { aiReportOf } from '../ai/judged.js';
import type { AiOptions } from '../ai/judged.js';
import { clip, emptyReport } from './common.js';
import type { FixReport } from './common.js';
import { unionExpectations } from './settle.js';

export interface TypoOptions extends AiOptions {
  /** The deck language's dictionary; without one nothing changes. */
  speller?: Speller | null;
  variant?: EnglishVariant;
  /** Shapes whose text must stay as it is. */
  exclude?: ReadonlySet<string>;
}

export interface TypoResult {
  bytes: Uint8Array;
  changes: ChangeRecord[];
  report: FixReport;
  verify: EditReport;
  expectations: EditExpectations;
}

/** Longest word the typo search looks into (letters). */
const MAX_TYPO_LENGTH = 24;
/** Shortest word that may be changed. */
const MIN_TYPO_LENGTH = 4;
/** Two-letter words a split may produce (other short dictionary entries are abbreviations). */
const SHORT_WORDS = new Set(
  'an as at be by do go he if in is it me my no of on or so to up us we am'.split(' '),
);

const lower = (w: string) => w.toLowerCase();

/**
 * Close fixes of an unknown word: dictionary suggestions one letter away (two for words of eight
 * letters or more), or one letter moved and the word split in two (a letter typed in the wrong
 * place and a missing space: "andecentralizedd" → "and decentralized"). Letters are never dropped.
 * Suggestions written with capitals the word does not have (names) are left out.
 */
export function closeFixes(word: string, speller: Speller): string[] {
  const out = new Set<string>();
  if (word.length > MAX_TYPO_LENGTH) return [];
  const w = lower(word);
  const capital = word[0] !== w[0];
  const ok = (x: string) => speller.correct(x);
  const part = (x: string) => (x.length === 2 ? SHORT_WORDS.has(x) : x.length >= 3 && ok(x));
  const limit = w.length >= 8 ? 2 : 1;
  for (const s of speller.suggest(word)) {
    if (/\s/.test(s) || lower(s) === w) continue;
    if (s.slice(capital ? 1 : 0) !== lower(s).slice(capital ? 1 : 0)) continue;
    if (distance(w, lower(s)) <= limit) out.add(lower(s));
  }
  const splits = (x: string) => {
    for (let i = 2; i <= x.length - 2; i++) {
      const [a, b] = [x.slice(0, i), x.slice(i)];
      if (part(a) && part(b)) out.add(`${a} ${b}`);
    }
  };
  // a plain split is not enough ("rollout" is a word the dictionary lacks, not a typo of
  // "roll out"); a letter in the wrong place plus a missing space is
  if (!out.size)
    for (let j = 0; j < w.length; j++) {
      const rest = w.slice(0, j) + w.slice(j + 1);
      for (let k = 0; k <= rest.length; k++) {
        const moved = rest.slice(0, k) + w[j] + rest.slice(k);
        if (moved !== w) splits(moved);
      }
    }
  const cased = (s: string) => (capital ? s[0]!.toUpperCase() + s.slice(1) : s);
  return [...out].map(cased);
}

/**
 * The Spelling step of Make it professional: only clear typos change. A word not in the
 * dictionary is fixed when it has exactly one close fix (`closeFixes`) and is not a name,
 * acronym, web address or all capitals (`checkSpelling` already leaves those out). Every other
 * unknown word is listed for review. With a provider the AI confirms each planned fix or says
 * the word is a name or term (kept); it never picks a fix the rules left open. Without one, or
 * when it fails, the rules decide. Applied with Find & replace on the reported occurrences only
 * (formatting kept, whole paragraphs, so a word split over runs is found); verified.
 */
export async function fixTypos(input: Uint8Array, options: TypoOptions = {}): Promise<TypoResult> {
  const report = emptyReport();
  const none = (note?: string): TypoResult => {
    if (note) report.notes.push(note);
    const expectations: EditExpectations = { allowedParts: () => false };
    return {
      bytes: input,
      changes: [],
      report,
      verify: verifyEdit(input, input, expectations),
      expectations,
    };
  };
  if (!options.speller)
    return none('No dictionary for the deck language was available, so spelling was not checked');
  const check = checkSpelling(input, {
    speller: options.speller,
    ...(options.variant ? { variant: options.variant } : {}),
  });
  const items = check.items.filter((i) => i.rule === 'spelling');
  const plans = items.map((i) => ({
    item: i,
    fixes: i.text.length >= MIN_TYPO_LENGTH ? closeFixes(i.text, options.speller!) : [],
  }));

  let judged = new Map<string, JudgeDecision>();
  if (options.provider) {
    const deck = loadDeck(openPackage(input));
    const asked: JudgeItem[] = plans
      .filter((p) => p.fixes.length === 1)
      .map((p) => ({
        id: p.item.id,
        kind: 'spelling',
        slide: p.item.slide,
        facts: {
          word: p.item.text,
          context: contextAround(deck, p.item),
          occurrences: p.item.occurrences,
        },
        choices: p.fixes,
      }));
    if (asked.length) {
      const { decisions, info } = await judgeItems(options.provider, asked, {
        ...(options.sensitive !== undefined ? { sensitive: options.sensitive } : {}),
        ...(options.aiTimeoutMs !== undefined ? { timeoutMs: options.aiTimeoutMs } : {}),
      });
      judged = new Map([...decisions].filter(([, d]) => d.source === 'ai'));
      report.ai = aiReportOf(info);
    }
  }

  const chosen: Array<{ item: SpellItem; to: string; ai?: string }> = [];
  for (const { item, fixes } of plans) {
    const base = { id: item.id, slide: item.slide, text: item.text };
    const d = judged.get(item.id);
    if (d?.decision === 'keep') {
      report.kept.push({ ...base, reason: 'aiKept', detail: `Kept: ${d.reason}` });
      continue;
    }
    const pick = fixes.length === 1 ? fixes[0] : undefined;
    if (!pick) {
      report.unsure.push({
        ...base,
        reason: 'spelling',
        detail: fixes.length
          ? `Not in the dictionary; it could be ${fixes
              .slice(0, 3)
              .map((f) => `"${f}"`)
              .join(' or ')}`
          : 'Not in the dictionary; it may be a name or a term, so it is left as written',
      });
      continue;
    }
    chosen.push({ item, to: pick, ...(d ? { ai: d.reason } : {}) });
  }

  let bytes = input;
  const changes: ChangeRecord[] = [];
  const allowances: EditExpectations[] = [];
  const original = loadDeck(openPackage(input));
  for (const { item, to, ai } of chosen) {
    // a word without dictionary suggestions is reported without a fix: every use of it
    const query = item.fix?.query ?? {
      text: item.text,
      matchCase: true,
      wholeWord: true,
      scopes: { slides: true, tables: true, notes: true },
    };
    const found = findInDeck(original, query).matches;
    const fix = item.fix ?? { query, ids: found.map((m) => m.id) };
    const want = occurrences(found, fix.ids, options.exclude);
    if (!want.size) continue;
    const now = findInDeck(loadDeck(openPackage(bytes)), fix.query).matches;
    const ids = pickSame(now, want);
    if (!ids.length) continue;
    const r = replaceMatches(bytes, fix.query, ids, to);
    if (!r.replaced || !r.verify.ok) continue;
    bytes = r.bytes;
    changes.push(...r.changes);
    allowances.push(r.expectations);
    report.fixed.push({
      id: item.id,
      slide: item.slide,
      text: item.text,
      reason: 'typo',
      detail: `"${item.text}" → "${to}"${ai ? ` (AI: ${clip(ai, 80)})` : ''}${r.replaced > 1 ? ` (${r.replaced} places)` : ''}`,
    });
  }
  if (!changes.length) return none();
  const expectations = unionExpectations(allowances);
  return { bytes, changes, report, verify: verifyEdit(input, bytes, expectations), expectations };
}

/** Location → which occurrences (0-based, in reading order) of the word were reported. */
function occurrences(
  all: readonly FindMatch[],
  ids: readonly string[],
  exclude: ReadonlySet<string> | undefined,
): Map<string, Set<number>> {
  const keep = new Set(ids);
  const out = new Map<string, Set<number>>();
  const seen = new Map<string, number>();
  for (const m of all) {
    const n = seen.get(m.location) ?? 0;
    seen.set(m.location, n + 1);
    if (!keep.has(m.id) || (m.shapeId && exclude?.has(m.shapeId))) continue;
    out.set(m.location, (out.get(m.location) ?? new Set()).add(n));
  }
  return out;
}

/** The same occurrences found again in a changed deck (other words may have moved them). */
function pickSame(
  now: readonly FindMatch[],
  want: ReadonlyMap<string, ReadonlySet<number>>,
): string[] {
  const seen = new Map<string, number>();
  const out: string[] = [];
  for (const m of now) {
    const n = seen.get(m.location) ?? 0;
    seen.set(m.location, n + 1);
    if (want.get(m.location)?.has(n) && !m.protected) out.push(m.id);
  }
  return out;
}

/** About 60 characters either side of the word in its paragraph. */
function contextAround(deck: ReturnType<typeof loadDeck>, item: SpellItem): string {
  const s = deck.slides[item.slide - 1];
  if (!s) return '';
  for (const sh of s.shapes)
    for (const p of sh.paragraphs) {
      const t = p.runs.map((r) => r.text).join('');
      const at = t.indexOf(item.text);
      if (at >= 0) return t.slice(Math.max(0, at - 60), at + item.text.length + 60);
    }
  return '';
}
