'use client';

import { useId } from 'react';
import { COLOUR_PALETTES } from '@slidecraft/tools';
import type { ColourChoices, PaletteChoice } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import { Checkbox, DoneCard, Group, Lines } from '../file-tools/ui';
import { plural } from '../file-tools/messages';
import { OptionsCard } from './common';
import { itemLines, ReportGroups } from './report';

export const CUSTOM_DEFAULT = ['1F4E79', '2E75B6', 'ED7D31', 'A5A5A5', 'FFC000', '70AD47'];

export const COLOUR_DEFAULTS: ColourChoices = { map: true, palette: 'keep' };

const isCustom = (p: PaletteChoice): p is { accents: string[] } => typeof p === 'object';

function Swatches({ colours }: { colours: readonly string[] }) {
  return (
    <span className="flex shrink-0 overflow-hidden rounded border border-line" aria-hidden="true">
      {colours.map((c, i) => (
        <span key={i} className="h-5 w-5 sm:h-6 sm:w-6" style={{ background: `#${c}` }} />
      ))}
    </span>
  );
}

/** Palette picker: keep the theme, one of the 8 presets, or six custom colours. */
export function PalettePicker({
  value,
  onChange,
}: {
  value: PaletteChoice;
  onChange: (p: PaletteChoice) => void;
}) {
  const name = useId();
  const custom = isCustom(value) ? value.accents : CUSTOM_DEFAULT;
  const row = 'flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-2';
  return (
    <fieldset data-testid="palette-picker">
      <legend className="font-medium text-ink">Theme palette</legend>
      <p className="text-sm text-muted">
        Swapping the palette changes the deck’s six accent colours everywhere they are used.
      </p>
      <div className="mt-2 grid gap-1 sm:grid-cols-2">
        <label className={row}>
          <input
            type="radio"
            name={name}
            checked={value === 'keep'}
            onChange={() => onChange('keep')}
            className="h-4 w-4 accent-brand"
          />
          <span className="font-medium text-ink">Keep my theme colours</span>
        </label>
        {COLOUR_PALETTES.map((p) => (
          <label key={p.id} className={row}>
            <input
              type="radio"
              name={name}
              value={p.id}
              checked={value === p.id}
              onChange={() => onChange(p.id)}
              className="h-4 w-4 accent-brand"
            />
            <Swatches colours={p.accents} />
            <span className="text-ink">{p.name}</span>
          </label>
        ))}
        <label className={row}>
          <input
            type="radio"
            name={name}
            checked={isCustom(value)}
            onChange={() => onChange({ accents: [...custom] })}
            className="h-4 w-4 accent-brand"
          />
          <span className="text-ink">Custom</span>
        </label>
      </div>
      {isCustom(value) && (
        <div className="mt-3 flex flex-wrap gap-3" data-testid="custom-palette">
          {value.accents.map((c, i) => (
            <label key={i} className="flex flex-col items-center gap-1 text-xs text-muted">
              <input
                type="color"
                value={`#${c.toLowerCase()}`}
                aria-label={`Accent ${i + 1}`}
                onChange={(e) => {
                  const accents = [...value.accents];
                  accents[i] = e.target.value.slice(1).toUpperCase();
                  onChange({ accents });
                }}
                className="h-9 w-12 cursor-pointer rounded border border-line bg-surface"
              />
              Accent {i + 1}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

export function ColoursTool() {
  return (
    <SingleFileTool<ColourChoices>
      aiCheck
      testId="colours-tool"
      initialOptions={COLOUR_DEFAULTS}
      toJob={(file, options) => ({ tool: 'colours', file, options })}
      busyLabel="Fixing colours…"
      doneStatus="Colours fixed. Your file is ready to download."
      privacy="Your file never leaves your device - it is fixed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => (
        <OptionsCard
          file={file}
          info={info}
          heading="Colours"
          startLabel="Fix colours"
          start={start}
          reset={reset}
          ai={ai}
          testId="colour-options"
        >
          <Checkbox
            label="Move off-theme colours to the nearest theme colour"
            hint="Text, fills and outlines that are close to a theme colour (ΔE ≤ 12). Greys, pictures and logos are left alone; a change that would make text harder to read is skipped."
            checked={options.map}
            onChange={(map) => setOptions({ ...options, map })}
          />
          <PalettePicker
            value={options.palette}
            onChange={(palette) => setOptions({ ...options, palette })}
          />
        </OptionsCard>
      )}
      renderResult={({ result, download, reset }) => {
        if (result.summary.tool !== 'fix') return null;
        const r = result.summary.report;
        const contrast = r.kept.filter((k) => k.reason === 'contrast');
        return (
          <div className="flex flex-col gap-4">
            <DoneCard
              title={
                r.fixed.length
                  ? `${plural(r.fixed.length, 'colour')} fixed`
                  : 'All colours already use the theme'
              }
              download={download}
              label="Download fixed deck"
              onReset={reset}
              resetLabel="Fix another file"
            >
              Your original file is unchanged.
            </DoneCard>
            {contrast.length > 0 && (
              <Group title="Contrast warnings" count={contrast.length} open testId="group-contrast">
                <p className="mb-2 text-sm text-muted">
                  These colours were left as they are: the theme colour would make the text harder
                  to read.
                </p>
                <Lines items={itemLines(contrast)} empty="" />
              </Group>
            )}
            <ReportGroups report={r} />
          </div>
        );
      }}
    />
  );
}
