import type { AiToolName } from './protocol';

/** Catalogue slug of each AI tool (also the download suffix: `<name>-<slug>.pptx`). */
export const AI_SLUG: Record<AiToolName, string> = {
  tighten: 'tighten-text',
  tone: 'tone',
  translate: 'translate',
  notes: 'speaker-notes',
  chart: 'data-to-chart',
};

export const AI_SUFFIX = AI_SLUG;
