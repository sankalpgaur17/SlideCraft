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
import {
  buildOffBrandDeck,
  buildReferenceDeck,
  LOGO,
} from '../../../../packages/tools/test/helpers/brand-deck';
import { buildConvertDeck } from '../../../../packages/tools/test/helpers/convert-deck';
import { buildSpellingDeck } from '../../../../packages/tools/test/helpers/spelling-deck';
import { buildAiDeck, buildChartDeck } from '../unit/ai-mock';
import {
  buildInfoDeck,
  KPI,
  PROCESS,
  TIMELINE,
} from '../../../../packages/tools/test/helpers/info-deck';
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
  info: () => pptx('Plan.pptx', buildInfoDeck([PROCESS, KPI, TIMELINE])),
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
  spelling: () => pptx('Plan.pptx', buildSpellingDeck()),
  offBrand: () => pptx('Sales.pptx', buildOffBrandDeck()),
  brandReference: () => pptx('Brand.pptx', buildReferenceDeck()),
  convert: () => pptx('Report.pptx', buildConvertDeck()),
  svgLogo: (): UploadFile => ({
    name: 'mark.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100" rx="20" fill="#D96846"/><circle cx="50" cy="50" r="28" fill="#fff"/></svg>',
    ),
  }),
  logo: (): UploadFile => ({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(LOGO) }),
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
