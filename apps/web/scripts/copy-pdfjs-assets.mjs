/* global process */
// Copies pdf.js data files (standard fonts, CJK character maps, image decoders) into
// public/pdfjs/<version> so the PDF → PPT tool loads them from the site itself, never from a CDN.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { PDFJS_DIR, PUBLIC_DIR } from './asset-paths.mjs';

const require = createRequire(import.meta.url);
const src = dirname(require.resolve('pdfjs-dist/package.json'));
// one folder per pdf.js version (cached as immutable); older versions' folders are removed
rmSync(join(PUBLIC_DIR, 'pdfjs'), { recursive: true, force: true });
const out = join(PUBLIC_DIR, PDFJS_DIR);
mkdirSync(out, { recursive: true });
for (const dir of ['standard_fonts', 'cmaps', 'wasm', 'iccs'])
  cpSync(join(src, dir), join(out, dir), {
    recursive: true,
    // the JavaScript sandbox (quickjs) is for PDF scripts, which are never run here
    filter: (p) => !/quickjs/i.test(p),
  });
process.stdout.write(`pdf.js assets copied to ${out}\n`);
