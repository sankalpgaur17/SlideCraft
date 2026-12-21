import { verifyEdit } from '@slidecraft/pptx-core';
import type { EditExpectations } from '@slidecraft/pptx-core';
import { fitRegressions, fitSnapshotOf } from '../fit/report.js';
import type { FixItem, FixResult } from './common.js';

function mergeMaps<V>(
  maps: Array<ReadonlyMap<string, V> | undefined>,
  combine: (a: V, b: V) => V = (_, b) => b,
): Map<string, V> | undefined {
  const present = maps.filter((m): m is ReadonlyMap<string, V> => m !== undefined);
  if (!present.length) return undefined;
  const out = new Map<string, V>();
  for (const m of present)
    for (const [k, v] of m) out.set(k, out.has(k) ? combine(out.get(k)!, v) : v);
  return out;
}

const anyOf =
  <A extends unknown[]>(fns: Array<((...a: A) => boolean) | undefined>) =>
  (...a: A): boolean =>
    fns.some((f) => f?.(...a) ?? false);

/**
 * The union of several steps' allowances, for verifying the final output against the
 * original: a later step's value wins for the same id (bounds and fonts merge per field).
 */
export function unionExpectations(list: readonly EditExpectations[]): EditExpectations {
  const pick = <K extends keyof EditExpectations>(k: K) => list.map((e) => e[k]);
  const out: EditExpectations = { allowedParts: anyOf(pick('allowedParts')) };
  const set = <K extends keyof EditExpectations>(k: K, v: EditExpectations[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  set(
    'expectedFonts',
    mergeMaps(pick('expectedFonts'), (a, b) => ({ ...a, ...b })),
  );
  set('expectedSizes', mergeMaps(pick('expectedSizes')));
  set('expectedRunColours', mergeMaps(pick('expectedRunColours')));
  set('expectedFillColours', mergeMaps(pick('expectedFillColours')));
  set('expectedLineColours', mergeMaps(pick('expectedLineColours')));
  set(
    'expectedBounds',
    mergeMaps(pick('expectedBounds'), (a, b) => ({ ...a, ...b })),
  );
  set('expectedText', mergeMaps(pick('expectedText')));
  set('expectedPartText', mergeMaps(pick('expectedPartText')));
  set('expectedAltText', mergeMaps(pick('expectedAltText')));
  set('expectedCrops', mergeMaps(pick('expectedCrops')));
  set(
    'expectedParagraphProps',
    mergeMaps(pick('expectedParagraphProps'), (a, b) => ({ ...a, ...b })),
  );
  set('expectedRtl', mergeMaps(pick('expectedRtl')));
  const deleted = pick('deletedShapes').filter((s) => s !== undefined);
  if (deleted.length) out.deletedShapes = new Set(deleted.flatMap((s) => [...s!]));
  const footers = pick('footerMayChange').filter((f) => f !== undefined);
  if (footers.length) out.footerMayChange = anyOf(footers);
  const footerSteps = list.filter((e) => e.footerMayChange);
  if (footerSteps.length && footerSteps.every((e) => e.footerTypes))
    out.footerTypes = new Set(footerSteps.flatMap((e) => [...e.footerTypes!]));
  if (list.some((e) => e.themeColoursChanged)) out.themeColoursChanged = true;
  const mayGo = pick('partMayGo').filter((f) => f !== undefined);
  if (mayGo.length) out.partMayGo = anyOf(mayGo);
  return out;
}

/** Extra runs of a tool on its own output (see `settleRuns`). */
export const SETTLE_RUNS = 2;

/**
 * Runs a tool again on its own output (`again`, with the AI's first answers replayed, so no new
 * AI call) until it changes nothing, at most `SETTLE_RUNS` times, so that a second run by the
 * user has nothing left to do. A further run is kept only when it is verified against the
 * original with the union of the runs' allowances and makes no text fit worse than the first
 * run did; else the result so far stands. Reports merge: a later run's item replaces an earlier
 * one for the same id; kept and unsure items are the last run's, without the fixed ones.
 */
export function settleRuns<R extends FixResult>(
  input: Uint8Array,
  first: R,
  again: (bytes: Uint8Array) => R,
  /** Ids a further run must not change (the AI chose to keep them): such a run is dropped. */
  frozen: ReadonlySet<string> = new Set(),
): R {
  let cur = first;
  if (!first.changes.length) return cur;
  const allowances: EditExpectations[] = [first.expectations];
  const before = fitSnapshotOf(input);
  const regs = (bytes: Uint8Array) =>
    new Set(fitRegressions(before, fitSnapshotOf(bytes)).map((r) => `${r.shapeId}:${r.kind}`));
  const had = regs(first.bytes);
  for (let k = 0; k < SETTLE_RUNS; k++) {
    let next: R;
    try {
      next = again(cur.bytes);
    } catch {
      break;
    }
    if (!next.changes.length || !next.verify.ok) break;
    if (next.report.fixed.some((f) => frozen.has(f.id))) break;
    const union = unionExpectations([...allowances, next.expectations]);
    const verify = verifyEdit(input, next.bytes, union);
    if (!verify.ok || [...regs(next.bytes)].some((r) => !had.has(r))) break;
    allowances.push(next.expectations);
    const fixed = new Map<string, FixItem>();
    for (const it of [...cur.report.fixed, ...next.report.fixed]) {
      fixed.delete(it.id);
      fixed.set(it.id, it);
    }
    const done = new Set(fixed.keys());
    const merged: R = {
      ...next,
      changes: [...cur.changes, ...next.changes],
      verify,
      expectations: union,
      report: {
        ...cur.report,
        fixed: [...fixed.values()],
        kept: next.report.kept.filter((x) => !done.has(x.id)),
        unsure: next.report.unsure.filter((x) => !done.has(x.id)),
        notes: [...new Set([...cur.report.notes, ...next.report.notes])],
      },
    };
    // the fit check stays the first run's, made against the input
    if (cur.fit) merged.fit = cur.fit;
    else delete merged.fit;
    cur = merged;
  }
  return cur;
}
