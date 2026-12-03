import { describe, expect, it } from 'vitest';
import {
  compileQuery,
  expandReplacement,
  findInDeck,
  findMatches,
  MAX_MATCHES,
  REPLACE_BUDGET_MS,
  replaceMatches,
  SEARCH_BUDGET_MS,
  ToolError,
  ToolErrorCode,
} from '../src/index.js';
import { buildTextPartDeck } from '../../pptx-core/test/helpers/text-part-decks.js';
import { box, bytesOf, para, reopen, run, table, titlePh } from './helpers.js';

const NOTES = '/ppt/notesSlides/notesSlide1.xml';
const CHART = '/ppt/charts/chart1.xml';

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ToolError);
    return (e as ToolError).code;
  }
  throw new Error('expected a ToolError');
}

describe('findMatches', () => {
  it('finds matches in slides, notes, chart titles and alt text, with context', () => {
    const { matches, truncated } = findMatches(buildTextPartDeck(), { text: 'acme' });
    expect(truncated).toBe(false);
    expect(matches.map((m) => [m.scope, m.slide, m.text, m.protected])).toEqual([
      ['slides', 1, 'Acme', null],
      ['slides', 1, 'Acme', null],
      ['slides', 1, 'acme', 'url'],
      ['chartTitles', 1, 'Acme', null],
      ['chartTitles', 1, 'Acme', null],
      ['altText', 1, 'Acme', null],
      ['notes', 1, 'Acme', null],
      ['notes', 1, 'Acme', null],
    ]);
    const box2 = matches[1]!;
    expect(box2).toMatchObject({
      id: 's1-3/p0@0-4',
      location: 's1-3/p0',
      shapeId: 's1-3',
      start: 0,
      end: 4,
      before: '',
      after: ' grew 12% at acme.com',
    });
    expect(matches[3]!.location).toMatch(new RegExp(`^${CHART}#`));
    expect(matches[3]!.shapeId).toBe('s1-4');
    expect(matches[6]!.location).toMatch(new RegExp(`^${NOTES}#`));
    expect(matches[6]!.shapeId).toBeNull();
  });

  it('honours match case, whole word, scopes and protects numbers', () => {
    const bytes = buildTextPartDeck();
    expect(findMatches(bytes, { text: 'acme', matchCase: true }).matches).toHaveLength(1);
    expect(findMatches(bytes, { text: 'Acm', wholeWord: true }).matches).toEqual([]);
    expect(
      findMatches(bytes, { text: 'acme', scopes: { notes: true } }).matches.map((m) => m.scope),
    ).toEqual(['notes', 'notes']);
    const two = findMatches(bytes, { text: '2' }).matches;
    expect(two.map((m) => [m.scope, m.protected])).toEqual([
      ['slides', 'number'],
      ['chartTitles', 'number'],
      ['chartTitles', 'number'],
    ]);
    expect(findMatches(bytes, { text: '12' }).matches[0]!.protected).toBeNull();
  });

  it('never matches across line breaks or into fields', () => {
    const bytes = buildTextPartDeck();
    expect(findMatches(bytes, { text: 'Acme\\s+next', regex: true }).matches).toEqual([]);
    expect(findMatches(bytes, { text: '1', scopes: { notes: true } }).matches).toEqual([]);
  });

  it('searches table cells', () => {
    const bytes = bytesOf([
      titlePh(para(run('Plan'))) + table(40, [para(run('North plan')), para(run('South'))]),
    ]);
    const m = findMatches(bytes, { text: 'plan' }).matches;
    expect(m.map((x) => [x.scope, x.location.replace(/s1-\d+/, 's1-N')])).toEqual([
      ['slides', 's1-N/p0'],
      ['tables', 's1-N/c0,0/p0'],
    ]);
    expect(findMatches(bytes, { text: 'plan', scopes: { slides: true } }).matches).toHaveLength(1);
  });

  it('validates queries, skips empty matches and stops at the match limit', () => {
    const bytes = buildTextPartDeck();
    expect(code(() => findMatches(bytes, { text: '' }))).toBe(ToolErrorCode.INVALID_QUERY);
    expect(code(() => findMatches(bytes, { text: '(', regex: true }))).toBe(
      ToolErrorCode.INVALID_PATTERN,
    );
    // valid only without the unicode flag: refused, never compiled as an ASCII pattern
    expect(code(() => compileQuery({ text: '\\-', regex: true }))).toBe(
      ToolErrorCode.INVALID_PATTERN,
    );
    expect(compileQuery({ text: 'a-b', regex: true }).flags).toBe('giu');
    expect(compileQuery({ text: 'a', wholeWord: true }).flags).toBe('giu');
    expect(findMatches(bytes, { text: 'q*', regex: true }).matches).toEqual([]);
    const many = bytesOf([box(para(run('a'.repeat(MAX_MATCHES + 10))))]);
    const r = findMatches(many, { text: 'a' });
    expect(r.truncated).toBe(true);
    expect(r.matches).toHaveLength(MAX_MATCHES);
  });

  it('aborts a search over its time budget with a friendly error', () => {
    let t = 0;
    const clock = () => (t += 1000);
    const e = (() => {
      try {
        findMatches(buildTextPartDeck(), { text: '(a+)+$', regex: true }, { clock });
      } catch (err) {
        return err as ToolError;
      }
      return null;
    })();
    expect(e?.code).toBe(ToolErrorCode.SEARCH_TIMEOUT);
    expect(e?.message).toMatch(/took too long/);
  });
});

describe('whole words and protection in every script', () => {
  const one = (t: string): Uint8Array => bytesOf([box(para(run(t)))]);
  const texts = (bytes: Uint8Array, q: Parameters<typeof findMatches>[1]) =>
    findMatches(bytes, q).matches.map((m) => [m.text, m.protected]);

  it('treats combining marks and ZWJ/ZWNJ as word characters', () => {
    expect(texts(one('किताब क'), { text: 'क', wholeWord: true })).toEqual([['क', null]]);
    expect(texts(one('كتبَ'), { text: 'كتب', wholeWord: true })).toEqual([]);
    expect(texts(one('كتب كتبَ'), { text: 'كتب', wholeWord: true })).toEqual([['كتب', null]]);
    expect(texts(one('क\u200Dष क'), { text: 'क', wholeWord: true })).toEqual([['क', null]]);
    expect(texts(one('cat catalog Cat'), { text: 'cat', wholeWord: true })).toEqual([
      ['cat', null],
      ['Cat', null],
    ]);
    expect(texts(one('東京 東京都'), { text: '東京', wholeWord: true })).toEqual([['東京', null]]);
  });

  it('protects digits of every script and web addresses in any case', () => {
    expect(texts(one('१२३ and ٤٥٦'), { text: '२' })).toEqual([['२', 'number']]);
    expect(texts(one('١٢٣'), { text: '٢' })).toEqual([['٢', 'number']]);
    expect(texts(one('Visit ACME.COM or WWW.ACME.IN'), { text: 'acme' })).toEqual([
      ['ACME', 'url'],
      ['ACME', 'url'],
    ]);
  });
});

describe('expandReplacement', () => {
  it('expands JavaScript replacement patterns', () => {
    const m = /(?<w>b)(c)/.exec('abcd')!;
    expect(expandReplacement("[$&|$1|$2|$<w>|$`|$'|$$|$3|$10|$<x>]", m)).toBe(
      '[bc|b|c|b|a|d|$|$3|b0|]',
    );
  });
});

describe('replaceMatches', () => {
  it('replaces selected matches everywhere, keeping formatting, and verifies', () => {
    const input = buildTextPartDeck();
    const copy = input.slice();
    const { matches } = findMatches(input, { text: 'acme' });
    const result = replaceMatches(
      input,
      { text: 'acme' },
      matches.map((m) => m.id),
      'Zenith',
    );
    expect(input).toEqual(copy);
    expect(result.verify.ok).toBe(true);
    expect(result.replaced).toBe(7);
    const deck = reopen(result.bytes);
    expect(deck.getShape('s1-3').paragraphs[0]!.runs[0]!.text).toBe('Zenith grew 12% at acme.com');
    expect(deck.getShape('s1-5').altText).toBe('Zenith logo');
    expect(deck.chartTitleParagraphs(CHART).map((p) => p.text)).toEqual([
      'Sales 2026 Zenith',
      'Revenue (Zenith)',
    ]);
    expect(deck.notesParagraphs(1).map((p) => p.text)).toEqual([
      'Thank Zenith team',
      'Zenith\nnext',
      '1',
    ]);
    // the notes "Acme" run was italic: the replacement keeps it
    const notes = new TextDecoder().decode(deck.pkg.getBytes(NOTES));
    expect(notes).toContain('<a:rPr lang="en-US" i="1"/><a:t>Zenith</a:t>');
    expect(result.report.kept.map((k) => k.reason)).toEqual(['protectedUrl']);
    expect(result.report.fixed[0]).toMatchObject({
      slide: 1,
      reason: 'slides',
      detail: '"Acme" → "Zenith"',
    });
  });

  it('replaces only the selection, several per paragraph, with regex groups', () => {
    const input = bytesOf([box(para(run('cat sat on cat mat')))]);
    const q = { text: '(c|m)at', regex: true };
    const { matches } = findMatches(input, q);
    expect(matches.map((m) => m.id.replace(/^s1-\d+/, ''))).toEqual([
      '/p0@0-3',
      '/p0@11-14',
      '/p0@15-18',
    ]);
    const result = replaceMatches(input, q, [matches[0]!.id, matches[2]!.id, 'gone@1-2'], '$1og');
    expect(result.verify.ok).toBe(true);
    expect(reopen(result.bytes).getShape(matches[0]!.shapeId!).paragraphs[0]!.runs[0]!.text).toBe(
      'cog sat on cat mog',
    );
    expect(result.report.notes).toEqual(['1 selected match(es) were not found any more']);
  });

  it('is idempotent and skips no-op replacements', () => {
    const input = buildTextPartDeck();
    const q = { text: 'Acme', matchCase: true };
    const ids = findMatches(input, q).matches.map((m) => m.id);
    const first = replaceMatches(input, q, ids, 'Zen');
    const again = replaceMatches(first.bytes, q, ids, 'Zen');
    expect(again.changes).toEqual([]);
    expect(again.replaced).toBe(0);
    const same = replaceMatches(input, q, ids, 'Acme');
    expect(same.changes).toEqual([]);
  });

  it('replaces from the selected locations only, with a larger budget than Find', () => {
    expect(REPLACE_BUDGET_MS).toBeGreaterThanOrEqual(3 * SEARCH_BUDGET_MS);
    const input = bytesOf([
      Array.from({ length: 40 }, (_, i) => box(para(run(`row ${i} acme`)), 100000 * i)).join(''),
    ]);
    const tick = () => {
      let t = 0;
      return () => (t += 100);
    };
    // a whole-deck search over these 40 paragraphs runs out of Find's budget …
    expect(code(() => findMatches(input, { text: 'acme' }, { clock: tick() }))).toBe(
      ToolErrorCode.SEARCH_TIMEOUT,
    );
    const ids = findMatches(input, { text: 'acme' }).matches.map((m) => m.id);
    // … the replace re-checks only the two chosen paragraphs
    const r = replaceMatches(input, { text: 'acme' }, [ids[3]!, ids[30]!], 'Zen', {
      clock: tick(),
      budgetMs: SEARCH_BUDGET_MS,
    });
    expect(r.replaced).toBe(2);
    const texts = reopen(r.bytes)
      .slides[0]!.shapes.map((s) => s.paragraphs[0]!.runs[0]!.text)
      .filter((t) => t.includes('Zen'));
    expect(texts).toEqual(['row 3 Zen', 'row 30 Zen']);
    // a match whose text changed since Find is not replaced
    const moved = replaceMatches(
      input,
      { text: 'acme' },
      [ids[3]!.replace(/@\d+-\d+$/, '@0-4')],
      'Zen',
    );
    expect(moved.replaced).toBe(0);
    expect(moved.report.notes).toEqual(['1 selected match(es) were not found any more']);
  });

  it('rejects multi-line replacements', () => {
    const input = buildTextPartDeck();
    expect(code(() => replaceMatches(input, { text: 'Acme' }, [], 'a\nb'))).toBe(
      ToolErrorCode.INVALID_QUERY,
    );
    const q = { text: 'Acme', regex: true, scopes: { notes: true } };
    const ids = findMatches(input, q).matches.map((m) => m.id);
    expect(code(() => replaceMatches(input, q, ids, "$'"))).toBe(ToolErrorCode.INVALID_QUERY);
  });
});

describe('findInDeck', () => {
  it('gives the same matches as findMatches on a loaded deck', () => {
    const input = buildTextPartDeck();
    const q = { text: 'a' };
    expect(findInDeck(reopen(input), q)).toEqual(findMatches(input, q));
  });
});
