/* global process, console, fetch, URL */
// IndexNow: tells Bing (and other IndexNow search engines) which pages exist or changed, right after
// a production deploy. The key is public by design (the protocol checks it by fetching
// https://<host>/<key>.txt), so it lives in apps/web/public. Never fails the deploy.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const HOST = 'slidedeck.in';
export const ENDPOINT = 'https://api.indexnow.org/indexnow';
const KEY_FILE = /^([a-f0-9]{32})\.txt$/;

/** The IndexNow key: the name of the 32 hex digit .txt file in `public`, whose content is the key. */
export function findKey(publicDir) {
  const names = readdirSync(publicDir).filter((n) => KEY_FILE.test(n));
  if (names.length !== 1)
    throw new Error(`expected exactly one IndexNow key file, found ${names.length}`);
  const key = names[0].replace('.txt', '');
  if (readFileSync(join(publicDir, names[0]), 'utf8').trim() !== key) {
    throw new Error('the IndexNow key file content must equal its name');
  }
  return key;
}

/** Page URLs of a sitemap, only those on `host`. */
export function sitemapUrls(xml, host = HOST) {
  const urls = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
  return [...new Set(urls)].filter((u) => {
    try {
      return new URL(u).host === host;
    } catch {
      return false;
    }
  });
}

export function buildPayload(key, urls, host = HOST) {
  return { host, key, keyLocation: `https://${host}/${key}.txt`, urlList: urls };
}

async function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const key = findKey(join(here, '..', 'public'));
  const res = await fetch(`https://${HOST}/sitemap.xml`);
  if (!res.ok) throw new Error(`sitemap answered ${res.status}`);
  const urls = sitemapUrls(await res.text());
  if (urls.length === 0) throw new Error('the sitemap has no URLs');
  const out = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(buildPayload(key, urls)),
  });
  // 200 and 202 are both success; 422/403 mean the key file was not found yet.
  console.log(`IndexNow: ${urls.length} URLs submitted, answer ${out.status}`);
  if (!out.ok) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(`IndexNow failed: ${e.message}`);
    process.exitCode = 1;
  });
}
