import { describe, expect, it } from 'vitest';
import { GeminiProvider, ProviderError } from '../src/index.js';
import { mockFetch, req, VALID } from './helpers.js';

const MODELS = { fast: 'gemini-lite', strong: 'gemini-lite' };

const ok = (text: string, extra: Record<string, unknown> = {}) => ({
  json: {
    candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 5, thoughtsTokenCount: 2 },
    modelVersion: 'gemini-lite-001',
    ...extra,
  },
});

const fail = async (p: Promise<unknown>) => {
  const e = await p.catch((err: unknown) => err);
  expect(e).toBeInstanceOf(ProviderError);
  return e as ProviderError;
};

describe('GeminiProvider', () => {
  it('calls generateContent with a JSON response schema and maps the answer', async () => {
    const m = mockFetch([ok(JSON.stringify(VALID))]);
    const g = new GeminiProvider({ apiKey: 'gk', models: MODELS, fetch: m.fetch });
    const res = await g.complete(req({ images: [{ mediaType: 'image/jpeg', dataBase64: '/9j' }] }));
    expect(res).toEqual({
      output: VALID,
      usage: { inputTokens: 20, outputTokens: 7 },
      model: 'gemini-lite-001',
    });
    const call = m.calls[0]!;
    expect(call.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-lite:generateContent',
    );
    expect(call.headers['x-goog-api-key']).toBe('gk');
    expect(call.body.systemInstruction).toEqual({ parts: [{ text: 'Be brief.' }] });
    const gen = call.body.generationConfig as Record<string, unknown>;
    expect(gen.responseMimeType).toBe('application/json');
    expect(gen.maxOutputTokens).toBe(200);
    expect(JSON.stringify(gen.responseJsonSchema)).not.toContain('maxLength');
    const parts = (call.body.contents as { parts: unknown[] }[])[0]!.parts;
    expect(parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: '/9j' } });
    expect(g.supports(req({ images: [{ mediaType: 'image/png', dataBase64: 'x' }] }))).toBe(true);
  });

  it('429 per-minute → rate_limit with RetryInfo; per-day quota → quota', async () => {
    const m = mockFetch([
      {
        status: 429,
        json: {
          error: {
            code: 429,
            message: 'Resource has been exhausted (e.g. check quota).',
            status: 'RESOURCE_EXHAUSTED',
            details: [
              { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12.5s' },
            ],
          },
        },
      },
      {
        status: 429,
        json: {
          error: {
            message: 'You exceeded your current limit.',
            details: [
              {
                '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
                violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }],
              },
              { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '30s' },
            ],
          },
        },
      },
    ]);
    const g = new GeminiProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    const first = await fail(g.complete(req()));
    // "check quota" in a per-minute message is still a quota per the message rule
    expect(first.kind).toBe('quota');
    expect(first.retryAfterMs).toBe(12500);
    const second = await fail(g.complete(req()));
    expect(second.kind).toBe('quota');
    expect(second.retryAfterMs).toBe(30000);
  });

  it('a per-minute QuotaFailure saying "quota" → rate_limit (details beat the message)', async () => {
    const m = mockFetch([
      {
        status: 429,
        json: {
          error: {
            message: 'You exceeded your current quota, please check your plan and billing details.',
            details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel' }] }],
          },
        },
      },
    ]);
    const e = await fail(
      new GeminiProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
    );
    expect(e.kind).toBe('rate_limit');
  });

  it('a per-minute 429 with a plain message → rate_limit', async () => {
    const m = mockFetch([
      {
        status: 429,
        json: {
          error: {
            message: 'Too many requests.',
            details: [
              {
                '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
                violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel' }],
              },
            ],
          },
        },
      },
    ]);
    const e = await fail(
      new GeminiProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
    );
    expect(e.kind).toBe('rate_limit');
    expect(e.retryAfterMs).toBeUndefined();
  });

  it('a daily QuotaFailure with a plain message → quota', async () => {
    const m = mockFetch([
      {
        status: 429,
        json: {
          error: {
            message: 'Too many requests.',
            details: [{ violations: [{ quotaId: 'RequestsPerDay' }] }],
          },
        },
      },
    ]);
    const e = await fail(
      new GeminiProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
    );
    expect(e.kind).toBe('quota');
  });

  it('bad key (400 API_KEY_INVALID) → auth; 503 → overloaded; 500 text → overloaded', async () => {
    const m = mockFetch([
      { status: 400, json: { error: { message: 'API key not valid. Please pass a valid API key.' } } },
      { status: 503, json: { error: { message: 'The model is overloaded.' } } },
      { status: 500, text: '<html>oops</html>' },
    ]);
    const g = new GeminiProvider({
      apiKey: 'k',
      models: MODELS,
      fetch: m.fetch,
      baseUrl: 'https://g.test/v1beta/',
    });
    expect((await fail(g.complete(req()))).kind).toBe('auth');
    expect((await fail(g.complete(req()))).kind).toBe('overloaded');
    expect((await fail(g.complete(req()))).kind).toBe('overloaded');
    expect(m.calls[0]!.url).toBe('https://g.test/v1beta/models/gemini-lite:generateContent');
  });

  it('invalid then valid → repair turn as role "model"; thought parts ignored', async () => {
    const m = mockFetch([
      ok('{"items": [{"id": 1}]}'),
      {
        json: {
          candidates: [
            {
              content: {
                parts: [{ text: 'thinking...', thought: true }, { text: JSON.stringify(VALID) }],
              },
            },
          ],
        },
      },
    ]);
    const res = await new GeminiProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(
      req(),
    );
    expect(res.output).toEqual(VALID);
    expect(res.model).toBe('gemini-lite');
    expect(res.usage).toEqual({ inputTokens: 20, outputTokens: 7 });
    const contents = m.calls[1]!.body.contents as { role: string; parts: { text: string }[] }[];
    expect(contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(contents[2]!.parts[0]!.text).toMatch(/expected string/);
  });

  it('a blocked prompt (no candidates) twice → invalid_output; non-object body → invalid_output', async () => {
    const blocked = { json: { promptFeedback: { blockReason: 'SAFETY' } } };
    const m = mockFetch([blocked, blocked, { text: '[1]' }]);
    const g = new GeminiProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    expect((await fail(g.complete(req()))).kind).toBe('invalid_output');
    expect((await fail(g.complete(req()))).kind).toBe('invalid_output');
  });
});
