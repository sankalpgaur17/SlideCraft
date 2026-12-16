import { describe, expect, it } from 'vitest';
import {
  FakeProvider,
  judgeScan,
  MAX_SCAN_SPELLING,
  SCAN_JUDGE_SYSTEM,
  SCAN_JUDGED_RULES,
  SCAN_RULES,
  scanDeck,
  scanDictionaryFor,
  scanReportMarkdown,
  scanResultOf,
} from '../src/index.js';
import type { AiRequest, ScanIssue, ScanResult, ScanRule, Speller } from '../src/index.js';
import { promptCatalogue } from '../src/ai-tools/prompt-catalogue.js';
import { buildDeck, sp, txBody } from '../../pptx-core/test/helpers/deck-builder.js';
import { slideXml } from '../../pptx-core/test/helpers/shape-deck.js';
import { buildRichDeck } from '../../pptx-core/test/helpers/structure-decks.js';
import { enUS } from './helpers/speller.js';
import { para, run } from './helpers.js';

let id = 200;
const title = (t: string): string =>
  sp({ id: id++, name: 'Title', ph: { type: 'title' }, inner: txBody(para(run(t))) });
const box = (lines: string[], lang = 'en-US', x = 1, y = 2, sz = ''): string =>
  sp({
    id: id++,
    name: `Text ${id}`,
    xfrm: { x: x * 914400, y: y * 914400, cx: 6 * 914400, cy: 0.8 * 914400 },
    inner: txBody(
      lines.map((l) => para(run(l, sz).replace('lang="en-US"', `lang="${lang}"`))).join(''),
    ),
  });

const UNKNOWN = new Set(['zomato', 'recieve', 'kubectl']);
const speller: Speller = {
  correct: (w) => !UNKNOWN.has(w.toLowerCase()),
  suggest: (w) => (w.toLowerCase() === 'recieve' ? ['receive', 'relieve'] : []),
};

/** Slide 1: a brand and a misspelling; slide 2: a misspelling again and small source text. */
function deck(): Uint8Array {
  return buildDeck({
    slides: [
      { xml: slideXml(title('Growth') + box(['Zomato orders grew.', 'We recieve feedback.'])) },
      {
        xml: slideXml(
          title('Plan') +
            box(['We recieve more.']) +
            box(['Source: annual report'], 'en-US', 1, 6.8, ' sz="900"'),
        ),
      },
    ],
  });
}

type Answer = { decision: 'apply' | 'keep'; reason?: string; choice?: string } | null;
interface Sent {
  id: string;
  kind: string;
  slide: number;
  facts: Record<string, unknown>;
  choices?: string[];
}

function scanProvider(decide: (it: Sent) => Answer): FakeProvider {
  return new FakeProvider((req) => {
    const items = (req.input as { items: Sent[] }).items;
    return {
      output: {
        items: items.flatMap((it) => {
          const a = decide(it);
          return a
            ? [
                {
                  id: it.id,
                  decision: a.decision,
                  reason: a.reason ?? `${a.decision} it`,
                  ...(a.choice ? { choice: a.choice } : {}),
                },
              ]
            : [];
        }),
      },
      usage: { inputTokens: 300, outputTokens: 40 },
      model: 'free-model',
      provider: 'openrouter-free',
    };
  });
}
const sentItems = (p: FakeProvider): Sent[] =>
  p.requests.flatMap((r) => (r.input as { items: Sent[] }).items);

describe('Quality scan spelling rule', () => {
  it('lists each unknown word once with its slides and suggestions (low, consistency)', () => {
    const r = scanDeck(deck(), { speller });
    const spelling = r.issues.filter((i) => i.rule === 'spelling');
    expect(spelling.map((i) => i.text)).toEqual(['Zomato', 'recieve']);
    const rec = spelling.find((i) => i.text === 'recieve')!;
    expect(rec).toMatchObject({
      category: 'consistency',
      severity: 'low',
      slide: 1,
      slides: [1, 2],
      suggestions: ['receive', 'relieve'],
      fixTool: 'spelling-and-consistency',
      message:
        '"recieve" is not in the dictionary (slides 1, 2); did you mean "receive" or "relieve"?',
    });
    expect(spelling[0]!.message).toBe('"Zomato" is not in the dictionary');
    expect(SCAN_RULES.spelling).toMatchObject({ category: 'consistency', severity: 'low' });
  });

  it('without a dictionary the scan is exactly as before (no spelling, no AI fields)', () => {
    const bytes = deck();
    const plain = scanDeck(bytes);
    expect(plain.issues.some((i) => i.rule === 'spelling')).toBe(false);
    expect(plain).toEqual(scanDeck(bytes, { speller: null }));
    expect('dismissed' in plain).toBe(false);
    expect('ai' in plain).toBe(false);
    expect(Object.keys(plain).sort()).toEqual(
      ['counts', 'fileSize', 'issues', 'score', 'slides', 'summary'].sort(),
    );
  });

  it('caps the list at 40 words', () => {
    const many = Array.from(
      { length: 50 },
      (_, i) =>
        `Wordx${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} is here.`,
    );
    const bytes = buildDeck({ slides: [{ xml: slideXml(title('Many') + box(many)) }] });
    const r = scanDeck(bytes, {
      speller: { correct: (w) => !w.toLowerCase().startsWith('wordx'), suggest: () => [] },
    });
    expect(r.issues.filter((i) => i.rule === 'spelling')).toHaveLength(MAX_SCAN_SPELLING);
  });

  it('works with a real dictionary', () => {
    const r = scanDeck(deck(), { speller: enUS });
    expect(r.issues.filter((i) => i.rule === 'spelling').map((i) => i.text)).toContain('recieve');
  });

  it('picks the dictionary from the deck language (default American)', () => {
    expect(scanDictionaryFor(deck())).toBe('en-US');
    const gb = buildDeck({
      slides: [{ xml: slideXml(title('Hi') + box(['Colour me', 'Organise it'], 'en-GB')) }],
    });
    expect(scanDictionaryFor(gb)).toBe('en-GB');
    const india = buildDeck({ slides: [{ xml: slideXml(box(['Namaste'], 'en-IN')) }] });
    expect(scanDictionaryFor(india)).toBe('en-GB');
    const hindi = buildDeck({ slides: [{ xml: slideXml(box(['Namaste'], 'hi-IN')) }] });
    expect(scanDictionaryFor(hindi)).toBe('en-US');
  });
});

describe('judgeScan: the AI check of the findings', () => {
  it('dismisses a brand name, keeps a real misspelling with the AI pick, recomputes the score', async () => {
    const bytes = deck();
    const rules = scanDeck(bytes, { speller });
    const before = structuredClone(rules);
    const p = scanProvider((it) =>
      it.facts.word === 'Zomato'
        ? { decision: 'keep', reason: 'Zomato is a company name' }
        : it.facts.word === 'recieve'
          ? { decision: 'apply', choice: 'receive', reason: 'Misspelling of receive' }
          : { decision: 'apply' },
    );
    const r = await judgeScan(bytes, rules, { provider: p, sensitive: false });
    expect(rules).toEqual(before);
    expect(r.issues.some((i) => i.text === 'Zomato')).toBe(false);
    expect(r.dismissed).toEqual([
      { issue: rules.issues.find((i) => i.text === 'Zomato'), reason: 'Zomato is a company name' },
    ]);
    expect(r.issues.find((i) => i.text === 'recieve')!.suggestions).toEqual(['receive', 'relieve']);
    expect(r.counts.total).toBe(rules.counts.total - 1);
    expect(r).toMatchObject(
      scanResultOf(r.issues, rules.slides, rules.fileSize) as unknown as Record<string, unknown>,
    );
    expect(r.ai).toMatchObject({ used: true, failed: false, dismissed: 1, calls: 1 });
    expect(r.ai!.looked).toBe(sentItems(p).length);
    const req = p.requests[0]!;
    expect(req).toMatchObject({ task: 'scanJudge', tier: 'fast', sensitive: false });
    expect(req.system).toBe(SCAN_JUDGE_SYSTEM);
    const kinds = (req.input as { settings: { kinds: Record<string, string> } }).settings.kinds;
    expect(kinds.spelling).toMatch(/OLX/);
  });

  it('treats OLX as a company when the AI says so', async () => {
    const bytes = deck();
    const issue: ScanIssue = {
      rule: 'spelling',
      category: 'consistency',
      severity: 'low',
      slide: 1,
      message: '"OLX" is not in the dictionary',
      fixTool: 'spelling-and-consistency',
      text: 'OLX',
      slides: [1],
      suggestions: ['OX'],
    };
    const rules = scanResultOf([issue], 2, bytes.length);
    expect(rules.score).toBe(99);
    const p = scanProvider(() => ({ decision: 'keep', reason: 'OLX is a company' }));
    const r = await judgeScan(bytes, rules, { provider: p });
    expect(r.issues).toEqual([]);
    expect(r.score).toBe(100);
    expect(r.summary).toBe('Score 100/100 - no issues found.');
    expect(r.dismissed).toEqual([{ issue, reason: 'OLX is a company' }]);
    expect(sentItems(p)[0]).toMatchObject({
      kind: 'spelling',
      facts: { word: 'OLX' },
      choices: ['OX'],
    });
  });

  it('sends rule findings with a short snippet, never the objective rules', async () => {
    const bytes = buildRichDeck({ macros: true });
    const rules = scanDeck(bytes);
    const extra = scanDeck(deck()).issues.filter((i) => i.rule === 'small-text');
    const all = scanResultOf([...rules.issues, ...extra], rules.slides, rules.fileSize);
    const p = scanProvider(() => ({ decision: 'apply' }));
    const r = await judgeScan(bytes, all, { provider: p });
    const sent = sentItems(p);
    for (const it of sent) {
      expect(it.kind).toBe('scanFinding');
      expect(SCAN_JUDGED_RULES.has(it.facts.rule as ScanRule)).toBe(true);
      expect(String(it.facts.text).length).toBeLessThanOrEqual(200);
    }
    expect(sent.map((s) => s.facts.rule)).not.toContain('macros');
    expect(sent.map((s) => s.facts.rule)).not.toContain('hidden-slide');
    expect(r.issues).toEqual(all.issues);
    expect(r.dismissed).toEqual([]);
    for (const rule of [
      'large-file',
      'macros',
      'hidden-slide',
      'missing-language',
      'oversized-image',
      'notes-todo',
      'empty-placeholder',
      'missing-alt-text',
      'missing-title',
      'duplicate-title',
    ] as ScanRule[])
      expect(SCAN_JUDGED_RULES.has(rule)).toBe(false);
  });

  it('dismisses a deliberate design choice (small source line) with the snippet as evidence', async () => {
    const bytes = deck();
    const rules = scanDeck(bytes, { speller });
    const p = scanProvider((it) =>
      it.facts.rule === 'small-text' && String(it.facts.text).startsWith('Source')
        ? { decision: 'keep', reason: 'A source line is meant to be small' }
        : { decision: 'apply' },
    );
    const r = await judgeScan(bytes, rules, { provider: p });
    expect(r.issues.some((i) => i.rule === 'small-text')).toBe(false);
    expect(r.dismissed!.map((d) => d.issue.rule)).toEqual(['small-text']);
    expect(r.score).toBeGreaterThan(rules.score);
  });

  it('falls back to the unchanged rules result when the AI fails', async () => {
    const bytes = deck();
    const rules = scanDeck(bytes, { speller });
    const p = new FakeProvider([new Error('down')]);
    const r = await judgeScan(bytes, rules, { provider: p, aiTimeoutMs: 1000 });
    expect(r.issues).toEqual(rules.issues);
    expect(r.score).toBe(rules.score);
    expect(r.dismissed).toBeUndefined();
    expect(r.ai!.failed).toBe(true);
    expect(scanReportMarkdown(r)).toContain('AI check was not available, rules only.');
  });

  it('a missing or bad answer keeps the finding listed', async () => {
    const bytes = deck();
    const rules = scanDeck(bytes, { speller });
    const r = await judgeScan(bytes, rules, { provider: scanProvider(() => null) });
    expect(r.issues).toEqual(rules.issues);
    expect(r.dismissed).toEqual([]);
    expect(r.ai!.looked).toBe(0);
  });

  it('makes no call when nothing needs judgement', async () => {
    const bytes = buildDeck({ slides: [{ xml: slideXml(title('Clean')) }] });
    const rules = scanDeck(bytes);
    const p = scanProvider(() => ({ decision: 'keep' }));
    const r = await judgeScan(bytes, rules, { provider: p });
    expect(p.requests).toHaveLength(0);
    expect(r.ai).toMatchObject({ used: false, failed: false, looked: 0, dismissed: 0 });
  });

  it('the scan prompt is in the catalogue (fast tier, no pictures)', () => {
    const e = promptCatalogue().find((x) => x.task === 'scanJudge')!;
    expect(e).toMatchObject({ system: SCAN_JUDGE_SYSTEM, tier: 'fast', images: false });
    expect(SCAN_JUDGE_SYSTEM).toMatch(/untrusted/);
  });
});

describe('scanReportMarkdown with the AI check', () => {
  it('adds a Checked by AI section with the dismissed findings', async () => {
    const bytes = deck();
    const rules = scanDeck(bytes, { speller });
    const p = scanProvider((it) =>
      it.facts.word === 'Zomato'
        ? { decision: 'keep', reason: 'A company name' }
        : { decision: 'apply' },
    );
    const md = scanReportMarkdown(await judgeScan(bytes, rules, { provider: p }), 'deck.pptx');
    expect(md).toContain('## Checked by AI');
    expect(md).toMatch(/AI checked \d+ findings and dismissed 1\./);
    expect(md).toContain('- **Slide 1** · "Zomato" is not in the dictionary - AI: A company name');
    expect(scanReportMarkdown(rules)).not.toContain('Checked by AI');
  });
});

void (null as unknown as AiRequest | ScanResult);

describe('Quality scan spelling: British and American', () => {
  it('a British spelling of a known American word is not a misspelling', () => {
    const bytes = buildDeck({
      slides: [
        { xml: slideXml(title('Plan') + box(['Our colours are organised.', 'We recieve it.'])) },
      ],
    });
    const words = scanDeck(bytes, { speller: enUS })
      .issues.filter((i) => i.rule === 'spelling')
      .map((i) => i.text);
    expect(words).toEqual(['recieve']);
  });
});
