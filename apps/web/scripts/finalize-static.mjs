/* global process, console */
// Runs after `next build` with STATIC_EXPORT=1 (`pnpm build:static`):
// 1. adds a strict Content-Security-Policy <meta> to every page of `out/`, allowing scripts only
//    from the site itself plus the exact inline scripts of that page (by SHA-256 hash: Next's
//    bootstrap/flight data and the no-flash theme script) — no 'unsafe-inline', no 'unsafe-eval';
//    the parts a <meta> cannot carry (frame-ancestors) are sent as a header from public/_headers;
// 2. checks the export is complete (every page, 404, sitemap, robots, _headers, data files) so a
//    broken export can never reach the deploy step.
// Usage: node scripts/finalize-static.mjs [dir=out]
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { AI_GATEWAY_ORIGIN } from './ai-gateway-config.mjs';
import { DICT_DIR, PDFJS_DIR } from './asset-paths.mjs';

const root = resolve(process.argv[2] ?? 'out');

/** Every page's policy; `{hashes}` is replaced by the page's inline script hashes. */
const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self' {hashes}",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  // the AI gateway (ai-gateway.json) only when one is configured
  `connect-src 'self'${AI_GATEWAY_ORIGIN ? ` ${AI_GATEWAY_ORIGIN}` : ''}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "media-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );

const LANG_DIRS = ['hi', 'fr', 'de', 'es', 'zh', 'ja', 'it'];
const problems = [];
const pages = files(root).filter((f) => f.endsWith('.html'));
for (const file of pages) {
  let html = readFileSync(file, 'utf8');
  if (html.includes('http-equiv="Content-Security-Policy"')) continue; // already done
  // pages of a language section declare their language on the document itself
  const section = relative(root, file).split('/')[0];
  if (LANG_DIRS.includes(section))
    html = html.replace('<html lang="en"', `<html lang="${section}"`);
  const hashes = new Set();
  // inline scripts only (no src); JSON-LD and other data blocks are not executed, so not hashed
  for (const m of html.matchAll(/<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
    const type = /\stype="([^"]*)"/.exec(m[1])?.[1];
    if (type && !/^(text\/javascript|module)$/i.test(type)) continue;
    hashes.add(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
  const csp = PAGE_CSP.replace('{hashes}', [...hashes].sort().join(' '));
  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}"/>`;
  // right after the charset, before any script or stylesheet
  if (!html.includes('<meta charSet="utf-8"/>')) {
    problems.push(`${relative(root, file)}: no <meta charSet> to put the CSP after`);
    continue;
  }
  html = html.replace('<meta charSet="utf-8"/>', `<meta charSet="utf-8"/>${meta}`);
  writeFileSync(file, html);
}

// The tools' Web Workers (which make the AI calls) run under the `/_next/static/*` policy of
// `_headers`: let the configured gateway origin through there too, and nothing else.
const headersFile = join(root, '_headers');
let headersText;
try {
  headersText = readFileSync(headersFile, 'utf8');
} catch {
  headersText = null;
}
if (headersText !== null) {
  const text = headersText;
  // Line based (no backtracking regex): the CSP line inside the `/_next/static/*` block.
  const lines = text.split('\n');
  const start = lines.indexOf('/_next/static/*');
  let cspLine = -1;
  for (let i = start + 1; start >= 0 && i < lines.length && /^[ \t]/.test(lines[i]); i++)
    if (
      lines[i].includes('Content-Security-Policy:') &&
      lines[i].includes("connect-src 'self' data: blob:")
    )
      cspLine = i;
  const workerCsp = { test: () => cspLine >= 0 };
  if (!workerCsp.test())
    problems.push('_headers: no worker policy with connect-src for /_next/static/*');
  else if (
    AI_GATEWAY_ORIGIN &&
    !text.includes(`connect-src 'self' data: blob: ${AI_GATEWAY_ORIGIN}`)
  )
    writeFileSync(
      headersFile,
      lines
        .map((l, i) =>
          i === cspLine
            ? l.replace("connect-src 'self' data: blob:", `$& ${AI_GATEWAY_ORIGIN}`)
            : l,
        )
        .join('\n'),
    );
}

const toolSlugs = readdirSync(join(root, '..', 'src', 'app', 'tools'), { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name);
const required = [
  'index.html',
  '404.html',
  'sitemap.xml',
  'robots.txt',
  '_headers',
  'favicon.svg',
  'favicon.ico',
  'help.html',
  'about.html',
  'feedback.html',
  'pricing.html',
  'pass.html',
  'pass/welcome.html',
  'pass/connect.html',
  'social-1200x630.png',
  ...toolSlugs.map((s) => `tools/${s}.html`),
  `${DICT_DIR}/en-US.aff`,
  `${DICT_DIR}/en-US.dic`,
  `${DICT_DIR}/en-GB.aff`,
  `${DICT_DIR}/en-GB.dic`,
  `${PDFJS_DIR}/cmaps`,
  `${PDFJS_DIR}/standard_fonts`,
  `${PDFJS_DIR}/wasm`,
  `${PDFJS_DIR}/iccs`,
];
for (const r of required) if (!existsSync(join(root, r))) problems.push(`missing ${r}`);
const sitemap = existsSync(join(root, 'sitemap.xml'))
  ? readFileSync(join(root, 'sitemap.xml'), 'utf8')
  : '';
if (!sitemap.includes('<loc>https://slidedeck.in')) problems.push('sitemap.xml has no site URLs');
if (!sitemap.includes('<loc>https://slidedeck.in/pricing</loc>'))
  problems.push('sitemap.xml has no /pricing');
// every page the sitemap lists (tools, guides in both languages, comparisons, facts) must exist
for (const m of sitemap.matchAll(/<loc>https:\/\/slidedeck\.in([^<]*)<\/loc>/g)) {
  const path = m[1] || '/index';
  const file = path === '/' ? 'index.html' : `${path.replace(/^\//, '')}.html`;
  if (!existsSync(join(root, file))) problems.push(`sitemap lists ${path} but ${file} is missing`);
}
for (const p of [
  'guides.html',
  'compare.html',
  'facts.html',
  'hi/guides.html',
  ...LANG_DIRS.filter((l) => l !== 'hi').flatMap((l) => [
    `${l}/guides.html`,
    `${l}/compare.html`,
    `${l}/facts.html`,
  ]),
])
  if (!existsSync(join(root, p))) problems.push(`missing ${p}`);
// the language of each section must really be on the document (not the English default)
for (const l of LANG_DIRS) {
  const f = join(root, `${l}/guides.html`);
  if (existsSync(f) && !readFileSync(f, 'utf8').includes(`<html lang="${l}"`))
    problems.push(`${l}/guides.html: <html lang> is not ${l}`);
}
if (sitemap.includes('/pass')) problems.push('sitemap.xml lists a /pass page (they are noindex)');
for (const p of ['pass.html', 'pass/welcome.html', 'pass/connect.html'])
  if (
    existsSync(join(root, p)) &&
    !/<meta name="robots" content="noindex/.test(readFileSync(join(root, p), 'utf8'))
  )
    problems.push(`${p}: not noindex`);
for (const p of ['index.html', 'tools/fix-fonts.html'])
  if (
    existsSync(join(root, p)) &&
    !readFileSync(join(root, p), 'utf8').includes('application/ld+json')
  )
    problems.push(`${p}: no JSON-LD`);

if (problems.length) {
  console.error(`static export is not ready:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `static export ready: ${pages.length} pages with a CSP, ${required.length} files checked`,
);
