'use client';

import type { ReactNode } from 'react';
import { formatSize, plural } from './messages';
import type { CleanChoices } from './protocol';
import { SingleFileTool } from './SingleFileTool';
import {
  Actions,
  btnPrimary,
  btnSecondary,
  Card,
  Checkbox,
  DoneCard,
  FileLine,
  Group,
  Lines,
  StepHeading,
} from './ui';

export const CLEAN_DEFAULTS: CleanChoices = {
  notes: false,
  comments: true,
  metadata: true,
  customProperties: true,
  thumbnail: true,
  hiddenSlides: false,
  hyperlinks: false,
  keepSlideJumps: true,
  macros: true,
};

const ITEMS: { key: keyof CleanChoices; label: string; hint: string }[] = [
  { key: 'notes', label: 'Speaker notes', hint: 'The notes under each slide.' },
  { key: 'comments', label: 'Comments', hint: 'Review comments and replies.' },
  {
    key: 'metadata',
    label: 'Author, company and revision',
    hint: 'Who made and edited the file, its editing history and add-in data. The title and dates are kept.',
  },
  {
    key: 'customProperties',
    label: 'Custom properties',
    hint: 'Extra fields added by other apps.',
  },
  { key: 'thumbnail', label: 'Saved preview picture', hint: 'Recreated by PowerPoint on save.' },
  { key: 'hiddenSlides', label: 'Hidden slides', hint: 'Slides that are skipped in the show.' },
  { key: 'hyperlinks', label: 'Hyperlinks', hint: 'Links to websites, files and e-mail.' },
  {
    key: 'macros',
    label: 'Macros and ActiveX controls',
    hint: 'Code in .pptm files and form controls.',
  },
];

export function CleanTool() {
  return (
    <SingleFileTool<CleanChoices>
      testId="clean-file-tool"
      initialOptions={CLEAN_DEFAULTS}
      toJob={(file, options) => ({ tool: 'clean', file, options })}
      busyLabel="Cleaning your deck…"
      doneStatus="Deck cleaned. Your file is ready to download."
      privacy="Your file never leaves your device — it is cleaned right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset }) => (
        <Card>
          <FileLine
            name={file.name}
            facts={
              info
                ? `${plural(info.slides, 'slide')}${info.hidden ? ` (${info.hidden} hidden)` : ''} · ${formatSize(file.size)}`
                : formatSize(file.size)
            }
          />
          <StepHeading className="mt-3 text-lg font-semibold text-ink">What to remove</StepHeading>
          <div className="mt-4 flex flex-col gap-3" data-testid="clean-options">
            {ITEMS.map((it) => (
              <div key={it.key}>
                <Checkbox
                  label={it.label}
                  hint={it.hint}
                  checked={options[it.key]}
                  onChange={(v) => setOptions({ ...options, [it.key]: v })}
                />
                {it.key === 'hyperlinks' && options.hyperlinks && (
                  <div className="mt-2 ml-7">
                    <Checkbox
                      label="Keep links that jump to another slide"
                      checked={options.keepSlideJumps}
                      onChange={(v) => setOptions({ ...options, keepSlideJumps: v })}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">
            Unused layouts, pictures and other leftovers are always removed. Your original file is
            never changed.
          </p>
          <Actions>
            <button type="button" onClick={start} className={btnPrimary}>
              Clean file
            </button>
            <button type="button" onClick={reset} className={btnSecondary}>
              Choose another file
            </button>
          </Actions>
        </Card>
      )}
      renderResult={({ result, download, reset }) => {
        if (result.summary.tool !== 'clean') return null;
        const r = result.summary.report;
        const removed: ReactNode[] = [];
        if (r.notes) removed.push(`Speaker notes on ${plural(r.notes, 'slide')}`);
        if (r.comments) removed.push(plural(r.comments, 'comment'));
        if (r.metadataFields.length)
          removed.push(`Document details: ${r.metadataFields.join(', ')}`);
        if (r.trackingParts.length) removed.push('Editing history and add-in data');
        if (r.customProperties) removed.push('Custom properties');
        if (r.thumbnail) removed.push('Saved preview picture');
        if (r.hiddenSlides.length)
          removed.push(
            `Hidden ${r.hiddenSlides.length === 1 ? 'slide' : 'slides'} ${r.hiddenSlides.join(', ')}`,
          );
        if (r.linksToRemovedSlides)
          removed.push(`${plural(r.linksToRemovedSlides, 'link')} to removed slides`);
        if (r.hyperlinks) removed.push(plural(r.hyperlinks, 'hyperlink'));
        if (r.macros) removed.push('Macros (VBA project)');
        if (r.activeX) removed.push(plural(r.activeX, 'ActiveX control'));
        if (r.macroLinks) removed.push(`${plural(r.macroLinks, 'link')} that ran a macro`);
        if (r.animationsRemoved.length)
          removed.push(`Animations of removed controls on slide ${r.animationsRemoved.join(', ')}`);
        if (r.prunedParts.length)
          removed.push(
            `${plural(r.prunedParts.length, 'unused part')} (layouts, pictures and leftovers)`,
          );
        const kept: ReactNode[] = r.externalLinks.map(
          (l) => `Slide ${l.slide}: linked file ${l.target} (kept — check it before sharing)`,
        );
        if (r.keptSlideJumps) kept.push(`${plural(r.keptSlideJumps, 'link')} between slides`);
        if (r.convertedToPptx) kept.push('Saved as .pptx, because the macros are gone');
        return (
          <div className="flex flex-col gap-4">
            <DoneCard
              title={r.changed ? 'Your deck is clean' : 'Nothing needed cleaning'}
              download={download}
              label="Download clean deck"
              onReset={reset}
              resetLabel="Clean another file"
            >
              {formatSize(r.sizeBefore)} → {formatSize(r.sizeAfter)}. Your original file is
              unchanged.
            </DoneCard>
            <Group title="Removed" count={removed.length} open testId="group-removed">
              <Lines items={removed} empty="Nothing was removed." />
            </Group>
            <Group title="Kept on purpose" count={kept.length} testId="group-kept">
              <Lines items={kept} empty="Nothing to note." />
            </Group>
          </div>
        );
      }}
    />
  );
}
