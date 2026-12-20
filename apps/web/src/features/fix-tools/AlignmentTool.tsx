'use client';

import type { AlignmentChoices } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import { Choice } from '../file-tools/ui';
import { FixResultView, OptionsCard } from './common';

export const ALIGNMENT_DEFAULTS: AlignmentChoices = { tolerance: 0.05 };

const TOLERANCES = [
  { value: '0.02', label: 'Tight - 0.02 in', hint: 'Only edges that are almost the same.' },
  { value: '0.05', label: 'Normal - 0.05 in', hint: 'Recommended.' },
  { value: '0.1', label: 'Loose - 0.1 in', hint: 'Also snaps edges a little further apart.' },
] as const;

export function AlignmentTool() {
  return (
    <SingleFileTool<AlignmentChoices>
      aiCheck
      testId="alignment-tool"
      initialOptions={ALIGNMENT_DEFAULTS}
      toJob={(file, options) => ({ tool: 'alignment', file, options })}
      busyLabel="Lining things up…"
      doneStatus="Alignment fixed. Your file is ready to download."
      privacy="Your file never leaves your device - it is fixed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => (
        <OptionsCard
          file={file}
          info={info}
          heading="Line up boxes and even out gaps"
          startLabel="Fix alignment"
          start={start}
          reset={reset}
          ai={ai}
          testId="alignment-options"
        >
          <Choice
            legend="Snap edges that are this close"
            value={String(options.tolerance) as (typeof TOLERANCES)[number]['value']}
            options={TOLERANCES}
            onChange={(v) => setOptions({ tolerance: Number(v) })}
          />
          <p className="text-sm text-muted">
            Rows and columns of three or more similar boxes also get even gaps. Rotated, locked and
            grouped shapes stay where they are; connectors follow the boxes they join.
          </p>
        </OptionsCard>
      )}
      renderResult={(p) => (
        <FixResultView
          {...p}
          title={(n) => `${n} ${n === 1 ? 'shape' : 'shapes'} lined up`}
          none="Everything already lines up"
        />
      )}
    />
  );
}
