'use client';

import type { TextFormat } from '@slidecraft/tools';
import { formatSize, plural } from './messages';
import type { ExtractChoices } from './protocol';
import { SingleFileTool } from './SingleFileTool';
import { Checkbox, Choice, DoneCard, Group, Lines, StartCard } from './ui';

const DEFAULTS: ExtractChoices = { images: true, text: true, notes: true, textFormat: 'markdown' };

const FORMATS: { value: TextFormat; label: string; hint: string }[] = [
  { value: 'markdown', label: 'Markdown (.md)', hint: 'Headings, bullets and tables.' },
  { value: 'text', label: 'Plain text (.txt)', hint: 'Just the words.' },
  { value: 'csv', label: 'CSV (.csv)', hint: 'One row per paragraph, for spreadsheets.' },
  { value: 'json', label: 'JSON (.json)', hint: 'Structured, for developers.' },
];

const list = (n: number[]) => (n.length > 12 ? `${n.slice(0, 12).join(', ')} …` : n.join(', '));

export function ExtractTool() {
  return (
    <SingleFileTool<ExtractChoices>
      testId="extract-tool"
      initialOptions={DEFAULTS}
      toJob={(file, options) => ({ tool: 'extract', file, options })}
      busyLabel="Extracting…"
      doneStatus="Content extracted. Your files are ready to download."
      privacy="Your file never leaves your device - everything is extracted right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset }) => (
        <StartCard
          file={file}
          facts={`${plural(info?.slides ?? 0, 'slide')} · ${formatSize(file.size)}`}
          heading="Pictures, slide text and notes, ready to save"
          startLabel="Extract"
          start={start}
          reset={reset}
          disabled={!options.images && !options.text && !options.notes}
          testId="extract-options"
          more={
            <>
              <div className="flex flex-col gap-3">
                <Checkbox
                  label="Images"
                  hint="Original pictures, at full quality."
                  checked={options.images}
                  onChange={(images) => setOptions({ ...options, images })}
                />
                <Checkbox
                  label="Slide text"
                  hint="Titles first, then text in reading order; tables included."
                  checked={options.text}
                  onChange={(text) => setOptions({ ...options, text })}
                />
                <Checkbox
                  label="Speaker notes"
                  checked={options.notes}
                  onChange={(notes) => setOptions({ ...options, notes })}
                />
              </div>
              {(options.text || options.notes) && (
                <Choice
                  legend="Text format"
                  value={options.textFormat}
                  options={FORMATS}
                  onChange={(textFormat) => setOptions({ ...options, textFormat })}
                />
              )}
            </>
          }
        />
      )}
      renderResult={({ result, download, reset }) => {
        if (result.summary.tool !== 'extract') return null;
        const r = result.summary.report;
        const facts = [
          r.images.length ? plural(r.images.length, 'image') : null,
          r.textFile ? r.textFile : null,
        ].filter(Boolean);
        return (
          <DoneCard
            title={
              result.files.length === 0
                ? 'Nothing to extract'
                : `Extracted ${plural(result.files.length, 'file')}`
            }
            download={download}
            label={result.files.length > 1 ? 'Download ZIP' : 'Download'}
            files={result.files}
            onReset={reset}
            resetLabel="Extract from another file"
            details={
              <Group title="Notes" testId="group-notes">
                <Lines
                  items={[
                    r.duplicateImages
                      ? `${plural(r.duplicateImages, 'repeated picture')} saved once`
                      : null,
                    r.emptySlides.length ? `Slides without text: ${list(r.emptySlides)}` : null,
                    r.slidesWithoutNotes.length
                      ? `Slides without notes: ${list(r.slidesWithoutNotes)}`
                      : null,
                  ].filter((x): x is string => x !== null)}
                  empty="Nothing to note."
                />
              </Group>
            }
          >
            {facts.length
              ? `${facts.join(' · ')} from ${plural(r.slideCount, 'slide')}.`
              : 'This deck has no pictures or text to extract.'}
          </DoneCard>
        );
      }}
    />
  );
}
