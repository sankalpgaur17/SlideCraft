import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiProvider } from '@slidecraft/tools/ai';
import { buildQualityDecks } from './decks.js';
import { PacedProvider } from './paced.js';
import { PLAN } from './plan.js';
import { renderReport, summaryTable } from './report.js';
import { runPlan } from './runner.js';
import type { RunRecord, RunSpec } from './runner.js';

export interface LiveEnv {
  OPENROUTER_API_KEY?: string | undefined;
  /** Where the report goes (default `out` next to the package). */
  AIQ_OUT?: string | undefined;
  /** Most AI calls in the run (default 100). */
  AIQ_MAX_CALLS?: string | undefined;
  /** Only these tools (comma separated, e.g. `tighten,translate`). */
  AIQ_ONLY?: string | undefined;
  /** Least time between two calls in ms (default 4000: 15 a minute). */
  AIQ_INTERVAL_MS?: string | undefined;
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
}

const int = (v: string | undefined, d: number): number => {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : d;
};

/** Filters the plan to the tools named in `only` (all when empty). */
export function selectPlan(plan: readonly RunSpec[], only: string | undefined): RunSpec[] {
  const names = (only ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return names.length ? plan.filter((p) => names.includes(p.tool)) : [...plan];
}

/**
 * The live run: builds the decks, runs the plan with real free models (paced, capped), writes
 * `report.md` and `results.json`. Without a key it writes a short "skipped" report.
 */
export async function runLive(
  env: LiveEnv,
  deps: LiveDeps,
): Promise<{ runs: RunRecord[]; reportPath: string }> {
  const outDir = env.AIQ_OUT || join(process.cwd(), 'out');
  mkdirSync(outDir, { recursive: true });
  const reportPath = join(outDir, 'report.md');
  const key = env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    writeFileSync(reportPath, '# AI quality run\n\nSkipped: OPENROUTER_API_KEY is not set.\n');
    deps.log('OPENROUTER_API_KEY is not set: live run skipped');
    return { runs: [], reportPath };
  }
  const maxCalls = int(env.AIQ_MAX_CALLS, 100);
  const provider = new PacedProvider({
    factory: () => deps.chain(key),
    minIntervalMs: int(env.AIQ_INTERVAL_MS, 4000),
    maxCalls,
    backoffMs: [20_000, 45_000],
    ...(deps.sleep ? { sleep: deps.sleep } : {}),
  });
  const plan = selectPlan(deps.plan ?? PLAN, env.AIQ_ONLY);
  const decks = await buildQualityDecks([...new Set(plan.map((p) => p.deck))]);
  const startedAt = new Date().toISOString();
  deps.log(`${decks.length} decks, ${plan.length} runs, at most ${maxCalls} calls`);
  const runs = await runPlan(plan, decks, {
    provider,
    calls: provider.calls,
    stopped: () => provider.stopped,
    aiTimeoutMs: 15 * 60_000,
    log: deps.log,
  });
  const meta = {
    startedAt,
    models: deps.models,
    maxCalls,
    stopped: provider.stopped,
    ...(env.GITHUB_SHA ? { commit: env.GITHUB_SHA } : {}),
  };
  writeFileSync(reportPath, renderReport(runs, provider.calls, meta));
  writeFileSync(
    join(outDir, 'results.json'),
    JSON.stringify({ meta, runs, calls: provider.calls }, null, 2),
  );
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      `## AI quality run (free models)\n\n${provider.calls.length} calls${provider.stopped ? `, stopped: ${provider.stopped}` : ''}. Full report in the \`ai-quality-report\` artifact.\n\n${summaryTable(runs)}\n`,
    );
  deps.log(`report written to ${reportPath}`);
  return { runs, reportPath };
}
