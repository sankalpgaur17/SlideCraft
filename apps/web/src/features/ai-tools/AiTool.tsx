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
  StartCard,
  StepHeading,
} from '../file-tools/ui';
import { ReportGroups } from '../fix-tools/report';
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
  'Your slide text is sent to our AI to do this. We do not store it, but the free AI models we use first may keep what they receive. Your file stays on your device.';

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
  | {
      step: 'result';
      name: string;
      file: InFile;
      run: Run;
      /** The proposals left out of the current download (none at first: all are applied). */
      applied: Set<string>;
      /** The ticks in Details (may differ from `applied` until the download is updated). */
      skipped: Set<string>;
      report: FixReport;
      count: number;
      download: Download | null;
      after: Uint8Array | null;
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
  /** The inputs that change the result, shown on the card (most tools: none). */
  renderInputs?: (p: AiOptionsProps<Choices<T>>) => ReactNode;
  /** Optional settings, closed under More options (the slide range is added). */
  renderOptions?: (p: AiOptionsProps<Choices<T>>) => ReactNode;
  /** Start card heading: what will happen. */
  heading: string;
  /** Run button: "Tighten text". */
  runLabel: string;
  busyLabel: string;
  /** Result headline for `n` applied: "3 paragraphs tightened". */
  doneTitle: (n: number) => string;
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
    if (state.step === 'result' || state.step === 'pass' || state.step === 'error')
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
      await apply(file, { report, edits, charts, ai }, new Set());
    } catch (e) {
      fail(e);
    }
  };

  /**
   * Applies every checked proposal except the skipped ones, always from the original deck
   * (verified against it in the worker), and shows the result.
   */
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
      release();
      setState({
        step: 'result',
        name: file.name,
        file,
        run: runInfo,
        applied: new Set(skipped),
        skipped: new Set(skipped),
        report: finalReport(runInfo.report, r.summary.report, skippedItems),
        count: r.summary.applied,
        download: urlFor(r.download),
        after: r.download?.bytes ?? null,
      });
    } catch (e) {
      fail(e);
    }
  };

  const reset = () => {
    release();
    setState({ step: 'idle' });
  };

  const optionProps = (st: Extract<State<O>, { step: 'ready' }>): AiOptionsProps<O> => ({
    options: st.options,
    setOptions: (options) => setState((s) => (s.step === 'ready' ? { ...s, options } : s)),
    info: st.info,
  });

  const busy = state.step === 'reading' || state.step === 'running';
  useWindowFileDrop(busy || !gateway ? null : (f) => void choose(f));

  const status =
    state.step === 'reading'
      ? `Reading ${state.name}…`
      : state.step === 'running'
        ? state.label
        : state.step === 'ready'
          ? 'File ready.'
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
        <StartCard
          file={state.file}
          facts={
            state.info
              ? `${plural(state.info.slides, 'slide')} · ${formatSize(state.size)}`
              : formatSize(state.size)
          }
          heading={props.heading}
          startLabel={props.runLabel}
          start={() => void start(state.file, state.options, state.slides)}
          reset={reset}
          testId="ai-options"
          more={
            <>
              {props.renderOptions?.(optionProps(state))}
              {state.info && state.info.slides > 1 && (
                <SlidesField
                  value={state.slides}
                  count={state.info.slides}
                  onChange={(slides) =>
                    setState((s) => (s.step === 'ready' ? { ...s, slides } : s))
                  }
                />
              )}
            </>
          }
          footer={
            <>
              <p data-testid="ai-consent">
                <span className="font-medium text-ink">AI included.</span> {CONSENT}
              </p>
              {usage && (
                <div className="mt-2 flex flex-wrap items-end gap-3">
                  <UsageMeter usage={usage} compact />
                  {usage.percent >= 100 && plan === 'premium' && (
                    <button
                      type="button"
                      className={btnSecondary}
                      onClick={() => setMoreOpen(true)}
                    >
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
            </>
          }
        >
          {props.renderInputs?.(optionProps(state))}
        </StartCard>
      )}
      {state.step === 'result' && (
        <ResultView
          state={state}
          chart={props.tool === 'chart'}
          title={props.doneTitle}
          reset={reset}
          setSkipped={(skipped) => setState((s) => (s.step === 'result' ? { ...s, skipped } : s))}
          update={() => void apply(state.file, state.run, state.skipped)}
        />
      )}
      {state.step === 'soon' && <ComingSoon onReset={reset} />}
      {state.step === 'pass' && (
        <PassNeeded need={need === 'free' ? 'premium' : need} code={state.code} onReset={reset} />
      )}
      {state.step === 'error' && <ErrorView problem={state.problem} onReset={reset} />}
    </div>
  );
}

/**
 * The result: one line, before and after, download, and in Details every applied suggestion
 * with a tick, so a few can be left out ("Update the download" re-applies from the original).
 */
function ResultView({
  state,
  chart,
  title,
  reset,
  setSkipped,
  update,
}: {
  state: Extract<State<unknown>, { step: 'result' }>;
  chart: boolean;
  title: (n: number) => string;
  reset: () => void;
  setSkipped: (s: Set<string>) => void;
  update: () => void;
}) {
  const { run, skipped, applied } = state;
  const items = useMemo(() => reviewItems(run.edits), [run.edits]);
  const keys = chart ? run.charts.map(chartKey) : items.map((i) => i.key);
  const total = keys.length;
  const n = keys.filter((k) => !skipped.has(k)).length;
  const changed = keys.some((k) => skipped.has(k) !== applied.has(k));
  const toggle = (key: string, use: boolean) => {
    const next = new Set(skipped);
    if (use) next.delete(key);
    else next.add(key);
    setSkipped(next);
  };
  const refusedItems = refused(state.report);
  return (
    <DoneCard
      title={state.count ? title(state.count) : 'Nothing was changed'}
      download={state.download}
      label="Download deck"
      onReset={reset}
      resetLabel="Start with another file"
      preview={{ before: state.file.bytes, after: state.after }}
      details={
        <>
          {total > 0 && (
            <div className="rounded-[14px] border border-line bg-surface px-5 py-4">
              <p className="text-sm text-muted">
                Untick a change to leave it out, then update the download. Every change is checked
                again against your original.
              </p>
              {total > 1 && (
                <div className="mt-3 flex gap-2">
                  <button type="button" className={btnSmall} onClick={() => setSkipped(new Set())}>
                    Tick all
                  </button>
                  <button
                    type="button"
                    className={btnSmall}
                    onClick={() => setSkipped(new Set(keys))}
                  >
                    Untick all
                  </button>
                </div>
              )}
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
                          <dd
                            className="break-words whitespace-pre-line text-ink"
                            data-testid="after"
                          >
                            {i.after}
                          </dd>
                        </dl>
                      </ReviewLine>
                    ))}
              </ul>
              <div className="mt-4">
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={update}
                  disabled={!changed || n === 0}
                  data-testid="update-download"
                >
                  {chart
                    ? `Update the download (${plural(n, 'chart')})`
                    : `Update the download (${plural(n, 'change')})`}
                </button>
              </div>
            </div>
          )}
          <ReportGroups report={state.report} titles={AI_GROUP_TITLES} />
          {run.ai.usage.calls > 0 && <p className="text-sm text-muted">{usageLine(run.ai)}</p>}
        </>
      }
    >
      <span data-testid="refused-note">
        {refusedItems.length > 0
          ? `${plural(refusedItems.length, 'item was', 'items were')} refused by our checks and left unchanged (see Details). `
          : ''}
      </span>
      {total === 0
        ? 'Our AI found nothing to change that passed our checks. '
        : 'Every change was checked against your original. '}
      Your original file is unchanged.
    </DoneCard>
  );
}
