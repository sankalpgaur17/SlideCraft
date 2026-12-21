'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DropZone } from '@/components/DropZone';
import { takePendingFile } from '@/lib/pending-file';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { AiCheckResult } from '../ai-check/AiCheck';
import { useAiCheck } from '../ai-check/state';
import type { AiCheckState } from '../ai-check/state';
import type { GatewayConfig } from '../ai-tools/gateway';
import { createToolClient, EngineError } from './client';
import type { Progress, ToolClient } from './client';
import { aiReportOf } from './ai-report';
import { checkDeck, checkPdf, PDF_ACCEPT, problemFor } from './messages';
import type { Problem } from './messages';
import type { DeckInfo, InFile, InspectExtra, OutFile, ToolJob, ToolResult } from './protocol';
import { Busy, ErrorView } from './ui';

export interface Download {
  url: string;
  name: string;
  size: number;
}

export const problemOf = (e: unknown): Problem =>
  e instanceof EngineError ? problemFor(e.code, e.message) : problemFor(null);

/** One worker per page plus the object URLs of its downloads, released on unmount. */
export function useToolClient() {
  const client = useRef<ToolClient | null>(null);
  const urls = useRef<string[]>([]);
  const release = useCallback(() => {
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current = [];
  }, []);
  useEffect(
    () => () => {
      client.current?.terminate();
      client.current = null;
      release();
    },
    [release],
  );
  const run = useCallback(
    (job: ToolJob, onProgress?: (p: Progress) => void) =>
      (client.current ??= createToolClient()).run(job, onProgress),
    [],
  );
  const urlFor = useCallback((out: OutFile | null): Download | null => {
    if (!out) return null;
    const blob = new Blob([out.bytes as Uint8Array<ArrayBuffer>], { type: out.mime });
    const url = URL.createObjectURL(blob);
    urls.current.push(url);
    return { url, name: out.name, size: blob.size };
  }, []);
  return { run, urlFor, release };
}

/** Moves focus to the new step's heading, so keyboard and screen-reader users follow along. */
export function useStepFocus(step: string) {
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    root.current?.querySelector<HTMLElement>('[data-focus-heading]')?.focus();
  }, [step]);
  return root;
}

type State<O> =
  | { step: 'idle' }
  | { step: 'reading'; name: string }
  | { step: 'ready'; file: InFile; size: number; info: DeckInfo | null; options: O }
  | { step: 'running'; name: string; progress: Progress | null }
  | {
      step: 'result';
      name: string;
      before: Uint8Array;
      result: ToolResult;
      download: Download | null;
    }
  | { step: 'error'; problem: Problem };

export interface OptionsProps<O> {
  file: { name: string; size: number };
  info: DeckInfo | null;
  options: O;
  setOptions: (o: O) => void;
  start: () => void;
  reset: () => void;
  /** The AI check switch (null when the page has none); pass it to `OptionsCard`. */
  ai: AiCheckState | null;
}

export interface ResultProps {
  name: string;
  result: ToolResult;
  download: Download | null;
  reset: () => void;
  /** The original deck and the output deck (null when the output is not a deck). */
  preview: Preview;
  /** What the AI check did on this run, for the Details (null when it was off). */
  aiDetails: ReactNode;
}

/** The before and after bytes of a run. */
export interface Preview {
  before: Uint8Array | null;
  after: Uint8Array | null;
}

const DECK_OUT = /\.(pptx|potx|ppsx|pptm)$/i;

/** The preview pair of a result: only when the tool's output is a deck. */
export const previewOf = (before: Uint8Array, out: OutFile | null): Preview => ({
  before,
  after: out && DECK_OUT.test(out.name) ? out.bytes : null,
});

interface Props<O> {
  testId: string;
  input?: 'deck' | 'pdf';
  /** Read the deck first (slide count, sections) to show with the options. */
  inspect?: boolean;
  /** Extra facts to read with the deck (fonts, footer). */
  inspectExtras?: InspectExtra[];
  /** Start with a file handed over from the home page, if there is one. */
  takePending?: boolean;
  /** Run as soon as a file is chosen (no options step). */
  autoStart?: boolean;
  /** The page offers the AI check (shown only when a gateway is configured). */
  aiCheck?: boolean;
  /**
   * The page's own AI gateway for every run (the Quality scan's free check); null: none. When
   * set (even null) it replaces the AI check switch's gateway.
   */
  gateway?: GatewayConfig | null;
  initialOptions: O;
  toJob: (file: InFile, options: O) => ToolJob;
  renderOptions?: (p: OptionsProps<O>) => ReactNode;
  renderResult: (p: ResultProps) => ReactNode;
  busyLabel: string;
  doneStatus: string;
  privacy: string;
  dropTitle?: string;
}

/** Drop a file → (options) → run in the worker with progress → result + download. */
export function SingleFileTool<O>(props: Props<O>) {
  const { input = 'deck', inspect = true } = props;
  const [state, setState] = useState<State<O>>({ step: 'idle' });
  const { run, urlFor, release } = useToolClient();
  const root = useStepFocus(state.step);
  const aiState = useAiCheck();
  const ai = props.aiCheck ? aiState : null;
  const latest = useRef(props);
  const pageGateway = (): GatewayConfig | null =>
    props.gateway !== undefined ? props.gateway : (ai?.gateway ?? null);
  const gateway = useRef(pageGateway());
  useEffect(() => {
    latest.current = props;
    gateway.current = pageGateway();
  });

  const execute = useCallback(
    async (file: InFile, options: O) => {
      setState({ step: 'running', name: file.name, progress: null });
      try {
        const job = latest.current.toJob(file, options);
        const g = gateway.current;
        const result = await run(g ? { ...job, gateway: g } : job, (progress) =>
          setState((s) => (s.step === 'running' ? { ...s, progress } : s)),
        );
        setState({
          step: 'result',
          name: file.name,
          before: file.bytes,
          result,
          download: urlFor(result.download),
        });
      } catch (e) {
        setState({ step: 'error', problem: problemOf(e) });
      }
    },
    [run, urlFor],
  );

  const choose = useCallback(
    async (f: File) => {
      release();
      const problem = input === 'pdf' ? checkPdf(f) : checkDeck(f);
      if (problem) return setState({ step: 'error', problem });
      setState({ step: 'reading', name: f.name });
      try {
        const file = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
        const options = latest.current.initialOptions;
        if (latest.current.autoStart) return void (await execute(file, options));
        let info: DeckInfo | null = null;
        if (input === 'deck' && inspect) {
          const extras = latest.current.inspectExtras;
          const r = await run({ tool: 'inspect', file, ...(extras ? { extras } : {}) });
          if (r.summary.tool === 'inspect') info = r.summary.info;
        }
        setState({ step: 'ready', file, size: f.size, info, options });
      } catch (e) {
        setState({ step: 'error', problem: problemOf(e) });
      }
    },
    [execute, input, inspect, release, run],
  );

  const takePending = props.takePending ?? false;
  useEffect(() => {
    if (!takePending) return;
    const f = takePendingFile();
    if (f) void choose(f);
  }, [takePending, choose]);

  const reset = () => {
    release();
    setState({ step: 'idle' });
  };

  const busy = state.step === 'reading' || state.step === 'running';
  useWindowFileDrop(busy ? null : (f) => void choose(f));

  const status =
    state.step === 'reading'
      ? `Reading ${state.name}…`
      : state.step === 'running'
        ? props.busyLabel
        : state.step === 'ready'
          ? 'File ready.'
          : state.step === 'result'
            ? props.doneStatus
            : state.step === 'error'
              ? state.problem.title
              : '';

  return (
    <div ref={root} data-testid={props.testId} data-step={state.step}>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {state.step === 'idle' && (
        <>
          <DropZone
            onFile={(f) => void choose(f)}
            {...(input === 'pdf'
              ? {
                  accept: PDF_ACCEPT,
                  title: props.dropTitle ?? 'Drop your PDF here',
                  hint: '.pdf up to 150 MB, 300 pages',
                  button: 'Choose PDF file',
                }
              : props.dropTitle
                ? { title: props.dropTitle }
                : {})}
          />
          <p className="mt-2 text-sm text-muted">{props.privacy}</p>
        </>
      )}
      {state.step === 'reading' && <Busy label="Reading your file…" name={state.name} />}
      {state.step === 'running' && (
        <Busy label={props.busyLabel} name={state.name} progress={state.progress} />
      )}
      {state.step === 'ready' &&
        props.renderOptions?.({
          file: { name: state.file.name, size: state.size },
          info: state.info,
          options: state.options,
          setOptions: (options) => setState((s) => (s.step === 'ready' ? { ...s, options } : s)),
          start: () => void execute(state.file, state.options),
          reset,
          ai,
        })}
      {state.step === 'result' && (
        <div className="flex flex-col gap-4">
          {props.renderResult({
            name: state.name,
            result: state.result,
            download: state.download,
            reset,
            preview: previewOf(state.before, state.result.download),
            aiDetails: state.result.aiCheck ? (
              <AiCheckResult
                outcome={state.result.aiCheck}
                report={aiReportOf(state.result.summary)}
              />
            ) : null,
          })}
        </div>
      )}
      {state.step === 'error' && <ErrorView problem={state.problem} onReset={reset} />}
    </div>
  );
}
