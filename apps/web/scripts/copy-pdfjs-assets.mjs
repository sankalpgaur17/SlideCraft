/* global process */
// Copies pdf.js data files (standard fonts, CJK character maps, image decoders) into
// public/pdfjs so the PDF → PPT tool loads them from the site itself, never from a CDN.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const src = dirname(require.resolve('pdfjs-dist/package.json'));
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'pdfjs');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const dir of ['standard_fonts', 'cmaps', 'wasm', 'iccs'])
  cpSync(join(src, dir), join(out, dir), {
    recursive: true,
    // the JavaScript sandbox (quickjs) is for PDF scripts, which are never run here
    filter: (p) => !/quickjs/i.test(p),
  });
process.stdout.write(`pdf.js assets copied to ${out}\n`);
