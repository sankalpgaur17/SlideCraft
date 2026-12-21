import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeProvider } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MAX_CALLS, runLive } from '../src/live.js';
import { PLAN } from '../src/plan.js';
import { readFixtures } from '../src/recording.js';
import { readState } from '../src/state.js';
import { cell, renderReport, summarise, summaryTable, worstItems } from '../src/report.js';
import type { RunRecord } from '../src/runner.js';
import { fakeAnswer } from './fake-model.js';

const run = (over: Partial<RunRecord>): RunRecord => ({
  tool: 'tighten',
  label: 'tighten strength=strong',
  deck: 'd',
  status: 'ok',
  ms: 1500,
  calls: 1,
  failedCalls: 0,
  inputTokens: 100,
  outputTokens: 20,
  models: ['m'],
  deckChecks: [{ name: 'outputValid', ok: true, severity: 'fail' }],
  items: [],
  unsure: [],
  kept: 0,
  notes: [],
  ...over,
});

const GOOD = {
  id: 'a',
  slide: 1,
  kind: 'paragraph' as const,
  before: 'Long | text',
  after: 'Short',
  checks: [{ name: 'x', ok: true, severity: 'fail' as const }],
};
const BAD = {
  ...GOOD,
  id: 'b',
  after: 'Lost 12',
  checks: [{ name: 'numbersKept', ok: false, severity: 'fail' as const, detail: 'lost: 4' }],
};
const MEH = {
  ...GOOD,
  id: 'c',
  checks: [{ name: 'namesKept', ok: false, severity: 'warn' as const, detail: 'missing: Pune' }],
};

describe('report', () => {
  it('escapes table cells', () => {
    expect(cell('a|b\nc')).toBe('a\\|b<br>c');
    expect(cell('x'.repeat(10), 5)).toBe('xxxx…');
  });

  it('summarises per tool and orders the worst examples first', () => {
    const runs = [
      run({
        items: [GOOD, MEH, BAD],
        unsure: [{ id: 'u', slide: 1, reason: 'numbersChanged', detail: 'd', text: 't' }],
      }),
      run({
        tool: 'translate',
        label: 'translate to=hi',
        status: 'error',
        error: 'down',
        items: [],
      }),
    ];
    const [t, tr] = summarise(runs);
    expect(t).toMatchObject({
      runs: 1,
      changed: 3,
      itemFails: 1,
      itemWarns: 1,
      forReview: 1,
      byStatus: { ok: 1 },
    });
    expect(tr).toMatchObject({ tool: 'translate', byStatus: { error: 1 } });
    expect(worstItems(runs, 5).map((x) => x.item.id)).toEqual(['b', 'c']);
    expect(summaryTable(runs)).toContain(
      '| Tighten text | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 3 | 1 | 1 | 0 | 1 | 1 (0) | 100 / 20 |',
    );
    const md = renderReport(
      runs,
      [
        {
          task: 'tightenText',
          attempt: 1,
          ms: 1200,
          ok: true,
          inputTokens: 100,
          outputTokens: 20,
          model: 'm',
        },
        {
          task: 'translate',
          attempt: 1,
          ms: 300,
          ok: false,
          inputTokens: 0,
          outputTokens: 0,
          error: 'openrouter-free 429',
          errorKind: 'busy',
        },
      ],
      {
        startedAt: 'now',
        models: { fast: 'f' },
        maxCalls: 100,
        stopped: null,
        commit: 'abcdef123',
      },
    );
    expect(md).toContain('# AI quality run on free models');
    expect(md).toContain('2 AI calls (cap 100), 1 failed');
    expect(md).toContain('## Failed calls');
    expect(md).toContain('## Tighten text');
    expect(md).toContain('Worst examples:');
    expect(md).toContain('FAIL numbersKept: lost: 4');
    expect(md).toContain('| numbersChanged | 1 |');
    expect(md).toContain('Long \\| text');
    expect(md).toContain('error: down');
  });
});

describe('runLive', () => {
  it('skips cleanly without a key', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aiq-'));
    const lines: string[] = [];
    const res = await runLive(
      { AIQ_OUT: dir },
      { chain: () => new FakeProvider([]), models: {}, log: (l) => lines.push(l) },
    );
    expect(res.runs).toEqual([]);
    expect(readFileSync(res.reportPath, 'utf8')).toContain(
      'Skipped: OPENROUTER_API_KEY is not set',
    );
    expect(lines.join()).not.toContain('sk-');
  });

  it('runs the whole plan offline with a scripted model and writes the report, results and job summary', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aiq-'));
    const keys: string[] = [];
    const res = await runLive(
      {
        OPENROUTER_API_KEY: 'test-key',
        AIQ_OUT: dir,
        AIQ_INTERVAL_MS: '1',
        AIQ_MAX_CALLS: '100',
        GITHUB_STEP_SUMMARY: join(dir, 'summary.md'),
        GITHUB_SHA: 'abc1234',
      },
      {
        chain: (k) => {
          keys.push(k);
          return new FakeProvider(fakeAnswer);
        },
        models: { fast: 'fake' },
        log: () => undefined,
        sleep: async () => undefined,
        root: dir,
      },
    );
    expect(keys.every((k) => k === 'test-key')).toBe(true);
    expect(res.runs).toHaveLength(PLAN.length);
    // every run that called the model left a fixture, and the state file has every run
    expect(readFixtures(join(dir, 'fixtures')).length).toBe(
      res.runs.filter((r) => r.calls > 0).length,
    );
    expect(Object.keys(readState(join(dir, 'state.json')).runs)).toHaveLength(PLAN.length);
    expect(res.runs.filter((r) => r.status === 'error')).toEqual([]);
    const md = readFileSync(res.reportPath, 'utf8');
    expect(md).toContain('## Summary');
    expect(md).not.toContain('test-key');
    const json = JSON.parse(readFileSync(join(dir, 'results.json'), 'utf8')) as { runs: unknown[] };
    expect(json.runs).toHaveLength(PLAN.length);
    expect(readFileSync(join(dir, 'summary.md'), 'utf8')).toContain('| Tool | Runs |');
    // every deck-level check passes with well-behaved answers
    expect(
      res.runs.flatMap((r) =>
        r.deckChecks.filter((c) => !c.ok).map((c) => `${r.label} ${r.deck} ${c.name}: ${c.detail}`),
      ),
    ).toEqual([]);
  });
});

describe('runLive budget and selection', () => {
  const live = async (env: Record<string, string>, root: string, lines: string[] = []) =>
    runLive(
      { OPENROUTER_API_KEY: 'k', AIQ_OUT: join(root, 'out'), AIQ_INTERVAL_MS: '1', ...env },
      {
        chain: () => new FakeProvider(fakeAnswer),
        models: {},
        log: (l) => lines.push(l),
        sleep: async () => undefined,
        root,
      },
    );

  it('caps calls at 25 by default, stops cleanly at the cap and writes the partial report', async () => {
    expect(DEFAULT_MAX_CALLS).toBe(25);
    const dir = mkdtempSync(join(tmpdir(), 'aiq-'));
    const full = await live({}, dir);
    expect(readFileSync(full.reportPath, 'utf8')).toContain('(cap 25)');
    const res = await live({ AIQ_MAX_CALLS: '6' }, dir);
    expect(res.runs.reduce((n, r) => n + r.calls, 0)).toBeLessThanOrEqual(6);
    expect(res.runs.some((r) => r.status === 'skipped')).toBe(true);
    expect(readFileSync(res.reportPath, 'utf8')).toContain(
      'Calls stopped early: the cap of 6 calls was reached',
    );
    // one run per tool comes first: the runs that got calls are all different tools
    const keys = res.runs.filter((r) => r.calls > 0).map((r) => r.label.split(' ')[0]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('failed-only re-runs just the runs that did not pass last time, and logs files to take back', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aiq-'));
    await live({ AIQ_MAX_CALLS: '100' }, dir);
    const before = readState(join(dir, 'state.json'));
    const failed = Object.entries(before.runs).filter(
      ([, v]) => !['ok', 'noop'].includes(v.status),
    );
    const lines: string[] = [];
    const res = await live({ AIQ_MAX_CALLS: '100', AIQ_MODE: 'failed-only' }, dir, lines);
    expect(res.plan).toHaveLength(failed.length);
    expect(lines.some((l) => l.startsWith('AIQ_FILE state.json '))).toBe(true);
    const only = await live({ AIQ_MAX_CALLS: '100', AIQ_ONLY: 'tighten,aiCheck:alignment' }, dir);
    expect(only.plan.map((p) => p.tool).sort()).toEqual([
      'aiCheck',
      'tighten',
      'tighten',
      'tighten',
    ]);
  });
});
