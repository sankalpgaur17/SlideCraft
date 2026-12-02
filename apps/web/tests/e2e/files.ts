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
