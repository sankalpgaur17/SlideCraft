/* global URL */
// The AI gateway the AI tool pages call (`apps/web/ai-gateway.json`, read at build time).
// `{ "url": "" }` (the default) means AI is not switched on: the AI pages show "AI tools are
// coming soon" and never call anything, and the CSP allows no AI origin. Set the gateway's
// address (https, no path needed: the pages call `<url>/v1/complete`) once it is deployed; the
// next build lets exactly that origin through the page CSP and the worker policy.
// Read by next.config.ts (passed to the browser code as NEXT_PUBLIC_AI_GATEWAY_URL), by
// scripts/finalize-static.mjs (CSP) and by the e2e request watcher.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Checks a configured gateway address; returns it without a trailing slash ('' when unset). */
export function parseGatewayUrl(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw !== 'string') throw new Error('ai-gateway.json: "url" must be a string');
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`ai-gateway.json: "url" is not a valid URL: ${raw}`);
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:'))
    throw new Error('ai-gateway.json: "url" must use https (http only for localhost)');
  if (u.search || u.hash || u.username || u.password)
    throw new Error('ai-gateway.json: "url" must not have a query, fragment or credentials');
  return `${u.origin}${u.pathname}`.replace(/\/+$/, '');
}

const config = JSON.parse(readFileSync(join(root, 'ai-gateway.json'), 'utf8'));

/** The gateway address ('' = AI not switched on). */
export const AI_GATEWAY_URL = parseGatewayUrl(config.url);
/** Its origin, for the CSP `connect-src` ('' when unset). */
export const AI_GATEWAY_ORIGIN = AI_GATEWAY_URL ? new URL(AI_GATEWAY_URL).origin : '';
