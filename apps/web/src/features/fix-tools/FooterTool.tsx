'use client';

import { useId } from 'react';
import type { FooterAction, FooterChoices } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import { Checkbox } from '../file-tools/ui';
import { FixResultView, OptionsCard } from './common';

export const FOOTER_DEFAULTS: FooterChoices = {
  slideNumber: 'add',
  date: 'keep',
  footer: 'keep',
  footerText: '',
  skipTitleSlides: true,
};

const ACTIONS: { value: FooterAction; label: string }[] = [
  { value: 'add', label: 'Add' },
  { value: 'remove', label: 'Remove' },
  { value: 'keep', label: 'Leave as is' },
];

function ActionRow({
  legend,
  value,
  onChange,
  now,
  addLabel = 'Add',
}: {
  legend: string;
  value: FooterAction;
  onChange: (v: FooterAction) => void;
  now: string | null;
  addLabel?: string;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="font-medium text-ink">{legend}</legend>
      {now && <p className="text-sm text-muted">{now}</p>}
      <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
        {ACTIONS.map((a) => (
          <label key={a.value} className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={name}
              checked={value === a.value}
              onChange={() => onChange(a.value)}
              className="h-4 w-4 accent-brand"
            />
            <span className="text-ink">{a.value === 'add' ? addLabel : a.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** True when the choices change something and the footer text (if set) is usable. */
export const footerReady = (c: FooterChoices): boolean =>
  (c.slideNumber !== 'keep' || c.date !== 'keep' || c.footer !== 'keep') &&
  (c.footer !== 'add' || (c.footerText.trim() !== '' && c.footerText.length <= 500));

export function FooterTool() {
  const textId = useId();
  return (
    <SingleFileTool<FooterChoices>
      aiCheck
      testId="footer-tool"
      inspectExtras={['footer']}
      initialOptions={FOOTER_DEFAULTS}
      toJob={(file, options) => ({ tool: 'footer', file, options })}
      busyLabel="Updating slide numbers and footers…"
      doneStatus="Slide numbers and footers updated. Your file is ready to download."
      privacy="Your file never leaves your device - it is fixed right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => {
        const n = info?.slides ?? 0;
        const f = info?.footer;
        const now = (count: number | undefined) =>
          f && count !== undefined ? `Now on ${count} of ${n} slides.` : null;
        return (
          <OptionsCard
            file={file}
            info={info}
            heading="What should every slide show?"
            startLabel="Update slides"
            start={start}
            reset={reset}
            ai={ai}
            testId="footer-options"
            disabled={!footerReady(options)}
            inputs={
              <>
                <ActionRow
                  legend="Slide numbers"
                  value={options.slideNumber}
                  now={now(f?.slideNumber)}
                  onChange={(slideNumber) => setOptions({ ...options, slideNumber })}
                />
                <ActionRow
                  legend="Footer text"
                  value={options.footer}
                  addLabel="Set"
                  now={
                    f
                      ? `Now on ${f.footer} of ${n} slides${f.footerText ? `: “${f.footerText}”` : ''}.`
                      : null
                  }
                  onChange={(footer) =>
                    setOptions({
                      ...options,
                      footer,
                      footerText: options.footerText || f?.footerText || '',
                    })
                  }
                />
                {options.footer === 'add' && (
                  <div className="ml-6 flex flex-col gap-1">
                    <label htmlFor={textId} className="text-sm font-medium text-ink">
                      Footer text
                    </label>
                    <input
                      id={textId}
                      type="text"
                      maxLength={500}
                      value={options.footerText}
                      onChange={(e) => setOptions({ ...options, footerText: e.target.value })}
                      className="rounded-md border border-line bg-surface px-2 py-1.5 text-ink sm:w-96"
                    />
                  </div>
                )}
                <ActionRow
                  legend="Date"
                  value={options.date}
                  now={now(f?.date)}
                  onChange={(date) => setOptions({ ...options, date })}
                />
              </>
            }
          >
            <Checkbox
              label="Skip title slides"
              hint="Nothing is added to title slides; removals still apply."
              checked={options.skipTitleSlides}
              onChange={(skipTitleSlides) => setOptions({ ...options, skipTitleSlides })}
            />
          </OptionsCard>
        );
      }}
      renderResult={(p) => (
        <FixResultView
          {...p}
          title={(n) => `${n} ${n === 1 ? 'change' : 'changes'} made`}
          none="Every slide was already as asked"
        />
      )}
    />
  );
}
