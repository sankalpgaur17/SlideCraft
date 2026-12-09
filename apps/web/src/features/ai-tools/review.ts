import type { AiEdit, ChartPlan, FixItem, FixReport } from '@slidecraft/tools';

/** One proposal in the review list, before and after. */
export interface ReviewItem {
  key: string;
  slide: number;
  /** What changes: "Text", "Title", "Speaker notes", "Alt text" … */
  what: string;
  before: string;
  after: string;
}

/** Unique key of a proposal (ids can repeat across kinds). */
export const editKey = (e: AiEdit): string => `${e.kind}:${e.id}`;
export const chartKey = (p: ChartPlan): string => `chart:${p.tableId}`;

const WHAT: Record<AiEdit['kind'], string> = {
  paragraph: 'Text',
  notes: 'Speaker notes',
  altText: 'Alt text',
};

/** The review list of a run's proposals, in slide order (stable within a slide). */
export function reviewItems(edits: readonly AiEdit[], titles = false): ReviewItem[] {
  return edits
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.slide - b.e.slide || a.i - b.i)
    .map(({ e }) => ({
      key: editKey(e),
      slide: e.slide,
      what: e.kind === 'paragraph' && titles ? 'Title' : WHAT[e.kind],
      before: e.before ?? '',
      after:
        e.kind === 'altText' && e.decorative
          ? 'Marked decorative (screen readers skip it)'
          : (e.after ?? ''),
    }));
}

/** The proposals the user kept ticked, in their original order. */
export function accepted<T>(
  items: readonly T[],
  keyOf: (t: T) => string,
  skipped: ReadonlySet<string>,
): T[] {
  return items.filter((t) => !skipped.has(keyOf(t)));
}

const clip = (t: string, n = 80): string => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** A Kept entry for a proposal the user skipped. */
export function skippedItem(e: AiEdit): FixItem {
  return {
    id: e.id,
    slide: e.slide,
    text: clip(e.before || e.after || ''),
    reason: 'skippedByYou',
    detail: 'Skipped by you: left as it was',
  };
}

export function skippedChart(p: ChartPlan): FixItem {
  return {
    id: p.tableId,
    slide: p.slide,
    text: p.spec.title ?? 'Table',
    reason: 'skippedByYou',
    detail: 'Skipped by you: no chart added',
  };
}

/**
 * The final Fixed / Kept on purpose / Need your call report: Fixed is what the apply step put
 * in the output; Kept is what the run kept back plus what the user skipped; Need your call is
 * what the checks refused (in the run, or when applying), each with its reason.
 */
export function finalReport(
  run: FixReport,
  apply: FixReport,
  skipped: readonly FixItem[],
): FixReport {
  return {
    fixed: apply.fixed,
    kept: [...run.kept, ...skipped],
    unsure: [...run.unsure, ...apply.unsure],
    notes: apply.notes,
  };
}

/** The refused items (the checks said no), for the plain note under the result. */
export const refused = (r: FixReport): FixItem[] =>
  r.unsure.filter((i) => i.reason !== 'skippedByYou');
