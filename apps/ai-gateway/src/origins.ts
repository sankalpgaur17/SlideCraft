import { DEFAULT_ALLOWED_ORIGINS } from './config.js';

const stripSlashes = (s: string): string => {
  let e = s.length;
  while (e > 0 && s[e - 1] === '/') e--;
  return s.slice(0, e);
};

const clean = (s: string): string => stripSlashes(s.trim()).toLowerCase();

/** An exact `https://host[:port]` (or `http://localhost[:port]` for local tests) origin. */
const ORIGIN_RE = /^(?:https:\/\/[a-z0-9.-]+|http:\/\/(?:localhost|127\.0\.0\.1))(?::\d{1,5})?$/;

/**
 * The effective allow-list: the production site (`DEFAULT_ALLOWED_ORIGINS`) plus the exact
 * origins in `ALLOWED_ORIGINS` (comma separated). Entries with a wildcard, a path or anything
 * else that is not one exact origin are ignored, so a typo can never open the gateway to a
 * whole domain.
 */
export function allowedOrigins(extra: string | undefined): string[] {
  const list = [...DEFAULT_ALLOWED_ORIGINS.split(','), ...(extra ?? '').split(',')]
    .map(clean)
    .filter((s) => ORIGIN_RE.test(s));
  return [...new Set(list)];
}

/** Exact, case-insensitive origin match against the effective allow-list. */
export function originMatcher(extra: string | undefined): (origin: string) => boolean {
  const set = new Set(allowedOrigins(extra));
  return (origin) => set.has(clean(origin));
}
