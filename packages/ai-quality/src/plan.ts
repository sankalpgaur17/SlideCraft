import type { QualityDeck } from './decks.js';
import type { RunSpec } from './runner.js';

/**
 * Most slides a Translate run sends on free models: a batch of 15 paragraphs takes longer than
 * the gateway's 50 s deadline there, so the test translates one or two slides only.
 */
export const TRANSLATE_TEST_SLIDES = 2;

/**
 * The live run: every AI tool on the 2 or 3 decks where it matters (one deck per scenario, no
 * duplicate paths). `orderPlan` puts one run per tool first, so a small budget covers every tool.
 */
export const PLAN: readonly RunSpec[] = [
  { tool: 'tighten', deck: 'marketing-plan-long', options: { strength: 'strong' } },
  { tool: 'tighten', deck: 'hindi-product', options: { strength: 'medium' } },
  { tool: 'tighten', deck: 'contacts-links', options: { strength: 'medium' } },
  { tool: 'tone', deck: 'startup-pitch-short', options: { tone: 'persuasive' } },
  { tool: 'tone', deck: 'hinglish-mixed', options: { tone: 'formal' } },
  { tool: 'titles', deck: 'startup-pitch-short' },
  { tool: 'titles', deck: 'quarterly-review' },
  // small batches only (see TRANSLATE_TEST_SLIDES): the big Hindi and German runs are skipped
  { tool: 'translate', deck: 'quarterly-review', options: { to: 'hi', slides: [2] } },
  { tool: 'translate', deck: 'hindi-product', options: { to: 'en', slides: [1, 2] } },
  { tool: 'altText', deck: 'photo-gallery' },
  { tool: 'altText', deck: 'native-charts' },
  { tool: 'notes', deck: 'startup-pitch-short', options: { length: 'short' } },
  { tool: 'notes', deck: 'hindi-product', options: { length: 'short', language: 'hi' } },
  { tool: 'dataToChart', deck: 'sales-by-region' },
  { tool: 'dataToChart', deck: 'budget-table' },
  { tool: 'aiCheck', fixer: 'alignment', deck: 'messy-layout' },
  { tool: 'aiCheck', fixer: 'accessibility', deck: 'messy-layout' },
  { tool: 'aiCheck', fixer: 'professional', deck: 'messy-layout' },
];

/** A stable id of a run: `tool[:fixer]@deck[?option=value&...]`. */
export function runId(spec: RunSpec): string {
  const opts = Object.entries(spec.options ?? {})
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(',') : String(v)}`)
    .join('&');
  return `${spec.tool}${spec.fixer ? `:${spec.fixer}` : ''}@${spec.deck}${opts ? `?${opts}` : ''}`;
}

/**
 * Highest value first: one run per tool (on its smallest deck), then the rest, smaller decks
 * first. Plan order breaks ties.
 */
export function orderPlan(plan: readonly RunSpec[], decks: readonly QualityDeck[]): RunSpec[] {
  const size = new Map(decks.map((d) => [d.name, d.bytes.length]));
  const key = (s: RunSpec): string => (s.tool === 'aiCheck' ? `aiCheck:${s.fixer}` : s.tool);
  const bySize = plan
    .map((s, i) => ({ s, i, n: size.get(s.deck) ?? Infinity }))
    .sort((a, b) => a.n - b.n || a.i - b.i);
  const firsts: typeof bySize = [];
  const seen = new Set<string>();
  for (const x of bySize)
    if (!seen.has(key(x.s))) {
      seen.add(key(x.s));
      firsts.push(x);
    }
  firsts.sort((a, b) => a.i - b.i);
  const rest = bySize.filter((x) => !firsts.includes(x));
  return [...firsts, ...rest].map((x) => x.s);
}

/**
 * Runs named in `only` (tool names such as `tighten`, `aiCheck:alignment`, or run ids); all
 * when empty.
 */
export function selectOnly(plan: readonly RunSpec[], only: string | undefined): RunSpec[] {
  const names = (only ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!names.length) return [...plan];
  return plan.filter(
    (p) =>
      names.includes(p.tool) ||
      names.includes(runId(p)) ||
      (p.fixer !== undefined && names.includes(`aiCheck:${p.fixer}`)),
  );
}
