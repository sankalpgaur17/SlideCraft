import type { FetchLike } from '@slidecraft/ai-providers';
import { AI_CALL_TIMEOUT_MS, GATEWAY_DEADLINE_MS } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODELS,
  type Env,
  intVar,
  modeOf,
  OPENROUTER_FREE_MODELS,
  OPENROUTER_GEMINI_FLASH,
} from '../src/config.js';
import { createHandler } from '../src/handler.js';
import { buildChain, chainOrder, configured, FREE_REASONING_TOKENS } from '../src/providers.js';

interface Call {
  url: string;
  body: Record<string, unknown>;
}

/** Fake vendor network: answers by host. */
function vendors(answer: (url: string, body: Record<string, unknown>) => Response) {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    calls.push({ url, body });
    return Promise.resolve(answer(url, body));
  };
  return { fetch, calls };
}

const chatOk = (model: string) =>
  new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: '{"items":[]}' } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    }),
  );

const SCHEMA = {
  type: 'object',
  properties: { items: { type: 'array' } },
  required: ['items'],
  additionalProperties: false,
};
const request = (task: string, extra: Record<string, unknown> = {}) =>
  new Request('https://ai.test/v1/complete', {
    method: 'POST',
    headers: { origin: 'https://slidedeck.in', 'x-dev-token': 't' },
    body: JSON.stringify({
      task,
      system: 'Do it.',
      input: { a: 1 },
      outputSchema: SCHEMA,
      maxOutputTokens: 100,
      ...extra,
    }),
  });

const ENV: Env = {
  AI_MODE: 'dev',
  DEV_TOKEN: 't',
  GROQ_API_KEY: 'gsk-secret',
  GROQ_NO_RETENTION: 'true',
  OPENROUTER_API_KEY: 'sk-or-secret',
};

describe('chain built from the environment', () => {
  it('default chain openrouter-free,openrouter (no Groq); only providers with keys are configured', () => {
    expect(chainOrder({})).toEqual(['openrouter-free', 'openrouter']);
    expect(chainOrder({ AI_CHAIN: ' Anthropic, groq ,nope,groq, gemini,openrouter' })).toEqual([
      'anthropic',
      'groq',
      'gemini',
      'openrouter',
    ]);
    expect(configured({ OPENROUTER_API_KEY: 'k' })).toEqual([
      { name: 'openrouter-free', configured: true, privacy: 'may_log' },
      { name: 'openrouter', configured: true, privacy: 'no_retention' },
    ]);
    expect(configured({ AI_CHAIN: 'groq,openrouter', GROQ_API_KEY: ' ' })).toEqual([
      { name: 'groq', configured: false, privacy: 'may_log' },
      { name: 'openrouter', configured: false, privacy: 'no_retention' },
    ]);
    expect(buildChain({}).status()).toEqual([]);
    expect(
      buildChain({
        AI_CHAIN: 'groq,openrouter,gemini,anthropic',
        GROQ_API_KEY: 'a',
        OPENROUTER_API_KEY: 'b',
        GEMINI_API_KEY: 'c',
        ANTHROPIC_API_KEY: 'd',
      })
        .status()
        .map((s) => s.name),
    ).toEqual(['groq', 'openrouter', 'gemini', 'anthropic']);
  });

  it('optional Groq first: Groq quota → OpenRouter (Haiku), cooldown remembered across requests', async () => {
    const v = vendors((url, body) => {
      if (new URL(url).hostname === 'api.groq.com')
        return new Response(
          JSON.stringify({ error: { message: 'Limit reached: tokens per day (TPD)' } }),
          { status: 429 },
        );
      return chatOk(body.model as string);
    });
    const logs: string[] = [];
    const handle = createHandler({ fetch: v.fetch, log: (m) => logs.push(m), now: () => 0 });
    const env: Env = { ...ENV, AI_CHAIN: 'groq,openrouter' };
    const first = await handle(request('tightenText'), env);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({
      provider: 'openrouter',
      model: DEFAULT_MODELS.openrouter.fast,
    });
    expect(v.calls.map((c) => new URL(c.url).host)).toEqual(['api.groq.com', 'openrouter.ai']);
    expect(logs).toEqual(['ai-gateway: groq failed (quota)']);
    // second request: Groq is cooling down until UTC midnight, not called again
    await handle(request('judgeItems'), env);
    expect(v.calls).toHaveLength(3);
    expect(v.calls[2]!.body.model).toBe(DEFAULT_MODELS.openrouter.strong);
    const health = (await (
      await handle(
        new Request('https://ai.test/v1/health', { headers: { 'x-dev-token': 't' } }),
        env,
      )
    ).json()) as Record<string, unknown>;
    expect(health).toEqual({
      ok: true,
      mode: 'dev',
      ready: true,
      images: false,
      allowMayLog: false,
      origins: ['https://slidedeck.in', 'https://www.slidedeck.in'],
      providers: [
        { name: 'groq', configured: true, privacy: 'no_retention', state: 'cooldown' },
        { name: 'openrouter', configured: true, privacy: 'no_retention', state: 'ready' },
      ],
    });
    expect(JSON.stringify(health)).not.toContain('secret');
  });

  it('Alt text and Translate use the Gemini Flash slug; Groq (optional) never sees pictures', async () => {
    const v = vendors((_url, body) => chatOk(body.model as string));
    const handle = createHandler({ fetch: v.fetch });
    const withGroq: Env = { ...ENV, AI_CHAIN: 'groq,openrouter' };
    const alt = await handle(
      request('altText', { images: [{ mediaType: 'image/png', dataBase64: 'iVBO' }] }),
      withGroq,
    );
    expect(alt.status).toBe(200);
    expect(v.calls).toHaveLength(1);
    expect(v.calls[0]!.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(v.calls[0]!.body.model).toBe(OPENROUTER_GEMINI_FLASH);
    await handle(request('translate'), withGroq);
    // Translate is text, so an optional Groq first in the chain answers it when it has room
    expect(new URL(v.calls[1]!.url).host).toBe('api.groq.com');
    // the default chain (free step closed): paid OpenRouter on Gemini Flash
    await handle(request('translate'), ENV);
    expect(v.calls[2]!.body.model).toBe(OPENROUTER_GEMINI_FLASH);
    await handle(request('judgeItems'), ENV);
    expect(v.calls[3]!.body.model).toBe('anthropic/claude-haiku-5.5');
  });

  it('model env vars override the defaults; a changed config builds a new chain', async () => {
    const v = vendors((_url, body) => chatOk(body.model as string));
    const handle = createHandler({ fetch: v.fetch });
    const env: Env = {
      ...ENV,
      AI_CHAIN: 'openrouter',
      OPENROUTER_MODEL_FAST: 'x/fast',
      OPENROUTER_MODEL_STRONG: 'x/strong',
      OPENROUTER_MODEL_VISION: 'x/vision',
      OPENROUTER_MODEL_TRANSLATE: 'x/translate',
    };
    for (const task of ['tightenText', 'dataToChart', 'altText', 'translate'])
      await handle(request(task), env);
    expect(v.calls.map((c) => c.body.model)).toEqual([
      'x/fast',
      'x/strong',
      'x/vision',
      'x/translate',
    ]);
    await handle(request('tightenText'), {
      ...ENV,
      AI_CHAIN: 'groq',
      GROQ_MODEL_FAST: 'g/fast',
      GROQ_MODEL_STRONG: 'g/strong',
    });
    await handle(request('translate'), { ...ENV, AI_CHAIN: 'groq', GROQ_MODEL_STRONG: 'g/strong' });
    expect(v.calls.slice(4).map((c) => c.body.model)).toEqual(['g/fast', 'g/strong']);
  });

  it('optional direct Gemini and Anthropic adapters, with model overrides', async () => {
    const v = vendors((url) =>
      url.includes('googleapis')
        ? new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"items":[]}' }] } }] }),
          )
        : new Response(
            JSON.stringify({ model: 'claude', content: [{ type: 'text', text: '{"items":[]}' }] }),
          ),
    );
    const handle = createHandler({ fetch: v.fetch });
    const env: Env = {
      AI_MODE: 'dev',
      DEV_TOKEN: 't',
      AI_CHAIN: 'gemini,anthropic',
      GEMINI_API_KEY: 'g',
      GEMINI_NO_RETENTION: 'true',
      ANTHROPIC_API_KEY: 'a',
      GEMINI_MODEL_FAST: 'gem-fast',
      ANTHROPIC_MODEL_STRONG: 'claude-strong',
      QUOTA_RESET_UTC_HOUR: '7',
    };
    const res = await handle(request('tightenText'), env);
    expect(await res.json()).toMatchObject({ provider: 'gemini' });
    expect(v.calls[0]!.url).toContain('/models/gem-fast:generateContent');
    const res2 = await handle(request('judgeItems'), { ...env, AI_CHAIN: 'anthropic' });
    expect(await res2.json()).toMatchObject({ provider: 'anthropic' });
    expect(v.calls[1]!.body.model).toBe('claude-strong');
  });

  it('the chain has an overall deadline below the browser wait', () => {
    const chain = buildChain(ENV);
    expect(chain.deadlineMs).toBe(GATEWAY_DEADLINE_MS);
    expect(AI_CALL_TIMEOUT_MS).toBeGreaterThanOrEqual(GATEWAY_DEADLINE_MS + 10_000);
  });

  it('direct Gemini and Groq count as may_log unless the account is confirmed paid', async () => {
    const env: Env = { AI_CHAIN: 'gemini,groq,anthropic', GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' };
    expect(configured(env).map((p) => p.privacy)).toEqual(['may_log', 'may_log', 'no_retention']);
    expect(
      configured({ ...env, GEMINI_NO_RETENTION: 'TRUE', GROQ_NO_RETENTION: 'true' }).map(
        (p) => p.privacy,
      ),
    ).toEqual(['no_retention', 'no_retention', 'no_retention']);
    const v = vendors(
      () =>
        new Response(
          JSON.stringify({ model: 'claude', content: [{ type: 'text', text: '{"items":[]}' }] }),
        ),
    );
    const handle = createHandler({ fetch: v.fetch });
    const res = await handle(request('tightenText'), {
      ...env,
      AI_MODE: 'dev',
      DEV_TOKEN: 't',
      ANTHROPIC_API_KEY: 'a',
    });
    // a sensitive request skips both free-tier adapters
    expect(await res.json()).toMatchObject({ provider: 'anthropic' });
    expect(v.calls.map((c) => new URL(c.url).host)).toEqual(['api.anthropic.com']);
  });

  it('free models: only for sensitive:false requests and only with ALLOW_MAY_LOG=true', async () => {
    const v = vendors((url, body) => {
      if (new URL(url).hostname === 'api.groq.com') return new Response('{}', { status: 503 });
      return chatOk(body.model as string);
    });
    const handle = createHandler({ fetch: v.fetch });
    const models = () =>
      v.calls.filter((c) => c.url.includes('openrouter')).map((c) => c.body.model);
    // default: never, even for non-sensitive requests
    await handle(request('tightenText', { sensitive: false }), ENV);
    const allowed = { ...ENV, ALLOW_MAY_LOG: 'TRUE ' };
    // allowed, but the request is sensitive (absent → sensitive)
    await handle(request('tightenText'), allowed);
    await handle(request('tightenText', { sensitive: true }), allowed);
    // allowed and not sensitive: the free model answers before paid OpenRouter
    const free = await handle(request('tightenText', { sensitive: false }), allowed);
    expect(await free.json()).toMatchObject({ provider: 'openrouter-free' });
    await handle(request('altText', { sensitive: false }), allowed);
    await handle(request('judgeItems', { sensitive: false }), allowed);
    expect(models()).toEqual([
      DEFAULT_MODELS.openrouter.fast,
      DEFAULT_MODELS.openrouter.fast,
      DEFAULT_MODELS.openrouter.fast,
      OPENROUTER_FREE_MODELS.general,
      OPENROUTER_FREE_MODELS.vision,
      OPENROUTER_FREE_MODELS.strong,
    ]);
  });

  it('free models (reasoning models) get extra output tokens to think in', async () => {
    // live run 2026-12-13: Nemotron 3 Ultra spent the whole small budget of Better titles and
    // Alt text on reasoning and answered with empty content ("invalid answer twice (empty answer)")
    const v = vendors((_url, body) => chatOk(body.model as string));
    const req = {
      task: 'betterTitles' as const,
      system: 's',
      input: {},
      outputSchema: SCHEMA,
      maxOutputTokens: 100,
      sensitive: false,
    };
    await buildChain(
      { BETA_FREE_ONLY: 'true', OPENROUTER_API_KEY: 'k' },
      { fetch: v.fetch },
    ).complete(req);
    await buildChain(
      { AI_CHAIN: 'openrouter', OPENROUTER_API_KEY: 'k' },
      { fetch: v.fetch },
    ).complete(req);
    expect(v.calls.map((c) => c.body.max_tokens)).toEqual([100 + FREE_REASONING_TOKENS, 100]);
  });

  it('a removed or exhausted free model (404/429) falls through to paid OpenRouter', async () => {
    let n = 0;
    const v = vendors((_url, body) => {
      if (String(body.model).endsWith(':free'))
        return new Response(JSON.stringify({ error: { code: 404, message: 'No endpoints' } }), {
          status: n++ === 0 ? 404 : 429,
        });
      return chatOk(body.model as string);
    });
    const handle = createHandler({ fetch: v.fetch, now: () => 0 });
    const env: Env = {
      ...ENV,
      AI_CHAIN: 'openrouter-free,openrouter',
      ALLOW_MAY_LOG: 'true',
      OPENROUTER_FREE_MODEL_FAST: 'a/fast:free',
      OPENROUTER_FREE_MODEL_STRONG: 'a/strong:free',
      OPENROUTER_FREE_MODEL_VISION: 'a/vision:free',
      OPENROUTER_FREE_MODEL_TRANSLATE: 'a/translate:free',
    };
    const res = await handle(request('translate', { sensitive: false }), env);
    expect(await res.json()).toMatchObject({ provider: 'openrouter' });
    expect(v.calls.map((c) => c.body.model)).toEqual(['a/translate:free', OPENROUTER_GEMINI_FLASH]);
    // quota cooldown: the free step is not tried again today
    await handle(request('translate', { sensitive: false }), env);
    expect(v.calls).toHaveLength(3);
  });

  it('reads mode and numeric vars defensively', () => {
    expect(modeOf({})).toBe('closed');
    expect(modeOf({ AI_MODE: 'PASS' })).toBe('pass');
    expect(intVar(undefined, 5)).toBe(5);
    expect(intVar(' ', 5)).toBe(5);
    expect(intVar('0', 5)).toBe(5);
    expect(intVar('0', 5, 0)).toBe(0);
    expect(intVar('2.5', 5)).toBe(5);
    expect(intVar('12', 5)).toBe(12);
  });
});
