'use client';

import { isLowMemoryDevice } from './device';
import { formatSize, plural } from './messages';
import type { PdfChoices } from './protocol';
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
  StepHeading,
} from './ui';

const DEFAULTS: PdfChoices = { slideSize: 'match', quality: 'balanced', notes: true };

const inches = (emu: number) => (emu / 914400).toFixed(2).replace(/\.?0+$/, '');

export function PdfTool() {
  return (
    <SingleFileTool<PdfChoices>
      testId="pdf-to-ppt-tool"
      input="pdf"
      initialOptions={DEFAULTS}
      toJob={(file, options) => ({
        tool: 'pdf',
        file,
        options: { ...options, lowMemory: isLowMemoryDevice() },
      })}
      busyLabel="Converting pages…"
      doneStatus="PDF converted. Your deck is ready to download."
      privacy="Your file never leaves your device - pages are converted right here in your browser."
      renderOptions={({ file, options, setOptions, start, reset }) => (
        <Card>
          <FileLine name={file.name} facts={formatSize(file.size)} />
          <StepHeading className="mt-3 text-lg font-semibold text-ink">Options</StepHeading>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Choice
              legend="Slide size"
              value={options.slideSize}
              onChange={(slideSize) => setOptions({ ...options, slideSize })}
              options={[
                { value: 'match', label: 'Match the PDF page' },
                { value: '16:9', label: 'Widescreen 16:9' },
                { value: '4:3', label: 'Standard 4:3' },
              ]}
            />
            <Choice
              legend="Picture quality"
              value={options.quality}
              onChange={(quality) => setOptions({ ...options, quality })}
              options={[
                { value: 'balanced', label: 'Balanced', hint: '150 ppi - smaller file' },
                { value: 'high', label: 'High', hint: '220 ppi - sharper' },
              ]}
            />
          </div>
          <div className="mt-5">
            <Checkbox
              label="Put each page’s text in the speaker notes"
              checked={options.notes}
              onChange={(notes) => setOptions({ ...options, notes })}
            />
          </div>
          <p className="mt-4 text-sm text-muted">
            Each page becomes one slide with the page as a picture. Editable text (OCR) is coming
            later.
          </p>
          <Actions>
            <button type="button" onClick={start} className={btnPrimary}>
              Convert to PowerPoint
            </button>
            <button type="button" onClick={reset} className={btnSecondary}>
              Choose another file
            </button>
          </Actions>
        </Card>
      )}
      renderResult={({ result, download, reset }) => {
        if (result.summary.tool !== 'pdf') return null;
        const s = result.summary.summary;
        return (
          <DoneCard
            title={`Converted ${plural(s.pages, 'page')} to slides`}
            download={download}
            label="Download PowerPoint"
            onReset={reset}
            resetLabel="Convert another PDF"
          >
            Slides are {inches(s.slideSize.cx)} × {inches(s.slideSize.cy)} in, pictures at {s.ppi}{' '}
            ppi
            {s.notesPages
              ? `; text from ${plural(s.notesPages, 'page')} is in the speaker notes`
              : ''}
            .
          </DoneCard>
        );
      }}
    />
  );
}
