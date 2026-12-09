import type { DeckCase, Family } from './types.js';
// HARNESS builder's families
import { family as corporateClean } from './families/corporate-clean.js';
import { family as messyMixedFonts } from './families/messy-mixed-fonts.js';
import { family as financeNumbers } from './families/finance-numbers.js';
import { family as denseText } from './families/dense-text.js';
import { family as tablesHeavy } from './families/tables-heavy.js';
import { family as chartsNative } from './families/charts-native.js';
import { family as imagesHeavy } from './families/images-heavy.js';
import { family as rtlArabicHebrew } from './families/rtl-arabic-hebrew.js';
import { family as cjk } from './families/cjk.js';
import { family as devanagariMixed } from './families/devanagari-mixed.js';
import { family as legacy4x3 } from './families/legacy-4x3.js';
import { family as customSizes } from './families/custom-sizes.js';
// CORPUS builder: add `import { family as x } from './families/x.js';` lines below and append x to EXTRA.

const EXTRA: Family[] = [];

const HARNESS: Family[] = [
  corporateClean,
  messyMixedFonts,
  financeNumbers,
  denseText,
  tablesHeavy,
  chartsNative,
  imagesHeavy,
  rtlArabicHebrew,
  cjk,
  devanagariMixed,
  legacy4x3,
  customSizes,
];

export const FAMILIES: Family[] = [...HARNESS, ...EXTRA];

export function allCases(): DeckCase[] {
  return FAMILIES.flatMap((f) => f.cases);
}

export type { DeckCase, Family } from './types.js';
