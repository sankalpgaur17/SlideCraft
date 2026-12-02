'use client';

import type { CompressLevel, SkipReason } from '@slidecraft/tools';
import { formatSize, plural } from './messages';
import type { CompressChoices } from './protocol';
import { SingleFileTool } from './SingleFileTool';
import {
  Actions,
  btnPrimary,
  btnSecondary,
  Card,
  Checkbox,
  Choice,
  DoneCard,
  FileLine,
  Group,
  Lines,
  StepHeading,
} from './ui';

const DEFAULTS: CompressChoices = { level: 'balanced', removeUnused: true, pngToJpeg: true };

const LEVELS: { value: CompressLevel; label: string; hint: string }[] = [
  { value: 'balanced', label: 'Balanced', hint: 'Sharp on screen and projectors (150 ppi).' },
  { value: 'smaller', label: 'Smaller', hint: 'For e-mail and sharing (110 ppi).' },
  { value: 'best', label: 'Best quality', hint: 'For print and big screens (220 ppi).' },
];

const SKIP: Record<SkipReason, string> = {
  'audio-video': 'Audio or video (not compressed yet)',
  'unsupported-type': 'Format kept as it is',
  unused: 'Not shown on any slide',
  tiled: 'Used as a tiled pattern',
  'too-large': 'Too large to process in the browser',
  'decode-failed': 'Couldn’t be read',
  'small-saving': 'Already small enough',
  orientation: 'Kept to preserve its orientation',
  'colour-profile': 'Kept to preserve its colours (colour profile)',
};

const leaf = (p: string) => p.split('/').pop() ?? p;

export function CompressTool() {
  return (
    <SingleFileTool<CompressChoices>
      testId="compress-tool"
      initialOptions={DEFAULTS}
      toJob={(file, options) => ({ tool: 'compress', file, options })}
      busyLabel="Compressing images…"
      doneStatus="Deck compressed. Your file is ready to download."
      privacy="Your file never leaves your device — images are compressed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset }) => (
        <Card>
          <FileLine
            name={file.name}
            facts={`${plural(info?.slides ?? 0, 'slide')} · ${formatSize(file.size)}`}
          />
          <StepHeading className="mt-3 text-lg font-semibold text-ink">Compression</StepHeading>
          <div className="mt-4">
            <Choice
              legend="Quality"
              value={options.level}
              options={LEVELS}
              onChange={(level) => setOptions({ ...options, level })}
            />
          </div>
          <div className="mt-5 flex flex-col gap-3">
            <Checkbox
              label="Remove unused layouts and media"
              checked={options.removeUnused}
              onChange={(removeUnused) => setOptions({ ...options, removeUnused })}
            />
            <Checkbox
              label="Convert photos saved as PNG to JPEG"
              hint="Pictures with transparency stay PNG."
              checked={options.pngToJpeg}
              onChange={(pngToJpeg) => setOptions({ ...options, pngToJpeg })}
            />
          </div>
          <Actions>
            <button type="button" onClick={start} className={btnPrimary}>
              Compress
            </button>
            <button type="button" onClick={reset} className={btnSecondary}>
              Choose another file
            </button>
          </Actions>
        </Card>
      )}
      renderResult={({ result, download, reset }) => {
        if (result.summary.tool !== 'compress') return null;
        const r = result.summary.report;
        const saved = r.before > 0 ? Math.round((1 - r.after / r.before) * 100) : 0;
        return (
          <div className="flex flex-col gap-4">
            <DoneCard
              title={saved > 0 ? `${saved}% smaller` : 'Already as small as it gets'}
              download={download}
              label="Download compressed deck"
              onReset={reset}
              resetLabel="Compress another file"
            >
              <span data-testid="sizes">
                {formatSize(r.before)} → {formatSize(r.after)}
              </span>
              . Your original file is unchanged.
            </DoneCard>
            <Group title="Images made smaller" count={r.images.length} open testId="group-images">
              <Lines
                items={r.images.map(
                  (i) =>
                    `${leaf(i.part)}: ${i.width}×${i.height} → ${i.newWidth}×${i.newHeight} px, ${formatSize(i.bytesBefore)} → ${formatSize(i.bytesAfter)}${i.newContentType !== i.contentType ? ' (now JPEG)' : ''}`,
                )}
                empty="No image needed shrinking."
              />
            </Group>
            <Group
              title="Left as they were"
              count={r.skipped.length + (r.duplicatesRemoved ? 1 : 0)}
              testId="group-skipped"
            >
              <Lines
                items={[
                  ...(r.duplicatesRemoved
                    ? [`${plural(r.duplicatesRemoved, 'duplicate image')} stored once`]
                    : []),
                  ...r.skipped.map((s) => `${leaf(s.part)}: ${SKIP[s.reason]}`),
                ]}
                empty="Nothing to note."
              />
            </Group>
          </div>
        );
      }}
    />
  );
}
