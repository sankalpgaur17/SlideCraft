/* global process, console, URL */
// Serves the static export (`out/`) the way Cloudflare Workers static assets serves it, so the
// e2e tests (E2E_STATIC=1) and the smoke check run against what ships:
// - clean URLs: `/tools/x` → `tools/x.html`, `/tools/x.html` → 307 to `/tools/x`, `/` → index.html
//   (html_handling "auto-trailing-slash" for files without a folder of the same name);
// - anything else that is not a file → `404.html` with status 404 (not_found_handling "404-page");
// - the response headers from `out/_headers` (same rules: `*` splat and `:name` placeholders,
//   values of a header set by several matching rules joined with ", ", `! Name` removes one);
// - `Cache-Control: public, max-age=0, must-revalidate` where no rule sets one (Cloudflare's default);
// - `_headers` / `_redirects` themselves are never served.
// Checked against `wrangler dev` (the real Workers runtime): the same e2e suite passes on both.
// Usage: node scripts/serve-static.mjs [dir=out] [port=3100]
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'out');
const port = Number(process.argv[3] ?? 3100);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pfb': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

/** Parses a Cloudflare `_headers` file into `{ pattern: RegExp, set: [name, value][], remove: string[] }`. */
function parseHeaders(text) {
  const rules = [];
  let rule = null;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (!/^\s/.test(raw)) {
      const src = raw.trim();
      const re = src
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/:[A-Za-z]\w*/g, '[^/]+');
      rule = { path: src, pattern: new RegExp(`^${re}$`), set: [], remove: [] };
      rules.push(rule);
      continue;
    }
    if (!rule) throw new Error(`_headers: header line before any path: ${raw}`);
    const line = raw.trim();
    if (line.startsWith('!')) rule.remove.push(line.slice(1).trim().toLowerCase());
    else {
      const i = line.indexOf(':');
      if (i < 1) throw new Error(`_headers: bad header line: ${raw}`);
      rule.set.push([line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim()]);
    }
  }
  return rules;
}

/** The headers `_headers` adds for `pathname`. */
function headersFor(rules, pathname) {
  const out = new Map();
  for (const r of rules) {
    if (!r.pattern.test(pathname)) continue;
    for (const name of r.remove) out.delete(name);
    for (const [name, value] of r.set)
      out.set(name, out.has(name) ? `${out.get(name)}, ${value}` : value);
  }
  return out;
}

const headersFile = join(root, '_headers');
const rules = existsSync(headersFile) ? parseHeaders(readFileSync(headersFile, 'utf8')) : [];

const isFile = (p) => p.startsWith(root + sep) && existsSync(p) && statSync(p).isFile();

/** `{ file, status }` or `{ redirect }` for a request path, like Workers static assets. */
function resolvePath(pathname) {
  if (/^\/_(headers|redirects)$/.test(pathname))
    return { file: join(root, '404.html'), status: 404 };
  const p = normalize(join(root, decodeURIComponent(pathname)));
  if (pathname.endsWith('.html')) {
    const clean = pathname.replace(/(index)?\.html$/, '');
    if (isFile(p)) return { redirect: clean === '' ? '/' : clean };
  }
  if (pathname.endsWith('/') && isFile(join(p, 'index.html')))
    return { file: join(p, 'index.html'), status: 200 };
  if (isFile(p)) return { file: p, status: 200 };
  if (!pathname.endsWith('/') && isFile(`${p}.html`)) return { file: `${p}.html`, status: 200 };
  if (!pathname.endsWith('/') && isFile(join(p, 'index.html'))) return { redirect: `${pathname}/` };
  return { file: join(root, '404.html'), status: 404 };
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const hit = resolvePath(url.pathname);
  for (const [name, value] of headersFor(rules, url.pathname)) res.setHeader(name, value);
  if (hit.redirect) {
    res.writeHead(307, { location: hit.redirect + url.search }).end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' }).end();
    return;
  }
  const body = readFileSync(hit.file);
  // Cloudflare's default for assets no `_headers` rule gives a Cache-Control
  if (!res.hasHeader('cache-control'))
    res.setHeader('cache-control', 'public, max-age=0, must-revalidate');
  res.writeHead(hit.status, {
    'content-type': TYPES[extname(hit.file)] ?? 'application/octet-stream',
    'content-length': body.length,
  });
  res.end(req.method === 'HEAD' ? undefined : body);
});

if (!existsSync(join(root, 'index.html'))) {
  console.error(`${root} has no index.html — run \`pnpm build:static\` first`);
  process.exit(1);
}
server.listen(port, () => console.log(`serving ${root} on http://localhost:${port}`));
