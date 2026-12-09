import type { AiToolName } from './protocol';

/** Catalogue slug of each AI tool (also the download suffix: `<name>-<slug>.pptx`). */
export const AI_SLUG: Record<AiToolName, string> = {
  tighten: 'tighten-text',
  tone: 'tone',
  titles: 'better-titles',
  translate: 'translate',
  altText: 'alt-text',
  notes: 'speaker-notes',
  chart: 'data-to-chart',
};

export const AI_SUFFIX = AI_SLUG;
