import { FakeProvider } from '@slidecraft/tools/ai';
import type { AiProvider, AiRequest } from '@slidecraft/tools/ai';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildQualityDecks, DECK_NAMES } from '../src/decks.js';
import type { QualityDeck } from '../src/decks.js';
import { PacedProvider } from '../src/paced.js';
import { PLAN } from '../src/plan.js';
import { labelOf, runOne, runPlan } from '../src/runner.js';
import type { RunContext, RunSpec } from '../src/runner.js';
import { fakeAnswer } from './fake-model.js';

let decks: QualityDeck[];
const deck = (name: string): QualityDeck => decks.find((d) => d.name === name)!;

function ctxOf(inner: AiProvider, maxCalls = 300): RunContext & { paced: PacedProvider } {
  const paced = new PacedProvider({
    factory: () => inner,
    minIntervalMs: 0,
    maxCalls,
    backoffMs: [],
  });
  return {
    paced,
    provider: paced,
    calls: paced.calls,
    stopped: () => paced.stopped,
    aiTimeoutMs: 60_000,
  };
}

beforeAll(async () => {
  decks = await buildQualityDecks();
});

describe('decks', () => {
  it('builds 10 to 12 decks with English, Hindi and mixed text, tables and pictures', () => {
    expect(decks.length).toBeGreaterThanOrEqual(10);
    expect(decks.length).toBeLessThanOrEqual(12);
    expect(decks.map((d) => d.name)).toEqual(DECK_NAMES);
    expect(new Set(decks.map((d) => d.lang))).toEqual(new Set(['en', 'hi', 'mixed']));
    expect(deck('sales-by-region').tableNumbers).toContain(170);
    expect(deck('budget-table').tableNumbers).toEqual([
      120000, 24, 210000, 42, 95000, 19, 75000, 15,
    ]);
  });

  it('every deck in the plan exists and every AI tool is planned', () => {
    for (const p of PLAN) expect(DECK_NAMES).toContain(p.deck);
    expect(new Set(PLAN.map((p) => p.tool))).toEqual(
      new Set([
        'tighten',
        'tone',
        'titles',
        'translate',
        'altText',
        'notes',
        'dataToChart',
        'aiCheck',
      ]),
    );
    expect(labelOf({ tool: 'translate', deck: 'x', options: { to: 'hi' } })).toBe(
      'translate to=hi',
    );
    expect(labelOf({ tool: 'aiCheck', fixer: 'alignment', deck: 'x' })).toBe('aiCheck:alignment');
  });
});

describe('runOne with a scripted model', () => {
  it('Tighten: records before/after, passes the checks and the deck checks', async () => {
    const rec = await runOne(
      { tool: 'tighten', deck: 'quarterly-review', options: { strength: 'medium' } },
      deck('quarterly-review'),
      ctxOf(new FakeProvider(fakeAnswer)),
    );
    expect(rec.status).toBe('ok');
    expect(rec.items.length).toBeGreaterThan(0);
    const churn = rec.items.find((i) => i.before.startsWith('Customer churn'))!;
    expect(churn.after).toBe(
      'Customer churn was 2.1% per month, which is about the same as it was in the previous quarter.',
    );
    expect(churn.checks.every((c) => c.ok)).toBe(true);
    expect(rec.deckChecks.map((c) => [c.name, c.ok])).toEqual([
      ['outputValid', true],
      ['engineVerified', true],
      ['originalUnchanged', true],
      ['noFitRegressions', true],
      ['appliedAsShown', true],
    ]);
    expect(rec.calls).toBeGreaterThan(0);
    expect(rec.models).toEqual(['fake-model']);
    expect(rec.inputTokens).toBe(100 * rec.calls);
  });

  it('Translate, Alt text, Speaker notes and Data to chart run end to end', async () => {
    const ctx = ctxOf(new FakeProvider(fakeAnswer));
    const plan: RunSpec[] = [
      { tool: 'translate', deck: 'quarterly-review', options: { to: 'hi' } },
      { tool: 'altText', deck: 'photo-gallery' },
      { tool: 'notes', deck: 'startup-pitch-short', options: { length: 'short' } },
      { tool: 'dataToChart', deck: 'sales-by-region' },
      { tool: 'titles', deck: 'quarterly-review' },
      { tool: 'tone', deck: 'startup-pitch-short', options: { tone: 'persuasive' } },
    ];
    const lines: string[] = [];
    const recs = await runPlan(plan, decks, { ...ctx, log: (l) => lines.push(l) });
    expect(lines.filter((l) => l.startsWith('['))).toHaveLength(plan.length);
    const [tr, alt, notes, chart, titles, tone] = recs;
    expect(tr!.items.length).toBeGreaterThan(0);
    expect(tr!.items[0]!.checks.find((c) => c.name === 'script')!.ok).toBe(true);
    expect(
      alt!.items.some(
        (i) => i.kind === 'altText' && i.after === 'Blue bars rising over four quarters',
      ),
    ).toBe(true);
    expect(notes!.items.map((i) => i.kind)).toContain('notes');
    expect(notes!.items.flatMap((i) => i.checks.filter((c) => !c.ok))).toEqual([]);
    expect(chart!.items).toHaveLength(1);
    expect(chart!.items[0]!.checks.every((c) => c.ok)).toBe(true);
    expect(titles!.items.map((i) => [i.before, i.after])).toContainEqual([
      'Results',
      'Revenue up 12%',
    ]);
    expect(tone!.status).not.toBe('error');
    for (const r of recs) expect(r.deckChecks.filter((c) => !c.ok)).toEqual([]);
  });

  it('AI check: runs the fixer rules-only and with the AI, and records the decisions', async () => {
    const rec = await runOne(
      { tool: 'aiCheck', fixer: 'alignment', deck: 'messy-layout' },
      deck('messy-layout'),
      ctxOf(new FakeProvider(fakeAnswer)),
    );
    expect(rec.aiCheck).toBeDefined();
    expect(['ok', 'noop']).toContain(rec.status);
    if (rec.aiCheck!.used) {
      expect(rec.aiCheck!.decisions.ai).toBeGreaterThan(0);
      expect(rec.items.every((i) => i.kind === 'decision')).toBe(true);
    }
    expect(rec.deckChecks.filter((c) => !c.ok)).toEqual([]);
  });

  it('a refusing model leaves the deck unchanged and the run shows refused', async () => {
    const refuse = new FakeProvider((req: AiRequest) => ({
      output: {
        items: ((req.input as { items: { id: string }[] }).items ?? []).map((i) => ({
          id: i.id,
          text: "I'm sorry, I can't help with that.",
        })),
      },
      usage: { inputTokens: 1, outputTokens: 1 },
      model: 'm',
    }));
    const rec = await runOne(
      { tool: 'tighten', deck: 'marketing-plan-long' },
      deck('marketing-plan-long'),
      ctxOf(refuse),
    );
    // the tool's validators may accept a short refusal as a "shorter" text: the harness must flag it
    if (rec.items.length)
      expect(rec.items.some((i) => i.checks.some((c) => c.name === 'noRefusal' && !c.ok))).toBe(
        true,
      );
    else expect(rec.status).toBe('refused');
  });

  it('a failing provider gives an error run; once calls stop, later runs are skipped', async () => {
    const down = new FakeProvider(() => new Error('openrouter-free (bad_request)'));
    const ctx = ctxOf(down);
    const rec = await runOne(
      { tool: 'tighten', deck: 'marketing-plan-long' },
      deck('marketing-plan-long'),
      ctx,
    );
    expect(rec.status).toBe('error');
    expect(rec.error).toContain('bad_request');
    ctx.paced.stopped = 'the free models daily quota was used up';
    const skipped = await runOne(
      { tool: 'titles', deck: 'marketing-plan-long' },
      deck('marketing-plan-long'),
      ctx,
    );
    expect(skipped).toMatchObject({
      status: 'skipped',
      error: 'the free models daily quota was used up',
      calls: 0,
    });
  });

  it('a plan naming an unknown deck is refused', async () => {
    await expect(
      runPlan([{ tool: 'tighten', deck: 'nope' }], decks, ctxOf(new FakeProvider(fakeAnswer))),
    ).rejects.toThrow('unknown deck');
  });
});
