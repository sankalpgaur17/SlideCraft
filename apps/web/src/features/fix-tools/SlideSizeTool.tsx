'use client';

import { useEffect, useId, useRef } from 'react';
import type { SlideAspect } from '@slidecraft/tools';
import type { DeckInfo, SlideSizeChoices } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import type { OptionsProps } from '../file-tools/SingleFileTool';
import { FixResultView, OptionsCard } from './common';

export const SLIDE_SIZE_DEFAULTS: SlideSizeChoices = { to: '16:9' };

const CHOICES: { value: SlideAspect; label: string; hint: string }[] = [
  {
    value: '16:9',
    label: 'Widescreen 16:9',
    hint: '13.33 × 7.5 in - today’s screens and projectors',
  },
  { value: '4:3', label: 'Standard 4:3', hint: '10 × 7.5 in - older projectors and print' },
];

/** What the deck is now, in words. */
export function currentShape(info: DeckInfo | null): string | null {
  const s = info?.slideSize;
  if (!s) return null;
  const inches = (e: number) => `${Math.round((e / 914400) * 100) / 100}`;
  const shape = s.aspect === 'other' ? 'a custom size' : s.aspect;
  return `Your slides are ${shape} (${inches(s.cx)} × ${inches(s.cy)} in).`;
}

/** The other shape than the deck's (16:9 for 4:3 and custom decks). */
export const otherShape = (info: DeckInfo | null): SlideAspect =>
  info?.slideSize?.aspect === '16:9' ? '4:3' : '16:9';

function SizeOptions(p: OptionsProps<SlideSizeChoices>) {
  const { file, info, options, setOptions, start, reset, ai } = p;
  const name = useId();
  const picked = useRef<DeckInfo | null>(null);
  useEffect(() => {
    if (info && picked.current !== info) {
      picked.current = info;
      setOptions({ to: otherShape(info) });
    }
  }, [info, setOptions]);
  const same = info?.slideSize?.aspect === options.to;
  return (
    <OptionsCard
      customise={false}
      file={file}
      info={info}
      heading="New slide size"
      startLabel={`Change to ${options.to}`}
      start={start}
      reset={reset}
      ai={ai}
      testId="slide-size-options"
    >
      {currentShape(info) && <p className="text-sm text-muted">{currentShape(info)}</p>}
      <fieldset>
        <legend className="sr-only">New slide size</legend>
        <div className="flex flex-col gap-2">
          {CHOICES.map((c) => (
            <label key={c.value} className="flex cursor-pointer items-start gap-3">
              <input
                type="radio"
                name={name}
                checked={options.to === c.value}
                onChange={() => setOptions({ to: c.value })}
                className="mt-1 h-4 w-4 accent-brand"
              />
              <span>
                <span className="font-medium text-ink">{c.label}</span>
                <span className="block text-sm text-muted">{c.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-muted" data-testid="slide-size-hint">
        {same
          ? 'Your slides already have this shape, so nothing will change.'
          : 'Layouts and placeholders stretch to the new shape; pictures, charts and tables keep their proportions and are re-centred, and background pictures are trimmed, never stretched. Anything that would end up off the slide is listed for you.'}
      </p>
    </OptionsCard>
  );
}

export function SlideSizeTool() {
  return (
    <SingleFileTool<SlideSizeChoices>
      aiCheck
      testId="slide-size-tool"
      inspectExtras={['slideSize']}
      initialOptions={SLIDE_SIZE_DEFAULTS}
      toJob={(file, options) => ({ tool: 'slideSize', file, options })}
      busyLabel="Changing the slide size…"
      doneStatus="Slide size changed. Your file is ready to download."
      privacy="Your file never leaves your device - it is changed right here in your browser."
      renderOptions={(p) => <SizeOptions {...p} />}
      renderResult={(p) => (
        <FixResultView
          {...p}
          title={() => 'Slide size changed'}
          none="Your slides already had this shape"
        />
      )}
    />
  );
}
