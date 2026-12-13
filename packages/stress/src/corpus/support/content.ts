// Seeded realistic text for corpus decks.
import type { DeckCase } from '../types.js';

export const W169 = 9144000; // pptxgenjs LAYOUT_16x9 width (10 in)
export const H169 = 5143500; // 5.625 in
export const W43 = 9144000;
export const H43 = 6858000;

const SENTENCES = [
  'Revenue grew 18% year on year to $4.2M, driven by enterprise renewals.',
  'We onboarded 1,240 new customers between 1 April 2026 and 30 June 2026.',
  'Contact sales@example.com or visit https://example.com/pricing for details.',
  'Gross margin improved from 61.5% to 64.0% after the hosting migration.',
  'Priya Sharma leads the Mumbai office; John Okafor leads Lagos.',
  'Budget for FY2026-27 is ₹12,34,567 with a 5% contingency.',
  'The pilot cut onboarding time from 14 days to 6 days.',
  'Next review is scheduled for 15/09/2026 at 10:30 IST.',
  'Churn fell to 2.1% per month, the lowest since Q3 2024.',
  'Average order value reached €87.40 across 12 markets.',
  'Support tickets per 1,000 users dropped by 37 in two quarters.',
  'The team shipped 42 features and fixed 318 bugs this half.',
];

const TITLES = [
  'Executive summary',
  'Market opportunity',
  'Our solution',
  'Traction so far',
  'Business model',
  'Go-to-market plan',
  'Competitive landscape',
  'Financial outlook',
  'Team',
  'Roadmap 2027',
  'Risks and mitigations',
  'Next steps',
];

export const sentence = (i: number): string => SENTENCES[i % SENTENCES.length]!;
export const title = (i: number): string => TITLES[i % TITLES.length]!;
export const sentences = (start: number, n: number): string[] =>
  Array.from({ length: n }, (_, k) => sentence(start + k));

/** Builds DeckCase objects with the family name and id prefix filled in. */
export function caseMaker(family: string) {
  return (
    id: string,
    description: string,
    tags: string[],
    build: () => Promise<Uint8Array> | Uint8Array,
    expectRefusal = false,
  ): DeckCase => ({
    id: `${family}-${id}`,
    family,
    description,
    tags,
    build,
    ...(expectRefusal ? { expectRefusal: true } : {}),
  });
}
