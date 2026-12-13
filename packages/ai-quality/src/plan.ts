import type { RunSpec } from './runner.js';

/**
 * The live run: every AI tool on the 2 or 3 decks where it matters (one deck per scenario, no
 * duplicate paths), about 20 runs and 30 to 60 calls on free models. The first pass runs every
 * tool once, so each tool has a result even when the daily quota runs out early.
 */
export const PLAN: readonly RunSpec[] = [
  // first pass: one run of every tool
  { tool: 'tighten', deck: 'marketing-plan-long', options: { strength: 'strong' } },
  { tool: 'tone', deck: 'startup-pitch-short', options: { tone: 'persuasive' } },
  { tool: 'titles', deck: 'startup-pitch-short' },
  { tool: 'translate', deck: 'quarterly-review', options: { to: 'hi' } },
  { tool: 'altText', deck: 'photo-gallery' },
  { tool: 'notes', deck: 'startup-pitch-short', options: { length: 'short' } },
  { tool: 'dataToChart', deck: 'sales-by-region' },
  { tool: 'aiCheck', fixer: 'alignment', deck: 'messy-layout' },
  // second pass: Hindi, mixed language, facts to keep, charts, currency, fit
  { tool: 'tighten', deck: 'hindi-product', options: { strength: 'medium' } },
  { tool: 'tighten', deck: 'contacts-links', options: { strength: 'medium' } },
  { tool: 'tone', deck: 'hinglish-mixed', options: { tone: 'formal' } },
  { tool: 'titles', deck: 'quarterly-review' },
  { tool: 'translate', deck: 'hindi-product', options: { to: 'en' } },
  { tool: 'translate', deck: 'marketing-plan-long', options: { to: 'de' } },
  { tool: 'altText', deck: 'native-charts' },
  { tool: 'notes', deck: 'hindi-product', options: { length: 'short', language: 'hi' } },
  { tool: 'dataToChart', deck: 'budget-table' },
  { tool: 'aiCheck', fixer: 'accessibility', deck: 'messy-layout' },
  { tool: 'aiCheck', fixer: 'professional', deck: 'messy-layout' },
];
