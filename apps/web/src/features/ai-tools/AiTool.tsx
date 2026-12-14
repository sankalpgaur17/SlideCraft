'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AiEdit, AiRunInfo, ChartPlan, FixReport } from '@slidecraft/tools';
import { DropZone } from '@/components/DropZone';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { EngineError } from '../file-tools/client';
import type { Progress } from '../file-tools/client';
import { checkDeck, formatSize, plural, problemFor } from '../file-tools/messages';
import type { Problem } from '../file-tools/messages';
import type { DeckInfo, InFile } from '../file-tools/protocol';
import { useStepFocus, useToolClient } from '../file-tools/SingleFileTool';
import type { Download } from '../file-tools/SingleFileTool';
import {
  Actions,
  btnPrimary,
  btnSecondary,
  btnSmall,
  Busy,
  Card,
  DoneCard,
  ErrorView,
  FileLine,
  Group,
  Lines,
  StepHeading,
} from '../file-tools/ui';
import { itemLines, ReportGroups } from '../fix-tools/report';
import { ChartPreview } from './ChartPreview';
import { useAccess } from '../pass/access';
import { PassNeeded, UpgradeDialog, usePagePlan, usePassUsage, UsageMeter } from '../pass/ui';
import { gatewayConfig } from './config';
import type { GatewayConfig } from './gateway';
import type { AiChoices, AiToolName, SlideRange } from './protocol';
import {
  accepted,
  chartKey,
  editKey,
  finalReport,
  refused,
  reviewItems,
  skippedChart,
  skippedItem,
} from './review';

/** Shown on every AI page (plain; never "files never leave your device"). */
export const CONSENT =
  'Your slide text (and pictures, for Alt text) is sent to our AI to do this. It is not stored. Your file stays on your device.';

export const AI_GROUP_TITLES = {
  fixed: 'Fixed',
  kept: 'Kept on purpose',
  unsure: 'Need your call',
} as const;

type Choices<T extends AiToolName> = Omit<Extract<AiChoices, { tool: T }>, 'tool' | 'slides'>;

interface Run {
  report: FixReport;
  edits: AiEdit[];
  charts: ChartPlan[];
  ai: AiRunInfo;
}

type State<O> =
  | { step: 'idle' }
  | { step: 'reading'; name: string }
  | {
      step: 'ready';
      file: InFile;
      size: number;
      info: DeckInfo | null;
      options: O;
      slides: SlideRange;
    }
  | { step: 'running'; name: string; progress: Progress | null; label: string }
  | { step: 'review'; file: InFile; run: Run; skipped: Set<string> }
  | {
      step: 'result';
      name: string;
      report: FixReport;
      applied: number;
      download: Download | null;
      ai: AiRunInfo;
    }
  | { step: 'soon' }
  | { step: 'pass'; code: PassCode }
  | { step: 'error'; problem: Problem };

type PassCode = 'PASS_REQUIRED' | 'PLAN_TOO_LOW' | 'PASS_EXPIRED';
const PASS_CODES: ReadonlySet<string> = new Set<PassCode>([
  'PASS_REQUIRED',
  'PLAN_TOO_LOW',
  'PASS_EXPIRED',
]);

export interface AiOptionsProps<O> {
  options: O;
  setOptions: (o: O) => void;
  info: DeckInfo | null;
}

interface Props<T extends AiToolName> {
  tool: T;
  testId: string;
  initialOptions: Choices<T>;
  renderOptions: (p: AiOptionsProps<Choices<T>>) => ReactNode;
  /** Options card heading. */
  heading: string;
  /** Run button: "Tighten text". */
  runLabel: string;
  busyLabel: string;
  /** Review headline for `n` proposals: "3 shorter versions to review". */
  reviewTitle: (n: number) => string;
  /** Result headline for `n` applied: "3 paragraphs tightened". */
  doneTitle: (n: number) => string;
  /** What the review item calls a change ("Title" for Better titles). */
  titles?: boolean;
}

const usageLine = (ai: AiRunInfo): string =>
  ai.usage.calls > 0
    ? `Our AI was asked ${plural(ai.usage.calls, 'time')} (${(ai.usage.inputTokens + ai.usage.outputTokens).toLocaleString('en-US')} tokens).`
    : '';

/** The calm panel shown while AI is not switched on (nothing is sent anywhere). */
export function ComingSoon({ onReset }: { onReset?: () => void }) {
  return (
    <Card>
      <div data-testid="ai-coming-soon">
        <p className="inline-flex items-center gap-1.5 text-sm text-muted">
          <span className="rounded border border-line px-1.5 text-xs font-medium">AI</span>
          Coming soon
        </p>
        <StepHeading className="mt-1 text-xl font-semibold text-ink">
          AI tools are coming soon
        </StepHeading>
        <p className="mt-2 text-muted">
          This tool is built and tested, and our AI is being switched on. Until then it does not run
          and nothing is sent anywhere. The free tools already work, right in your browser.
        </p>
        <Actions>
          <Link href="/#tools" className={btnPrimary}>
            See the free tools
          </Link>
          {onReset && (
            <button type="button" onClick={onReset} className={btnSecondary}>
              Choose another file
            </button>
          )}
        </Actions>
      </div>
    </Card>
  );
}

/** Slide range picker: all slides, or from / to. */
export function SlidesField({
  value,
  onChange,
  count,
}: {
  value: SlideRange;
  onChange: (r: SlideRange) => void;
  count: number;
}) {
  const clamp = (n: number) => Math.min(Math.max(1, Math.round(n) || 1), Math.max(1, count));
  const range = value.all ? { from: 1, to: count } : value;
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">Slides</legend>
      <div className="mt-2 flex flex-col gap-2">
        <label className="flex items-center gap-3">
          <input
            type="radio"
            name="slides"
            checked={value.all}
            onChange={() => onChange({ all: true })}
            className="h-4 w-4 accent-brand"
          />
          <span className="font-medium text-ink">All slides</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-3">
            <input
              type="radio"
              name="slides"
              checked={!value.all}
              onChange={() => onChange({ all: false, from: range.from, to: range.to })}
              className="h-4 w-4 accent-brand"
            />
            <span className="font-medium text-ink">Slides</span>
          </label>
          <input
            type="number"
            aria-label="From slide"
            min={1}
            max={count}
            value={range.from}
            onChange={(e) => onChange({ all: false, from: clamp(+e.target.value), to: range.to })}
            className="w-16 rounded-md border border-line bg-surface px-2 py-1 text-right text-ink tabular-nums"
          />
          <span className="text-muted">to</span>
          <input
            type="number"
            aria-label="To slide"
            min={1}
            max={count}
            value={range.to}
            onChange={(e) => onChange({ all: false, from: range.from, to: clamp(+e.target.value) })}
            className="w-16 rounded-md border border-line bg-surface px-2 py-1 text-right text-ink tabular-nums"
          />
        </div>
      </div>
    </fieldset>
  );
}

function ReviewLine({
  checked,
  onChange,
  where,
  children,
  testId,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  where: string;
  children: ReactNode;
  testId: string;
}) {
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0" data-testid={testId}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={`Use this change (${where})`}
        className="mt-1 h-4 w-4 shrink-0 accent-brand"
      />
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-muted">{where}</p>
        {children}
      </div>
    </li>
  );
}

const typeName = (p: ChartPlan) =>
  `${p.spec.chartType[0]!.toUpperCase()}${p.spec.chartType.slice(1)} chart`;

/**
 * The shared AI tool page: drop a deck, choose options, ask the AI (in the worker, through the
 * gateway), review each checked proposal before and after with accept / skip, apply the
 * accepted ones (verified against the original in the worker) and download the copy.
 */
export function AiTool<T extends AiToolName>(props: Props<T>) {
  type O = Choices<T>;
  const [state, setState] = useState<State<O>>({ step: 'idle' });
  const [gateway, setGateway] = useState<GatewayConfig | null | undefined>(undefined);
  const { run, urlFor, release } = useToolClient();
  const root = useStepFocus(state.step);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => setGateway(gatewayConfig()), []);
  const need = usePagePlan();
  const { access } = useAccess(need);
  // the meter by the Run button, read again after every AI run
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (state.step === 'review' || state.step === 'pass' || state.step === 'error')
      setAsked((n) => n + 1);
  }, [state.step]);
  const { usage, plan } = usePassUsage(asked);
  const [moreOpen, setMoreOpen] = useState(false);

  const fail = (e: unknown) => {
    if (e instanceof EngineError && e.code === 'AI_NOT_SWITCHED_ON') setState({ step: 'soon' });
    else if (e instanceof EngineError && e.code && PASS_CODES.has(e.code))
      setState({ step: 'pass', code: e.code as PassCode });
    else
      setState({
        step: 'error',
        problem: e instanceof EngineError ? problemFor(e.code, e.message) : problemFor(null),
      });
  };

  const choose = useCallback(
    async (f: File) => {
      release();
      const problem = checkDeck(f);
      if (problem) return setState({ step: 'error', problem });
      setState({ step: 'reading', name: f.name });
      try {
        const file = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
        const r = await run({ tool: 'inspect', file });
        const info = r.summary.tool === 'inspect' ? r.summary.info : null;
        setState({
          step: 'ready',
          file,
          size: f.size,
          info,
          options: latest.current.initialOptions,
          slides: { all: true },
        });
      } catch (e) {
        fail(e);
      }
    },
    [release, run],
  );

  const start = async (file: InFile, options: O, slides: SlideRange) => {
    if (!gateway) return setState({ step: 'soon' });
    // paywall on and no pass of the needed plan: ask nothing (the gateway would refuse anyway)
    if (access === 'locked') return setState({ step: 'pass', code: 'PASS_REQUIRED' });
    setState({ step: 'running', name: file.name, progress: null, label: props.busyLabel });
    try {
      const choices = { ...options, tool: props.tool, slides } as unknown as AiChoices;
      const r = await run({ tool: 'ai', file, choices, gateway }, (progress) =>
        setState((s) => (s.step === 'running' ? { ...s, progress } : s)),
      );
      if (r.summary.tool !== 'ai') throw new EngineError(null, 'Unexpected answer');
      const { report, edits, charts, ai } = r.summary;
      setState({ step: 'review', file, run: { report, edits, charts, ai }, skipped: new Set() });
    } catch (e) {
      fail(e);
    }
  };

  const apply = async (file: InFile, runInfo: Run, skipped: Set<string>) => {
    const edits = accepted(runInfo.edits, editKey, skipped);
    const charts = accepted(runInfo.charts, chartKey, skipped);
    const skippedItems = [
      ...runInfo.edits.filter((e) => skipped.has(editKey(e))).map(skippedItem),
      ...runInfo.charts.filter((c) => skipped.has(chartKey(c))).map(skippedChart),
    ];
    setState({ step: 'running', name: file.name, progress: null, label: 'Applying and checking…' });
    try {
      const r = await run(
        props.tool === 'chart'
          ? { tool: 'chartApply', file, plans: charts }
          : {
              tool: 'aiApply',
              file,
              aiTool: props.tool as Exclude<AiToolName, 'chart'>,
              edits,
            },
      );
      if (r.summary.tool !== 'aiApply') throw new EngineError(null, 'Unexpected answer');
      setState({
        step: 'result',
        name: file.name,
        report: finalReport(runInfo.report, r.summary.report, skippedItems),
        applied: r.summary.applied,
        download: urlFor(r.download),
        ai: runInfo.ai,
      });
    } catch (e) {
      fail(e);
    }
  };

  const reset = () => {
    release();
    setState({ step: 'idle' });
  };

  const busy = state.step === 'reading' || state.step === 'running';
  useWindowFileDrop(busy || !gateway ? null : (f) => void choose(f));

  const status =
    state.step === 'reading'
      ? `Reading ${state.name}…`
      : state.step === 'running'
        ? state.label
        : state.step === 'ready'
          ? 'File ready. Choose your options.'
          : state.step === 'review'
            ? 'Suggestions ready. Review them before applying.'
            : state.step === 'result'
              ? 'Changes applied. Your file is ready to download.'
              : state.step === 'soon'
                ? 'AI tools are coming soon.'
                : state.step === 'pass'
                  ? 'This tool needs a pass.'
                  : state.step === 'error'
                    ? state.problem.title
                    : '';

  return (
    <div ref={root} data-testid={props.testId} data-step={state.step}>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {state.step === 'idle' &&
        (gateway === null ? (
          <ComingSoon />
        ) : (
          <>
            <DropZone onFile={(f) => void choose(f)} disabled={gateway === undefined} />
            <p className="mt-2 text-sm text-muted" data-testid="ai-consent">
              {CONSENT}
            </p>
          </>
        ))}
      {state.step === 'reading' && <Busy label="Reading your file…" name={state.name} />}
      {state.step === 'running' && (
        <Busy label={state.label} name={state.name} progress={state.progress} />
      )}
      {state.step === 'ready' && (
        <Card>
          <FileLine
            name={state.file.name}
            facts={
              state.info
                ? `${plural(state.info.slides, 'slide')} · ${formatSize(state.size)}`
                : formatSize(state.size)
            }
          />
          <StepHeading className="mt-3 text-lg font-semibold text-ink">{props.heading}</StepHeading>
          <div className="mt-4 flex flex-col gap-4" data-testid="ai-options">
            {props.renderOptions({
              options: state.options,
              setOptions: (options) =>
                setState((s) => (s.step === 'ready' ? { ...s, options } : s)),
              info: state.info,
            })}
            {state.info && state.info.slides > 1 && (
              <SlidesField
                value={state.slides}
                count={state.info.slides}
                onChange={(slides) => setState((s) => (s.step === 'ready' ? { ...s, slides } : s))}
              />
            )}
          </div>
          <p className="mt-4 text-sm text-muted" data-testid="ai-consent">
            {CONSENT} You review every suggestion before anything changes, and you get a copy: your
            original file is never changed.
          </p>
          {usage && (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <UsageMeter usage={usage} compact />
              {usage.percent >= 100 && plan === 'premium' && (
                <button type="button" className={btnSecondary} onClick={() => setMoreOpen(true)}>
                  Get more AI with Max
                </button>
              )}
            </div>
          )}
          <UpgradeDialog
            open={moreOpen}
            onClose={() => setMoreOpen(false)}
            need="max"
            title="More AI with Max"
            lead="Max allows about two and a half times as much AI as Premium, in every window."
            usage={usage}
          />
          <Actions>
            <button
              type="button"
              className={btnPrimary}
              onClick={() => void start(state.file, state.options, state.slides)}
            >
              {props.runLabel}
            </button>
            <button type="button" onClick={reset} className={btnSecondary}>
              Choose another file
            </button>
          </Actions>
        </Card>
      )}
      {state.step === 'review' && (
        <ReviewView
          state={state}
          titles={props.titles ?? false}
          chart={props.tool === 'chart'}
          title={props.reviewTitle}
          setSkipped={(skipped) => setState((s) => (s.step === 'review' ? { ...s, skipped } : s))}
          apply={() => void apply(state.file, state.run, state.skipped)}
          reset={reset}
        />
      )}
      {state.step === 'result' && (
        <ResultView state={state} title={props.doneTitle} reset={reset} />
      )}
      {state.step === 'soon' && <ComingSoon onReset={reset} />}
      {state.step === 'pass' && (
        <PassNeeded need={need === 'free' ? 'premium' : need} code={state.code} onReset={reset} />
      )}
      {state.step === 'error' && <ErrorView problem={state.problem} onReset={reset} />}
    </div>
  );
}

function ReviewView({
  state,
  titles,
  chart,
  title,
  setSkipped,
  apply,
  reset,
}: {
  state: Extract<State<unknown>, { step: 'review' }>;
  titles: boolean;
  chart: boolean;
  title: (n: number) => string;
  setSkipped: (s: Set<string>) => void;
  apply: () => void;
  reset: () => void;
}) {
  const { run, skipped } = state;
  const items = useMemo(() => reviewItems(run.edits, titles), [run.edits, titles]);
  const keys = chart ? run.charts.map(chartKey) : items.map((i) => i.key);
  const n = keys.filter((k) => !skipped.has(k)).length;
  const toggle = (key: string, use: boolean) => {
    const next = new Set(skipped);
    if (use) next.delete(key);
    else next.add(key);
    setSkipped(next);
  };
  const refusedItems = refused(run.report);
  const total = keys.length;
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <FileLine name={state.file.name} />
        <StepHeading className="mt-1 text-xl font-semibold text-ink" testId="review-title">
          {total ? title(total) : 'No changes suggested'}
        </StepHeading>
        <p className="mt-2 text-muted">
          {total
            ? 'Untick any suggestion you don’t want. Nothing changes until you apply, and every change is checked again.'
            : 'Our AI found nothing to change that passed our checks. Your file is unchanged.'}
          {refusedItems.length > 0 &&
            ` ${plural(refusedItems.length, 'suggestion was', 'suggestions were')} refused by our checks and left unchanged (see Need your call).`}
        </p>
        {total > 1 && (
          <div className="mt-3 flex gap-2">
            <button type="button" className={btnSmall} onClick={() => setSkipped(new Set())}>
              Tick all
            </button>
            <button type="button" className={btnSmall} onClick={() => setSkipped(new Set(keys))}>
              Untick all
            </button>
          </div>
        )}
        {total > 0 && (
          <ul
            className="mt-4 divide-y divide-line border-t border-line pt-4"
            data-testid="review-list"
          >
            {chart
              ? run.charts.map((p) => (
                  <ReviewLine
                    key={chartKey(p)}
                    testId="review-item"
                    checked={!skipped.has(chartKey(p))}
                    onChange={(v) => toggle(chartKey(p), v)}
                    where={`Slide ${p.slide} · ${typeName(p)}${p.replacedTable ? ' in place of the table' : ' next to the table'}`}
                  >
                    <p className="font-medium text-ink">
                      {p.spec.title || 'Chart without a title'}
                    </p>
                    <ChartPreview spec={p.spec} testId="chart-preview" />
                    {p.reason && <p className="mt-1 text-muted">Why: {p.reason}</p>}
                  </ReviewLine>
                ))
              : items.map((i) => (
                  <ReviewLine
                    key={i.key}
                    testId="review-item"
                    checked={!skipped.has(i.key)}
                    onChange={(v) => toggle(i.key, v)}
                    where={`Slide ${i.slide} · ${i.what}`}
                  >
                    <dl className="mt-1 grid gap-1 sm:grid-cols-[4rem_1fr]">
                      <dt className="text-muted">Before</dt>
                      <dd
                        className="break-words whitespace-pre-line text-muted"
                        data-testid="before"
                      >
                        {i.before || '(none)'}
                      </dd>
                      <dt className="text-muted">After</dt>
                      <dd className="break-words whitespace-pre-line text-ink" data-testid="after">
                        {i.after}
                      </dd>
                    </dl>
                  </ReviewLine>
                ))}
          </ul>
        )}
        <Actions>
          {total > 0 && (
            <button type="button" className={btnPrimary} onClick={apply} disabled={n === 0}>
              {chart ? `Add ${plural(n, 'chart')}` : `Apply ${plural(n, 'change')}`}
            </button>
          )}
          <button type="button" onClick={reset} className={btnSecondary}>
            Start over
          </button>
        </Actions>
        {run.ai.usage.calls > 0 && <p className="mt-3 text-sm text-muted">{usageLine(run.ai)}</p>}
      </Card>
      {run.report.unsure.length > 0 && (
        <Group
          title={AI_GROUP_TITLES.unsure}
          count={run.report.unsure.length}
          open={total === 0}
          testId="group-unsure"
        >
          <Lines items={itemLines(run.report.unsure)} empty="" />
        </Group>
      )}
      {run.report.kept.length > 0 && (
        <Group title={AI_GROUP_TITLES.kept} count={run.report.kept.length} testId="group-kept">
          <Lines items={itemLines(run.report.kept)} empty="" />
        </Group>
      )}
    </div>
  );
}

function ResultView({
  state,
  title,
  reset,
}: {
  state: Extract<State<unknown>, { step: 'result' }>;
  title: (n: number) => string;
  reset: () => void;
}) {
  const refusedItems = refused(state.report);
  return (
    <div className="flex flex-col gap-4">
      <DoneCard
        title={state.applied ? title(state.applied) : 'Nothing was changed'}
        download={state.download}
        label="Download deck"
        onReset={reset}
        resetLabel="Start with another file"
      >
        <span data-testid="refused-note">
          {refusedItems.length > 0
            ? `${plural(refusedItems.length, 'item was', 'items were')} refused by our checks and left unchanged; the reasons are under Need your call. `
            : ''}
        </span>
        Every change was checked against your original, which is unchanged. {usageLine(state.ai)}
      </DoneCard>
      <ReportGroups report={state.report} titles={AI_GROUP_TITLES} />
    </div>
  );
}
