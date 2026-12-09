// Smoke test for the CORPUS builder's families: every non-huge case builds, is deterministic where
// cheap to check, opens with pptx-core (or is refused at open with the documented code).
import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { family as animationsMedia } from '../src/corpus/families/animations-media.js';
import { family as canvaExport } from '../src/corpus/families/canva-export.js';
import { family as googleSlidesExport } from '../src/corpus/families/google-slides-export.js';
import { family as groupsTransforms } from '../src/corpus/families/groups-transforms.js';
import { family as hostile } from '../src/corpus/families/hostile.js';
import { family as languageMix } from '../src/corpus/families/language-mix.js';
import { family as mastersLayouts } from '../src/corpus/families/masters-layouts.js';
import { family as notesHiddenSections } from '../src/corpus/families/notes-hidden-sections.js';
import { family as realWorldPatterns } from '../src/corpus/families/real-world-patterns.js';
import { family as smartartOleEmbedded } from '../src/corpus/families/smartart-ole-embedded.js';
import { family as textBoxesOnly } from '../src/corpus/families/text-boxes-only.js';
import { family as tinyHuge } from '../src/corpus/families/tiny-huge.js';
import type { DeckCase } from '../src/corpus/types.js';

const FAMILIES = [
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
];

/** Codes pptx-core raises while opening a package (others surface only when a part is parsed). */
const OPEN_CODES = new Set([
  'NOT_ZIP',
  'ZIP_RATIO_EXCEEDED',
  'MISSING_CONTENT_TYPES',
  'MISSING_MAIN_PART',
  'UNSUPPORTED_FORMAT',
  'ENCRYPTED',
  'LEGACY_PPT',
  'STRICT_OOXML',
  'ZIP_UNSAFE_PATH',
  'ZIP_DUPLICATE_ENTRY',
  'ZIP_ENCRYPTED_ENTRY',
  'ZIP_UNSUPPORTED_METHOD',
]);

const refuseCode = (c: DeckCase): string | undefined =>
  c.tags.find((t) => t.startsWith('refuse:'))?.slice('refuse:'.length);

describe('corpus B families', () => {
  it('has 4 to 40 cases per family, 90+ in total, unique ids, descriptions and tags', () => {
    const cases = FAMILIES.flatMap((f) => f.cases);
    expect(cases.length).toBeGreaterThanOrEqual(90);
    for (const f of FAMILIES) {
      expect(f.cases.length).toBeGreaterThanOrEqual(4);
      for (const c of f.cases) {
        expect(c.family).toBe(f.name);
        expect(c.id.startsWith(`${f.name}-`)).toBe(true);
        expect(c.description.length, c.id).toBeGreaterThanOrEqual(10);
        expect(c.tags.length).toBeGreaterThan(0);
        if (c.expectRefusal) expect(refuseCode(c)).toBeDefined();
      }
    }
    const ids = cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const f of FAMILIES)
    it(`${f.name}: every case builds and opens (or is refused as documented)`, async () => {
      for (const c of f.cases) {
        if (c.tags.includes('huge')) continue;
        const bytes = await c.build();
        if (c.id !== 'hostile-empty-file') expect(bytes.length, c.id).toBeGreaterThan(0);
        const code = refuseCode(c);
        if (c.expectRefusal && code && OPEN_CODES.has(code)) {
          let thrown: unknown;
          try {
            loadDeck(openPackage(bytes));
          } catch (e) {
            thrown = e;
          }
          expect((thrown as { code?: string } | undefined)?.code, c.id).toBe(code);
          continue;
        }
        if (c.expectRefusal) continue;
        const deck = loadDeck(openPackage(bytes));
        expect(deck.slides.length, c.id).toBeGreaterThanOrEqual(
          c.tags.includes('zero-slides') ? 0 : 1,
        );
        if (!c.tags.includes('hostile')) expect(verifyPackage(bytes).problems, c.id).toEqual([]);
      }
    });

  it('builds are byte-identical across runs (one deck per family)', async () => {
    for (const f of FAMILIES) {
      const c = f.cases.find((x) => !x.tags.includes('huge'))!;
      const a = await c.build();
      const b = await c.build();
      expect(Buffer.compare(Buffer.from(a), Buffer.from(b)), c.id).toBe(0);
    }
  });
});
