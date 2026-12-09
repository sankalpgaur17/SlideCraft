import type { DeckCase, Family } from './types.js';
// HARNESS builder's families
import { family as corporateClean } from './families/corporate-clean.js';
// CORPUS builder: add `import { family as x } from './families/x.js';` lines below and append x to EXTRA.

const EXTRA: Family[] = [];

export const FAMILIES: Family[] = [corporateClean, ...EXTRA];

export function allCases(): DeckCase[] {
  return FAMILIES.flatMap((f) => f.cases);
}

export type { DeckCase, Family } from './types.js';
