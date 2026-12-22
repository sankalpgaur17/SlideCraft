// Developer tool: writes built infographics to $INFO_RENDER_DIR for a visual check (LibreOffice).
// Skipped unless INFO_RENDER_DIR is set.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import {
  buildInfographic,
  LAYOUT_IDS,
  planOfMapping,
  rankLayoutsFitted,
  readSlideContent,
  rulesMapping,
} from '../src/index.js';
import {
  buildInfoDeck,
  COMPARE,
  KPI,
  LONG,
  PROCESS,
  TIMELINE,
  SIZES,
} from './helpers/info-deck.js';
import type { InfoSlide } from './helpers/info-deck.js';

const dir = process.env.INFO_RENDER_DIR;
const MANY: InfoSlide = {
  title: 'Everything the platform does',
  body: Array.from(
    { length: 12 },
    (_, i) => `Capability ${i + 1}: handles part ${i + 1} of the workflow end to end`,
  ),
};
const AR: InfoSlide = {
  title: 'خطوات العمل',
  lang: 'ar-SA',
  body: [
    { text: 'التخطيط: نحدد الأهداف خلال 5 أيام', rtl: true },
    { text: 'التنفيذ: يبدأ الفريق العمل', rtl: true },
    { text: 'المراجعة: نراجع النتائج بعد أسبوعين', rtl: true },
  ],
};
const SLIDES: Record<string, InfoSlide> = { PROCESS, TIMELINE, KPI, COMPARE, LONG, MANY, AR };

describe.skipIf(!dir)('render infographics', () => {
  it('writes decks', () => {
    mkdirSync(dir!, { recursive: true });
    for (const size of Object.keys(SIZES) as Array<keyof typeof SIZES>)
      for (const [name, s] of Object.entries(SLIDES)) {
        const deck = buildInfoDeck([s], size);
        const d = loadDeck(openPackage(deck));
        const content = readSlideContent(d, 1);
        const ranked = rankLayoutsFitted(d, content).filter((l) => l.fits);
        const ids = process.env.ALL ? LAYOUT_IDS : ranked.slice(0, 1).map((l) => l.layout);
        for (const layout of ids) {
          try {
            const plan = planOfMapping(1, layout, rulesMapping(content, layout));
            const r = buildInfographic(deck, plan);
            writeFileSync(`${dir}/${size}-${name}-${layout}.pptx`, r.bytes);
          } catch (e) {
            console.log(size, name, layout, 'FAILED', (e as Error).message);
          }
        }
      }
  });
});
