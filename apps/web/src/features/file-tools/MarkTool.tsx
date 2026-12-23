'use client';

import { useEffect, useId, useState } from 'react';
import { MARK_POSITIONS, POSITION_LABEL } from '@slidecraft/tools';
import type { MarkPosition } from '@slidecraft/tools';
import { LOGO_ACCEPT, LogoError, prepareLogo } from './logo';
import type { PreparedLogo } from './logo';
import { formatSize, plural } from './messages';
import type { MarkJobOptions } from './protocol';
import { SingleFileTool } from './SingleFileTool';
import { btnSmall, Checkbox, Choice, DoneCard, Group, Lines, StartCard } from './ui';

export interface MarkChoices {
  kind: 'logo' | 'text';
  logo: PreparedLogo | null;
  text: string;
  /** Null: the default for the kind (bottom right for a logo, the centre for text). */
  position: MarkPosition | null;
  size: number | null;
  opacity: number | null;
  margin: number;
  slides: 'all' | 'allButFirst' | 'range';
  ranges: string;
  place: 'slides' | 'master';
  diagonal: boolean | null;
  avoidOverlap: boolean;
  altText: string;
}

export const MARK_DEFAULTS: MarkChoices = {
  kind: 'logo',
  logo: null,
  text: '',
  position: null,
  size: null,
  opacity: null,
  margin: 0.3,
  slides: 'all',
  ranges: '',
  place: 'slides',
  diagonal: null,
  avoidOverlap: true,
  altText: '',
};

export const defaultPosition = (kind: 'logo' | 'text'): MarkPosition =>
  kind === 'logo' ? 'br' : 'c';
const positionOf = (o: MarkChoices): MarkPosition => o.position ?? defaultPosition(o.kind);
const diagonalOf = (o: MarkChoices): boolean =>
  o.diagonal ?? (o.kind === 'text' && positionOf(o) === 'c');
const sizeOf = (o: MarkChoices): number =>
  o.size ?? (o.kind === 'logo' ? 12 : diagonalOf(o) ? 60 : 24);
const opacityOf = (o: MarkChoices): number => o.opacity ?? (o.kind === 'logo' ? 100 : 20);

/** The mark can be added: a logo is chosen or the text is filled in (and a range is valid). */
export const markReady = (o: MarkChoices): boolean =>
  (o.kind === 'logo' ? o.logo !== null : o.text.trim() !== '' && o.text.trim().length <= 60) &&
  (o.slides !== 'range' || o.ranges.trim() !== '');

/** Choices → the engine's options. */
export function markOptions(o: MarkChoices): MarkJobOptions {
  const out: MarkJobOptions = {
    position: positionOf(o),
    size: sizeOf(o),
    opacity: opacityOf(o),
    margin: o.margin,
    place: o.place,
    avoidOverlap: o.avoidOverlap,
    slides: o.slides === 'range' ? { mode: 'range', ranges: o.ranges } : { mode: o.slides },
  };
  if (o.kind === 'logo' && o.logo) {
    out.logo = { bytes: o.logo.bytes, contentType: o.logo.contentType };
    if (o.altText.trim()) out.altText = o.altText.trim();
  } else {
    out.text = o.text;
    out.diagonal = diagonalOf(o);
  }
  return out;
}

const list = (n: number[]) => (n.length > 12 ? `${n.slice(0, 12).join(', ')} ...` : n.join(', '));

function LogoPicker({
  logo,
  onPick,
}: {
  logo: PreparedLogo | null;
  onPick: (l: PreparedLogo | null) => void;
}) {
  const id = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!logo) return setUrl(null);
    const u = URL.createObjectURL(
      new Blob([logo.bytes as Uint8Array<ArrayBuffer>], { type: logo.contentType }),
    );
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [logo]);
  return (
    <div className="flex flex-col gap-2" data-testid="logo-picker">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        Your logo
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {url && logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt="Your logo"
            className="h-14 max-w-40 rounded-md border border-line bg-surface-2 object-contain p-1"
            data-testid="logo-preview"
          />
        )}
        <input
          id={id}
          type="file"
          accept={LOGO_ACCEPT}
          data-testid="logo-input"
          className="max-w-full text-sm text-muted file:mr-3 file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-ink"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              setProblem(null);
              onPick(await prepareLogo(f));
            } catch (err) {
              onPick(null);
              setProblem(
                err instanceof LogoError
                  ? err.message
                  : 'We could not read this picture. Use a PNG, JPG or SVG file.',
              );
            }
          }}
        />
      </div>
      <p className="text-sm text-muted">
        PNG, JPG or SVG, up to 10 MB. A PNG with a see-through background looks best.
      </p>
      {problem && (
        <p className="text-sm text-danger" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

function PositionGrid({
  value,
  onChange,
}: {
  value: MarkPosition;
  onChange: (p: MarkPosition) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">Place</legend>
      <div
        className="mt-2 grid w-44 grid-cols-3 gap-1 rounded-md border border-line bg-surface-2 p-1"
        role="radiogroup"
        aria-label="Place on the slide"
        data-testid="position-grid"
      >
        {MARK_POSITIONS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={value === p}
            aria-label={POSITION_LABEL[p]}
            title={POSITION_LABEL[p]}
            onClick={() => onChange(p)}
            data-position={p}
            className={`h-9 rounded-sm border text-xs ${
              value === p
                ? 'border-accent bg-brand-soft text-ink'
                : 'border-line bg-surface text-muted hover:border-accent'
            }`}
          >
            {value === p ? '●' : '○'}
          </button>
        ))}
      </div>
      <p className="mt-1 text-sm text-muted">Now: {POSITION_LABEL[value]}.</p>
    </fieldset>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  testId,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (n: number) => void;
  testId: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}: <span className="tabular-nums">{value}</span>
        {unit}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full max-w-sm accent-brand"
      />
    </div>
  );
}

export function MarkTool() {
  const textId = useId();
  const rangeId = useId();
  const altId = useId();
  return (
    <SingleFileTool<MarkChoices>
      testId="mark-tool"
      initialOptions={MARK_DEFAULTS}
      toJob={(file, options) => ({ tool: 'mark', file, options: markOptions(options) })}
      busyLabel="Adding it to your slides..."
      doneStatus="Added. Your file is ready to download."
      privacy="Your file and logo never leave your device - they are combined right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset }) => {
        const set = (patch: Partial<MarkChoices>) => setOptions({ ...options, ...patch });
        const n = info?.slides ?? 0;
        return (
          <StartCard
            file={file}
            facts={
              info ? `${plural(n, 'slide')} · ${formatSize(file.size)}` : formatSize(file.size)
            }
            heading="Add your logo or a watermark to every slide"
            startLabel={options.kind === 'logo' ? 'Add logo' : 'Add watermark'}
            start={start}
            reset={reset}
            disabled={!markReady(options)}
            testId="mark-options"
            more={
              <div className="flex flex-col gap-5" data-testid="mark-more">
                <PositionGrid
                  value={positionOf(options)}
                  onChange={(position) =>
                    set({
                      position,
                      ...(options.kind === 'text' ? { diagonal: null, size: null } : {}),
                    })
                  }
                />
                <Slider
                  label="Size"
                  unit="% of the slide width"
                  value={sizeOf(options)}
                  min={options.kind === 'logo' ? 3 : 5}
                  max={options.kind === 'logo' ? 60 : 90}
                  onChange={(size) => set({ size })}
                  testId="mark-size"
                />
                <Slider
                  label="Opacity"
                  unit="%"
                  value={opacityOf(options)}
                  min={5}
                  max={100}
                  step={5}
                  onChange={(opacity) => set({ opacity })}
                  testId="mark-opacity"
                />
                <Slider
                  label="Distance from the edge"
                  unit=" in"
                  value={options.margin}
                  min={0}
                  max={1.5}
                  step={0.1}
                  onChange={(margin) => set({ margin: Math.round(margin * 10) / 10 })}
                  testId="mark-margin"
                />
                <Choice
                  legend="Slides"
                  value={options.slides}
                  onChange={(slides) => set({ slides })}
                  options={[
                    { value: 'all', label: 'All slides' },
                    { value: 'allButFirst', label: 'All except the first' },
                    { value: 'range', label: 'These slides', hint: 'For example 2-5, 8' },
                  ]}
                />
                {options.slides === 'range' && (
                  <div className="ml-7 flex flex-col gap-1">
                    <label htmlFor={rangeId} className="text-sm font-medium text-ink">
                      Slide numbers
                    </label>
                    <input
                      id={rangeId}
                      type="text"
                      value={options.ranges}
                      placeholder="2-5, 8"
                      data-testid="mark-ranges"
                      onChange={(e) => set({ ranges: e.target.value })}
                      className="rounded-md border border-line bg-surface px-2 py-1.5 text-ink sm:w-64"
                    />
                  </div>
                )}
                <Choice
                  legend="Where it goes"
                  value={options.place}
                  onChange={(place) => set({ place })}
                  options={[
                    {
                      value: 'slides',
                      label: 'On each slide',
                      hint: 'Shows everywhere, even where a layout hides master shapes.',
                    },
                    {
                      value: 'master',
                      label: 'On the slide master',
                      hint: 'One shape for the whole deck, changed in one place.',
                    },
                  ]}
                />
                {options.kind === 'text' && (
                  <Checkbox
                    label="Turn the text across the slide"
                    hint="Watermarks in the centre usually run at an angle."
                    checked={diagonalOf(options)}
                    onChange={(diagonal) => set({ diagonal })}
                  />
                )}
                <Checkbox
                  label="Keep clear of text and pictures"
                  hint="If the place is taken, the next free corner is used. Your own content is never moved."
                  checked={options.avoidOverlap}
                  onChange={(avoidOverlap) => set({ avoidOverlap })}
                />
                {options.kind === 'logo' && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor={altId} className="text-sm font-medium text-ink">
                      Alt text for the logo
                    </label>
                    <input
                      id={altId}
                      type="text"
                      maxLength={255}
                      value={options.altText}
                      placeholder="Logo"
                      data-testid="mark-alt"
                      onChange={(e) => set({ altText: e.target.value })}
                      className="rounded-md border border-line bg-surface px-2 py-1.5 text-ink sm:w-96"
                    />
                  </div>
                )}
              </div>
            }
          >
            <Choice
              legend="Add"
              value={options.kind}
              onChange={(kind) =>
                set({ kind, position: null, size: null, opacity: null, diagonal: null })
              }
              options={[
                { value: 'logo', label: 'A logo', hint: 'A picture of your logo.' },
                {
                  value: 'text',
                  label: 'Watermark text',
                  hint: 'Words such as DRAFT or CONFIDENTIAL.',
                },
              ]}
            />
            {options.kind === 'logo' ? (
              <LogoPicker logo={options.logo} onPick={(logo) => set({ logo })} />
            ) : (
              <div className="flex flex-col gap-2">
                <label htmlFor={textId} className="text-sm font-medium text-ink">
                  Watermark text
                </label>
                <input
                  id={textId}
                  type="text"
                  maxLength={60}
                  value={options.text}
                  placeholder="DRAFT"
                  data-testid="mark-text"
                  onChange={(e) => set({ text: e.target.value })}
                  className="rounded-md border border-line bg-surface px-2 py-1.5 text-ink sm:w-96"
                />
                <div className="flex flex-wrap gap-2">
                  {['DRAFT', 'CONFIDENTIAL', 'SAMPLE', 'DO NOT COPY'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={btnSmall}
                      onClick={() => set({ text: t })}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </StartCard>
        );
      }}
      renderResult={({ result, download, reset, preview }) => {
        if (result.summary.tool !== 'mark') return null;
        const r = result.summary.report;
        const what = r.kind === 'logo' ? 'Logo' : 'Watermark';
        const where =
          r.place === 'master'
            ? 'on the slide master'
            : `on ${plural(r.slides.length, 'slide')}, ${POSITION_LABEL[r.position]}`;
        const notes = [
          ...r.moved.map(
            (m) =>
              `Slide ${m.slide}: ${POSITION_LABEL[m.from]} was taken, so it went to ${POSITION_LABEL[m.to]}.`,
          ),
          ...r.skipped.map((s) => `Slide ${s.slide}: ${s.reason}.`),
          r.hiddenByLayout.length
            ? `Slides that hide the master's shapes, so no ${what.toLowerCase()} shows there: ${list(r.hiddenByLayout)}.`
            : null,
          r.overlapping.length
            ? `Slides where it sits on text or a picture: ${list(r.overlapping)}.`
            : null,
          ...r.notes,
        ].filter((x): x is string => x !== null);
        return (
          <DoneCard
            title={`${what} added`}
            download={download}
            label="Download deck"
            files={result.files}
            onReset={reset}
            resetLabel="Brand another deck"
            preview={preview}
            details={
              <Group title="What was done" count={notes.length} testId="group-notes">
                <Lines items={notes} empty="It went exactly where you asked on every slide." />
              </Group>
            }
          >
            {what} {where}. Your own content was not moved. It is an ordinary shape you can select,
            move or delete in PowerPoint.
          </DoneCard>
        );
      }}
    />
  );
}
