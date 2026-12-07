/* global process */
// Copies the Hunspell dictionaries (wooorm/dictionaries, MIT AND BSD; see docs/licences.md)
// into public/dict/<versions> so Spelling & consistency loads them from the site itself, never a CDN.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DICT_DIR, PUBLIC_DIR } from './asset-paths.mjs';

// one folder per dictionary version (cached as immutable); older versions' folders are removed
rmSync(join(PUBLIC_DIR, 'dict'), { recursive: true, force: true });
const out = join(PUBLIC_DIR, DICT_DIR);
mkdirSync(out, { recursive: true });
for (const [pkg, name] of [
  ['dictionary-en', 'en-US'],
  ['dictionary-en-gb', 'en-GB'],
]) {
  // ESM-only packages: resolve the entry point, the data files sit next to it
  const src = dirname(fileURLToPath(import.meta.resolve(pkg)));
  copyFileSync(join(src, 'index.aff'), join(out, `${name}.aff`));
  copyFileSync(join(src, 'index.dic'), join(out, `${name}.dic`));
  copyFileSync(join(src, 'license'), join(out, `${name}-LICENSE.txt`));
}
process.stdout.write(`dictionaries copied to ${out}\n`);
