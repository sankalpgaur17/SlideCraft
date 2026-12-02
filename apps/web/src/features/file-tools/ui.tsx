'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';
import type { Problem } from './messages';
import { formatSize } from './messages';
import type { Progress } from './client';

export const btnPrimary =
  'inline-flex items-center justify-center rounded-md bg-brand px-4 py-2 font-medium text-on-brand hover:bg-brand-hover disabled:opacity-60';
export const btnSecondary =
  'inline-flex items-center justify-center rounded-md border border-line bg-surface px-4 py-2 font-medium text-ink hover:bg-surface-2 disabled:opacity-60';
export const btnSmall =
  'inline-flex items-center justify-center rounded-md border border-line bg-surface px-2.5 py-1 text-sm font-medium text-ink hover:bg-surface-2 disabled:opacity-40';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-line bg-surface p-5 ${className}`}>{children}</div>
  );
}

/** Heading that receives focus when its step appears. */
export function StepHeading({
  children,
  level = 2,
  className = 'text-lg font-semibold text-ink',
  testId,
}: {
  children: ReactNode;
  level?: 2 | 3;
  className?: string;
  testId?: string;
}) {
  const Tag = level === 2 ? 'h2' : 'h3';
  return (
    <Tag
      tabIndex={-1}
      data-focus-heading
      className={`${className} focus:outline-none`}
      data-testid={testId}
    >
      {children}
    </Tag>
  );
}

export function Busy({
  label,
  name,
  progress,
}: {
  label: string;
  name: string;
  progress?: Progress | null;
}) {
  const pct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null;
  return (
    <Card className="py-8">
      <div className="flex items-center gap-4" data-testid="busy">
        <div
          className="h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-line border-t-brand"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p tabIndex={-1} data-focus-heading className="font-medium text-ink focus:outline-none">
            {label}
          </p>
          <p className="mt-1 text-sm break-all text-muted">{name}</p>
        </div>
      </div>
      {pct !== null && (
        <div className="mt-5">
          <div
            role="progressbar"
            aria-label="Progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
          >
            <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-sm text-muted">{progress!.label}</p>
        </div>
      )}
    </Card>
  );
}

export function ErrorView({ problem, onReset }: { problem: Problem; onReset: () => void }) {
  return (
    <div className="rounded-lg border border-danger bg-danger-soft p-5" data-testid="error">
      <StepHeading className="font-semibold text-ink">{problem.title}</StepHeading>
      <p className="mt-1 text-ink">{problem.detail}</p>
      <button type="button" onClick={onReset} className={`${btnPrimary} mt-4`}>
        Try again
      </button>
    </div>
  );
}

export function Checkbox({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 accent-brand"
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      <div>
        <label htmlFor={id} className={`font-medium ${disabled ? 'text-muted' : 'text-ink'}`}>
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="text-sm text-muted">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

export function Choice<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: readonly { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">{legend}</legend>
      <div className="mt-2 flex flex-col gap-2">
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-start gap-3">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="mt-1 h-4 w-4 shrink-0 accent-brand"
            />
            <span>
              <span className="font-medium text-ink">{o.label}</span>
              {o.hint && <span className="block text-sm text-muted">{o.hint}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The file being worked on, with its size and a line of facts. */
export function FileLine({ name, facts }: { name: string; facts?: string }) {
  return (
    <p className="text-sm text-muted">
      <span className="font-medium break-all text-ink">{name}</span>
      {facts ? ` · ${facts}` : ''}
    </p>
  );
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-col gap-2 sm:flex-row">{children}</div>;
}

/** "Done" card: headline, what happened, download button and the files produced. */
export function DoneCard({
  title,
  children,
  download,
  label,
  files,
  onReset,
  resetLabel = 'Start over',
}: {
  title: string;
  children?: ReactNode;
  download: { url: string; name: string; size: number } | null;
  label: string;
  files?: { name: string; size: number }[];
  onReset: () => void;
  resetLabel?: string;
}) {
  const showList = files && files.length > 1;
  return (
    <Card>
      <p className="inline-flex items-center gap-1.5 text-sm text-fixed">
        <span className="h-1.5 w-1.5 rounded-full bg-fixed" aria-hidden="true" />
        Done
      </p>
      <StepHeading className="mt-1 text-xl font-semibold text-ink" testId="result-title">
        {title}
      </StepHeading>
      {children && <div className="mt-2 text-muted">{children}</div>}
      <Actions>
        {download && (
          <a
            href={download.url}
            download={download.name}
            className={btnPrimary}
            data-testid="download"
            aria-describedby="download-name"
          >
            {label}
          </a>
        )}
        <button type="button" onClick={onReset} className={btnSecondary}>
          {resetLabel}
        </button>
      </Actions>
      {download && (
        <p id="download-name" className="mt-3 text-sm break-all text-muted">
          {download.name} · {formatSize(download.size)}
        </p>
      )}
      {showList && (
        <ul
          className="mt-4 divide-y divide-line border-y border-line text-sm"
          data-testid="file-list"
        >
          {files.map((f) => (
            <li key={f.name} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 break-all text-ink">{f.name}</span>
              <span className="shrink-0 text-muted tabular-nums">{formatSize(f.size)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Collapsible group of report lines. */
export function Group({
  title,
  count,
  open = false,
  testId,
  children,
}: {
  title: string;
  count?: number;
  open?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <details
      open={open}
      className="group rounded-lg border border-line bg-surface"
      data-testid={testId}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-5 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="font-medium text-ink">{title}</span>
        <span className="flex items-center gap-3">
          {count !== undefined && <span className="text-sm text-muted tabular-nums">{count}</span>}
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

/** Plain list of report lines inside a group. */
export function Lines({ items, empty }: { items: ReactNode[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2 text-sm text-ink">
      {items.map((it, i) => (
        <li key={i} className="break-words">
          {it}
        </li>
      ))}
    </ul>
  );
}
