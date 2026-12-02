'use client';

import { useId } from 'react';
import type { SplitMode } from '@slidecraft/tools';
import { formatSize, plural } from './messages';
import { SingleFileTool } from './SingleFileTool';
import {
  Actions,
  btnPrimary,
  btnSecondary,
  Card,
  Choice,
  DoneCard,
  FileLine,
  Group,
  Lines,
  StepHeading,
} from './ui';

interface SplitChoices {
  by: SplitMode['by'];
  size: number;
  ranges: string;
}

const DEFAULTS: SplitChoices = { by: 'every', size: 10, ranges: '' };

const toMode = (o: SplitChoices): SplitMode =>
  o.by === 'every'
    ? { by: 'every', size: o.size }
    : o.by === 'ranges'
      ? { by: 'ranges', ranges: o.ranges }
      : { by: o.by };

const span = (slides: number[]): string =>
  slides.length === 1
    ? `slide ${slides[0]}`
    : slides.every((s, i) => i === 0 || s === slides[i - 1]! + 1)
      ? `slides ${slides[0]}–${slides[slides.length - 1]}`
      : `slides ${slides.join(', ')}`;

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  hint?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="mt-3 ml-7">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function SplitTool() {
  return (
    <SingleFileTool<SplitChoices>
      testId="split-tool"
      initialOptions={DEFAULTS}
      toJob={(file, o) => ({ tool: 'split', file, mode: toMode(o) })}
      busyLabel="Splitting your deck…"
      doneStatus="Deck split. Your files are ready to download."
      privacy="Your file never leaves your device — it is split right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset }) => {
        const slides = info?.slides ?? 0;
        const sections = info?.sections.filter((s) => s.slides > 0) ?? [];
        const files =
          options.by === 'every'
            ? Math.ceil(slides / Math.max(1, options.size || 1))
            : options.by === 'each'
              ? slides
              : options.by === 'sections'
                ? sections.length
                : null;
        return (
          <Card>
            <FileLine
              name={file.name}
              facts={`${plural(slides, 'slide')} · ${formatSize(file.size)}`}
            />
            <StepHeading className="mt-3 text-lg font-semibold text-ink">How to split</StepHeading>
            <div className="mt-4">
              <Choice
                legend="Split by"
                value={options.by}
                onChange={(by) => setOptions({ ...options, by })}
                options={[
                  { value: 'every', label: 'Every few slides' },
                  { value: 'ranges', label: 'Slide ranges', hint: 'For example 1-5, 6-12' },
                  {
                    value: 'sections',
                    label: 'Sections',
                    hint: sections.length
                      ? `${plural(sections.length, 'section')}: ${sections.map((s) => s.name || 'Untitled').join(', ')}`
                      : 'This deck has no sections',
                  },
                  { value: 'each', label: 'One file per slide' },
                ]}
              />
              {options.by === 'every' && (
                <Field label="Slides per file">
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={1}
                      max={Math.max(1, slides)}
                      value={options.size}
                      onChange={(e) =>
                        setOptions({
                          ...options,
                          size: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                        })
                      }
                      className="mt-1 block w-28 rounded-md border border-line bg-surface px-3 py-2 text-ink"
                    />
                  )}
                </Field>
              )}
              {options.by === 'ranges' && (
                <Field label="Ranges" hint={`Slides 1–${slides}. Separate ranges with commas.`}>
                  {(id) => (
                    <input
                      id={id}
                      type="text"
                      inputMode="numeric"
                      placeholder="1-5, 6-12"
                      value={options.ranges}
                      onChange={(e) => setOptions({ ...options, ranges: e.target.value })}
                      className="mt-1 block w-full max-w-xs rounded-md border border-line bg-surface px-3 py-2 text-ink"
                    />
                  )}
                </Field>
              )}
            </div>
            {files !== null && files > 0 && (
              <p className="mt-4 text-sm text-muted" data-testid="split-preview">
                You’ll get {plural(files, 'file')}
                {files > 1 ? ' in one ZIP' : ''}.
              </p>
            )}
            <Actions>
              <button
                type="button"
                onClick={start}
                className={btnPrimary}
                disabled={
                  (options.by === 'sections' && sections.length === 0) ||
                  (options.by === 'ranges' && !options.ranges.trim())
                }
              >
                Split deck
              </button>
              <button type="button" onClick={reset} className={btnSecondary}>
                Choose another file
              </button>
            </Actions>
          </Card>
        );
      }}
      renderResult={({ result, download, reset }) => {
        if (result.summary.tool !== 'split') return null;
        const { parts } = result.summary;
        return (
          <div className="flex flex-col gap-4">
            <DoneCard
              title={
                parts.length === 1
                  ? 'Your slides are in one file'
                  : `Split into ${parts.length} files`
              }
              download={download}
              label={parts.length === 1 ? 'Download deck' : 'Download ZIP'}
              files={result.files}
              onReset={reset}
              resetLabel="Split another file"
            >
              Every file keeps its slides’ design and notes. Your original file is unchanged.
            </DoneCard>
            <Group title="Files" count={parts.length} open testId="group-parts">
              <Lines
                items={parts.map((p) => (
                  <>
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted">
                      {' '}
                      · {span(p.slides)}
                      {p.section !== undefined ? ` · section “${p.section}”` : ''}
                    </span>
                  </>
                ))}
                empty="No files."
              />
            </Group>
          </div>
        );
      }}
    />
  );
}
