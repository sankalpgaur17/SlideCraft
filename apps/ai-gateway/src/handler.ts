import {
  addUsage,
  AllProvidersFailed,
  type ChainCallOptions,
  type FetchLike,
  ProviderError,
} from '@slidecraft/ai-providers';
import type { AiRequest, AiResponse, AiSpend, Usage } from '@slidecraft/tools/ai';
import { answerProblems } from './answer-check.js';
import { allowedPrompt, promptHash } from './allowlist.js';
import {
  DEFAULT_MAX_BODY_BYTES,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  type Env,
  intVar,
  MAX_PASS_BODY_BYTES,
  MAX_WEBHOOK_BYTES,
  modeOf,
  passNeedsDevToken,
} from './config.js';
import { denyAll, type Entitlements } from './entitlements.js';
import { passesFromEnv } from './pass/from-env.js';
import { PASS_ROUTES, passRoute, WEBHOOK_ROUTE, webhookRoute } from './pass/routes.js';
import { RATE } from './pass/plans.js';
import type { CallOutcome, PassService } from './pass/service.js';
import { allowedOrigins, originMatcher } from './origins.js';
import {
  allowMayLog,
  betaFreeOnly,
  buildChain,
  chainOrder,
  chainSignature,
  configured,
  isPaidProvider,
} from './providers.js';
import { D1SpendStore, MemorySpendStore, SpendFuse } from './spend.js';
import { MemoryWindowLimiter, TokenBucketLimiter } from './rate-limit.js';
import {
  buildSlideyInput,
  confidentAnswer,
  firstQuestion,
  normaliseQuestion,
  parseSlideyReply,
  type SlideyAnswer,
  type SlideyTurn,
} from '@slidecraft/tools/slidey';
import {
  isSlidey,
  MemorySlideyCache,
  SLIDEY,
  type SlideyCache,
  slideyChainEnv,
  slideyLimits,
  slideyShape,
} from './slidey.js';
import { isScanJudge, SCAN_JUDGE, scanJudgeLimits, scanJudgeShape } from './scan-judge.js';
import { sha256Hex } from './pass/crypto.js';
import { parseAiRequest } from './validate-request.js';

type ChainLike = {
  complete(req: AiRequest, opts?: ChainCallOptions): Promise<AiResponse>;
  status?(): { name: string; state: string }[];
};

/** Every billed call of a failed chain request (the failures that carry usage). */
const spendOfError = (e: unknown): AiSpend[] =>
  e instanceof AllProvidersFailed
    ? e.failures.flatMap((f) => (f.usage ? [{ provider: f.provider, usage: f.usage }] : []))
    : [];

/** The usage the browser sees: tokens only (never what a call cost us). */
const tokensOnly = (u: Usage): Usage => ({
  inputTokens: u.inputTokens,
  outputTokens: u.outputTokens,
});

/** Tokens of all billed calls (free and paid: both count against a pass's usage window). */
const totalUsage = (spend: readonly AiSpend[]): Usage =>
  spend.reduce<Usage>((sum, s) => addUsage(sum, s.usage), { inputTokens: 0, outputTokens: 0 });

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
  // Slidey's limits without the durable store (no D1 configured, tests)
  const slideyMemory = new MemoryWindowLimiter(now);
  const slideyMemoryCache = new MemorySlideyCache(now);
  // the scan AI check's limits without the durable store
  const scanMemory = new MemoryWindowLimiter(now);
  // the paid spend fuse without D1 (per isolate)
  const spendMemory = new MemorySpendStore();
  const fuseFor = (env: Env): SpendFuse =>
    new SpendFuse(env.DB ? new D1SpendStore(env.DB) : spendMemory, env, now);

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
          // the same in every mode: a browser that holds a pass sends its token everywhere
          'access-control-allow-headers': 'content-type, x-dev-token, x-pass-token',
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
    /** Pass mode: whether this browser's pass may use AI, and why not (none, expired). */
    const passState = async (
      req: Request,
      e: Env,
    ): Promise<{ ready: boolean; pass?: 'active' | 'expired' | 'none' }> => {
      if (deps.entitlements) return { ready: (await deps.entitlements.ready?.(req)) ?? false };
      const service = passesFor(e);
      if (!service) return { ready: false };
      const passToken = req.headers.get('x-pass-token');
      const s = await service.session(passToken);
      // a wrong token counts as a guess, like on the other endpoints (only ready: false shows)
      if (!s && passToken !== null) await service.allow(`badtoken:${ip}`, RATE.badTokenPerMinute);
      if (!s) return { ready: false, pass: 'none' };
      const active = s.pass.status === 'active' && s.pass.expiresAt > now();
      return { ready: active, pass: active ? 'active' : 'expired' };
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
      const state =
        mode === 'dev'
          ? { ready: tokenOk }
          : mode === 'pass'
            ? originOk
              ? await passState(request, env)
              : { ready: false }
            : { ready: false };
      if (mode === 'pass' && passNeedsDevToken(env) && !tokenOk) state.ready = false;
      const ready = state.ready;
      // the free Quality scan's AI check (task scanJudge) needs no pass and no dev token
      const open = mode === 'closed' ? {} : { scan: true };
      if (!tokenOk) return json(200, { ok: true, mode, ...state, ...open });
      const states = new Map(
        (mode === 'closed' ? [] : (chainFor(env).status?.() ?? [])).map((s) => [s.name, s.state]),
      );
      return json(200, {
        ok: true,
        mode,
        ready,
        ...open,
        allowMayLog: allowMayLog(env),
        // the paid spend fuse (no amounts): true while paid escalation is off
        paidCapReached:
          mode !== 'closed' && chainOrder(env).some(isPaidProvider)
            ? await fuseFor(env).reached()
            : false,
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
    // dev mode without the token: only the public scan task may go on (read the body to see)
    const devLocked = mode === 'dev' && !tokenOk;
    const locked = () => json(401, { error: 'DEV_TOKEN_REQUIRED' });

    const max = intVar(env.MAX_BODY_BYTES, DEFAULT_MAX_BODY_BYTES);
    const text = await readCapped(request, max);
    if (text === null)
      return devLocked ? locked() : json(413, { error: 'TOO_LARGE', maxBytes: max });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return devLocked ? locked() : json(400, { error: 'BAD_JSON' });
    }
    const parsed = parseAiRequest(body);
    if ('errors' in parsed)
      return devLocked ? locked() : json(400, { error: 'BAD_REQUEST', details: parsed.errors });

    // the free Quality scan's AI check: public in every open mode (no pass, no dev token), its
    // own prompt only (checked in every mode, as anyone may call it), small budgets, an
    // allowed origin, per-IP limits and a global daily fuse, the free models only and never
    // a pass budget. Free models may log prompts, so the request is never sent as sensitive;
    // the browser sends only short snippets of slide text. Any failure is 429 AI_BUSY and
    // the page shows the rules' report.
    if (isScanJudge(parsed.request)) {
      if (!originOk) return json(403, { error: 'ORIGIN_NOT_ALLOWED' });
      const shape = scanJudgeShape(parsed.request);
      if (shape) return json(shape.status, shape.body);
      if (!(await allowedPrompt(parsed.request))) return json(400, { error: 'PROMPT_NOT_ALLOWED' });
      const service = passesFor(env);
      const refused = await scanJudgeLimits(service ?? scanMemory, ip, env);
      if (refused) return json(refused.status, refused.body, refused.headers);
      // free models only: nothing to escalate to
      const { images: _images, escalate: _escalate, ...rest } = parsed.request;
      void _images;
      void _escalate;
      try {
        const res = await chainFor(slideyChainEnv(env)).complete({
          ...rest,
          tier: 'fast',
          sensitive: false,
        });
        return json(200, {
          output: res.output,
          usage: tokensOnly(res.usage),
          model: res.model,
          provider: res.provider ?? null,
        });
      } catch (e) {
        log(
          `ai-gateway: scan check failed (${e instanceof ProviderError ? e.kind : e instanceof AllProvidersFailed ? 'all_failed' : 'error'})`,
        );
        return json(
          429,
          { error: 'AI_BUSY' },
          { 'retry-after': String(SCAN_JUDGE.busyRetryAfterS) },
        );
      }
    }
    if (devLocked) return locked();

    /**
     * Calls the chain (free step first, the paid step only when needed and under the spend caps)
     * and turns its failures into answers; `record` settles pass usage with the tokens of every
     * billed call, and the paid calls' cost goes to the spend fuse.
     */
    const complete = async (
      aiRequest: typeof parsed.request,
      chainEnv: Env,
      record: (outcome: CallOutcome) => Promise<void> = async () => {},
    ): Promise<Response> => {
      const fuse = fuseFor(chainEnv);
      const paidPossible = chainOrder(chainEnv).some(isPaidProvider);
      const capReached = paidPossible && (await fuse.reached());
      const opts: ChainCallOptions = {
        check: answerProblems,
        ...(capReached ? { skip: isPaidProvider } : {}),
      };
      const charge = async (spend: readonly AiSpend[]) => {
        if (!paidPossible) return;
        try {
          await fuse.record(spend);
        } catch {
          log('ai-gateway: paid spend not recorded');
        }
      };
      try {
        let res: AiResponse;
        try {
          res = await chainFor(chainEnv).complete(aiRequest, opts);
        } catch (e) {
          await charge(spendOfError(e));
          await record({ error: e });
          throw e;
        }
        const spend = res.spend ?? [{ provider: res.provider ?? 'unknown', usage: res.usage }];
        await charge(spend);
        await record({ usage: totalUsage(spend) });
        return json(200, {
          output: res.output,
          usage: tokensOnly(res.usage),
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

    // Slidey, the website's assistant: public (no pass, never a pass budget), its own prompt
    // only, small budgets; canned rules answers and cached first questions call no model and use
    // no limit; then per-IP limits and a global daily fuse, and the free models only
    if (isSlidey(parsed.request)) {
      const shape = slideyShape(parsed.request);
      if (shape) return json(shape.status, shape.body);
      if (mode === 'pass' && !(await allowedPrompt(parsed.request)))
        return json(400, { error: 'PROMPT_NOT_ALLOWED' });
      const turns = (parsed.request.input as { conversation?: unknown } | null)?.conversation;
      const input = buildSlideyInput(turns as SlideyTurn[]);
      if (!input.conversation.some((t) => t.role === 'user'))
        return json(400, { error: 'BAD_REQUEST', details: ['input: no question'] });
      const noModel = (output: unknown, source: 'rules' | 'cache') =>
        json(200, {
          output,
          usage: { inputTokens: 0, outputTokens: 0 },
          model: source,
          provider: source,
        });
      const asOutput = (a: SlideyAnswer) => ({ reply: a.reply, tools: a.tools.map((t) => t.slug) });
      const service = passesFor(env);
      const cache: SlideyCache = service
        ? { get: (k) => service.cachedAnswer(k), put: (k, v, t) => service.cacheAnswer(k, v, t) }
        : slideyMemoryCache;
      const question = firstQuestion(input.conversation);
      const normal = question === null ? '' : normaliseQuestion(question);
      let cacheKey: string | null = null;
      if (question !== null) {
        const canned = confidentAnswer(question);
        if (canned) return noModel(asOutput(canned), 'rules');
        if (normal) {
          cacheKey = await sha256Hex(`slidey\n${await promptHash(parsed.request)}\n${normal}`);
          const hit = await cache.get(cacheKey).catch(() => null);
          if (hit !== null) {
            try {
              return noModel(JSON.parse(hit), 'cache');
            } catch {
              // a broken row is answered afresh (and replaced)
            }
          }
        }
      }
      const refused = await slideyLimits(service ?? slideyMemory, ip, env);
      if (refused) return json(refused.status, refused.body, refused.headers);
      // free models only: nothing to escalate to
      const { images: _images, escalate: _escalate, ...rest } = parsed.request;
      void _images;
      void _escalate;
      let res: AiResponse;
      try {
        res = await chainFor(slideyChainEnv(env)).complete({
          ...rest,
          input,
          tier: 'fast',
          sensitive: false,
        });
      } catch (e) {
        log(
          `ai-gateway: slidey failed (${e instanceof ProviderError ? e.kind : e instanceof AllProvidersFailed ? 'all_failed' : 'error'})`,
        );
        return json(
          429,
          { error: 'SLIDEY_BUSY' },
          { 'retry-after': String(SLIDEY.busyRetryAfterS) },
        );
      }
      const answer = parseSlideyReply(res.output, input.conversation);
      let output = res.output;
      if (answer.source === 'ai') {
        output = asOutput(answer);
        if (cacheKey)
          await cache.put(cacheKey, JSON.stringify(output), SLIDEY.cacheTtlMs).catch(() => {
            log('ai-gateway: slidey answer not cached');
          });
      }
      return json(200, {
        output,
        usage: tokensOnly(res.usage),
        model: res.model,
        provider: res.provider ?? null,
      });
    }

    // the payments-test gateway: a test-card pass alone never reaches the paid models
    if (mode === 'pass' && passNeedsDevToken(env) && !tokenOk)
      return json(401, { error: 'DEV_TOKEN_REQUIRED' });

    let settle: ((outcome: CallOutcome) => Promise<void>) | undefined;
    let request1 = parsed.request;
    const service = mode === 'pass' && !deps.entitlements ? passesFor(env) : null;
    if (mode === 'pass' && service) {
      // only the tools' own prompts, so the gateway is no general model proxy; pictures only
      // with the prompts that send them, and the model tier the tool uses (never the caller's)
      const entry = await allowedPrompt(parsed.request);
      if (!entry || (parsed.request.images?.length && !entry.images))
        return json(400, { error: 'PROMPT_NOT_ALLOWED' });
      const { tier: _asked, ...rest } = parsed.request;
      void _asked;
      request1 = entry.tier ? { ...rest, tier: entry.tier } : rest;
      const auth = await service.authorize(
        request.headers.get('x-pass-token'),
        ip,
        request1,
        intVar(env.RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMIT_PER_MINUTE),
      );
      if (!auth.ok) return json(auth.reply.status, auth.reply.body, auth.reply.headers);
      settle = auth.settle;
    } else if (mode === 'pass') {
      const decision = await entitlements.check({ request, aiRequest: parsed.request });
      if (!decision.allowed) return json(402, { error: 'PASS_REQUIRED', reason: decision.reason });
    }

    // Free models first, then Haiku only when needed (user decision 2026-12-17). Requests are
    // sensitive unless they say `sensitive: false`: sensitive ones skip the free models (they may
    // keep prompts) and go to Haiku with no retention. In pass mode BETA_FREE_ONLY is ignored, so
    // paying users' sensitive decks are never answered by a free model. Elsewhere BETA_FREE_ONLY
    // (staging) answers everything with the free models.
    const freeOnly = mode !== 'pass' && betaFreeOnly(env);
    const { escalate: _escalate, ...noEscalate } = request1;
    void _escalate;
    // free only: nothing to escalate to, so `escalate` is dropped
    const aiRequest = freeOnly ? { ...noEscalate, sensitive: false } : request1;
    const chainEnv = mode === 'pass' ? { ...env, BETA_FREE_ONLY: 'false' } : env;
    // recording usage must never cost the caller the answer (or hide the real error)
    return complete(aiRequest, chainEnv, async (outcome) => {
      try {
        await settle?.(outcome);
      } catch (e) {
        log(`pass: usage not recorded (${e instanceof Error ? e.name : 'error'})`);
      }
    });
  };
}
