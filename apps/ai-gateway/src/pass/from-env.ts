import type { FetchLike } from '@slidecraft/ai-providers';
import { DEFAULT_SITE_URL, type Env, gatewayEnv, knownTestEnv } from '../config.js';
import { ResendMailer } from '../mail/mailer.js';
import { DodoProvider, parseProductIds } from '../payments/dodo.js';
import type { PaymentProvider } from '../payments/provider.js';
import { D1PassStore } from './d1-store.js';
import { PassService } from './service.js';

const SITE_RE = /^(?:https:\/\/[a-z0-9.-]+|http:\/\/localhost)(?::\d{1,5})?$/;

/** `SITE_URL` when it is one https origin (http only for localhost), else the production site. */
export function siteUrl(env: Env): string {
  let s = env.SITE_URL?.trim().toLowerCase() ?? '';
  while (s.endsWith('/')) s = s.slice(0, -1);
  return s && SITE_RE.test(s) ? s : DEFAULT_SITE_URL;
}

const dodoMode = (env: Env): 'live' | 'test' =>
  env.DODO_ENV?.trim().toLowerCase() === 'live' ? 'live' : 'test';

/**
 * Production takes real payments only: Dodo test mode there would sell passes for test cards.
 * A missing or unknown `GATEWAY_ENV` counts as production (the strictest rules).
 */
const testModeRefused = (env: Env): boolean =>
  (gatewayEnv(env) === 'production' || !knownTestEnv(env)) && dodoMode(env) !== 'live';

/**
 * Dodo when its key, webhook secret and a complete product map are set; else null. Also null on
 * the production gateway unless `DODO_ENV` is `live`.
 */
export function paymentsFromEnv(env: Env, fetch?: FetchLike): PaymentProvider | null {
  const apiKey = env.DODO_API_KEY?.trim();
  const webhookSecret = env.DODO_WEBHOOK_SECRET?.trim();
  const products = parseProductIds(env.DODO_PRODUCT_IDS);
  if (!apiKey || !webhookSecret || !products || testModeRefused(env)) return null;
  return new DodoProvider({
    apiKey,
    webhookSecret,
    env: dodoMode(env),
    products,
    ...(fetch ? { fetch } : {}),
  });
}

/**
 * The pass service from the Worker environment, or null while passes are not set up: they
 * need the `DB` binding and a `PASS_SIGNING_SECRET` of 32+ characters. Payments and mail are
 * each optional (checkout answers 503, links are not sent).
 */
export function passesFromEnv(
  env: Env,
  deps: { now: () => number; log: (m: string) => void; fetch?: FetchLike },
): PassService | null {
  const secret = env.PASS_SIGNING_SECRET?.trim();
  if (!env.DB || !secret || secret.length < 32) return null;
  const key = env.RESEND_API_KEY?.trim();
  const from = env.MAIL_FROM?.trim();
  if (env.DODO_API_KEY?.trim() && testModeRefused(env))
    deps.log('pass: payments off (production needs DODO_ENV=live)');
  return new PassService({
    store: new D1PassStore(env.DB),
    secret,
    siteUrl: siteUrl(env),
    now: deps.now,
    log: deps.log,
    payments: paymentsFromEnv(env, deps.fetch),
    mailer: key && from ? new ResendMailer(key, from, deps.fetch) : null,
    ownerEmail: env.OWNER_ALERT_EMAIL?.trim() || null,
  });
}
