import { describe, expect, it } from 'vitest';
import { OpenRouterProvider, ProviderError } from '../src/index.js';
import { mockFetch, req, VALID } from './helpers.js';

const MODELS = {
  fast: 'anthropic/claude-haiku-5.5',
  strong: 'x-ai/strong-model',
  vision: 'google/gemini-flash',
  tasks: { translate: 'google/gemini-flash' },
};

const ok = (content: string) => ({
  json: {
    model: 'anthropic/claude-haiku-5.5',
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 3, completion_tokens: 4 },
  },
});

const fail = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x);
  expect(e).toBeInstanceOf(ProviderError);
  return e as ProviderError;
};

describe('OpenRouterProvider', () => {
  it('posts to OpenRouter with attribution headers, json_schema and require_parameters', async () => {
    const m = mockFetch([ok(JSON.stringify(VALID))]);
    const p = new OpenRouterProvider({ apiKey: 'or', models: MODELS, fetch: m.fetch });
    expect(p.name).toBe('openrouter');
    expect(p.supportsImages).toBe(true);
    const res = await p.complete(req());
    expect(res.output).toEqual(VALID);
    const call = m.calls[0]!;
    expect(call.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(call.headers).toMatchObject({
      authorization: 'Bearer or',
      'HTTP-Referer': 'https://slidedeck.in',
      'X-Title': 'SlideDeck',
    });
    // paid requests ask OpenRouter for endpoints that neither keep nor train on prompts
    expect(call.body.provider).toEqual({
      require_parameters: true,
      data_collection: 'deny',
      zdr: true,
    });
    expect(call.body.model).toBe('anthropic/claude-haiku-5.5');
    expect((call.body.response_format as { type: string }).type).toBe('json_schema');
    expect(call.body.max_tokens).toBe(200);
  });

  it('routes translate to the Gemini slug, strong tasks to the strong slug, pictures to vision', async () => {
    const m = mockFetch([0, 1, 2].map(() => ok(JSON.stringify(VALID))));
    const p = new OpenRouterProvider({
      apiKey: 'k',
      models: MODELS,
      fetch: m.fetch,
      referer: 'https://staging.test',
      title: 'Staging',
      extraBody: { provider: { require_parameters: true, sort: 'price' } },
    });
    await p.complete(req({ task: 'translate' }));
    await p.complete(req({ task: 'judgeItems' }));
    await p.complete(
      req({ task: 'altText', images: [{ mediaType: 'image/webp', dataBase64: 'UklG' }] }),
    );
    expect(m.calls.map((c) => c.body.model)).toEqual([
      'google/gemini-flash',
      'x-ai/strong-model',
      'google/gemini-flash',
    ]);
    expect(m.calls[0]!.headers['X-Title']).toBe('Staging');
    // extra provider fields are merged, the privacy fields cannot be overridden
    expect(m.calls[0]!.body.provider).toEqual({
      require_parameters: true,
      sort: 'price',
      data_collection: 'deny',
      zdr: true,
    });
  });

  it('privacy fields stay even when extraBody tries to drop them; free models do not send them', async () => {
    const m = mockFetch([0, 1].map(() => ok(JSON.stringify(VALID))));
    await new OpenRouterProvider({
      apiKey: 'k',
      models: MODELS,
      fetch: m.fetch,
      extraBody: { provider: { data_collection: 'allow', zdr: false } },
    }).complete(req());
    expect(m.calls[0]!.body.provider).toEqual({
      require_parameters: true,
      data_collection: 'deny',
      zdr: true,
    });
    await new OpenRouterProvider({
      apiKey: 'k',
      models: MODELS,
      fetch: m.fetch,
      free: true,
    }).complete(req());
    expect(m.calls[1]!.body.provider).toEqual({});
  });

  it('free models get the schema in the system prompt (their endpoints may ignore response_format)', async () => {
    // live run 2026-12-13: free endpoints are called without require_parameters, so a backend
    // that ignores json_schema answered in its own shape and most calls failed invalid_output
    const m = mockFetch([ok(JSON.stringify(VALID)), ok(JSON.stringify(VALID))]);
    await new OpenRouterProvider({
      apiKey: 'k',
      models: MODELS,
      fetch: m.fetch,
      free: true,
    }).complete(req());
    await new OpenRouterProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req());
    const system = (i: number) => (m.calls[i]!.body.messages as { content: string }[])[0]!.content;
    expect(system(0)).toContain('matching this JSON Schema');
    expect(system(0)).toContain(req().system);
    expect(m.calls[0]!.body.response_format).toMatchObject({ type: 'json_schema' });
    // paid models are held to the schema by require_parameters: the prompt stays as it is
    expect(system(1)).toBe(req().system);
  });

  it('fallback models are sent as OpenRouter `models`, only for a model that has them', async () => {
    const m = mockFetch([ok(JSON.stringify(VALID)), ok(JSON.stringify(VALID))]);
    const fallbackModels = { [MODELS.fast]: ['b/one:free', 'c/two:free', 'd/three:free'] };
    const p = new OpenRouterProvider({
      apiKey: 'k',
      models: MODELS,
      fetch: m.fetch,
      free: true,
      fallbackModels,
    });
    await p.complete(req());
    await p.complete({ ...req(), tier: 'strong' });
    expect(m.calls[0]!.body.models).toEqual([
      MODELS.fast,
      'b/one:free',
      'c/two:free',
      'd/three:free',
    ]);
    expect(m.calls[1]!.body.models).toBeUndefined();
  });

  it('no endpoint for the model under the privacy policy: unavailable (the chain moves on)', async () => {
    const m = mockFetch([
      {
        status: 404,
        json: { error: { code: 404, message: 'No endpoints found matching your data policy' } },
      },
      {
        status: 404,
        json: {
          error: {
            code: 404,
            message: 'No endpoints found that can handle the requested parameters.',
          },
        },
      },
      { status: 404, json: { error: { code: 404, message: 'Model not found' } } },
      {
        status: 404,
        json: { error: { code: 404, message: 'No allowed providers are available' } },
      },
    ]);
    const p = new OpenRouterProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    for (let i = 0; i < 4; i++) expect((await fail(p.complete(req()))).kind).toBe('unavailable');
  });

  it('only a real 401 or 403 is auth: other wordings never disable the paid provider', async () => {
    const m = mockFetch([
      { status: 400, json: { error: { code: 400, message: 'Invalid API key format in route' } } },
      { status: 404, json: { error: { code: 404, message: 'Unauthorized model' } } },
      { status: 401, json: { error: { code: 401, message: 'User not found' } } },
    ]);
    const p = new OpenRouterProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    expect((await fail(p.complete(req()))).kind).toBe('unavailable');
    expect((await fail(p.complete(req()))).kind).toBe('unavailable');
    expect((await fail(p.complete(req()))).kind).toBe('auth');
  });

  it('maps OpenRouter errors', async () => {
    const m = mockFetch([
      { status: 402, json: { error: { code: 402, message: 'Insufficient credits' } } },
      {
        status: 429,
        headers: { 'retry-after': '2' },
        json: { error: { code: 429, message: 'Rate limit exceeded' } },
      },
      {
        status: 403,
        json: {
          error: {
            code: 403,
            message: 'Input was flagged',
            metadata: { reasons: ['harassment'], flagged_input: '...' },
          },
        },
      },
      { status: 403, json: { error: { code: 403, message: 'Key disabled' } } },
      { status: 503, json: { error: { code: 503, message: 'No available model provider' } } },
      { status: 401, json: { error: { code: 401, message: 'No auth credentials found' } } },
    ]);
    const p = new OpenRouterProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    const kinds: [string, number | undefined][] = [];
    for (let i = 0; i < 6; i++) {
      const e = await fail(p.complete(req()));
      kinds.push([e.kind, e.retryAfterMs]);
    }
    expect(kinds).toEqual([
      ['quota', undefined],
      ['rate_limit', 2000],
      ['bad_request', undefined],
      ['auth', undefined],
      ['overloaded', undefined],
      ['auth', undefined],
    ]);
  });

  it('free models: 429 and 404 (model removed) count as quota; named openrouter-free', async () => {
    const m = mockFetch([
      {
        status: 429,
        headers: { 'retry-after': '5' },
        json: { error: { code: 429, message: 'free-models-per-min' } },
      },
      { status: 404, json: { error: { code: 404, message: 'No endpoints found for x:free' } } },
      { status: 503, json: { error: { code: 503, message: 'busy' } } },
    ]);
    const p = new OpenRouterProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch, free: true });
    expect(p.name).toBe('openrouter-free');
    const a = await fail(p.complete(req()));
    expect([a.kind, a.retryAfterMs]).toEqual(['quota', 5000]);
    expect((await fail(p.complete(req()))).kind).toBe('quota');
    expect((await fail(p.complete(req()))).kind).toBe('overloaded');
    expect(new OpenRouterProvider({ apiKey: 'k', models: MODELS, name: 'x' }).name).toBe('x');
  });

  it('errors inside a 200 body (top level or per choice) are mapped too', async () => {
    const m = mockFetch([
      { json: { error: { code: 429, message: 'upstream rate limited' } } },
      { json: { error: { message: 'upstream died' } } },
      {
        json: {
          choices: [{ error: { code: 502, message: 'provider returned error' }, message: {} }],
        },
      },
    ]);
    const p = new OpenRouterProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    expect((await fail(p.complete(req()))).kind).toBe('rate_limit');
    expect((await fail(p.complete(req()))).kind).toBe('overloaded');
    expect((await fail(p.complete(req()))).kind).toBe('overloaded');
  });

  it('a choice error without a code counts as upstream failure (overloaded)', async () => {
    const m = mockFetch([{ json: { choices: [{ error: { message: 'x' } }] } }]);
    const p = new OpenRouterProvider({
      apiKey: 'k',
      models: MODELS,
      fetch: m.fetch,
      baseUrl: 'https://or.test/api/v1',
    });
    expect((await fail(p.complete(req()))).kind).toBe('overloaded');
    expect(m.calls[0]!.url).toBe('https://or.test/api/v1/chat/completions');
  });

  it("reads OpenRouter's usage cost (US dollars) and adds it over the repair call", async () => {
    const withCost = (content: string, cost: unknown) => ({
      json: {
        model: 'anthropic/claude-haiku-5.5',
        choices: [{ message: { content } }],
        usage: { prompt_tokens: 3, completion_tokens: 4, cost },
      },
    });
    const m = mockFetch([withCost('nope', 0.0002), withCost(JSON.stringify(VALID), 0.0003)]);
    const p = new OpenRouterProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    const res = await p.complete(req());
    expect(res.usage.inputTokens).toBe(6);
    expect(res.usage.costUsd).toBeCloseTo(0.0005, 10);
    // no cost, or a nonsense one: none reported
    const m2 = mockFetch([withCost(JSON.stringify(VALID), 'x'), ok(JSON.stringify(VALID))]);
    const p2 = new OpenRouterProvider({ apiKey: 'k', models: MODELS, fetch: m2.fetch });
    expect((await p2.complete(req())).usage).toEqual({ inputTokens: 3, outputTokens: 4 });
    expect((await p2.complete(req())).usage).toEqual({ inputTokens: 3, outputTokens: 4 });
  });
});
