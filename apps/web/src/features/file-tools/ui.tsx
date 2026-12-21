'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { BeforeAfterView } from '@/components/BeforeAfterView';
import { DownloadAction } from '../pass/ui';
import type { Problem } from './messages';
import { formatSize } from './messages';
import type { Progress } from './client';

/** The site's three button kinds (globals.css): primary, secondary and quiet. */
export const btnPrimary = 'btn btn-primary';
export const btnSecondary = 'btn btn-secondary';
export const btnQuiet = 'btn btn-quiet';
export const btnSmall = 'btn btn-secondary btn-sm';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card p-5 sm:p-6 ${className}`}>{children}</div>;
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
    <div
      className="rounded-[14px] border border-danger/60 bg-danger-soft p-5 sm:p-6"
      data-testid="error"
    >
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
export function FileLine({ name, facts }: { name: string; facts?: string | undefined }) {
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

/** The disclosure chevron used by More options, Details and the report groups. */
function Chevron() {
  return (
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
  );
}

/**
 * A quiet closed disclosure: "More options" before a run (the defaults work), "Details" after it
 * (the full lists). The summary is a small link-like line, never a second big card.
 */
export function Disclosure({
  label,
  hint,
  testId,
  open = false,
  children,
}: {
  label: string;
  hint?: string;
  testId: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group mt-4" data-testid={testId}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md py-1 text-sm font-medium text-brand-text [&::-webkit-details-marker]:hidden">
        {label}
        <Chevron />
        {hint && <span className="font-normal text-muted">{hint}</span>}
      </summary>
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </details>
  );
}

/** Everything a tool can still change, closed: the defaults work for most decks. */
export function MoreOptions({ children }: { children: ReactNode }) {
  return (
    <Disclosure label="More options" testId="more-options">
      <div className="flex flex-col gap-4 rounded-xl border border-line bg-bg px-4 py-4">
        {children}
      </div>
    </Disclosure>
  );
}

/** The full report of a run (lists, steps, AI decisions), closed under the result. */
export function Details({ children, open = false }: { children: ReactNode; open?: boolean }) {
  return (
    <Disclosure label="Details" testId="details" open={open}>
      {children}
    </Disclosure>
  );
}

/** "2 need a look" for the result line (empty when nothing does). */
export const needLook = (n: number): string =>
  n === 0 ? '' : `${n} ${n === 1 ? 'needs' : 'need'} a look (see Details). `;

/**
 * The start card of every tool: the file, the few inputs that change the result, ONE big button,
 * and the rest under More options.
 */
export function StartCard({
  file,
  facts,
  heading,
  children,
  more,
  startLabel,
  start,
  reset,
  disabled = false,
  footer,
  testId,
}: {
  file: { name: string };
  facts?: string;
  /** A plain line on what will happen ("Ready to fix fonts"). */
  heading: string;
  /** The inputs that change the result (none for most tools). */
  children?: ReactNode;
  /** Optional settings, closed. */
  more?: ReactNode;
  startLabel: string;
  start: () => void;
  reset: () => void;
  disabled?: boolean;
  /** Quiet lines under the button (the AI line, a usage meter). */
  footer?: ReactNode;
  testId: string;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <FileLine name={file.name} facts={facts} />
        <button
          type="button"
          onClick={reset}
          className="text-sm font-medium text-brand-text underline-offset-2 hover:underline"
        >
          Choose another file
        </button>
      </div>
      <StepHeading className="font-display mt-3 text-2xl font-medium text-ink">
        {heading}
      </StepHeading>
      <div data-testid={testId}>
        {children && <div className="mt-4 flex flex-col gap-4">{children}</div>}
        <div className="mt-5">
          <button
            type="button"
            onClick={start}
            className={`${btnPrimary} btn-lg w-full sm:w-auto`}
            disabled={disabled}
            data-testid="start"
          >
            {startLabel}
          </button>
        </div>
        {more && <MoreOptions>{more}</MoreOptions>}
      </div>
      <div className="mt-4 flex flex-col gap-1 text-sm text-muted">
        {footer}
        <p>You get a copy; your original file is never changed.</p>
      </div>
    </Card>
  );
}

/**
 * The result of every tool: a plain headline, one short line, the before and after view, ONE
 * download button and, closed under it, the Details.
 */
export function DoneCard({
  title,
  children,
  download,
  label,
  files,
  onReset,
  resetLabel = 'Start over',
  preview,
  details,
  detailsOpen = false,
}: {
  title: string;
  children?: ReactNode;
  download: { url: string; name: string; size: number } | null;
  label: string;
  files?: { name: string; size: number }[];
  onReset: () => void;
  resetLabel?: string;
  /** The original deck and the output deck, for the before and after view. */
  preview?: { before: Uint8Array | null; after: Uint8Array | null };
  /** The full report, closed under the card. */
  details?: ReactNode;
  detailsOpen?: boolean;
}) {
  const showList = files && files.length > 1;
  return (
    <Card>
      <p className="inline-flex items-center gap-1.5 rounded-full bg-fixed-soft px-2.5 py-0.5 text-sm font-medium text-fixed">
        <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.4} />
        Done
      </p>
      <StepHeading
        className="font-display mt-2 text-2xl font-medium text-ink"
        testId="result-title"
      >
        {title}
      </StepHeading>
      {children && (
        <div className="mt-2 text-muted" data-testid="result-summary">
          {children}
        </div>
      )}
      {preview && <BeforeAfterView beforeBytes={preview.before} afterBytes={preview.after} />}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        {download && (
          <DownloadAction
            download={download}
            label={label}
            className={`${btnPrimary} btn-lg w-full sm:w-auto`}
          />
        )}
        <button type="button" onClick={onReset} className={btnQuiet}>
          {resetLabel}
        </button>
      </div>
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
      {details && <Details open={detailsOpen}>{details}</Details>}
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
      className="group rounded-[14px] border border-line bg-surface"
      data-testid={testId}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[14px] px-5 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="font-medium text-ink">{title}</span>
        <span className="flex items-center gap-3">
          {count !== undefined && <span className="text-sm text-muted tabular-nums">{count}</span>}
          <Chevron />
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
