'use client';

import type { StretchChoices } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import { Checkbox } from '../file-tools/ui';
import { FixResultView, OptionsCard } from './common';

export const STRETCH_DEFAULTS: StretchChoices = { flagLowResolution: true };

export function StretchedImagesTool() {
  return (
    <SingleFileTool<StretchChoices>
      aiCheck
      testId="stretched-images-tool"
      initialOptions={STRETCH_DEFAULTS}
      toJob={(file, options) => ({ tool: 'stretched', file, options })}
      busyLabel="Fixing stretched images…"
      doneStatus="Images fixed. Your file is ready to download."
      privacy="Your file never leaves your device - it is fixed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => (
        <OptionsCard
          file={file}
          info={info}
          heading="Give stretched pictures their shape back"
          startLabel="Fix stretched images"
          start={start}
          reset={reset}
          ai={ai}
          testId="stretch-options"
        >
          <p className="text-sm text-muted">
            Pictures squashed or stretched by more than 3% get their real proportions back, centred
            inside the same box - nothing is cropped.
          </p>
          <Checkbox
            label="Flag blurry pictures"
            hint="List pictures under 96 ppi at the size they are shown (nothing is changed)."
            checked={options.flagLowResolution}
            onChange={(flagLowResolution) => setOptions({ flagLowResolution })}
          />
        </OptionsCard>
      )}
      renderResult={(p) => (
        <FixResultView
          {...p}
          title={(n) => `${n} ${n === 1 ? 'picture' : 'pictures'} restored`}
          none="No picture is stretched"
        />
      )}
    />
  );
}
