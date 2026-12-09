'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { FontChoice } from '@slidecraft/tools';
import { DropZone } from '@/components/DropZone';
import { takePendingFile } from '@/lib/pending-file';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { AiCheckResult, AiCheckSwitch } from '../ai-check/AiCheck';
import { useAiCheck } from '../ai-check/state';
import type { AiCheckState } from '../ai-check/state';
import { createFixFontsClient, EngineError } from './client';
import type { FixFontsClient } from './client';
import {
  checkFile,
  fixedName,
  mimeFor,
  keptReason,
  messageFor,
  scriptName,
  unsureReason,
} from './messages';
import type { Problem } from './messages';
import type { AnalysisSummary, FixSummary, ReportItem } from './protocol';

type State =
  | { step: 'idle' }
  | { step: 'analysing'; name: string }
  | {
      step: 'report';
      name: string;
      bytes: Uint8Array;
      analysis: AnalysisSummary;
      choice: FontChoice;
    }
  | { step: 'fixing'; name: string }
  | { step: 'result'; name: string; summary: FixSummary; url: string; size: number }
  | { step: 'error'; problem: Problem };

const formatSize = (n: number): string =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / 1024 / 1024).toFixed(1)} MB`;

const problemOf = (e: unknown): Problem => messageFor(e instanceof EngineError ? e.code : null);

export function FixFontsTool() {
  const [state, setState] = useState<State>({ step: 'idle' });
  const client = useRef<FixFontsClient | null>(null);
  const url = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const ai = useAiCheck();

  const getClient = () => (client.current ??= createFixFontsClient());
  const dropUrl = () => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
  };

  const start = useCallback(async (file: File) => {
    dropUrl();
    const problem = checkFile(file);
    if (problem) return setState({ step: 'error', problem });
    setState({ step: 'analysing', name: file.name });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const analysis = await getClient().analyse(bytes);
      setState({ step: 'report', name: file.name, bytes, analysis, choice: analysis.suggested });
    } catch (e) {
      setState({ step: 'error', problem: problemOf(e) });
    }
  }, []);

  const fix = async (s: Extract<State, { step: 'report' }>) => {
    setState({ step: 'fixing', name: s.name });
    try {
      const { summary, bytes } = await getClient().fix(s.bytes, s.choice, ai.gateway);
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeFor(s.name) });
      dropUrl();
      url.current = URL.createObjectURL(blob);
      setState({ step: 'result', name: s.name, summary, url: url.current, size: blob.size });
    } catch (e) {
      setState({ step: 'error', problem: problemOf(e) });
    }
  };

  const reset = () => {
    dropUrl();
    setState({ step: 'idle' });
  };

  // Move focus to the new step's heading, so keyboard and screen-reader users follow along.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    root.current?.querySelector<HTMLElement>('[data-focus-heading]')?.focus();
  }, [state.step]);

  const busy = state.step === 'analysing' || state.step === 'fixing';
  useWindowFileDrop(busy ? null : (file) => void start(file));

  useEffect(() => {
    const pending = takePendingFile();
    if (pending) void start(pending);
    return () => {
      client.current?.terminate();
      client.current = null;
      dropUrl();
    };
  }, [start]);

  const status =
    state.step === 'analysing'
      ? `Reading ${state.name}…`
      : state.step === 'fixing'
        ? 'Fixing fonts…'
        : state.step === 'report'
          ? 'Font report ready.'
          : state.step === 'result'
            ? 'Fonts fixed. Your file is ready to download.'
            : state.step === 'error'
              ? state.problem.title
              : '';

  return (
    <div ref={root} data-testid="fix-fonts-tool" data-step={state.step}>
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      {state.step === 'idle' && <Idle onFile={start} />}
      {(state.step === 'analysing' || state.step === 'fixing') && (
        <Busy
          label={state.step === 'analysing' ? 'Reading your deck…' : 'Fixing fonts…'}
          name={state.name}
        />
      )}
      {state.step === 'report' && (
        <Report
          state={state}
          ai={ai}
          onChoice={(choice) => setState({ ...state, choice })}
          onFix={() => void fix(state)}
          onReset={reset}
        />
      )}
      {state.step === 'result' && <Result state={state} onReset={reset} />}
      {state.step === 'error' && <ErrorView problem={state.problem} onReset={reset} />}
    </div>
  );
}

function Idle({ onFile }: { onFile: (f: File) => void }) {
  return (
    <>
      <DropZone onFile={onFile} />
      <p className="mt-2 text-sm text-muted">
        Your file never leaves your device - fonts are fixed right here in your browser.
      </p>
    </>
  );
}

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-line bg-surface p-5 ${className}`}>{children}</div>
  );
}

function Busy({ label, name }: { label: string; name: string }) {
  return (
    <Card className="flex items-center gap-4 py-8">
      <div
        className="h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-line border-t-brand"
        aria-hidden="true"
      />
      <div>
        <p tabIndex={-1} data-focus-heading className="font-medium text-ink focus:outline-none">
          {label}
        </p>
        <p className="mt-1 text-sm break-all text-muted">{name}</p>
      </div>
    </Card>
  );
}

const btnPrimary =
  'inline-flex items-center justify-center rounded-md bg-brand px-4 py-2 font-medium text-on-brand hover:bg-brand-hover';
const btnSecondary =
  'inline-flex items-center justify-center rounded-md border border-line bg-surface px-4 py-2 font-medium text-ink hover:bg-surface-2';

function FontSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  const all = options.includes(value) ? options : [value, ...options];
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-ink"
      >
        {all.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>
    </div>
  );
}

function Report({
  state,
  ai,
  onChoice,
  onFix,
  onReset,
}: {
  state: Extract<State, { step: 'report' }>;
  ai: AiCheckState;
  onChoice: (c: FontChoice) => void;
  onFix: () => void;
  onReset: () => void;
}) {
  const { analysis, choice } = state;
  const total = analysis.fonts.reduce((n, f) => n + f.chars, 0) || 1;
  const scripts = Object.entries(choice.scripts) as [string, string][];
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="text-sm text-muted">
          <span className="font-medium break-all text-ink">{state.name}</span> · {analysis.slides}{' '}
          {analysis.slides === 1 ? 'slide' : 'slides'}
        </p>
        <h2
          tabIndex={-1}
          data-focus-heading
          className="mt-3 text-lg font-semibold text-ink focus:outline-none"
        >
          Fonts in this deck
        </h2>
        {analysis.fonts.length === 0 ? (
          <p className="mt-2 text-muted">No text found.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line" data-testid="font-usage">
            {analysis.fonts.map((f) => (
              <li key={f.font} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate font-medium text-ink">{f.font}</span>
                <span className="shrink-0 text-sm text-muted">
                  {f.runs} {f.runs === 1 ? 'text run' : 'text runs'} ·{' '}
                  {Math.round((f.chars / total) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        )}
        {analysis.scripts.length > 0 && (
          <p className="mt-3 text-sm text-muted">
            Also contains: {analysis.scripts.map(scriptName).join(', ')}
          </p>
        )}
      </Card>
      <Card>
        <h2 className="text-lg font-semibold text-ink">Suggested fonts</h2>
        <p className="mt-1 text-sm text-muted">
          We picked these from your deck. Change them if you like - code and symbol fonts are kept.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FontSelect
            id="heading-font"
            label="Heading font"
            value={choice.heading}
            options={analysis.options}
            onChange={(heading) => onChoice({ ...choice, heading })}
          />
          <FontSelect
            id="body-font"
            label="Body font"
            value={choice.body}
            options={analysis.options}
            onChange={(body) => onChoice({ ...choice, body })}
          />
          {scripts.map(([script, font]) => (
            <FontSelect
              key={script}
              id={`script-${script}`}
              label={`${scriptName(script)} font`}
              value={font}
              options={analysis.options}
              onChange={(v) => onChoice({ ...choice, scripts: { ...choice.scripts, [script]: v } })}
            />
          ))}
        </div>
        <div className="mt-4">
          <AiCheckSwitch ai={ai} />
        </div>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={onFix} className={btnPrimary}>
            Fix fonts
          </button>
          <button type="button" onClick={onReset} className={btnSecondary}>
            Choose another file
          </button>
        </div>
      </Card>
    </div>
  );
}

function Group({
  title,
  count,
  tone,
  open = false,
  testId,
  children,
}: {
  title: string;
  count: number;
  tone: 'fixed' | 'kept' | 'review';
  open?: boolean;
  testId: string;
  children: ReactNode;
}) {
  return (
    <details
      open={open}
      className="group rounded-lg border border-line bg-surface"
      data-testid={testId}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-5 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-2 font-medium text-ink">
          {tone === 'fixed' && (
            <span className="h-1.5 w-1.5 rounded-full bg-fixed" aria-hidden="true" />
          )}
          {title}
        </span>
        <span className="flex items-center gap-3">
          <span className="text-sm text-muted tabular-nums">{count}</span>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="text-muted transition-transform group-open:rotate-180"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="border-t border-line px-5 py-4">{children}</div>
    </details>
  );
}

function Items({
  items,
  describe,
  empty,
}: {
  items: ReportItem[];
  describe: (r: string) => string;
  empty: string;
}) {
  if (!items.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {items.map((it, i) => (
        <li key={i} className="text-sm">
          <p className="break-words text-ink">“{it.text || '(empty)'}”</p>
          <p className="text-muted">
            Slide {it.slide}
            {it.font ? ` · ${it.font}` : ''} · {describe(it.reason)}
            {it.ai ? ` (AI: ${it.ai})` : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Result({
  state,
  onReset,
}: {
  state: Extract<State, { step: 'result' }>;
  onReset: () => void;
}) {
  const { summary } = state;
  const runs = (n: number) => `${n} ${n === 1 ? 'text run' : 'text runs'}`;
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <p className="inline-flex items-center gap-1.5 text-sm text-fixed">
          <span className="h-1.5 w-1.5 rounded-full bg-fixed" aria-hidden="true" />
          Done
        </p>
        <h2
          tabIndex={-1}
          data-focus-heading
          className="mt-1 text-xl font-semibold text-ink focus:outline-none"
          data-testid="result-title"
        >
          {summary.fixed > 0
            ? `Fixed fonts in ${runs(summary.fixed)}`
            : 'Your fonts were already consistent'}
        </h2>
        <p className="mt-2 text-muted">
          Headings in <strong className="font-medium text-ink">{summary.choice.heading}</strong>,
          body text in <strong className="font-medium text-ink">{summary.choice.body}</strong>. Your
          original file is unchanged.
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <a
            href={state.url}
            download={fixedName(state.name)}
            className={btnPrimary}
            data-testid="download"
            aria-describedby="download-name"
          >
            Download fixed deck
          </a>
          <button type="button" onClick={onReset} className={btnSecondary}>
            Fix another file
          </button>
        </div>
        <p id="download-name" className="mt-3 text-sm break-all text-muted">
          {fixedName(state.name)} · {formatSize(state.size)}
        </p>
      </Card>
      <Group title="Fixed" count={summary.fixed} tone="fixed" open testId="group-fixed">
        {summary.changes.length === 0 ? (
          <p className="text-sm text-muted">Nothing needed changing.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {summary.changes.map((c) => (
              <li
                key={`${c.from}→${c.to}`}
                className="flex flex-wrap items-center gap-x-2 text-ink"
              >
                <span>{c.from}</span>
                <span aria-label="to" className="text-muted">
                  →
                </span>
                <span className="font-medium">{c.to}</span>
                <span className="text-muted">({runs(c.runs)})</span>
              </li>
            ))}
          </ul>
        )}
      </Group>
      <Group title="Kept on purpose" count={summary.kept.length} tone="kept" testId="group-kept">
        <Items items={summary.kept} describe={keptReason} empty="Nothing was kept back." />
      </Group>
      <Group
        title="Left for your review"
        count={summary.unsure.length}
        tone="review"
        testId="group-review"
      >
        <Items items={summary.unsure} describe={unsureReason} empty="Nothing needs your call." />
      </Group>
      <AiCheckResult outcome={summary.aiCheck} report={summary.ai} />
    </div>
  );
}

function ErrorView({ problem, onReset }: { problem: Problem; onReset: () => void }) {
  return (
    <div className="rounded-lg border border-danger bg-danger-soft p-5" data-testid="error">
      <h2 tabIndex={-1} data-focus-heading className="font-semibold text-ink focus:outline-none">
        {problem.title}
      </h2>
      <p className="mt-1 text-ink">{problem.detail}</p>
      <button type="button" onClick={onReset} className={`${btnPrimary} mt-4`}>
        Try again
      </button>
    </div>
  );
}
