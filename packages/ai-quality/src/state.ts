import { existsSync, readFileSync } from 'node:fs';
import { runId } from './plan.js';
import type { RunRecord, RunSpec, RunStatus } from './runner.js';

/** The last status of every run id (committed as `state.json`; no secrets, no deck text). */
export interface QualityState {
  updatedAt: string;
  runs: Record<string, { status: RunStatus; at: string }>;
}

export const emptyState = (): QualityState => ({ updatedAt: '', runs: {} });

export function readState(path: string): QualityState {
  if (!existsSync(path)) return emptyState();
  try {
    const v = JSON.parse(readFileSync(path, 'utf8')) as Partial<QualityState>;
    return { updatedAt: v.updatedAt ?? '', runs: v.runs ?? {} };
  } catch {
    return emptyState();
  }
}

/** The state with the runs just made; skipped runs keep their earlier status. */
export function updateState(
  state: QualityState,
  plan: readonly RunSpec[],
  runs: readonly RunRecord[],
  at: string,
): QualityState {
  const next: QualityState = { updatedAt: at, runs: { ...state.runs } };
  runs.forEach((r, i) => {
    const id = runId(plan[i]!);
    if (r.status !== 'skipped' || !next.runs[id]) next.runs[id] = { status: r.status, at };
  });
  return next;
}

/** A run "failed last time" unless it ended ok or with nothing to change. */
export const PASSED: readonly RunStatus[] = ['ok', 'noop'];

/** Runs whose last status was not a pass (never run counts as failed). */
export function selectFailed(plan: readonly RunSpec[], state: QualityState): RunSpec[] {
  return plan.filter((p) => !PASSED.includes(state.runs[runId(p)]?.status ?? 'error'));
}
