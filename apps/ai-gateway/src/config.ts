import type { AiTask } from '@slidecraft/tools/ai';
import type { D1Database } from './pass/d1-store.js';

// Every default of the gateway in one place. Vendor models, limits and prices change often:
// check each vendor's console before relying on these (docs/ai-gateway.md).

/**
 * OpenRouter free (`:free`) models. UNVERIFIED slugs: check each on https://openrouter.ai/models
 * (free models come and go; a removed one answers 404 and is skipped until the daily reset).
 * Free models may keep or train on prompts, so `openrouter-free` is marked `may_log`.
 */
export const OPENROUTER_FREE_MODELS = {
  // text and translation (Gemma 4 31B was rate limited upstream in the first tests; Nemotron answered)
  general: 'nvidia/nemotron-3-ultra-550b-a55b:free',
  // hard text cases
  strong: 'nvidia/nemotron-3-ultra-550b-a55b:free',
  // slide screenshots and pictures
  vision: 'nvidia/nemotron-3.5-super-vl:free',
} as const;

/**
 * Three free fallbacks for each primary free model (OpenRouter tries them in order when the
 * primary is rate limited, down or removed). Text models fall back to text models, the picture
 * model to models that also see pictures. Checked against OpenRouter's list on 2026-12-17.
 */
export const OPENROUTER_FREE_FALLBACKS: Record<string, readonly string[]> = {
  'nvidia/nemotron-3-ultra-550b-a55b:free': [
    'z-ai/glm-5.3:free',
    'google/gemma-4-31b-it:free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  'nvidia/nemotron-3.5-super-vl:free': [
    'google/gemma-4-31b-it:free',
    'google/gemma-4-26b-a4b-it:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  ],
};

/**
 * OpenRouter's Claude Haiku slug: the one paid model, for every tier, Translate and pictures
 * (user decision 2026-12-17: free models first, then Haiku only when needed; never Sonnet or any
 * other paid model). It sees pictures. Checked against OpenRouter's list on 2026-12-17.
 */
export const OPENROUTER_HAIKU = 'anthropic/claude-haiku-5.5';

/**
 * Haiku's OpenRouter price in US dollars per million tokens (2026-12-17). Used for the paid spend
 * caps only when an answer does not say what it cost (`usage.cost`).
 */
export const HAIKU_PRICE_PER_MTOK = { input: 0.1, output: 0.5 } as const;

/** The paid spend fuse (all requests together), unless `PAID_*_CAP_USD` say otherwise. */
export const DEFAULT_PAID_DAILY_CAP_USD = 1;
export const DEFAULT_PAID_MONTHLY_CAP_USD = 10;

/**
 * Longest one free attempt may take (repair call included) when a paid step follows: then the
 * request escalates to Haiku. Without a paid step (free-only tasks) the request's own deadline applies.
 */
export const FREE_STEP_TIMEOUT_MS = 15_000;

export const DEFAULT_MODELS = {
  // OpenRouter paid step: Haiku for everything. Change a tier here only after the user agrees.
  openrouter: {
    fast: OPENROUTER_HAIKU,
    strong: OPENROUTER_HAIKU,
    vision: OPENROUTER_HAIKU,
    translate: OPENROUTER_HAIKU,
  },
  'openrouter-free': {
    fast: OPENROUTER_FREE_MODELS.general,
    strong: OPENROUTER_FREE_MODELS.strong,
    vision: OPENROUTER_FREE_MODELS.vision,
    translate: OPENROUTER_FREE_MODELS.general,
  },
  // optional adapters, only used when listed in AI_CHAIN and given a key
  // Groq: text only (never sent pictures or Alt text)
  groq: { fast: 'openai/gpt-oss-20b', strong: 'openai/gpt-oss-120b' },
  gemini: { fast: 'gemini-2.5-flash-lite', strong: 'gemini-2.5-flash-lite' },
  anthropic: { fast: 'claude-haiku-5-5', strong: 'claude-haiku-5-5' },
} as const;

export const DEFAULT_CHAIN = 'openrouter-free,openrouter';

/**
 * The production site, always allowed. Other origins (a staging site) are added one by one, as
 * exact origins, with `ALLOWED_ORIGINS`; there is no wildcard.
 */
export const DEFAULT_ALLOWED_ORIGINS = 'https://slidedeck.in,https://www.slidedeck.in';

export const DEFAULT_MAX_BODY_BYTES = 4 * 1024 * 1024;
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 30;
/** Largest `maxOutputTokens` a request may ask for (shared with the tools, which clamp to it). */
export { MAX_OUTPUT_TOKENS } from '@slidecraft/tools/ai';
export const MAX_SYSTEM_CHARS = 20_000;
/** Pictures per request (`slideEdit` sends up to 6 slide pictures). */
export const MAX_IMAGES = 6;
/** Bytes of one picture before base64. */
export const MAX_IMAGE_BYTES = 1_000_000;
/** Output budget limits of single tasks, below `MAX_OUTPUT_TOKENS`. */
export const TASK_MAX_OUTPUT_TOKENS: Partial<Record<AiTask, number>> = {
  slideEdit: 4000,
  infographicChoose: 4000,
};
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** Worker environment: plain vars plus secrets (`*_API_KEY`, `DEV_TOKEN`). All optional. */
export interface Env {
  /** `closed` (default), `dev` or `pass`. */
  AI_MODE?: string;
  DEV_TOKEN?: string;
  /**
   * Provider order, comma separated (default `openrouter-free,openrouter`; `groq`, `gemini` and
   * `anthropic` are optional adapters with their own keys).
   */
  AI_CHAIN?: string;
  /** Extra exact origins (comma separated), added to `DEFAULT_ALLOWED_ORIGINS`. */
  ALLOWED_ORIGINS?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  GEMINI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  GROQ_MODEL_FAST?: string;
  GROQ_MODEL_STRONG?: string;
  OPENROUTER_MODEL_FAST?: string;
  OPENROUTER_MODEL_STRONG?: string;
  /** Model for pictures and picture tasks (Alt text). */
  OPENROUTER_MODEL_VISION?: string;
  OPENROUTER_MODEL_TRANSLATE?: string;
  OPENROUTER_FREE_MODEL_FAST?: string;
  OPENROUTER_FREE_MODEL_STRONG?: string;
  OPENROUTER_FREE_MODEL_VISION?: string;
  OPENROUTER_FREE_MODEL_TRANSLATE?: string;
  /**
   * `true` lets providers that may keep prompts (`openrouter-free`) answer requests marked
   * `sensitive: false` first (free first, then Haiku). Default false: they are never used and
   * every request goes to Haiku. wrangler.jsonc sets it to true.
   */
  ALLOW_MAY_LOG?: string;
  /** Paid spend fuse in US dollars per UTC day and UTC month (defaults 1 and 10). */
  PAID_DAILY_CAP_USD?: string;
  PAID_MONTHLY_CAP_USD?: string;
  /**
   * `true` (staging): only the free OpenRouter models answer, for every request (they may log
   * prompts), and paid models are never called. Overrides `AI_CHAIN` and `ALLOW_MAY_LOG`. Never in
   * `pass` mode (the deploy workflow sets it to false there, and the handler ignores it).
   */
  BETA_FREE_ONLY?: string;
  /** `true`: the Gemini key is on a paid (billed) account that does not use prompts; else `may_log`. */
  GEMINI_NO_RETENTION?: string;
  /** `true`: the Groq account has zero data retention; else `may_log`. */
  GROQ_NO_RETENTION?: string;
  GEMINI_MODEL_FAST?: string;
  GEMINI_MODEL_STRONG?: string;
  ANTHROPIC_MODEL_FAST?: string;
  ANTHROPIC_MODEL_STRONG?: string;
  MAX_BODY_BYTES?: string;
  RATE_LIMIT_PER_MINUTE?: string;
  /** UTC hour at which daily vendor quotas count as reset (default 0). */
  QUOTA_RESET_UTC_HOUR?: string;
  /** Slidey (the public assistant): all requests per UTC day before it answers 429 SLIDEY_BUSY (default 2000). */
  SLIDEY_DAILY_CAP?: string;
  /** Quality scan AI check (public, free models): all requests per UTC day before 429 AI_BUSY (default 3000). */
  SCAN_AI_DAILY_CAP?: string;

  /**
   * Which deployment this is (`staging`, `payments-test`, `production`; set per environment in
   * wrangler.jsonc). `payments-test`: AI in pass mode also needs the dev token (test-card passes
   * reach paid models only for the owner). `production`: payments only with `DODO_ENV=live`.
   * Missing or unknown: the strictest rules of both (a manual deploy without `--env`).
   */
  GATEWAY_ENV?: string;
  /** Where to mail an alert when a payment was taken but made no pass (optional). */
  OWNER_ALERT_EMAIL?: string;

  // ── passes and payments (docs/payments.md); all optional, nothing is sold without them ──
  /** Cloudflare D1 binding with the pass tables (`migrations/`). */
  DB?: D1Database;
  /** Long random secret (32+ characters): keys link hashes and rate-limit keys. */
  PASS_SIGNING_SECRET?: string;
  /** The website (links in e-mails, checkout return address); default `https://slidedeck.in`. */
  SITE_URL?: string;
  DODO_API_KEY?: string;
  /** `whsec_...` signing secret of the Dodo webhook endpoint. */
  DODO_WEBHOOK_SECRET?: string;
  /** `test` (default) or `live`. */
  DODO_ENV?: string;
  /** JSON: plan -> period -> product id, or -> { INR, USD } product ids. */
  DODO_PRODUCT_IDS?: string;
  RESEND_API_KEY?: string;
  /** Sender, for example `SlideDeck <pass@slidedeck.in>` (a domain verified in Resend). */
  MAIL_FROM?: string;
}

export const DEFAULT_SITE_URL = 'https://slidedeck.in';
/** Pass endpoints read at most this much JSON. */
export const MAX_PASS_BODY_BYTES = 4096;
/** Webhook deliveries are read up to this size. */
export const MAX_WEBHOOK_BYTES = 64 * 1024;

export type AiMode = 'closed' | 'dev' | 'pass';

/** The deployment name (`GATEWAY_ENV`), lowercased; empty when unset. */
export const gatewayEnv = (env: Env): string => env.GATEWAY_ENV?.trim().toLowerCase() ?? '';

/** `staging` or `payments-test`: Dodo test mode allowed. */
export const knownTestEnv = (env: Env): boolean =>
  gatewayEnv(env) === 'staging' || gatewayEnv(env) === 'payments-test';

/**
 * Pass mode AI also needs the dev token: on payments-test, and (strictest rules) when
 * `GATEWAY_ENV` is missing or unknown.
 */
export const passNeedsDevToken = (env: Env): boolean => {
  const e = gatewayEnv(env);
  return e !== 'production' && e !== 'staging';
};

/** Unknown or missing → `closed`. */
export function modeOf(env: Env): AiMode {
  const m = env.AI_MODE?.trim().toLowerCase();
  return m === 'dev' || m === 'pass' ? m : 'closed';
}

/** A non-negative number from a var (US dollars), else the fallback. */
export function usdVar(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return value !== undefined && value.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** A positive integer from a var, else the fallback. */
export function intVar(value: string | undefined, fallback: number, min = 1): number {
  const n = Number(value);
  return value !== undefined && value.trim() !== '' && Number.isInteger(n) && n >= min
    ? n
    : fallback;
}
