/**
 * Where this browser keeps its pass: the device token in `localStorage['slidedeck.pass']`
 * (contract of the passes design), or only in memory for this page view when storage is blocked.
 * The token is a random secret the gateway knows only as a hash; it is never shown in the page.
 */
export const PASS_KEY = 'slidedeck.pass';
/** The last pass status, cached for the browser session (no network on every page). */
export const STATUS_KEY = 'slidedeck.passStatus';
/** How long a cached status is trusted before it is asked again. */
export const STATUS_TTL_MS = 5 * 60_000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const local = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};
const session = (): Store | null => {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
};

/**
 * The last status the gateway gave this browser, kept in localStorage until the pass's own
 * expiry: used only when the gateway cannot be reached, so an outage never locks a paying user.
 * Holds no secret (plan, dates, counts).
 */
export const LAST_STATUS_KEY = 'slidedeck.passLast';

let memoryToken: string | null = null;
let memoryLast: string | null = null;
let memoryStatus: string | null = null;

/** A device token looks like base64url of 32 bytes (43 characters); anything else is ignored. */
export const validToken = (t: unknown): t is string =>
  typeof t === 'string' && /^[A-Za-z0-9_-]{20,200}$/.test(t);

export function readPassToken(storage: Store | null = local()): string | null {
  let v: string | null;
  try {
    v = storage?.getItem(PASS_KEY) ?? null;
  } catch {
    v = null;
  }
  const t = v ?? memoryToken;
  return validToken(t) ? t : null;
}

/** Saves (or with null forgets) this browser's token; the cached status goes with it. */
export function writePassToken(token: string | null, storage: Store | null = local()): void {
  memoryToken = token;
  try {
    if (token) storage?.setItem(PASS_KEY, token);
    else storage?.removeItem(PASS_KEY);
  } catch {
    // storage blocked: kept in memory for this page view
  }
  clearStatusCache();
  // a new or no token: what the old one saw no longer applies
  memoryLast = null;
  try {
    storage?.removeItem(LAST_STATUS_KEY);
  } catch {
    // nothing kept
  }
}

export function readStatusCache<T>(now = Date.now(), storage: Store | null = session()): T | null {
  let v: string | null;
  try {
    v = storage?.getItem(STATUS_KEY) ?? memoryStatus;
  } catch {
    v = memoryStatus;
  }
  if (!v) return null;
  try {
    const o = JSON.parse(v) as { at?: unknown; status?: T };
    return typeof o.at === 'number' && now - o.at < STATUS_TTL_MS && o.status ? o.status : null;
  } catch {
    return null;
  }
}

export function writeStatusCache(status: unknown, now = Date.now(), storage = session()): void {
  memoryStatus = JSON.stringify({ at: now, status });
  try {
    storage?.setItem(STATUS_KEY, memoryStatus);
  } catch {
    // memory only
  }
}

export function clearStatusCache(storage = session()): void {
  memoryStatus = null;
  try {
    storage?.removeItem(STATUS_KEY);
  } catch {
    // nothing cached
  }
}

export function writeLastStatus(
  status: { expiresAt: string },
  storage: Store | null = local(),
): void {
  memoryLast = JSON.stringify(status);
  try {
    storage?.setItem(LAST_STATUS_KEY, memoryLast);
  } catch {
    // memory only
  }
}

/** The last known status while its pass has not expired (else null). */
export function readLastStatus<T extends { expiresAt: string }>(
  now = Date.now(),
  storage: Store | null = local(),
): T | null {
  let v: string | null;
  try {
    v = storage?.getItem(LAST_STATUS_KEY) ?? memoryLast;
  } catch {
    v = memoryLast;
  }
  if (!v) return null;
  try {
    const o = JSON.parse(v) as T;
    const end = Date.parse(o?.expiresAt);
    return Number.isFinite(end) && end > now ? o : null;
  } catch {
    return null;
  }
}
