import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { AiProvider } from '@slidecraft/tools/ai';
import { buildQualityDecks } from './decks.js';
import { PacedProvider } from './paced.js';
import { orderPlan, PLAN, runId, selectOnly } from './plan.js';
import { RecordingProvider, writeFixture } from './recording.js';
import { renderReport, summaryTable } from './report.js';
import { runPlan } from './runner.js';
import type { RunRecord, RunSpec } from './runner.js';
import { readState, selectFailed, updateState } from './state.js';

/** Live calls per workflow run by default: about half the free daily allowance (50). */
export const DEFAULT_MAX_CALLS = 25;

export interface LiveEnv {
  OPENROUTER_API_KEY?: string | undefined;
  /** Where the report goes (default `out` next to the package). */
  AIQ_OUT?: string | undefined;
  /** Most AI calls in the run, retries included (default 25). */
  AIQ_MAX_CALLS?: string | undefined;
  /** Only these tools or run ids (comma separated). */
  AIQ_ONLY?: string | undefined;
  /** `all` (default) or `failed-only` (runs whose last status in the state file was not a pass). */
  AIQ_MODE?: string | undefined;
  /** Least time between two calls in ms (default 4000: 15 a minute). */
  AIQ_INTERVAL_MS?: string | undefined;
  /** The committed state file (default `state.json` in the package). */
  AIQ_STATE?: string | undefined;
  /** Where recorded answers go (default `fixtures/` in the package). */
  AIQ_FIXTURES?: string | undefined;
  GITHUB_STEP_SUMMARY?: string | undefined;
  GITHUB_SHA?: string | undefined;
}

export interface LiveDeps {
  /** The provider chain for one call (the gateway's, in beta mode). */
  chain: (apiKey: string) => AiProvider;
  models: Record<string, string>;
  log: (line: string) => void;
  plan?: readonly RunSpec[];
  sleep?: (ms: number) => Promise<void>;
  /** Package folder (state file and fixtures); default the working directory. */
  root?: string;
}

const int = (v: string | undefined, d: number): number => {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : d;
};

/** A file as one log line (`AIQ_FILE <path> <base64 gzip>`), so a run's files can be taken from the job log. */
export const logLine = (path: string, text: string): string =>
  `AIQ_FILE ${path} ${gzipSync(text).toString('base64')}`;

/**
 * The live run: builds the decks, runs the selected plan (highest value first) with real free
 * models (paced, capped, stopped on the daily quota), records each answer as a fixture, updates
 * the state file and writes `report.md` and `results.json`. Without a key it writes a short
 * "skipped" report.
 */
export async function runLive(
  env: LiveEnv,
  deps: LiveDeps,
): Promise<{ runs: RunRecord[]; reportPath: string; plan: RunSpec[] }> {
  const root = deps.root ?? process.cwd();
  const outDir = env.AIQ_OUT || join(root, 'out');
  mkdirSync(outDir, { recursive: true });
  const reportPath = join(outDir, 'report.md');
  const key = env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    writeFileSync(reportPath, '# AI quality run\n\nSkipped: OPENROUTER_API_KEY is not set.\n');
    deps.log('OPENROUTER_API_KEY is not set: live run skipped');
    return { runs: [], reportPath, plan: [] };
  }
  const statePath = env.AIQ_STATE || join(root, 'state.json');
  const fixtureDir = env.AIQ_FIXTURES || join(root, 'fixtures');
  const state = readState(statePath);
  const maxCalls = int(env.AIQ_MAX_CALLS, DEFAULT_MAX_CALLS);
  const paced = new PacedProvider({
    factory: () => deps.chain(key),
    minIntervalMs: int(env.AIQ_INTERVAL_MS, 4000),
    maxCalls,
    backoffMs: [20_000, 45_000],
    ...(deps.sleep ? { sleep: deps.sleep } : {}),
  });
  const recorder = new RecordingProvider(paced);
  let picked = selectOnly(deps.plan ?? PLAN, env.AIQ_ONLY);
  const mode = env.AIQ_MODE?.trim() || 'all';
  if (mode === 'failed-only') picked = selectFailed(picked, state);
  const decks = await buildQualityDecks([...new Set(picked.map((p) => p.deck))]);
  const plan = orderPlan(picked, decks);
  const startedAt = new Date().toISOString();
  deps.log(`${decks.length} decks, ${plan.length} runs (${mode}), at most ${maxCalls} calls`);
  const written: string[] = [];
  const runs = await runPlan(plan, decks, {
    provider: recorder,
    calls: paced.calls,
    stopped: () => paced.stopped,
    aiTimeoutMs: 15 * 60_000,
    log: deps.log,
    beforeRun: () => {
      recorder.begin();
    },
    afterRun: (spec, rec) => {
      const calls = recorder.begin();
      // only runs that called the model refresh their fixture
      if (rec.status === 'skipped' || !calls.length) return;
      const id = runId(spec);
      const path = writeFixture(fixtureDir, { runId: id, spec, recordedAt: startedAt, calls });
      if (path) written.push(path);
      else deps.log(`    fixture of ${id} is too big: not kept`);
    },
  });
  const next = updateState(state, plan, runs, startedAt);
  const stateText = `${JSON.stringify(next, null, 2)}\n`;
  writeFileSync(statePath, stateText);
  writeFileSync(join(outDir, 'state.json'), stateText);
  const meta = {
    startedAt,
    models: deps.models,
    maxCalls,
    stopped: paced.stopped,
    ...(env.GITHUB_SHA ? { commit: env.GITHUB_SHA } : {}),
  };
  writeFileSync(reportPath, renderReport(runs, paced.calls, meta));
  writeFileSync(
    join(outDir, 'results.json'),
    JSON.stringify({ meta, runs, calls: paced.calls }, null, 2),
  );
  // the state file and refreshed fixtures, as log lines (scripts/take-from-log.mjs writes them back)
  deps.log(logLine('state.json', stateText));
  for (const path of written)
    deps.log(logLine(`fixtures/${basename(path)}`, readFileSync(path, 'utf8')));
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      `## AI quality run (free models)\n\n${paced.calls.length} of at most ${maxCalls} calls${paced.stopped ? `, stopped: ${paced.stopped}` : ''}. Full report in the \`ai-quality-report\` artifact.\n\n${summaryTable(runs)}\n`,
    );
  deps.log(`report written to ${reportPath}`);
  return { runs, reportPath, plan };
}
