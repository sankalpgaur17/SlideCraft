/**
 * The three areas of every tool page: add a deck, choose options (or review proposed changes),
 * get the result. Each tool marks its root with `data-step`; `stageOf` maps it to an area.
 */
export const STAGES = [
  { id: 'upload', label: 'Add your deck', short: 'Add' },
  { id: 'options', label: 'Options and review', short: 'Options' },
  { id: 'result', label: 'Result and download', short: 'Result' },
] as const;

export type StageId = (typeof STAGES)[number]['id'];

const OPTIONS = new Set(['ready', 'report', 'review']);
const RESULT = new Set(['running', 'fixing', 'result']);

export const stageOf = (step: string | null | undefined): StageId =>
  step && OPTIONS.has(step) ? 'options' : step && RESULT.has(step) ? 'result' : 'upload';
