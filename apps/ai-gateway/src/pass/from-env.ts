import type { FetchLike } from '@slidecraft/ai-providers';
import { DEFAULT_SITE_URL, type Env } from '../config.js';
import { ResendMailer } from '../mail/mailer.js';
import { DodoProvider, parseProductIds } from '../payments/dodo.js';
import type { PaymentProvider } from '../payments/provider.js';
import { D1PassStore } from './d1-store.js';
import { PassService } from './service.js';

const SITE_RE = /^(?:https:\/\/[a-z0-9.-]+|http:\/\/localhost)(?::\d{1,5})?$/;

/** `SITE_URL` when it is one https origin (http only for localhost), else the production site. */
export function siteUrl(env: Env): string {
  const s = env.SITE_URL?.trim().replace(/\/+$/, '').toLowerCase();
  return s && SITE_RE.test(s) ? s : DEFAULT_SITE_URL;
}

/** Dodo when its key, webhook secret and a complete product map are set; else null. */
export function paymentsFromEnv(env: Env, fetch?: FetchLike): PaymentProvider | null {
  const apiKey = env.DODO_API_KEY?.trim();
  const webhookSecret = env.DODO_WEBHOOK_SECRET?.trim();
  const products = parseProductIds(env.DODO_PRODUCT_IDS);
  if (!apiKey || !webhookSecret || !products) return null;
  return new DodoProvider({
    apiKey,
    webhookSecret,
    env: env.DODO_ENV?.trim().toLowerCase() === 'live' ? 'live' : 'test',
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
  return new PassService({
    store: new D1PassStore(env.DB),
    secret,
    siteUrl: siteUrl(env),
    now: deps.now,
    log: deps.log,
    payments: paymentsFromEnv(env, deps.fetch),
    mailer: key && from ? new ResendMailer(key, from, deps.fetch) : null,
  });
}
