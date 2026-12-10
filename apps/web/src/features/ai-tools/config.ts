import { readPassToken } from '../pass/store';
import type { GatewayConfig } from './gateway';

/** The gateway from `ai-gateway.json`, inlined at build time ('' = AI is not switched on). */
export const BUILD_GATEWAY_URL = process.env.NEXT_PUBLIC_AI_GATEWAY_URL ?? '';

/**
 * Optional dev token for the gateway's `dev` mode, set by hand in the browser console:
 * `localStorage.setItem('slidedeck.devToken', '<token>')`. Sent as `X-Dev-Token`; harmless in
 * production (a closed or pass-mode gateway ignores it).
 */
export const DEV_TOKEN_KEY = 'slidedeck.devToken';

/**
 * Test hook: a gateway on the site's own origin (the e2e tests answer it with a mock). Only a
 * same-origin address is honoured, so it can never send deck text anywhere else.
 */
export const TEST_GATEWAY_KEY = 'slidedeck.aiGatewayTest';

interface Env {
  buildUrl: string;
  origin: string;
  storage: Pick<Storage, 'getItem'> | null;
  /** This browser's pass token (default: read from the pass store). */
  passToken?: string | null;
}

const read = (storage: Env['storage'], key: string): string | null => {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

/** Where AI calls go on this page, or null when AI is not switched on (nothing is called). */
export function gatewayConfig(env?: Env): GatewayConfig | null {
  const e: Env = env ?? {
    buildUrl: BUILD_GATEWAY_URL,
    origin: typeof location === 'undefined' ? '' : location.origin,
    storage: typeof localStorage === 'undefined' ? null : localStorage,
  };
  let url = e.buildUrl.replace(/\/+$/, '');
  const test = read(e.storage, TEST_GATEWAY_KEY);
  if (test && e.origin) {
    try {
      const u = new URL(test, e.origin);
      if (u.origin === e.origin && !u.search && !u.hash)
        url = `${u.origin}${u.pathname}`.replace(/\/+$/, '');
    } catch {
      // ignored: not a URL
    }
  }
  if (!url) return null;
  const devToken = read(e.storage, DEV_TOKEN_KEY)?.trim();
  const passToken = e.passToken !== undefined ? e.passToken : readPassToken();
  return { url, ...(devToken ? { devToken } : {}), ...(passToken ? { passToken } : {}) };
}
