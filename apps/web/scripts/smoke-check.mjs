/* global process, console, fetch, setTimeout */
// Post-deploy smoke check: key pages answer, carry the security headers, data files are cached as
// immutable and unknown pages are a real 404. Retries for a short while (a fresh deploy can take
// a few seconds to reach every edge location). Exit code 1 on failure.
// Usage: node scripts/smoke-check.mjs https://slidedeck.in
import { DICT_DIR, PDFJS_DIR } from './asset-paths.mjs';

const base = (process.argv[2] ?? '').replace(/\/$/, '');
if (!/^https?:\/\//.test(base)) {
  console.error('usage: node scripts/smoke-check.mjs <base URL>');
  process.exit(2);
}

const SECURITY = {
  'content-security-policy': "frame-ancestors 'none'",
  'strict-transport-security': 'max-age=',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};
const IMMUTABLE = 'immutable';
const CHECKS = [
  { path: '/', status: 200, body: 'SlideDeck', headers: SECURITY },
  {
    path: '/tools/make-it-professional',
    status: 200,
    body: 'Content-Security-Policy',
    headers: SECURITY,
  },
  { path: '/tools/fix-fonts', status: 200, body: 'application/ld+json', headers: SECURITY },
  { path: '/sitemap.xml', status: 200, body: '<urlset' },
  { path: '/robots.txt', status: 200, body: 'Sitemap:' },
  { path: `/${DICT_DIR}/en-US.aff`, status: 200, headers: { 'cache-control': IMMUTABLE } },
  {
    path: `/${PDFJS_DIR}/standard_fonts/FoxitSerif.pfb`,
    status: 200,
    headers: { 'cache-control': IMMUTABLE },
  },
  { path: '/smoke-check-no-such-page', status: 404, body: 'Page not found' },
];

async function run() {
  const failures = [];
  for (const c of CHECKS) {
    const url = base + c.path;
    try {
      const res = await fetch(url, {
        redirect: 'manual',
        headers: { 'cache-control': 'no-cache' },
      });
      if (res.status !== c.status)
        failures.push(`${c.path}: status ${res.status}, expected ${c.status}`);
      for (const [name, want] of Object.entries(c.headers ?? {})) {
        const got = res.headers.get(name);
        if (!got?.includes(want)) failures.push(`${c.path}: header ${name} = ${got ?? '(none)'}`);
      }
      if (c.body && !(await res.text()).includes(c.body))
        failures.push(`${c.path}: body has no "${c.body}"`);
    } catch (e) {
      failures.push(`${c.path}: ${e instanceof Error ? e.message : e}`);
    }
  }
  return failures;
}

let failures = [];
for (let attempt = 1; attempt <= 5; attempt++) {
  failures = await run();
  if (!failures.length) break;
  if (attempt < 5) await new Promise((r) => setTimeout(r, attempt * 5000));
}
if (failures.length) {
  console.error(`smoke check failed for ${base}:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`smoke check passed for ${base}: ${CHECKS.length} URLs`);
