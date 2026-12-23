'use client';

import { formatSize, plural } from './messages';
import type { MarkdownChoices } from './protocol';
import { SingleFileTool } from './SingleFileTool';
import { Checkbox, DoneCard, Group, Lines, StartCard } from './ui';

export const MARKDOWN_DEFAULTS: MarkdownChoices = {
  slideNumbers: true,
  notes: true,
  hiddenSlides: false,
  images: true,
};

const list = (n: number[]) => (n.length > 12 ? `${n.slice(0, 12).join(', ')} ...` : n.join(', '));

export function MarkdownTool() {
  return (
    <SingleFileTool<MarkdownChoices>
      testId="markdown-tool"
      initialOptions={MARKDOWN_DEFAULTS}
      toJob={(file, options) => ({ tool: 'markdown', file, options })}
      busyLabel="Converting to Markdown..."
      doneStatus="Markdown ready. Your file is ready to download."
      privacy="Your file never leaves your device - it is converted right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset }) => (
        <StartCard
          file={file}
          facts={
            info
              ? `${plural(info.slides, 'slide')}${info.hidden ? ` (${info.hidden} hidden)` : ''} · ${formatSize(file.size)}`
              : formatSize(file.size)
          }
          heading="Turn your slides into a Markdown file"
          startLabel="Convert to Markdown"
          start={start}
          reset={reset}
          testId="markdown-options"
          more={
            <div className="flex flex-col gap-3">
              <Checkbox
                label="Slide numbers in headings"
                hint='Headings read "Slide 3: Title" instead of just the title.'
                checked={options.slideNumbers}
                onChange={(slideNumbers) => setOptions({ ...options, slideNumbers })}
              />
              <Checkbox
                label="Speaker notes"
                hint="Added under each slide as a quote."
                checked={options.notes}
                onChange={(notes) => setOptions({ ...options, notes })}
              />
              <Checkbox
                label="Hidden slides"
                hint="Slides that are skipped in the show are left out unless you tick this."
                checked={options.hiddenSlides}
                onChange={(hiddenSlides) => setOptions({ ...options, hiddenSlides })}
              />
              <Checkbox
                label="Pictures"
                hint="Saved in an images folder next to the file and linked with their alt text."
                checked={options.images}
                onChange={(images) => setOptions({ ...options, images })}
              />
            </div>
          }
        />
      )}
      renderResult={({ result, download, reset, aiDetails }) => {
        if (result.summary.tool !== 'markdown') return null;
        const r = result.summary.report;
        const facts = [
          plural(r.slidesWritten, 'slide'),
          r.tables ? plural(r.tables, 'table') : null,
          r.images ? plural(r.images, 'picture') : null,
          r.notes ? plural(r.notes, 'set of notes', 'sets of notes') : null,
        ].filter(Boolean);
        const notes = [
          r.hiddenSkipped.length ? `Hidden slides left out: ${list(r.hiddenSkipped)}` : null,
          ...r.mergedTables.map(
            (t) =>
              `Slide ${t.slide}, table ${t.table}: merged cells are shown once, the cells they covered are empty.`,
          ),
          r.charts ? `${plural(r.charts, 'chart')} written as a note with its data table.` : null,
          r.smartArt ? `${plural(r.smartArt, 'SmartArt graphic')} listed as plain text.` : null,
          r.picturesWithoutAlt
            ? `${plural(r.picturesWithoutAlt, 'picture')} without alt text got a plain label.`
            : null,
          r.emptySlides.length ? `Slides without text: ${list(r.emptySlides)}` : null,
          ...r.notRepresented,
        ].filter((x): x is string => x !== null);
        return (
          <DoneCard
            title="Your Markdown is ready"
            download={download}
            label={result.files.length > 1 ? 'Download ZIP' : 'Download .md'}
            files={result.files}
            onReset={reset}
            resetLabel="Convert another deck"
            details={
              <>
                <Group title="What could not be shown" count={notes.length} testId="group-notes">
                  <Lines items={notes} empty="Everything was written out." />
                </Group>
                {aiDetails}
              </>
            }
          >
            {`${facts.join(' · ')}.`}
          </DoneCard>
        );
      }}
    />
  );
}
