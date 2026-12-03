import nspell from 'nspell';
import gb from 'dictionary-en-gb';
import us from 'dictionary-en';
import type { Speller } from '../../src/index.js';

const load = (d: { aff: Uint8Array; dic: Uint8Array }): Speller =>
  nspell({ aff: Buffer.from(d.aff), dic: Buffer.from(d.dic) });

/** Real Hunspell dictionaries (dev only): British and American English. */
export const enGB = load(gb);
export const enUS = load(us);
