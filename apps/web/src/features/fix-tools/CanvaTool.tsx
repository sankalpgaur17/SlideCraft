'use client';

import Link from 'next/link';
import type { CanvaChoices } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import type { ResultProps } from '../file-tools/SingleFileTool';
import { Card, Checkbox } from '../file-tools/ui';
import { FixResultView, OptionsCard } from './common';

export const CANVA_DEFAULTS: CanvaChoices = { fontNames: true, mergeLines: true, titles: true };

/** True when at least one repair is switched on. */
export const canvaReady = (c: CanvaChoices): boolean => c.fontNames || c.mergeLines || c.titles;

function CanvaResult(p: ResultProps) {
  const fonts = p.result.summary.tool === 'fix' ? (p.result.summary.offThemeFonts ?? []) : [];
  return (
    <div className="flex flex-col gap-4">
      <FixResultView
        {...p}
        title={(n) => `${n} ${n === 1 ? 'export problem' : 'export problems'} fixed`}
        none="No export problems found"
      />
      {fonts.length > 0 && (
        <Card>
          <div data-testid="fonts-handoff">
            <h3 className="font-semibold text-ink">Fonts outside your theme</h3>
            <p className="mt-1 text-sm text-muted">
              This deck uses {fonts.join(', ')}. Fix fonts gives it one heading font and one body
              font.
            </p>
            <Link
              href="/tools/fix-fonts"
              className="mt-3 inline-block font-medium text-brand underline underline-offset-2"
            >
              Open Fix fonts
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}

export function CanvaTool() {
  return (
    <SingleFileTool<CanvaChoices>
      aiCheck
      testId="canva-tool"
      initialOptions={CANVA_DEFAULTS}
      toJob={(file, options) => ({ tool: 'canva', file, options })}
      busyLabel="Fixing export problems…"
      doneStatus="Export problems fixed. Your file is ready to download."
      privacy="Your file never leaves your device - it is fixed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => (
        <OptionsCard
          file={file}
          info={info}
          heading="What to fix"
          startLabel="Fix export problems"
          start={start}
          reset={reset}
          ai={ai}
          testId="canva-options"
          disabled={!canvaReady(options)}
        >
          <Checkbox
            label="Font names"
            hint="“Montserrat Bold” becomes Montserrat in bold, so the font works everywhere."
            checked={options.fontNames}
            onChange={(fontNames) => setOptions({ ...options, fontNames })}
          />
          <Checkbox
            label="Text split into lines"
            hint="One text box per line is merged into one box with paragraphs, so the text can be edited."
            checked={options.mergeLines}
            onChange={(mergeLines) => setOptions({ ...options, mergeLines })}
          />
          <Checkbox
            label="Missing slide titles"
            hint="The largest text at the top becomes the slide title, so outlines and screen readers find it."
            checked={options.titles}
            onChange={(titles) => setOptions({ ...options, titles })}
          />
          <p className="text-sm text-muted">
            Pictures split into tiles and text split into words are listed for you; nothing changes
            unless the text looks exactly as before.
          </p>
        </OptionsCard>
      )}
      renderResult={(p) => <CanvaResult {...p} />}
    />
  );
}
