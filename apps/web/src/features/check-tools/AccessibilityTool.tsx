'use client';

import type { A11yIssue, A11yRule } from '@slidecraft/tools';
import { A11Y_RULES } from '@slidecraft/tools';
import { plural } from '../file-tools/messages';
import type { A11yChoices } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import type { ResultProps } from '../file-tools/SingleFileTool';
import { Checkbox, DoneCard, Group, Lines } from '../file-tools/ui';
import { OptionsCard } from '../fix-tools/common';
import { itemLines } from '../fix-tools/report';
import { FixLink, IssueLine } from './common';

export const A11Y_DEFAULTS: A11yChoices = {
  fixLanguage: true,
  fixTableHeaders: true,
  fixContrast: true,
};

/** Issues by rule, in the order of `A11Y_RULES`. */
export function issuesByRule(issues: readonly A11yIssue[]): Array<[A11yRule, A11yIssue[]]> {
  const by = new Map<A11yRule, A11yIssue[]>();
  for (const i of issues) by.set(i.rule, [...(by.get(i.rule) ?? []), i]);
  return (Object.keys(A11Y_RULES) as A11yRule[])
    .filter((r) => by.has(r))
    .map((r) => [r, by.get(r)!]);
}

function A11yResult({ result, download, reset }: ResultProps) {
  if (result.summary.tool !== 'a11y') return null;
  const { report, issues } = result.summary;
  const groups = issuesByRule(issues);
  return (
    <div className="flex flex-col gap-4">
      <DoneCard
        title={
          issues.length === 0
            ? 'No accessibility issues found'
            : `${plural(issues.length, 'issue')} to look at`
        }
        download={download}
        label="Download fixed deck"
        onReset={reset}
        resetLabel="Check another file"
      >
        {report.fixed.length > 0
          ? `${plural(report.fixed.length, 'safe fix', 'safe fixes')} made (languages and table headers). `
          : 'Nothing was changed. '}
        Your original file is unchanged.
      </DoneCard>
      {groups.map(([rule, list], i) => (
        <Group
          key={rule}
          title={A11Y_RULES[rule].title}
          count={list.length}
          open={i === 0}
          testId={`rule-${rule}`}
        >
          <ul className="divide-y divide-line">
            {list.map((issue, j) => (
              <IssueLine
                key={j}
                slide={issue.slide}
                text={issue.text}
                detail={issue.detail}
                fix={<FixLink slug={issue.fixTool} />}
              />
            ))}
          </ul>
        </Group>
      ))}
      <Group title="Fixed" count={report.fixed.length} testId="group-fixed">
        <Lines items={itemLines(report.fixed)} empty="Nothing needed a safe fix." />
      </Group>
      {report.kept.length > 0 && (
        <Group title="Kept on purpose" count={report.kept.length} testId="group-kept">
          <Lines items={itemLines(report.kept)} empty="" />
        </Group>
      )}
    </div>
  );
}

export function AccessibilityTool() {
  return (
    <SingleFileTool<A11yChoices>
      aiCheck
      testId="accessibility-tool"
      initialOptions={A11Y_DEFAULTS}
      toJob={(file, options) => ({ tool: 'a11y', file, options })}
      busyLabel="Checking accessibility…"
      doneStatus="Check finished. Your report is ready."
      privacy="Your file never leaves your device - it is checked right here in your browser."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => (
        <OptionsCard
          file={file}
          info={info}
          heading="Safe fixes"
          startLabel="Check accessibility"
          start={start}
          reset={reset}
          ai={ai}
          testId="a11y-options"
        >
          <p className="text-sm text-muted">
            Every slide is checked for alt text, titles, reading order, contrast, small text, table
            headers, language and link text. Only these fixes are made for you:
          </p>
          <Checkbox
            label="Set missing text languages"
            hint="Screen readers pick the voice from the language. It is set from the script of the text."
            checked={options.fixLanguage}
            onChange={(fixLanguage) => setOptions({ ...options, fixLanguage })}
          />
          <Checkbox
            label="Mark bold first rows as table headers"
            hint="Only when the table looks exactly the same afterwards."
            checked={options.fixTableHeaders}
            onChange={(fixTableHeaders) => setOptions({ ...options, fixTableHeaders })}
          />
          <Checkbox
            label="Make faint text easier to read"
            hint="Text below the contrast minimum gets the nearest theme or neutral colour that reads well. Logos are left alone."
            checked={options.fixContrast}
            onChange={(fixContrast) => setOptions({ ...options, fixContrast })}
          />
        </OptionsCard>
      )}
      renderResult={(p) => <A11yResult {...p} />}
    />
  );
}
