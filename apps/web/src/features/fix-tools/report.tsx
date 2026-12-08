'use client';

import type { ReactNode } from 'react';
import type { FixItem, FixReport } from '@slidecraft/tools';
import { Group, Lines } from '../file-tools/ui';

/** Items shown per list; the rest are counted. */
export const MAX_SHOWN = 200;

const where = (slide: number): string => (slide > 0 ? `Slide ${slide}` : 'Whole deck');

/** One report line: where, what and what happened. */
export function itemLine(item: FixItem): ReactNode {
  return (
    <>
      <span className="text-muted">{where(item.slide)}</span>
      {item.text ? (
        <>
          {' · '}
          <span className="font-medium">“{item.text}”</span>
        </>
      ) : null}
      {' - '}
      {item.detail}
    </>
  );
}

/** Lines for a list of items, capped at `max` with a count of the rest. */
export function itemLines(items: readonly FixItem[], max = MAX_SHOWN): ReactNode[] {
  const lines: ReactNode[] = items.slice(0, max).map(itemLine);
  if (items.length > max)
    lines.push(<span className="text-muted">…and {items.length - max} more</span>);
  return lines;
}

export const GROUP_TITLES = {
  fixed: 'Fixed',
  kept: 'Kept on purpose',
  unsure: 'Left for review',
} as const;

const EMPTY = {
  fixed: 'Nothing needed fixing.',
  kept: 'Nothing was kept back.',
  unsure: 'Nothing needs your review.',
} as const;

/** The three review groups of one fixer's report, plus its notes. */
export function ReportGroups({
  report,
  titles = GROUP_TITLES,
}: {
  report: FixReport;
  /** Group headings (the AI tools say "Need your call"). */
  titles?: Record<keyof typeof GROUP_TITLES, string>;
}) {
  return (
    <>
      {(['fixed', 'kept', 'unsure'] as const).map((k) => (
        <Group
          key={k}
          title={titles[k]}
          count={report[k].length}
          open={k === 'fixed' || (k === 'unsure' && report.fixed.length === 0)}
          testId={`group-${k}`}
        >
          <Lines items={itemLines(report[k])} empty={EMPTY[k]} />
        </Group>
      ))}
      {report.notes.length > 0 && (
        <Group title="Notes" count={report.notes.length} testId="group-notes">
          <Lines items={report.notes} empty="" />
        </Group>
      )}
    </>
  );
}

export const plainCount = (r: FixReport): string =>
  `${r.fixed.length} fixed · ${r.kept.length} kept · ${r.unsure.length} for review`;
