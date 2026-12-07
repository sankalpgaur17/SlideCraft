import nspell from 'nspell';
import type { Speller } from '@slidecraft/tools';

/**
 * Dictionary files served from the site itself (copied from npm at build time into a versioned
 * folder, see scripts/asset-paths.mjs; `/dict` only where the build did not set it, e.g. unit tests).
 */
export const DICT_BASE = process.env.NEXT_PUBLIC_DICT_BASE ?? '/dict';

const loaded = new Map<string, Promise<Speller>>();

async function fetchText(url: string): Promise<string> {
  // cached by the browser after the first check
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
}

/** Loads (once per worker) the Hunspell dictionary for `en-US` or `en-GB`. */
export function loadSpeller(dictionary: 'en-US' | 'en-GB'): Promise<Speller> {
  let hit = loaded.get(dictionary);
  if (!hit) {
    hit = Promise.all([
      fetchText(`${DICT_BASE}/${dictionary}.aff`),
      fetchText(`${DICT_BASE}/${dictionary}.dic`),
    ]).then(([aff, dic]) => nspell(aff, dic));
    // a failed load is retried next time
    hit.catch(() => loaded.delete(dictionary));
    loaded.set(dictionary, hit);
  }
  return hit;
}
