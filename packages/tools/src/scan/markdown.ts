import { SCAN_RULES } from './scan.js';
import type { ScanCategory, ScanResult } from './scan.js';

const CATEGORY_LABEL: Record<ScanCategory, string> = {
  typography: 'Typography',
  layout: 'Layout',
  density: 'Text density',
  colour: 'Colour & contrast',
  consistency: 'Consistency',
  accessibility: 'Accessibility',
  hygiene: 'File hygiene',
};

const escapeMd = (s: string): string => s.replace(/([\\`*_[\]<>|])/g, '\\$1');

/** The scan as a Markdown report (the Quality scan download). */
export function scanReportMarkdown(result: ScanResult, fileName = 'presentation'): string {
  const lines = [
    `# Quality scan: ${escapeMd(fileName)}`,
    '',
    `**Score ${result.score}/100** · ${result.slides} slide${result.slides === 1 ? '' : 's'} · ${result.counts.total} issue${result.counts.total === 1 ? '' : 's'} (${result.counts.high} high, ${result.counts.medium} medium, ${result.counts.low} low)`,
  ];
  if (result.issues.length === 0) lines.push('', 'No issues found.');
  for (const cat of Object.keys(CATEGORY_LABEL) as ScanCategory[]) {
    const list = result.issues.filter((i) => i.category === cat);
    if (list.length === 0) continue;
    lines.push('', `## ${CATEGORY_LABEL[cat]} (${list.length})`, '');
    for (const i of list) {
      const where = i.slide === null ? 'Whole deck' : `Slide ${i.slide}`;
      const fix = i.fixTool ? ` - fix with *${i.fixTool}*` : '';
      lines.push(
        `- **${where}** · ${i.severity} · ${escapeMd(SCAN_RULES[i.rule].title)}: ${escapeMd(i.message)}${fix}`,
      );
    }
  }
  const ai = result.ai;
  if (ai) {
    lines.push('', '## Checked by AI', '');
    if (ai.failed) lines.push('AI check was not available, rules only.');
    else {
      lines.push(
        `AI checked ${ai.looked} finding${ai.looked === 1 ? '' : 's'} and dismissed ${ai.dismissed}.`,
      );
      const dismissed = result.dismissed ?? [];
      if (dismissed.length) {
        lines.push('', 'Not a problem:', '');
        for (const { issue: i, reason } of dismissed) {
          const where = i.slide === null ? 'Whole deck' : `Slide ${i.slide}`;
          lines.push(`- **${where}** · ${escapeMd(i.message)} - AI: ${escapeMd(reason)}`);
        }
      }
    }
  }
  return `${lines.join('\n')}\n`;
}
