import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FakeProvider } from '@slidecraft/tools/ai';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildQualityDecks } from '../src/decks.js';
import type { QualityDeck } from '../src/decks.js';
import { PacedProvider } from '../src/paced.js';
import { runId } from '../src/plan.js';
import {
  fixtureName,
  MAX_FIXTURE_BYTES,
  readFixtures,
  RecordingProvider,
  ReplayProvider,
  writeFixture,
} from '../src/recording.js';
import { runOne } from '../src/runner.js';
import type { RunContext, RunSpec } from '../src/runner.js';
import { fakeAnswer } from './fake-model.js';

// Recorded real answers from live runs (committed in fixtures/): normal CI replays them through
// the real tools, apply, verify and checks, with no network call at all.
const FIXTURES = fileURLToPath(new URL('../fixtures', import.meta.url));

let decks: QualityDeck[];
beforeAll(async () => {
  decks = await buildQualityDecks();
});

function ctxOf(provider: RecordingProvider | ReplayProvider): RunContext {
  const paced = new PacedProvider({
    factory: () => provider,
    minIntervalMs: 0,
    maxCalls: 1000,
    backoffMs: [],
  });
  return { provider: paced, calls: paced.calls, stopped: () => paced.stopped, aiTimeoutMs: 60_000 };
}

const deck = (name: string) => decks.find((d) => d.name === name)!;

describe('record and replay', () => {
  it('replays a recorded run to the same result, with no model', async () => {
    const spec: RunSpec = {
      tool: 'tighten',
      deck: 'marketing-plan-long',
      options: { strength: 'strong' },
    };
    const recorder = new RecordingProvider(new FakeProvider(fakeAnswer));
    const live = await runOne(spec, deck(spec.deck), ctxOf(recorder));
    const calls = recorder.begin();
    expect(calls.length).toBeGreaterThan(0);
    expect(JSON.stringify(calls)).not.toContain('untrusted deck content');
    const dir = mkdtempSync(join(tmpdir(), 'aiq-fx-'));
    const path = writeFixture(dir, { runId: runId(spec), spec, recordedAt: 't', calls });
    expect(path).toBe(join(dir, fixtureName(runId(spec))));
    const [fx] = readFixtures(dir);
    const replayed = await runOne(fx!.spec, deck(spec.deck), ctxOf(new ReplayProvider(fx!.calls)));
    expect(replayed.items).toEqual(live.items);
    expect(replayed.status).toBe(live.status);
  });

  it('replays recorded failures and refuses to invent answers', async () => {
    const r = new ReplayProvider([
      { task: 'altText', promptHash: 'x', error: 'invalid answer twice (empty answer)' },
    ]);
    const req = {
      task: 'altText' as const,
      system: '',
      input: {},
      outputSchema: {},
      maxOutputTokens: 1,
    };
    await expect(r.complete(req)).rejects.toThrow('empty answer');
    await expect(r.complete(req)).rejects.toThrow('no recorded answer');
  });

  it('does not keep fixtures over the size cap', () => {
    const big = { task: 'tightenText', promptHash: 'x', output: 'x'.repeat(MAX_FIXTURE_BYTES) };
    const dir = mkdtempSync(join(tmpdir(), 'aiq-fx-'));
    expect(
      writeFixture(dir, {
        runId: 'r',
        spec: { tool: 'tighten', deck: 'd' },
        recordedAt: 't',
        calls: [big],
      }),
    ).toBeNull();
  });
});

describe('recorded live answers (fixtures/)', () => {
  const fixtures = readFixtures(FIXTURES);
  it.skipIf(fixtures.length > 0)('no fixtures recorded yet', () => undefined);
  for (const fx of fixtures)
    it(`replays ${fx.runId}`, async () => {
      expect(fx.runId).toBe(runId(fx.spec));
      const rec = await runOne(fx.spec, deck(fx.spec.deck), ctxOf(new ReplayProvider(fx.calls)));
      // whatever the model said, the deck that comes out is valid, verified and fits
      expect(rec.deckChecks.filter((c) => !c.ok)).toEqual([]);
      // an answer that was recorded is never reported as missing
      if (fx.calls.every((c) => c.error === undefined)) expect(rec.status).not.toBe('error');
    });
});
