import { AllProvidersFailed, type FetchLike, ProviderError } from '@slidecraft/ai-providers';
import type { AiProvider, AiResponse } from '@slidecraft/tools/ai';
import { isAllowedPrompt } from './allowlist.js';
import {
  DEFAULT_MAX_BODY_BYTES,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  type Env,
  intVar,
  MAX_PASS_BODY_BYTES,
  MAX_WEBHOOK_BYTES,
  modeOf,
} from './config.js';
import { denyAll, type Entitlements } from './entitlements.js';
import { passesFromEnv } from './pass/from-env.js';
import { PASS_ROUTES, passRoute, WEBHOOK_ROUTE, webhookRoute } from './pass/routes.js';
import { RATE } from './pass/plans.js';
import type { PassService } from './pass/service.js';
import { allowedOrigins, originMatcher } from './origins.js';
import { allowMayLog, betaFreeOnly, buildChain, chainSignature, configured } from './providers.js';
import { TokenBucketLimiter } from './rate-limit.js';
import { parseAiRequest } from './validate-request.js';

type ChainLike = AiProvider & { status?(): { name: string; state: string }[] };

export interface HandlerDeps {
  now?: () => number;
  /** The fetch the vendor adapters use (tests pass a fake). */
  fetch?: FetchLike;
  /**
   * Replaces the pass entitlement check (tests of the stub). Production leaves it out: in pass
   * mode the pass service (with the prompt allow-list) decides, or nobody when passes are off.
   */
  entitlements?: Entitlements;
  /** Replaces the env-built pass service (tests); null: passes are off. */
  passes?: (env: Env) => PassService | null;
  /** Replaces the env-built provider chain (tests). */
  chain?: (env: Env) => ChainLike;
  log?: (message: string) => void;
}

/** The part of the Worker's execution context we use. */
export interface WaitUntil {
  waitUntil(promise: Promise<unknown>): void;
}

export type Handler = (request: Request, env: Env, ctx?: WaitUntil) => Promise<Response>;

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

  let passCache: { env: Env; service: PassService | null } | undefined;
  const passesFor = (env: Env): PassService | null => {
    if (deps.passes) return deps.passes(env);
    if (passCache?.env !== env)
      passCache = {
        env,
        service: passesFromEnv(env, { now, log, ...(deps.fetch ? { fetch: deps.fetch } : {}) }),
      };
    return passCache.service;
  };

  const limiterFor = (env: Env): TokenBucketLimiter => {
    const perMinute = intVar(env.RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMIT_PER_MINUTE);
    if (limiter?.perMinute !== perMinute)
      limiter = { perMinute, bucket: new TokenBucketLimiter(perMinute, now) };
    return limiter.bucket;
  };

  return async (request, env, ctx) => {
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
    // payment provider deliveries: no browser, no CORS, the signature decides
    if (path === WEBHOOK_ROUTE) {
      const plain = (status: number, b: unknown) =>
        new Response(JSON.stringify(b), { status, headers: BASE_HEADERS });
      if (request.method !== 'POST') return plain(405, { error: 'METHOD_NOT_ALLOWED' });
      const service = passesFor(env);
      if (!service) return plain(503, { error: 'PAYMENTS_UNAVAILABLE' });
      const raw = await readCapped(request, MAX_WEBHOOK_BYTES);
      if (raw === null) return plain(413, { error: 'TOO_LARGE' });
      const res = await webhookRoute(service, request.headers, raw, now(), log);
      return plain(res.status, res.body);
    }
    const passMethod = PASS_ROUTES[path];
    const route = path === '/v1/complete' || path === '/v1/health' ? path : null;
    if (!route && !passMethod) return json(404, { error: 'NOT_FOUND' });
    if (origin !== null && !originOk) return json(403, { error: 'ORIGIN_NOT_ALLOWED' });
    // on Cloudflare every request has it; local `wrangler dev` callers share one bucket
    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';

    if (passMethod) {
      if (request.method === 'OPTIONS')
        return new Response(null, {
          status: 204,
          headers: {
            ...cors,
            'cache-control': 'no-store',
            'access-control-allow-methods': `${passMethod}, OPTIONS`,
            'access-control-allow-headers': 'content-type, x-pass-token',
            'access-control-max-age': '600',
          },
        });
      // browser endpoints only: a page on an allowed origin
      if (!originOk) return json(403, { error: 'ORIGIN_NOT_ALLOWED' });
      if (request.method !== passMethod)
        return json(405, { error: 'METHOD_NOT_ALLOWED' }, { allow: `${passMethod}, OPTIONS` });
      const service = passesFor(env);
      if (!service)
        return json(503, {
          error: path === '/v1/checkout' ? 'PAYMENTS_UNAVAILABLE' : 'PASSES_UNAVAILABLE',
        });
      let parsedBody: unknown = undefined;
      if (passMethod === 'POST') {
        const raw = await readCapped(request, MAX_PASS_BODY_BYTES);
        if (raw === null) return json(413, { error: 'TOO_LARGE', maxBytes: MAX_PASS_BODY_BYTES });
        try {
          parsedBody = raw ? JSON.parse(raw) : {};
        } catch {
          return json(400, { error: 'BAD_JSON' });
        }
      }
      const res = await passRoute(service, {
        path,
        ip,
        token: request.headers.get('x-pass-token'),
        body: parsedBody,
        later: async (work) => {
          if (ctx) ctx.waitUntil(work);
          else await work;
        },
      });
      return json(res.status, res.body, res.headers);
    }

    const mode = modeOf(env);
    if (request.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'cache-control': 'no-store',
          'access-control-allow-methods':
            route === '/v1/complete' ? 'POST, OPTIONS' : 'GET, OPTIONS',
          'access-control-allow-headers':
            mode === 'pass'
              ? 'content-type, x-dev-token, x-pass-token'
              : 'content-type, x-dev-token',
          'access-control-max-age': '600',
        },
      });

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
    const passReady = async (req: Request, e: Env): Promise<boolean> => {
      if (deps.entitlements) return (await deps.entitlements.ready?.(req)) ?? false;
      const service = passesFor(e);
      if (!service) return false;
      const passToken = req.headers.get('x-pass-token');
      const s = await service.session(passToken);
      // a wrong token counts as a guess, like on the other endpoints (only ready: false shows)
      if (!s && passToken !== null) await service.allow(`badtoken:${ip}`, RATE.badTokenPerMinute);
      return !!s && s.pass.status === 'active' && s.pass.expiresAt > now();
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
            ? originOk && (await passReady(request, env))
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

    let settle: ((usage: AiResponse['usage'] | null) => Promise<void>) | undefined;
    const service = mode === 'pass' && !deps.entitlements ? passesFor(env) : null;
    if (mode === 'pass' && service) {
      // only the tools' own prompts, so the gateway is no general model proxy
      if (!(await isAllowedPrompt(parsed.request)))
        return json(400, { error: 'PROMPT_NOT_ALLOWED' });
      const auth = await service.authorize(
        request.headers.get('x-pass-token'),
        ip,
        parsed.request,
        intVar(env.RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMIT_PER_MINUTE),
      );
      if (!auth.ok) return json(auth.reply.status, auth.reply.body, auth.reply.headers);
      settle = auth.settle;
    } else if (mode === 'pass') {
      const decision = await entitlements.check({ request, aiRequest: parsed.request });
      if (!decision.allowed) return json(402, { error: 'PASS_REQUIRED', reason: decision.reason });
    }

    try {
      // beta: free models answer everything (they may log prompts), so nothing is "sensitive";
      // never in pass mode: paying users' decks always stay with no-retention providers
      const aiRequest =
        mode === 'pass'
          ? { ...parsed.request, sensitive: true }
          : betaFreeOnly(env)
            ? { ...parsed.request, sensitive: false }
            : parsed.request;
      const chainEnv = mode === 'pass' ? { ...env, BETA_FREE_ONLY: 'false' } : env;
      let res: AiResponse;
      try {
        res = await chainFor(chainEnv).complete(aiRequest);
      } catch (e) {
        await settle?.(null);
        throw e;
      }
      await settle?.(res.usage);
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
