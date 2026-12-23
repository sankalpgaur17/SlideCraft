'use client';

import type { CompressLevel, SkipReason } from '@slidecraft/tools';
import { formatSize, plural } from './messages';
import type { CompressChoices } from './protocol';
import { SingleFileTool } from './SingleFileTool';
import { Checkbox, Choice, DoneCard, Group, Lines, StartCard } from './ui';

const DEFAULTS: CompressChoices = { level: 'balanced', removeUnused: false, pngToJpeg: true };

const LEVELS: { value: CompressLevel; label: string; hint: string }[] = [
  { value: 'balanced', label: 'Balanced (recommended)', hint: 'Sharp on screens and projectors.' },
  { value: 'smaller', label: 'Smallest file', hint: 'For e-mail and sharing.' },
  { value: 'best', label: 'Best quality', hint: 'For print and big screens.' },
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
      privacy="Your file never leaves your device - images are compressed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset }) => (
        <StartCard
          file={file}
          facts={`${plural(info?.slides ?? 0, 'slide')} · ${formatSize(file.size)}`}
          heading="Make the pictures smaller"
          startLabel="Compress"
          start={start}
          reset={reset}
          testId="compress-options"
          more={
            <>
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
            </>
          }
        >
          <Choice
            legend="Quality"
            value={options.level}
            options={LEVELS}
            onChange={(level) => setOptions({ ...options, level })}
          />
        </StartCard>
      )}
      renderResult={({ result, download, reset, preview }) => {
        if (result.summary.tool !== 'compress') return null;
        const r = result.summary.report;
        const saved = r.before > 0 ? Math.round((1 - r.after / r.before) * 100) : 0;
        return (
          <DoneCard
            title={saved > 0 ? `${saved}% smaller` : 'Already as small as it gets'}
            download={download}
            label="Download compressed deck"
            onReset={reset}
            resetLabel="Compress another file"
            preview={preview}
            details={
              <>
                <Group
                  title="Images made smaller"
                  count={r.images.length}
                  open
                  testId="group-images"
                >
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
              </>
            }
          >
            <span data-testid="sizes">
              {formatSize(r.before)} → {formatSize(r.after)}
            </span>
            . Your original file is unchanged.
          </DoneCard>
        );
      }}
    />
  );
}
