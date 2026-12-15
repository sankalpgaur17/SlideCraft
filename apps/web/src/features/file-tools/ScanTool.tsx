'use client';

import Link from 'next/link';
import type { ScanCategory, ScanIssue, ScanSeverity } from '@slidecraft/tools';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';
import { plural } from './messages';
import { SingleFileTool } from './SingleFileTool';
import { Actions, btnPrimary, btnSecondary, Card, Group, StepHeading } from './ui';

export const CATEGORY_LABELS: Record<ScanCategory, string> = {
  typography: 'Typography',
  layout: 'Layout',
  density: 'Text density',
  colour: 'Colour & contrast',
  consistency: 'Consistency',
  accessibility: 'Accessibility',
  hygiene: 'File hygiene',
};

const SEVERITY: Record<ScanSeverity, { label: string; cls: string }> = {
  high: { label: 'High', cls: 'bg-danger-soft text-danger' },
  medium: { label: 'Medium', cls: 'bg-warn-soft text-warn' },
  low: { label: 'Low', cls: 'bg-surface-2 text-muted' },
};

const live = new Map(LIVE_TOOLS.map((t) => [t.slug, t]));

function scoreTone(score: number): string {
  if (score >= 85) return 'text-fixed';
  if (score >= 60) return 'text-warn';
  return 'text-danger';
}

function Issue({ issue }: { issue: ScanIssue }) {
  const s = SEVERITY[issue.severity];
  const fix = issue.fixTool ? live.get(issue.fixTool) : undefined;
  return (
    <li className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-3">
      <span
        className={`inline-flex w-fit shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${s.cls}`}
      >
        {s.label}
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="text-muted">
          {issue.slide === null ? 'Whole deck' : `Slide ${issue.slide}`} ·{' '}
        </span>
        <span className="break-words text-ink">{issue.message}</span>
      </span>
      {fix && (
        <Link
          href={toolHref(fix)}
          className="shrink-0 text-sm font-medium text-brand-text underline-offset-2 hover:underline"
        >
          Fix with {fix.name}
        </Link>
      )}
    </li>
  );
}

export function ScanTool() {
  return (
    <SingleFileTool<null>
      testId="quality-scan-tool"
      autoStart
      initialOptions={null}
      toJob={(file) => ({ tool: 'scan', file })}
      busyLabel="Scanning your deck…"
      doneStatus="Scan finished. Your report is ready."
      privacy="Your file never leaves your device - it is scanned right here in your browser and never changed."
      renderResult={({ name, result, download, reset }) => {
        if (result.summary.tool !== 'scan') return null;
        const r = result.summary.result;
        const byCat = new Map<ScanCategory, ScanIssue[]>();
        for (const i of r.issues) byCat.set(i.category, [...(byCat.get(i.category) ?? []), i]);
        const cats = (Object.keys(CATEGORY_LABELS) as ScanCategory[]).filter((c) => byCat.has(c));
        return (
          <div className="flex flex-col gap-4">
            <Card>
              <p className="text-sm break-all text-muted">
                <span className="font-medium text-ink">{name}</span> · {plural(r.slides, 'slide')}
              </p>
              <div
                className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6"
                data-testid="score-card"
              >
                <p
                  className={`text-5xl font-bold tracking-tight tabular-nums ${scoreTone(r.score)}`}
                >
                  <span data-testid="score">{r.score}</span>
                  <span className="text-xl font-medium text-muted">/100</span>
                </p>
                <div>
                  <StepHeading className="text-xl font-semibold text-ink" testId="result-title">
                    {r.counts.total === 0
                      ? 'No issues found'
                      : `${plural(r.counts.total, 'issue')} found`}
                  </StepHeading>
                  <p className="mt-1 text-sm text-muted">
                    {r.counts.high} high · {r.counts.medium} medium · {r.counts.low} low
                  </p>
                </div>
              </div>
              <Actions>
                {download && (
                  <a
                    href={download.url}
                    download={download.name}
                    className={btnPrimary}
                    data-testid="download"
                    data-cta
                  >
                    Download report
                  </a>
                )}
                <button type="button" onClick={reset} className={btnSecondary}>
                  Scan another file
                </button>
              </Actions>
            </Card>
            {cats.map((c, i) => (
              <Group
                key={c}
                title={CATEGORY_LABELS[c]}
                count={byCat.get(c)!.length}
                open={i === 0}
                testId={`category-${c}`}
              >
                <ul className="divide-y divide-line">
                  {byCat.get(c)!.map((issue, j) => (
                    <Issue key={j} issue={issue} />
                  ))}
                </ul>
              </Group>
            ))}
          </div>
        );
      }}
    />
  );
}
