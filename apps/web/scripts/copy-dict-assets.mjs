/* global process */
// Copies the Hunspell dictionaries (wooorm/dictionaries, MIT AND BSD; see docs/licences.md)
// into public/dict so Spelling & consistency loads them from the site itself, never a CDN.
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'dict');
rmSync(out, { recursive: true, force: true });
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
