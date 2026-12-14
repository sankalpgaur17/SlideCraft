'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';
import { AiCheckSwitch } from '../ai-check/AiCheck';
import type { AiCheckState } from '../ai-check/state';
import { formatSize, plural } from '../file-tools/messages';
import type { DeckInfo, ToolResult } from '../file-tools/protocol';
import type { Download } from '../file-tools/SingleFileTool';
import {
  Actions,
  btnPrimary,
  btnSecondary,
  Card,
  DoneCard,
  FileLine,
  StepHeading,
} from '../file-tools/ui';
import { Icon } from '@/components/Icon';
import { ReportGroups } from './report';

export const deckFacts = (file: { size: number }, info: DeckInfo | null): string =>
  info ? `${plural(info.slides, 'slide')} · ${formatSize(file.size)}` : formatSize(file.size);

/** Options card shared by the fixers: file line, heading, options, start / choose another. */
export function OptionsCard({
  customise = true,
  file,
  info,
  heading,
  children,
  startLabel,
  start,
  reset,
  testId,
  disabled = false,
  ai = null,
}: {
  disabled?: boolean;
  /**
   * Options sit in a closed "Customise" disclosure (the defaults work, one click runs the tool).
   * False when the options are the point of the step (a brand kit to check against).
   */
  customise?: boolean;
  /** The page's AI check switch (shown only when a gateway is configured). */
  ai?: AiCheckState | null;
  file: { name: string; size: number };
  info: DeckInfo | null;
  heading: string;
  children: ReactNode;
  startLabel: string;
  start: () => void;
  reset: () => void;
  testId: string;
}) {
  return (
    <Card>
      <FileLine name={file.name} facts={deckFacts(file, info)} />
      <StepHeading className="mt-3 text-lg font-semibold text-ink">{heading}</StepHeading>
      <div className="mt-4 flex flex-col gap-4" data-testid={testId}>
        {customise ? (
          <details className="group rounded-xl border border-line bg-bg" data-testid="customise">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-2.5">
                <Icon name="sliders" className="h-5 w-5 text-brand-text" />
                <span>
                  <span className="block font-medium text-ink">Customise</span>
                  <span className="block text-sm text-muted">
                    Optional. The defaults work for most decks.
                  </span>
                </span>
              </span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="shrink-0 text-muted transition-transform group-open:rotate-180"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </summary>
            <div className="flex flex-col gap-4 border-t border-line px-4 py-4">{children}</div>
          </details>
        ) : (
          children
        )}
        <AiCheckSwitch ai={ai} />
      </div>
      <p className="mt-4 text-sm text-muted">
        You get a copy; your original file is never changed. Every change is checked before you can
        download.
      </p>
      <Actions>
        <button type="button" onClick={start} className={btnPrimary} disabled={disabled}>
          {startLabel}
        </button>
        <button type="button" onClick={reset} className={btnSecondary}>
          Choose another file
        </button>
      </Actions>
    </Card>
  );
}

/** Result of a single fixer: done card and the three review groups. */
export function FixResultView({
  result,
  download,
  reset,
  title,
  none,
}: {
  result: ToolResult;
  download: Download | null;
  reset: () => void;
  /** Headline when something was fixed (`n` = fixed items). */
  title: (n: number) => string;
  /** Headline when nothing was fixed. */
  none: string;
}) {
  if (result.summary.tool !== 'fix') return null;
  const r = result.summary.report;
  return (
    <div className="flex flex-col gap-4">
      <DoneCard
        title={r.fixed.length ? title(r.fixed.length) : none}
        download={download}
        label="Download fixed deck"
        onReset={reset}
        resetLabel="Fix another file"
      >
        {r.unsure.length > 0 ? `${plural(r.unsure.length, 'item')} left for your review. ` : ''}
        Your original file is unchanged.
      </DoneCard>
      <ReportGroups report={r} />
    </div>
  );
}

/** Labelled number input (points, inches …). */
export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit: string;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 sm:justify-start">
      <label htmlFor={id} className="w-36 font-medium text-ink">
        {label}
      </label>
      <span className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={Number.isFinite(value) ? value : ''}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-20 rounded-lg border border-line bg-surface px-2 py-1.5 text-right text-ink tabular-nums"
        />
        <span className="w-6 text-sm text-muted">{unit}</span>
      </span>
    </div>
  );
}

/** Labelled select. */
export function SelectField({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
  testId?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
      <label htmlFor={id} className="w-36 shrink-0 font-medium text-ink">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testId}
        className="min-w-0 rounded-lg border border-line bg-surface px-2.5 py-2 text-ink sm:w-72"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
