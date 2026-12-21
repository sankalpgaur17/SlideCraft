'use client';

import { PRO_STEP_LABELS, PRO_STEPS } from '@slidecraft/tools';
import type { ProStep, ProStepReport } from '@slidecraft/tools';
import { plural } from '../file-tools/messages';
import type { ProChoices } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import { Checkbox, DoneCard, Group, Lines, needLook } from '../file-tools/ui';
import { OptionsCard, SelectField } from './common';
import { GROUP_TITLES, itemLines } from './report';

export const PRO_DEFAULTS: ProChoices = {
  steps: Object.fromEntries(PRO_STEPS.map((s) => [s, true])) as Record<ProStep, boolean>,
  heading: '',
  body: '',
};

const HINTS: Record<ProStep, string> = {
  fonts: 'One heading font and one body font; code and symbols kept.',
  spelling: 'Clear typos fixed; names, terms and unsure words listed for you.',
  fontSizes: 'One size per list and role, text kept inside its box and slide.',
  colours: 'Off-theme colours moved to the nearest theme colour (the palette stays).',
  alignment: 'Nearly lined-up edges snapped; even gaps in rows and columns.',
  consistency:
    'Titles in one place, one left edge for text, bullets alike, no wide justified gaps.',
  stretchedImages: 'Squashed or stretched pictures get their proportions back.',
  emptyPlaceholders: 'Empty “Click to add text” boxes removed (titles kept).',
  offSlide: 'Shapes lying outside the slide and overlapping text listed for you to decide.',
  slideNumbers: 'Slide numbers on every slide - only if some slides already have them.',
};

function stepLine(s: ProStepReport) {
  const label = PRO_STEP_LABELS[s.tool];
  if (s.status === 'off')
    return s.notes.some((n) => n.startsWith('Undone after the AI review'))
      ? `${label}: undone after the AI review`
      : `${label}: off`;
  if (s.status === 'failed') return `${label}: skipped - this step couldn’t run on your deck`;
  const parts = [`${s.fixed.length} fixed`];
  if (s.kept.length) parts.push(`${s.kept.length} kept`);
  if (s.unsure.length) parts.push(`${s.unsure.length} for review`);
  return `${label}: ${parts.join(' · ')}`;
}

/** One review group with a sub-list per step that has items. */
function StepGroup({
  kind,
  steps,
}: {
  kind: 'fixed' | 'kept' | 'unsure';
  steps: readonly ProStepReport[];
}) {
  const withItems = steps.filter((s) => s[kind].length > 0);
  const count = withItems.reduce((n, s) => n + s[kind].length, 0);
  return (
    <Group
      title={GROUP_TITLES[kind]}
      count={count}
      open={kind === 'fixed'}
      testId={`group-${kind}`}
    >
      {withItems.length === 0 ? (
        <p className="text-sm text-muted">
          {kind === 'fixed'
            ? 'Nothing needed fixing.'
            : kind === 'kept'
              ? 'Nothing was kept back.'
              : 'Nothing needs your review.'}
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {withItems.map((s) => (
            <section key={s.tool} data-testid={`${kind}-${s.tool}`}>
              <h3 className="mb-2 text-sm font-semibold text-ink">
                {PRO_STEP_LABELS[s.tool]}{' '}
                <span className="font-normal text-muted">({s[kind].length})</span>
              </h3>
              <Lines items={itemLines(s[kind], 50)} empty="" />
            </section>
          ))}
        </div>
      )}
    </Group>
  );
}

export function ProfessionalTool() {
  return (
    <SingleFileTool<ProChoices>
      aiCheck
      testId="professional-tool"
      inspectExtras={['fonts']}
      takePending
      initialOptions={PRO_DEFAULTS}
      toJob={(file, options) => ({ tool: 'pro', file, options })}
      busyLabel="Making your deck professional…"
      doneStatus="Your deck is fixed. Your file is ready to download."
      privacy="Your file never leaves your device - it is fixed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => {
        const fonts = info?.fonts;
        const fontOptions = (which: 'heading' | 'body') => [
          { value: '', label: `Suggested: ${fonts?.suggested[which] ?? 'from your deck'}` },
          ...(fonts?.options ?? []).map((f) => ({ value: f, label: f })),
        ];
        const anyOn = PRO_STEPS.some((s) => options.steps[s]);
        return (
          <OptionsCard
            file={file}
            info={info}
            heading="Fonts, sizes, colours and layout in one go"
            startLabel="Make it professional"
            start={start}
            reset={reset}
            ai={ai}
            testId="pro-options"
            disabled={!anyOn}
          >
            <div className="flex flex-col gap-3">
              {PRO_STEPS.map((s) => (
                <Checkbox
                  key={s}
                  label={PRO_STEP_LABELS[s]}
                  hint={HINTS[s]}
                  checked={options.steps[s]}
                  onChange={(v) => setOptions({ ...options, steps: { ...options.steps, [s]: v } })}
                />
              ))}
            </div>
            {options.steps.fonts && (
              <div className="flex flex-col gap-3 border-t border-line pt-4">
                <SelectField
                  label="Heading font"
                  value={options.heading}
                  options={fontOptions('heading')}
                  onChange={(heading) => setOptions({ ...options, heading })}
                  testId="heading-font"
                />
                <SelectField
                  label="Body font"
                  value={options.body}
                  options={fontOptions('body')}
                  onChange={(body) => setOptions({ ...options, body })}
                  testId="body-font"
                />
              </div>
            )}
          </OptionsCard>
        );
      }}
      renderResult={({ result, download, reset, preview, aiDetails }) => {
        if (result.summary.tool !== 'pro') return null;
        const { steps, totals } = result.summary.report;
        return (
          <DoneCard
            title={
              totals.fixed
                ? `Fixed ${plural(totals.fixed, 'thing')}`
                : 'Your deck already looks professional'
            }
            download={download}
            label="Download professional deck"
            onReset={reset}
            resetLabel="Fix another file"
            preview={preview}
            details={
              <>
                <div className="rounded-[14px] border border-line bg-surface px-5 py-4">
                  <h3 className="font-semibold text-ink">Steps</h3>
                  <ol
                    className="mt-2 flex flex-col gap-1.5 text-sm text-ink"
                    data-testid="pro-steps"
                  >
                    {steps.map((s) => (
                      <li key={s.tool} data-status={s.status} className="flex items-start gap-2">
                        <span
                          aria-hidden="true"
                          className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${s.status === 'done' ? 'bg-fixed' : s.status === 'failed' ? 'bg-danger' : 'bg-line'}`}
                        />
                        {stepLine(s)}
                      </li>
                    ))}
                  </ol>
                </div>
                <StepGroup kind="fixed" steps={steps} />
                <StepGroup kind="kept" steps={steps} />
                <StepGroup kind="unsure" steps={steps} />
                {aiDetails}
              </>
            }
          >
            {needLook(totals.unsure)}Your original file is unchanged.
          </DoneCard>
        );
      }}
    />
  );
}
