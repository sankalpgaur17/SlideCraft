'use client';

import type { AiReport, ProAiReport } from '@slidecraft/tools';
import { Card, Group, Lines } from '../file-tools/ui';
import type { AiCheckOutcome } from './engine';
import {
  AI_FALLBACK_NOTE,
  aiCheckLine,
  decisionLine,
  fallbackDetail,
  madeDecisions,
  revertedLine,
} from './messages';
import { AI_CHECK_CONSENT, aiCheckOffLine } from './state';
import type { AiCheckState } from './state';

/** Decisions listed in the card; the rest are counted. */
const MAX_DECISIONS = 100;

/**
 * The AI line of a fix or check page: always on with Premium and Max, so there is no switch,
 * just one quiet line saying so and what is sent. Renders nothing when no gateway is configured
 * (the page is rules-only and calls nothing), and a calm line instead when the gateway is not
 * open for this browser.
 */
export function AiCheckSwitch({ ai }: { ai: AiCheckState | null | undefined }) {
  if (!ai?.available) return null;
  if (ai.status === 'off')
    return (
      <p className="text-sm text-muted" data-testid="ai-check">
        <span data-testid="ai-check-off">{aiCheckOffLine(ai.offCode)}</span>
      </p>
    );
  return (
    <p className="text-sm text-muted" data-testid="ai-check">
      <span
        className="inline-flex items-center gap-1 font-medium text-ink"
        data-testid="ai-check-on"
      >
        <svg
          viewBox="0 0 16 16"
          className="h-3 w-3 text-brand-text"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M8 0l1.8 5.2L15 7l-5.2 1.8L8 14l-1.8-5.2L1 7l5.2-1.8z" />
        </svg>
        AI included.
      </span>{' '}
      <span data-testid="ai-consent">{AI_CHECK_CONSENT}</span>
    </p>
  );
}

/**
 * What the AI check did on this run: the calm rules-only note when it was not available, else
 * the one-line summary, the decisions with the AI's reasons and, for Make it professional, the
 * AI's summary and the steps it undid. Renders nothing when the AI check was off.
 */
export function AiCheckResult({
  outcome,
  report,
}: {
  outcome: AiCheckOutcome | undefined;
  report: AiReport | ProAiReport | undefined;
}) {
  if (!outcome) return null;
  if (outcome.status === 'fallback')
    return (
      <Card className="py-4">
        <div data-testid="ai-check-result" data-status="fallback">
          <p className="font-medium text-ink">{AI_FALLBACK_NOTE}</p>
          <p className="mt-1 text-sm text-muted">{fallbackDetail(outcome.code, outcome.limit)}</p>
        </div>
      </Card>
    );
  const decisions = madeDecisions(report);
  const pro = report && 'summary' in report ? report : null;
  const lines = decisions.slice(0, MAX_DECISIONS).map(decisionLine);
  if (decisions.length > MAX_DECISIONS) lines.push(`…and ${decisions.length - MAX_DECISIONS} more`);
  return (
    <>
      <Card className="py-4">
        <div data-testid="ai-check-result" data-status="used">
          <p className="font-medium text-ink" data-testid="ai-check-line">
            {aiCheckLine(report)}
          </p>
          {pro?.summary ? (
            <p className="mt-2 text-sm text-ink" data-testid="ai-summary">
              {pro.summary}
            </p>
          ) : null}
          {pro && pro.reverted.length > 0 && (
            <div className="mt-3" data-testid="ai-reverted">
              <p className="text-sm font-medium text-ink">Steps the AI review undid</p>
              <ul className="mt-1 flex flex-col gap-1 text-sm text-ink">
                {pro.reverted.map((r) => (
                  <li key={r.step}>{revertedLine(r)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Card>
      {decisions.length > 0 && (
        <Group title="AI decisions" count={decisions.length} testId="group-ai">
          <Lines items={lines} empty="" />
        </Group>
      )}
    </>
  );
}
