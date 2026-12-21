import {
  AnthropicProvider,
  ChainProvider,
  type ChainEntry,
  type FetchLike,
  GeminiProvider,
  GroqProvider,
  OpenRouterProvider,
} from '@slidecraft/ai-providers';
import { GATEWAY_DEADLINE_MS } from '@slidecraft/tools/ai';
import {
  DEFAULT_CHAIN,
  DEFAULT_MODELS,
  type Env,
  FREE_STEP_TIMEOUT_MS,
  intVar,
  OPENROUTER_FREE_FALLBACKS,
} from './config.js';

export const KNOWN_PROVIDERS = [
  'openrouter-free',
  'openrouter',
  'groq',
  'gemini',
  'anthropic',
] as const;

const isTrue = (v: string | undefined): boolean => v?.trim().toLowerCase() === 'true';

/**
 * Whether a provider may keep or train on prompts. Free OpenRouter models always may. The direct
 * Gemini and Groq adapters may on their free tiers (Gemini's unbilled API uses prompts to improve
 * Google products), so they count as `no_retention` only when the operator confirms a paid or
 * zero-retention account with `GEMINI_NO_RETENTION=true` / `GROQ_NO_RETENTION=true`.
 */
export function privacyOf(env: Env, name: ProviderName): 'no_retention' | 'may_log' {
  if (name === 'openrouter-free') return 'may_log';
  if (name === 'gemini') return isTrue(env.GEMINI_NO_RETENTION) ? 'no_retention' : 'may_log';
  if (name === 'groq') return isTrue(env.GROQ_NO_RETENTION) ? 'no_retention' : 'may_log';
  return 'no_retention';
}

/**
 * Extra output tokens for the free models: they are reasoning models (Nemotron 3) that think
 * before answering, and with only the answer's budget they ran out and answered with empty
 * content (live quality run, 2026-12-13).
 */
export const FREE_REASONING_TOKENS = 4096;

export const betaFreeOnly = (env: Env): boolean => isTrue(env.BETA_FREE_ONLY);
export const allowMayLog = (env: Env): boolean => betaFreeOnly(env) || isTrue(env.ALLOW_MAY_LOG);
export type ProviderName = (typeof KNOWN_PROVIDERS)[number];

/** Whether calls to this provider cost money (everything but the free OpenRouter models). */
export const isPaidProvider = (name: string): boolean => name !== 'openrouter-free';

export interface ChainDeps {
  fetch?: FetchLike | undefined;
  now?: (() => number) | undefined;
  onFailure?: ((provider: string, error: unknown) => void) | undefined;
}

/** Provider names in `AI_CHAIN` order (unknown names and repeats dropped). */
export function chainOrder(env: Env): ProviderName[] {
  if (betaFreeOnly(env)) return ['openrouter-free'];
  const names = (env.AI_CHAIN?.trim() || DEFAULT_CHAIN)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is ProviderName => (KNOWN_PROVIDERS as readonly string[]).includes(s));
  return [...new Set(names)];
}

const keyOf = (env: Env, name: ProviderName): string | undefined =>
  ({
    groq: env.GROQ_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    'openrouter-free': env.OPENROUTER_API_KEY,
    gemini: env.GEMINI_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
  })[name]?.trim() || undefined;

/** Which providers of the chain have a key, and their privacy (for health; never the keys). */
export function configured(
  env: Env,
): { name: ProviderName; configured: boolean; privacy: 'no_retention' | 'may_log' }[] {
  return chainOrder(env).map((name) => ({
    name,
    configured: keyOf(env, name) !== undefined,
    privacy: privacyOf(env, name),
  }));
}

/** Everything that changes the chain, without secret values (to cache one chain per config). */
export function chainSignature(env: Env): string {
  return JSON.stringify([
    configured(env),
    env.GROQ_MODEL_FAST,
    env.GROQ_MODEL_STRONG,
    env.OPENROUTER_MODEL_FAST,
    env.OPENROUTER_MODEL_STRONG,
    env.OPENROUTER_MODEL_VISION,
    env.OPENROUTER_MODEL_TRANSLATE,
    env.OPENROUTER_FREE_MODEL_FAST,
    env.OPENROUTER_FREE_MODEL_STRONG,
    env.OPENROUTER_FREE_MODEL_VISION,
    env.OPENROUTER_FREE_MODEL_TRANSLATE,
    allowMayLog(env),
    env.GEMINI_MODEL_FAST,
    env.GEMINI_MODEL_STRONG,
    env.ANTHROPIC_MODEL_FAST,
    env.ANTHROPIC_MODEL_STRONG,
    env.QUOTA_RESET_UTC_HOUR,
  ]);
}

/** Builds the provider chain from the environment: only providers with a key, in order. */
export function buildChain(env: Env, deps: ChainDeps = {}): ChainProvider {
  const entries: ChainEntry[] = [];
  const order = chainOrder(env);
  for (const [at, name] of order.entries()) {
    const apiKey = keyOf(env, name);
    if (!apiKey) continue;
    const common = { apiKey, fetch: deps.fetch };
    if (name === 'groq')
      entries.push({
        name,
        provider: new GroqProvider({
          ...common,
          models: {
            fast: env.GROQ_MODEL_FAST || DEFAULT_MODELS.groq.fast,
            strong: env.GROQ_MODEL_STRONG || DEFAULT_MODELS.groq.strong,
          },
        }),
        supportsImages: false,
        privacy: privacyOf(env, name),
      });
    else if (name === 'openrouter') {
      const d = DEFAULT_MODELS.openrouter;
      entries.push({
        name,
        provider: new OpenRouterProvider({
          ...common,
          models: {
            fast: env.OPENROUTER_MODEL_FAST || d.fast,
            strong: env.OPENROUTER_MODEL_STRONG || d.strong,
            vision: env.OPENROUTER_MODEL_VISION || d.vision,
            tasks: { translate: env.OPENROUTER_MODEL_TRANSLATE || d.translate },
          },
        }),
        supportsImages: true,
        privacy: 'no_retention',
      });
    } else if (name === 'openrouter-free') {
      const d = DEFAULT_MODELS['openrouter-free'];
      // a paid step follows: the free step gets a short time budget and its answers are
      // checked, so a slow or wrong free answer escalates (free-only chains keep the full time)
      const escalates = order.slice(at + 1).some((n) => isPaidProvider(n) && keyOf(env, n));
      entries.push({
        name,
        ...(escalates ? { timeoutMs: FREE_STEP_TIMEOUT_MS, checked: true } : {}),
        provider: new OpenRouterProvider({
          ...common,
          free: true,
          fallbackModels: OPENROUTER_FREE_FALLBACKS,
          reasoningReserveTokens: FREE_REASONING_TOKENS,
          models: {
            fast: env.OPENROUTER_FREE_MODEL_FAST || d.fast,
            strong: env.OPENROUTER_FREE_MODEL_STRONG || d.strong,
            vision: env.OPENROUTER_FREE_MODEL_VISION || d.vision,
            tasks: { translate: env.OPENROUTER_FREE_MODEL_TRANSLATE || d.translate },
          },
        }),
        supportsImages: true,
        privacy: 'may_log',
      });
    } else if (name === 'gemini')
      entries.push({
        name,
        provider: new GeminiProvider({
          ...common,
          models: {
            fast: env.GEMINI_MODEL_FAST || DEFAULT_MODELS.gemini.fast,
            strong: env.GEMINI_MODEL_STRONG || DEFAULT_MODELS.gemini.strong,
          },
        }),
        privacy: privacyOf(env, name),
      });
    else
      entries.push({
        name,
        provider: new AnthropicProvider({
          ...common,
          models: {
            fast: env.ANTHROPIC_MODEL_FAST || DEFAULT_MODELS.anthropic.fast,
            strong: env.ANTHROPIC_MODEL_STRONG || DEFAULT_MODELS.anthropic.strong,
          },
        }),
      });
  }
  return new ChainProvider(entries, {
    now: deps.now,
    onFailure: deps.onFailure,
    quotaResetUtcHour: intVar(env.QUOTA_RESET_UTC_HOUR, 0, 0) % 24,
    allowMayLog: allowMayLog(env),
    // below the browser's wait, so the browser never gives up on an answer still being made
    deadlineMs: GATEWAY_DEADLINE_MS,
  });
}
