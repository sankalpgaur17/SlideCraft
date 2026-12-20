'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FontChoice } from '@slidecraft/tools';
import { DropZone } from '@/components/DropZone';
import { takePendingFile } from '@/lib/pending-file';
import { useWindowFileDrop } from '@/lib/use-window-file-drop';
import { AiCheckResult, AiCheckSwitch } from '../ai-check/AiCheck';
import { Busy, DoneCard, ErrorView, Group, needLook, StartCard } from '../file-tools/ui';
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
  | {
      step: 'result';
      name: string;
      summary: FixSummary;
      url: string;
      size: number;
      before: Uint8Array;
      after: Uint8Array;
    }
  | { step: 'error'; problem: Problem };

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
      setState({
        step: 'result',
        name: s.name,
        summary,
        url: url.current,
        size: blob.size,
        before: s.bytes,
        after: bytes,
      });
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
          ? 'Deck read. Ready to fix fonts.'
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
    <StartCard
      file={{ name: state.name }}
      facts={`${analysis.slides} ${analysis.slides === 1 ? 'slide' : 'slides'}`}
      heading={`Headings in ${choice.heading}, body text in ${choice.body}`}
      startLabel="Fix fonts"
      start={onFix}
      reset={onReset}
      testId="font-options"
      footer={<AiCheckSwitch ai={ai} />}
      more={
        <>
          <p className="text-sm text-muted">
            We picked these from your deck. Code and symbol fonts are always kept.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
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
                onChange={(v) =>
                  onChoice({ ...choice, scripts: { ...choice.scripts, [script]: v } })
                }
              />
            ))}
          </div>
          <div>
            <h3 className="text-sm font-medium text-ink">Fonts in this deck</h3>
            {analysis.fonts.length === 0 ? (
              <p className="mt-1 text-sm text-muted">No text found.</p>
            ) : (
              <ul className="mt-1 divide-y divide-line text-sm" data-testid="font-usage">
                {analysis.fonts.map((f) => (
                  <li key={f.font} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="min-w-0 truncate text-ink">{f.font}</span>
                    <span className="shrink-0 text-muted">
                      {Math.round((f.chars / total) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {analysis.scripts.length > 0 && (
              <p className="mt-2 text-sm text-muted">
                Also contains: {analysis.scripts.map(scriptName).join(', ')}
              </p>
            )}
          </div>
        </>
      }
    />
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
    <DoneCard
      title={
        summary.fixed > 0
          ? `Fixed fonts in ${runs(summary.fixed)}`
          : 'Your fonts were already consistent'
      }
      download={{ url: state.url, name: fixedName(state.name), size: state.size }}
      label="Download fixed deck"
      onReset={onReset}
      resetLabel="Fix another file"
      preview={{ before: state.before, after: state.after }}
      details={
        <>
          <Group title="Fixed" count={summary.fixed} open testId="group-fixed">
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
          <Group title="Kept on purpose" count={summary.kept.length} testId="group-kept">
            <Items items={summary.kept} describe={keptReason} empty="Nothing was kept back." />
          </Group>
          <Group title="Left for your review" count={summary.unsure.length} testId="group-review">
            <Items
              items={summary.unsure}
              describe={unsureReason}
              empty="Nothing needs your call."
            />
          </Group>
          <AiCheckResult outcome={summary.aiCheck} report={summary.ai} />
        </>
      }
    >
      Headings in <strong className="font-medium text-ink">{summary.choice.heading}</strong>, body
      text in <strong className="font-medium text-ink">{summary.choice.body}</strong>.{' '}
      {needLook(summary.unsure.length)}Your original file is unchanged.
    </DoneCard>
  );
}
