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
import { family as canvaExport } from './families/canva-export.js';
import { family as googleSlidesExport } from './families/google-slides-export.js';
import { family as animationsMedia } from './families/animations-media.js';
import { family as groupsTransforms } from './families/groups-transforms.js';
import { family as smartartOleEmbedded } from './families/smartart-ole-embedded.js';
import { family as mastersLayouts } from './families/masters-layouts.js';
import { family as textBoxesOnly } from './families/text-boxes-only.js';
import { family as notesHiddenSections } from './families/notes-hidden-sections.js';
import { family as tinyHuge } from './families/tiny-huge.js';
import { family as hostile } from './families/hostile.js';
import { family as realWorldPatterns } from './families/real-world-patterns.js';
import { family as languageMix } from './families/language-mix.js';
import { family as studentLookalike } from './families/student-lookalike.js';

const EXTRA: Family[] = [
  canvaExport,
  googleSlidesExport,
  animationsMedia,
  groupsTransforms,
  smartartOleEmbedded,
  mastersLayouts,
  textBoxesOnly,
  notesHiddenSections,
  tinyHuge,
  hostile,
  realWorldPatterns,
  languageMix,
  studentLookalike,
];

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
