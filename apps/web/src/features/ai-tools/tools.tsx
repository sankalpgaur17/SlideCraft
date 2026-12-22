'use client';

import { AI_LANGUAGES, LANGUAGE_NAMES } from '@slidecraft/tools';
import type { AiLanguage } from '@slidecraft/tools';
import { plural } from '../file-tools/messages';
import { Checkbox, Choice } from '../file-tools/ui';
import { SelectField } from '../fix-tools/common';
import { AiTool } from './AiTool';

const LANGUAGES = AI_LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAMES[l] }));

export function TightenTextTool() {
  return (
    <AiTool
      tool="tighten"
      testId="tighten-text-tool"
      initialOptions={{ strength: 'medium', keepLength: false }}
      heading="Shorter, clearer body text"
      runLabel="Tighten text"
      busyLabel="Tightening your text…"
      doneTitle={(n) => `${plural(n, 'paragraph')} tightened`}
      renderOptions={({ options, setOptions }) => (
        <>
          <Choice
            legend="How much shorter"
            value={options.strength}
            onChange={(strength) => setOptions({ ...options, strength })}
            options={[
              { value: 'light', label: 'Light', hint: 'Remove filler words only.' },
              {
                value: 'medium',
                label: 'Medium (recommended)',
                hint: 'About a third shorter, crisp sentences.',
              },
              { value: 'strong', label: 'Strong', hint: 'About half, short slide-style phrases.' },
            ]}
          />
          <Checkbox
            label="Keep about the same length"
            hint="Clearer wording instead of shorter text."
            checked={options.keepLength}
            onChange={(keepLength) => setOptions({ ...options, keepLength })}
          />
          <p className="text-sm text-muted">
            Body text of 8 words or more is rewritten. Titles, footers, tables, code and paragraphs
            with mixed formatting are kept. Numbers, dates, names and links never change.
          </p>
        </>
      )}
    />
  );
}

export function ToneTool() {
  return (
    <AiTool
      tool="tone"
      testId="tone-tool"
      initialOptions={{ tone: 'formal' }}
      heading="Same message, new tone"
      runLabel="Change tone"
      busyLabel="Rewriting in the new tone…"
      doneTitle={(n) => `${plural(n, 'paragraph')} rewritten`}
      renderInputs={({ options, setOptions }) => (
        <Choice
          legend="Make the wording"
          value={options.tone}
          onChange={(tone) => setOptions({ ...options, tone })}
          options={[
            { value: 'formal', label: 'Formal', hint: 'Professional and precise.' },
            { value: 'friendly', label: 'Friendly', hint: 'Warm, simple and direct.' },
            { value: 'persuasive', label: 'Persuasive', hint: 'Confident and benefit-led.' },
            { value: 'neutral', label: 'Neutral', hint: 'Plain and factual.' },
          ]}
        />
      )}
      renderOptions={() => (
        <p className="text-sm text-muted">
          Numbers, dates, names and links never change, and nothing new is claimed.
        </p>
      )}
    />
  );
}

export function TranslateTool() {
  return (
    <AiTool
      tool="translate"
      testId="translate-tool"
      initialOptions={{ to: 'hi', from: '', notes: true, altText: true }}
      heading="Translate every slide, layout kept"
      runLabel="Translate"
      busyLabel="Translating your slides…"
      doneTitle={(n) => `${plural(n, 'item')} translated`}
      renderInputs={({ options, setOptions }) => (
        <SelectField
          label="Translate into"
          value={options.to}
          options={LANGUAGES}
          onChange={(to) => setOptions({ ...options, to: to as AiLanguage })}
          testId="translate-to"
        />
      )}
      renderOptions={({ options, setOptions }) => (
        <>
          <SelectField
            label="From"
            value={options.from}
            options={[{ value: '', label: 'Detect the language' }, ...LANGUAGES]}
            onChange={(from) => setOptions({ ...options, from: from as AiLanguage | '' })}
          />
          <Checkbox
            label="Translate speaker notes"
            checked={options.notes}
            onChange={(notes) => setOptions({ ...options, notes })}
          />
          <Checkbox
            label="Translate alt text"
            checked={options.altText}
            onChange={(altText) => setOptions({ ...options, altText })}
          />
          <p className="text-sm text-muted">
            Longer text is shrunk to fit its box (never below 60%). Numbers, names and links stay as
            they are.
          </p>
        </>
      )}
    />
  );
}

export function SpeakerNotesTool() {
  return (
    <AiTool
      tool="notes"
      testId="speaker-notes-tool"
      initialOptions={{ length: 'medium', language: 'en', overwrite: false }}
      heading="What to say on every slide"
      runLabel="Write speaker notes"
      busyLabel="Writing speaker notes…"
      doneTitle={(n) => `Notes added to ${plural(n, 'slide')}`}
      renderOptions={({ options, setOptions }) => (
        <>
          <Choice
            legend="Length"
            value={options.length}
            onChange={(length) => setOptions({ ...options, length })}
            options={[
              { value: 'short', label: 'Short', hint: 'A few key points.' },
              {
                value: 'medium',
                label: 'Medium (recommended)',
                hint: 'What to say, in a short paragraph.',
              },
              { value: 'detailed', label: 'Detailed', hint: 'A fuller script for each slide.' },
            ]}
          />
          <SelectField
            label="Language"
            value={options.language}
            options={LANGUAGES}
            onChange={(language) => setOptions({ ...options, language: language as AiLanguage })}
          />
          <Checkbox
            label="Replace existing notes"
            hint="Off: slides that already have notes keep them."
            checked={options.overwrite}
            onChange={(overwrite) => setOptions({ ...options, overwrite })}
          />
        </>
      )}
    />
  );
}

export function DataToChartTool() {
  return (
    <AiTool
      tool="chart"
      testId="data-to-chart-tool"
      initialOptions={{ replaceTable: false }}
      heading="Turn the numbers on your slides into charts"
      runLabel="Make charts"
      busyLabel="Reading the numbers…"
      doneTitle={(n) => `${plural(n, 'chart')} added`}
      renderOptions={({ options, setOptions }) => (
        <>
          <Checkbox
            label="Replace the table"
            hint="Off: the chart goes next to the table, which is kept."
            checked={options.replaceTable}
            onChange={(replaceTable) => setOptions({ ...options, replaceTable })}
          />
          <p className="text-sm text-muted">
            Works from tables and from numbers written on the slide (like "Mobile: 45%"); no Excel
            file needed. Charts are native and editable. The AI only picks the chart type and title;
            every number is taken from your slide.
          </p>
        </>
      )}
    />
  );
}
