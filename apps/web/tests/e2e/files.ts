import { readFile } from 'node:fs/promises';
import type { Download, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { unzipSync } from 'fflate';
import { openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { buildImageDeck } from '../../../../packages/tools/test/helpers/image-deck';
import {
  buildNumberedDeck,
  buildRichDeck,
} from '../../../../packages/pptx-core/test/helpers/structure-decks';
import { buildMessyDeck } from '../../../../packages/tools/test/helpers/messy-deck';
import { buildCanvaDeck } from '../../../../packages/tools/test/helpers/canva-deck';
import { deck43 } from '../../../../packages/tools/test/helpers/slide-size-deck';
import { buildA11yDeck } from '../../../../packages/tools/test/helpers/a11y-deck';
import {
  buildOffBrandDeck,
  buildReferenceDeck,
  LOGO,
} from '../../../../packages/tools/test/helpers/brand-deck';
import { buildSpellingDeck } from '../../../../packages/tools/test/helpers/spelling-deck';
import { box, bytesOf as deckBytes, para, run } from '../../../../packages/tools/test/helpers';
import { buildAiDeck, buildChartDeck } from '../unit/ai-mock';
import { mixedDeck, pptxgenDeck } from '../unit/decks';
import { PPTX_MIME } from './helpers';
import { makePdf } from './pdf';

export interface UploadFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

const pptx = (name: string, bytes: Uint8Array): UploadFile => ({
  name,
  mimeType: PPTX_MIME,
  buffer: Buffer.from(bytes),
});

export const DECKS = {
  rich: () => pptx('Board pack.pptx', buildRichDeck()),
  ai: () => pptx('Results.pptx', buildAiDeck()),
  tables: () => pptx('Figures.pptx', buildChartDeck()),
  macros: () => ({
    ...pptx('Board pack.pptm', buildRichDeck({ macros: true })),
    mimeType: 'application/vnd.ms-powerpoint.presentation.macroEnabled.12',
  }),
  numbered: () =>
    pptx(
      'Training.pptx',
      buildNumberedDeck(12, [
        ['Basics', [256, 257, 258, 259, 260]],
        ['Advanced', [261, 262, 263, 264, 265, 266, 267]],
      ]),
    ),
  images: () => pptx('Photos.pptx', buildImageDeck()),
  mixed: () => pptx('Alpha.pptx', mixedDeck()),
  pptxgen: async () => pptx('Beta.pptx', await pptxgenDeck()),
  small: () => pptx('Gamma.pptx', buildNumberedDeck(3)),
  messy: () => pptx('Pitch.pptx', buildMessyDeck()),
  old43: () => pptx('Old deck.pptx', deck43()),
  canva: () => pptx('Canva design.pptx', buildCanvaDeck()),
  a11y: () => pptx('Town hall.pptx', buildA11yDeck()),
  spelling: () => pptx('Plan.pptx', buildSpellingDeck()),
  offBrand: () => pptx('Sales.pptx', buildOffBrandDeck()),
  brandReference: () => pptx('Brand.pptx', buildReferenceDeck()),
  logo: (): UploadFile => ({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(LOGO) }),
  /** Slide text where `(a+)+$` backtracks for a very long time. */
  catastrophic: () =>
    pptx(
      'Patterns.pptx',
      deckBytes([box(para(run(`${'a'.repeat(40)}b`))) + box(para(run('Acme 2025 plan')), 5000000)]),
    ),
  pdf: (): UploadFile => ({
    name: 'Brochure.pdf',
    mimeType: 'application/pdf',
    buffer: makePdf(3),
  }),
};

export async function bytesOf(download: Download): Promise<Uint8Array> {
  return new Uint8Array(await readFile((await download.path())!));
}

/** Clicks the download button and returns the file. */
export async function download(page: Page): Promise<{ name: string; bytes: Uint8Array }> {
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('download').click(),
  ]);
  return { name: d.suggestedFilename(), bytes: await bytesOf(d) };
}

/** Opens a PowerPoint output with the engine and checks its integrity. */
export function checkDeck(bytes: Uint8Array) {
  const report = verifyPackage(bytes);
  expect(report.problems).toEqual([]);
  expect(report.ok).toBe(true);
  return openPackage(bytes);
}

/** Unzips a ZIP download and checks every PowerPoint inside. */
export function checkZip(bytes: Uint8Array): Record<string, Uint8Array> {
  const files = unzipSync(bytes);
  for (const [name, data] of Object.entries(files))
    if (/\.(pptx|pptm|potx|ppsx)$/i.test(name)) checkDeck(data);
  return files;
}
