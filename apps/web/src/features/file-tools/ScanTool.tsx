'use client';

import Link from 'next/link';
import type {
  ScanCategory,
  ScanDismissal,
  ScanIssue,
  ScanResult,
  ScanSeverity,
} from '@slidecraft/tools';
import { LIVE_TOOLS, toolHref } from '@/lib/tools';
import type { AiCheckOutcome } from '../ai-check/engine';
import { AI_FALLBACK_NOTE, fallbackDetail } from '../ai-check/messages';
import { useScanAi } from '../ai-check/state';
import type { GatewayErrorCode } from '../ai-tools/gateway';
import { plural } from './messages';
import { SingleFileTool } from './SingleFileTool';
import { btnPrimary, btnQuiet, btnSmall, Card, Details, Group, StepHeading } from './ui';

/** Privacy line without AI: nothing leaves the device. */
export const SCAN_PRIVACY =
  'Your file never leaves your device - it is scanned right here in your browser and never changed.';
/** Privacy line when the free AI check is on (a gateway is configured). */
export const SCAN_AI_PRIVACY =
  'Your file stays on your device. Short snippets of slide text, such as flagged words, are sent to our AI to check the findings. We do not store them, but the free AI models we use may keep what they receive.';

/** "AI checked 12 findings, dismissed 3." (or that nothing needed a second look). */
export function scanAiLine(result: ScanResult): string {
  const looked = result.ai?.looked ?? 0;
  if (looked === 0) return 'AI check: nothing needed a second look.';
  return `AI checked ${plural(looked, 'finding')}, dismissed ${result.ai?.dismissed ?? 0}.`;
}

/** A dismissed finding as one line: where, what and the AI's reason. */
export function dismissedLine(d: ScanDismissal): string {
  const where = d.issue.slide === null ? 'Whole deck' : `Slide ${d.issue.slide}`;
  return `${where} · ${d.issue.message} - ${d.reason}`;
}

/**
 * What the AI check did on this scan: the line and the dismissed findings, or the calm
 * rules-only note when the AI was not available (also when the page found the gateway off).
 */
function ScanAiResult({
  result,
  outcome,
  offCode,
}: {
  result: ScanResult;
  outcome: AiCheckOutcome | undefined;
  /** The page found the gateway closed or unreachable before the scan. */
  offCode: GatewayErrorCode | null | undefined;
}) {
  if (!outcome && offCode === undefined) return null;
  if (!outcome || outcome.status === 'fallback')
    return (
      <Card className="py-4">
        <div data-testid="scan-ai" data-status="fallback">
          <p className="font-medium text-ink">{AI_FALLBACK_NOTE}</p>
          <p className="mt-1 text-sm text-muted">
            {fallbackDetail(outcome ? outcome.code : (offCode ?? null), outcome?.limit)}
          </p>
        </div>
      </Card>
    );
  const dismissed = result.dismissed ?? [];
  return (
    <>
      <Card className="py-4">
        <div data-testid="scan-ai" data-status="used">
          <p className="font-medium text-ink" data-testid="scan-ai-line">
            {scanAiLine(result)}
          </p>
          <p className="mt-1 text-sm text-muted">
            Our rules found the issues and our AI checked them, so names, brands and deliberate
            design choices are not counted.
          </p>
        </div>
      </Card>
      {dismissed.length > 0 && (
        <Group
          title="Checked by AI: not a problem"
          count={dismissed.length}
          testId="scan-dismissed"
        >
          <ul className="divide-y divide-line">
            {dismissed.map((d, i) => (
              <li key={i} className="py-3 text-sm break-words text-ink first:pt-0 last:pb-0">
                {dismissedLine(d)}
              </li>
            ))}
          </ul>
        </Group>
      )}
    </>
  );
}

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

const RANK: Record<ScanSeverity, number> = { high: 0, medium: 1, low: 2 };

/** The live tools that fix the most serious findings first, at most three. */
export function fixToolsFor(issues: readonly ScanIssue[]) {
  const seen = new Set<string>();
  const out: (typeof LIVE_TOOLS)[number][] = [];
  for (const i of [...issues].sort((a, b) => RANK[a.severity] - RANK[b.severity])) {
    const t = i.fixTool ? live.get(i.fixTool) : undefined;
    if (!t || seen.has(t.slug)) continue;
    seen.add(t.slug);
    out.push(t);
    if (out.length === 3) break;
  }
  return out;
}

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
  const scanAi = useScanAi();
  return (
    <SingleFileTool<null>
      testId="quality-scan-tool"
      autoStart
      initialOptions={null}
      toJob={(file) => ({ tool: 'scan', file })}
      gateway={scanAi.gateway}
      busyLabel="Scanning your deck…"
      doneStatus="Scan finished. Your report is ready."
      privacy={scanAi.available ? SCAN_AI_PRIVACY : SCAN_PRIVACY}
      renderResult={({ name, result, download, reset }) => {
        if (result.summary.tool !== 'scan') return null;
        const r = result.summary.result;
        const aiCheck = result.summary.aiCheck;
        // a configured gateway that was off when the scan ran: the calm note, rules only
        const offCode =
          !aiCheck && scanAi.available && scanAi.status === 'off' ? scanAi.offCode : undefined;
        const byCat = new Map<ScanCategory, ScanIssue[]>();
        for (const i of r.issues) byCat.set(i.category, [...(byCat.get(i.category) ?? []), i]);
        const cats = (Object.keys(CATEGORY_LABELS) as ScanCategory[]).filter((c) => byCat.has(c));
        const fixes = fixToolsFor(r.issues);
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
              {fixes.length > 0 && (
                <div className="mt-4" data-testid="scan-fixes">
                  <p className="text-sm font-medium text-ink">Fix it in one click</p>
                  <ul className="mt-1.5 flex flex-wrap gap-2">
                    {fixes.map((t) => (
                      <li key={t.slug}>
                        <Link href={toolHref(t)} className={btnSmall}>
                          {t.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                {download && (
                  <a
                    href={download.url}
                    download={download.name}
                    className={`${btnPrimary} btn-lg w-full sm:w-auto`}
                    data-testid="download"
                    data-cta
                  >
                    Download report
                  </a>
                )}
                <button type="button" onClick={reset} className={btnQuiet}>
                  Scan another file
                </button>
              </div>
              <Details>
                <ScanAiResult result={r} outcome={aiCheck} offCode={offCode} />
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
              </Details>
            </Card>
          </div>
        );
      }}
    />
  );
}
