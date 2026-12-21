'use client';

import { DEFAULT_SIZE_FLOOR, DEFAULT_TYPE_SCALE } from '@slidecraft/tools';
import type { FontSizeChoices } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import { FixResultView, NumberField, OptionsCard } from './common';

export const FONT_SIZE_DEFAULTS: FontSizeChoices = {
  title: DEFAULT_TYPE_SCALE.title,
  subtitle: DEFAULT_TYPE_SCALE.subtitle,
  body: DEFAULT_TYPE_SCALE.body1,
  caption: DEFAULT_TYPE_SCALE.caption,
  floor: DEFAULT_SIZE_FLOOR,
};

const FIELDS: { key: keyof FontSizeChoices; label: string; min: number; max: number }[] = [
  { key: 'title', label: 'Titles', min: 6, max: 200 },
  { key: 'subtitle', label: 'Subtitles', min: 6, max: 200 },
  { key: 'body', label: 'Body text', min: 6, max: 200 },
  { key: 'caption', label: 'Captions', min: 6, max: 200 },
  { key: 'floor', label: 'Smallest size', min: 6, max: 72 },
];

export function FontSizesTool() {
  return (
    <SingleFileTool<FontSizeChoices>
      aiCheck
      testId="font-sizes-tool"
      initialOptions={FONT_SIZE_DEFAULTS}
      toJob={(file, options) => ({ tool: 'fontSizes', file, options })}
      busyLabel="Fixing font sizes…"
      doneStatus="Font sizes fixed. Your file is ready to download."
      privacy="Your file never leaves your device - it is fixed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => (
        <OptionsCard
          file={file}
          info={info}
          heading="One text size for each kind of text"
          startLabel="Fix font sizes"
          start={start}
          reset={reset}
          ai={ai}
          testId="font-size-options"
        >
          <p className="text-sm text-muted">
            One size per role. Lower list levels step down by 2 pt; nothing goes below the smallest
            size. Tables only get the smallest size.
          </p>
          {FIELDS.map((f) => (
            <NumberField
              key={f.key}
              label={f.label}
              value={options[f.key]}
              min={f.min}
              max={f.max}
              unit="pt"
              onChange={(v) => setOptions({ ...options, [f.key]: v })}
            />
          ))}
        </OptionsCard>
      )}
      renderResult={(p) => (
        <FixResultView
          {...p}
          title={(n) => `Sizes fixed in ${n} ${n === 1 ? 'place' : 'places'}`}
          none="All text sizes already fit the scale"
        />
      )}
    />
  );
}
