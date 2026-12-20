'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';
import { AiCheckSwitch } from '../ai-check/AiCheck';
import type { AiCheckState } from '../ai-check/state';
import { formatSize, plural } from '../file-tools/messages';
import type { DeckInfo } from '../file-tools/protocol';
import type { ResultProps } from '../file-tools/SingleFileTool';
import { DoneCard, needLook, StartCard } from '../file-tools/ui';
import { ReportGroups } from './report';

export const deckFacts = (file: { size: number }, info: DeckInfo | null): string =>
  info ? `${plural(info.slides, 'slide')} · ${formatSize(file.size)}` : formatSize(file.size);

/**
 * Start card shared by the fixers: the file, the inputs that change the result (`inputs`, none
 * for most fixers), one big button, the optional settings under More options (`children`) and
 * the quiet AI line.
 */
export function OptionsCard({
  file,
  info,
  heading,
  inputs,
  children,
  startLabel,
  start,
  reset,
  testId,
  disabled = false,
  ai = null,
}: {
  disabled?: boolean;
  /** The page's AI line (shown only when a gateway is configured). */
  ai?: AiCheckState | null;
  file: { name: string; size: number };
  info: DeckInfo | null;
  heading: string;
  /** Inputs shown on the card: only those that change the result. */
  inputs?: ReactNode;
  /** Optional settings, closed under More options. */
  children?: ReactNode;
  startLabel: string;
  start: () => void;
  reset: () => void;
  testId: string;
}) {
  return (
    <StartCard
      file={file}
      facts={deckFacts(file, info)}
      heading={heading}
      more={children}
      startLabel={startLabel}
      start={start}
      reset={reset}
      disabled={disabled}
      testId={testId}
      footer={<AiCheckSwitch ai={ai} />}
    >
      {inputs}
    </StartCard>
  );
}

/** Result of a single fixer: one line, before and after, download, and the lists in Details. */
export function FixResultView({
  result,
  download,
  reset,
  title,
  none,
  preview,
  aiDetails,
  extra,
}: ResultProps & {
  /** Headline when something was fixed (`n` = fixed items). */
  title: (n: number) => string;
  /** Headline when nothing was fixed. */
  none: string;
  /** More report sections for the Details (before the lists). */
  extra?: ReactNode;
}) {
  if (result.summary.tool !== 'fix') return null;
  const r = result.summary.report;
  return (
    <DoneCard
      title={r.fixed.length ? title(r.fixed.length) : none}
      download={download}
      label="Download fixed deck"
      onReset={reset}
      resetLabel="Fix another file"
      preview={preview}
      details={
        <>
          {extra}
          <ReportGroups report={r} />
          {aiDetails}
        </>
      }
    >
      {needLook(r.unsure.length)}Your original file is unchanged.
    </DoneCard>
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
