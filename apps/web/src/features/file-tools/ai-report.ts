import type { AiReport } from '@slidecraft/tools';
import type { Summary } from './protocol';

/** The AI layer's report inside a tool's summary (absent: rules only). */
export function aiReportOf(summary: Summary): AiReport | undefined {
  switch (summary.tool) {
    case 'fix':
    case 'pro':
    case 'a11y':
      return summary.report.ai;
    case 'brand':
    case 'spelling':
      return summary.result.ai;
    default:
      return undefined;
  }
}
