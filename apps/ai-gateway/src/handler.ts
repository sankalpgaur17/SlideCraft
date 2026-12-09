import { AllProvidersFailed, type FetchLike, ProviderError } from '@slidecraft/ai-providers';
import type { AiProvider } from '@slidecraft/tools/ai';
import {
  DEFAULT_MAX_BODY_BYTES,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  type Env,
  intVar,
  modeOf,
} from './config.js';
import { denyAll, type Entitlements } from './entitlements.js';
import { allowedOrigins, originMatcher } from './origins.js';
import { allowMayLog, betaFreeOnly, buildChain, chainSignature, configured } from './providers.js';
import { TokenBucketLimiter } from './rate-limit.js';
import { parseAiRequest } from './validate-request.js';

type ChainLike = AiProvider & { status?(): { name: string; state: string }[] };

export interface HandlerDeps {
  now?: () => number;
  /** The fetch the vendor adapters use (tests pass a fake). */
  fetch?: FetchLike;
  entitlements?: Entitlements;
  /** Replaces the env-built provider chain (tests). */
  chain?: (env: Env) => ChainLike;
  log?: (message: string) => void;
}

export type Handler = (request: Request, env: Env) => Promise<Response>;

const BASE_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

/** The request body, or `null` when it is larger than `max` bytes (stops reading there). */
async function readCapped(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** Constant-time string comparison (for the dev token). */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/**
 * The gateway: `POST /v1/complete` (an `AiRequest` in, the `AiResponse` plus `provider` out)
 * and `GET /v1/health` (`{ ok, mode, ready }`: whether this caller may use AI, so the browser
 * never sends deck text to a gateway that would refuse it; with the right dev token also the
 * providers and origins). Checks on a completion, in order: route, origin, mode (closed → 402),
 * per-IP rate limit, dev token, body size, request shape, entitlement (pass mode), then the
 * provider chain. Never logs or stores request content.
 */
export function createHandler(deps: HandlerDeps = {}): Handler {
  const now = deps.now ?? (() => Date.now());
  const log = deps.log ?? ((m: string) => console.warn(m));
  const entitlements = deps.entitlements ?? denyAll;
  let cached: { key: string; chain: ChainLike } | undefined;
  let limiter: { perMinute: number; bucket: TokenBucketLimiter } | undefined;

  const chainFor = (env: Env): ChainLike => {
    if (deps.chain) return deps.chain(env);
    const key = chainSignature(env);
    if (cached?.key !== key)
      cached = {
        key,
        chain: buildChain(env, {
          fetch: deps.fetch,
          now,
          onFailure: (name, e) =>
            log(`ai-gateway: ${name} failed (${e instanceof ProviderError ? e.kind : 'error'})`),
        }),
      };
    return cached.chain;
  };

  const limiterFor = (env: Env): TokenBucketLimiter => {
    const perMinute = intVar(env.RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMIT_PER_MINUTE);
    if (limiter?.perMinute !== perMinute)
      limiter = { perMinute, bucket: new TokenBucketLimiter(perMinute, now) };
    return limiter.bucket;
  };

  return async (request, env) => {
    const origin = request.headers.get('origin');
    const allowed = originMatcher(env.ALLOWED_ORIGINS);
    const originOk = origin !== null && allowed(origin);
    const cors: Record<string, string> = originOk
      ? {
          'access-control-allow-origin': origin,
          // the browser waits as asked on 429 / 503
          'access-control-expose-headers': 'retry-after',
          vary: 'Origin',
        }
      : { vary: 'Origin' };
    const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...BASE_HEADERS, ...cors, ...extra },
      });

    const path = new URL(request.url).pathname;
    const route = path === '/v1/complete' || path === '/v1/health' ? path : null;
    if (!route) return json(404, { error: 'NOT_FOUND' });
    if (origin !== null && !originOk) return json(403, { error: 'ORIGIN_NOT_ALLOWED' });

    if (request.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'cache-control': 'no-store',
          'access-control-allow-methods':
            route === '/v1/complete' ? 'POST, OPTIONS' : 'GET, OPTIONS',
          'access-control-allow-headers': 'content-type, x-dev-token',
          'access-control-max-age': '600',
        },
      });

    const mode = modeOf(env);
    // on Cloudflare every request has it; local `wrangler dev` callers share one bucket
    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
    const limited = (): Response | null => {
      const take = limiterFor(env).take(ip);
      return take.ok
        ? null
        : json(
            429,
            { error: 'RATE_LIMITED' },
            { 'retry-after': String(Math.ceil(take.retryAfterMs / 1000)) },
          );
    };
    const token = env.DEV_TOKEN?.trim();
    const given = request.headers.get('x-dev-token');
    const tokenOk = !!token && given !== null && sameSecret(given, token);

    if (route === '/v1/health') {
      if (request.method !== 'GET')
        return json(405, { error: 'METHOD_NOT_ALLOWED' }, { allow: 'GET, OPTIONS' });
      // a dev token guess counts against the rate limit, like a completion
      if (given !== null) {
        const busy = limited();
        if (busy) return busy;
      }
      const ready =
        mode === 'dev'
          ? tokenOk
          : mode === 'pass'
            ? originOk && ((await entitlements.ready?.(request)) ?? false)
            : false;
      if (!tokenOk) return json(200, { ok: true, mode, ready });
      const states = new Map(
        (mode === 'closed' ? [] : (chainFor(env).status?.() ?? [])).map((s) => [s.name, s.state]),
      );
      return json(200, {
        ok: true,
        mode,
        ready,
        allowMayLog: allowMayLog(env),
        origins: allowedOrigins(env.ALLOWED_ORIGINS),
        providers: configured(env).map((p) => ({
          ...p,
          ...(states.has(p.name) ? { state: states.get(p.name) } : {}),
        })),
      });
    }

    if (request.method !== 'POST')
      return json(405, { error: 'METHOD_NOT_ALLOWED' }, { allow: 'POST, OPTIONS' });
    if (mode === 'closed') return json(402, { error: 'AI_NOT_SWITCHED_ON' });
    if (mode === 'pass' && !originOk) return json(403, { error: 'ORIGIN_NOT_ALLOWED' });
    // before the dev token check, so token guesses are rate limited too
    const busy = limited();
    if (busy) return busy;
    if (mode === 'dev' && !tokenOk) return json(401, { error: 'DEV_TOKEN_REQUIRED' });

    const max = intVar(env.MAX_BODY_BYTES, DEFAULT_MAX_BODY_BYTES);
    const text = await readCapped(request, max);
    if (text === null) return json(413, { error: 'TOO_LARGE', maxBytes: max });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json(400, { error: 'BAD_JSON' });
    }
    const parsed = parseAiRequest(body);
    if ('errors' in parsed) return json(400, { error: 'BAD_REQUEST', details: parsed.errors });

    if (mode === 'pass') {
      const decision = await entitlements.check({ request, aiRequest: parsed.request });
      if (!decision.allowed) return json(402, { error: 'PASS_REQUIRED', reason: decision.reason });
    }

    try {
      // beta: free models answer everything (they may log prompts), so nothing is "sensitive"
      const aiRequest = betaFreeOnly(env)
        ? { ...parsed.request, sensitive: false }
        : parsed.request;
      const res = await chainFor(env).complete(aiRequest);
      return json(200, {
        output: res.output,
        usage: res.usage,
        model: res.model,
        provider: res.provider ?? null,
      });
    } catch (e) {
      if (e instanceof AllProvidersFailed)
        return json(503, {
          error: 'AI_UNAVAILABLE',
          providers: e.failures.map((f) => ({ provider: f.provider, reason: f.reason })),
        });
      if (e instanceof ProviderError && e.kind === 'bad_request')
        return json(502, { error: 'AI_REQUEST_REFUSED' });
      log(`ai-gateway: unexpected error (${e instanceof Error ? e.name : typeof e})`);
      return json(500, { error: 'INTERNAL' });
    }
  };
}
