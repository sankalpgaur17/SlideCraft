/** One finding of the AI review of a fix: revert a change or flag something (spec §5.5). */
export interface ReviewFinding {
  changeId?: string;
  runId?: string;
  issue: string;
  action: 'revert' | 'flag';
}
