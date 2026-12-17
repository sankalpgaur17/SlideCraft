import type { FetchLike } from '@slidecraft/ai-providers';
import { AI_CALL_TIMEOUT_MS, GATEWAY_DEADLINE_MS } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import {
  type Env,
  intVar,
  modeOf,
  OPENROUTER_FREE_FALLBACKS,
  OPENROUTER_FREE_MODELS,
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
  it('default chain is the free models only; AI_CHAIN can still name the optional adapters', () => {
    expect(chainOrder({})).toEqual(['openrouter-free']);
    expect(chainOrder({ AI_CHAIN: ' Anthropic, groq ,nope,groq, gemini,openrouter' })).toEqual([
      'anthropic',
      'groq',
      'gemini',
      'openrouter',
    ]);
    expect(configured({ OPENROUTER_API_KEY: 'k' })).toEqual([
      { name: 'openrouter-free', configured: true, privacy: 'may_log' },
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

  it('the chain has an overall deadline below the browser wait', () => {
    const chain = buildChain(ENV);
    expect(chain.deadlineMs).toBe(GATEWAY_DEADLINE_MS);
    expect(AI_CALL_TIMEOUT_MS).toBeGreaterThanOrEqual(GATEWAY_DEADLINE_MS + 10_000);
  });

  it('direct Gemini and Groq (optional adapters) count as may_log unless the account is confirmed paid', () => {
    const env: Env = { AI_CHAIN: 'gemini,groq,anthropic', GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' };
    expect(configured(env).map((p) => p.privacy)).toEqual(['may_log', 'may_log', 'no_retention']);
    expect(
      configured({ ...env, GEMINI_NO_RETENTION: 'TRUE', GROQ_NO_RETENTION: 'true' }).map(
        (p) => p.privacy,
      ),
    ).toEqual(['no_retention', 'no_retention', 'no_retention']);
  });

  it('the gateway always answers with the free models, whatever AI_CHAIN, sensitive or the mode say', async () => {
    const v = vendors((_url, body) => chatOk(body.model as string));
    const handle = createHandler({ fetch: v.fetch });
    const env: Env = { ...ENV, AI_CHAIN: 'groq,openrouter,anthropic', ANTHROPIC_API_KEY: 'a' };
    // absent and true sensitive flags too: free models are always allowed
    for (const extra of [{}, { sensitive: true }, { sensitive: false }]) {
      const res = await handle(request('tightenText', extra), env);
      expect(await res.json()).toMatchObject({ provider: 'openrouter-free' });
    }
    expect(v.calls.every((c) => c.url === 'https://openrouter.ai/api/v1/chat/completions')).toBe(
      true,
    );
    expect(v.calls.every((c) => String(c.body.model).endsWith(':free'))).toBe(true);
  });

  it('each free model has three free fallbacks that OpenRouter tries in order', async () => {
    const v = vendors((_url, body) => chatOk(body.model as string));
    const handle = createHandler({ fetch: v.fetch });
    await handle(request('tightenText'), ENV);
    await handle(request('translate'), ENV);
    await handle(
      request('altText', { images: [{ mediaType: 'image/png', dataBase64: 'iVBO' }] }),
      ENV,
    );
    const text = OPENROUTER_FREE_MODELS.general;
    const vision = OPENROUTER_FREE_MODELS.vision;
    expect(v.calls.map((c) => c.body.models)).toEqual([
      [text, ...OPENROUTER_FREE_FALLBACKS[text]!],
      [text, ...OPENROUTER_FREE_FALLBACKS[text]!],
      [vision, ...OPENROUTER_FREE_FALLBACKS[vision]!],
    ]);
    for (const fallbacks of Object.values(OPENROUTER_FREE_FALLBACKS)) {
      expect(fallbacks).toHaveLength(3);
      expect(fallbacks.every((m) => m.endsWith(':free'))).toBe(true);
    }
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
