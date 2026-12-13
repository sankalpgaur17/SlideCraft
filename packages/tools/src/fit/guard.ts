import { verifyEdit } from '@slidecraft/pptx-core';
import type { ChangeRecord, EditExpectations, EditReport } from '@slidecraft/pptx-core';
import type { FixReport, UnsureFixItem } from '../fixers/common.js';
import { FIT_DETAIL, FIT_REASON, fitRegressions, fitSnapshotOf } from './report.js';
import type { FitRegression, FitSnapshot } from './report.js';

/** Most re-runs with more shapes left out before the guard gives up. */
export const FIT_ROUNDS = 3;

/** Options of a tool that can leave chosen shapes exactly as they are. */
export interface ExcludeOptions {
  /** Shape ids the tool must not change (text, font, size or position). */
  exclude?: ReadonlySet<string>;
}

/** The fit check of a tool's or a pipeline's output against its input. */
export interface FitCheck {
  /** Text shapes compared. */
  shapes: number;
  /** Shapes left unchanged because the change would have made them worse. */
  excluded: FitRegression[];
  /** Shapes still worse in the output (always empty in a returned result). */
  regressions: FitRegression[];
}

interface Guardable {
  bytes: Uint8Array;
  report: FixReport;
}

/** Items for "Left for review", one per shape left out. */
export function fitItems(excluded: readonly FitRegression[]): UnsureFixItem[] {
  const seen = new Set<string>();
  const out: UnsureFixItem[] = [];
  for (const r of excluded) {
    if (seen.has(r.shapeId)) continue;
    seen.add(r.shapeId);
    out.push({
      id: r.shapeId,
      slide: r.slide,
      text: r.text,
      reason: FIT_REASON[r.kind],
      detail: FIT_DETAIL[r.kind],
      ...(r.other ? { signals: { other: r.other } } : {}),
    });
  }
  return out;
}

/**
 * Runs `run` and checks its output: any text shape that fit before and no longer fits, that
 * wraps onto more lines although it was one line, or that newly overlaps other text, is
 * added to `exclude` and the tool runs again (at most `FIT_ROUNDS` more times). Returns the
 * first result without regressions with the shapes left out under "Left for review", or null
 * when the tool keeps making some shape worse.
 */
export class FitGate {
  readonly before: FitSnapshot;
  constructor(input: Uint8Array | FitSnapshot) {
    this.before = input instanceof Uint8Array ? fitSnapshotOf(input) : input;
  }

  check(bytes: Uint8Array): FitRegression[] {
    return fitRegressions(this.before, fitSnapshotOf(bytes));
  }

  /** Synchronous tools. */
  guard<T extends Guardable>(
    run: (exclude: ReadonlySet<string>) => T,
    start: ReadonlySet<string> = new Set(),
  ): { result: T; fit: FitCheck } | null {
    const exclude = new Set(start);
    const excluded: FitRegression[] = [];
    for (let round = 0; round <= FIT_ROUNDS; round++) {
      const result = run(exclude);
      const step = this.step(result, exclude, excluded);
      if (step) return step;
      if (step === undefined) break;
    }
    return null;
  }

  /** Tools that may answer later (AI judgements). */
  async guardAsync<T extends Guardable>(
    run: (exclude: ReadonlySet<string>) => T | Promise<T>,
    start: ReadonlySet<string> = new Set(),
  ): Promise<{ result: T; fit: FitCheck } | null> {
    const exclude = new Set(start);
    const excluded: FitRegression[] = [];
    for (let round = 0; round <= FIT_ROUNDS; round++) {
      const result = await run(exclude);
      const step = this.step(result, exclude, excluded);
      if (step) return step;
      if (step === undefined) break;
    }
    return null;
  }

  /** The guarded result, null to run again, undefined when nothing new can be left out. */
  private step<T extends Guardable>(
    result: T,
    exclude: Set<string>,
    excluded: FitRegression[],
  ): { result: T; fit: FitCheck } | null | undefined {
    const regs = this.check(result.bytes);
    if (!regs.length) {
      for (const x of fitItems(excluded)) result.report.unsure.push(x);
      return { result, fit: { shapes: this.before.shapes.size, excluded, regressions: [] } };
    }
    const fresh = regs.filter((r) => !exclude.has(r.shapeId));
    if (!fresh.length) return undefined;
    for (const r of fresh) {
      exclude.add(r.shapeId);
      excluded.push(r);
    }
    return null;
  }
}

/** A tool result that changes nothing (the guard could not make the tool's change safe). */
export function unchangedResult(
  input: Uint8Array,
  report: FixReport,
): {
  bytes: Uint8Array;
  changes: ChangeRecord[];
  report: FixReport;
  verify: EditReport;
  expectations: EditExpectations;
} {
  const bytes = input.slice();
  const expectations: EditExpectations = { allowedParts: () => false };
  report.notes.push(
    'No changes were made: they would have made text no longer fit its box or overlap other text',
  );
  return {
    bytes,
    changes: [],
    report,
    verify: verifyEdit(input, bytes, expectations),
    expectations,
  };
}
