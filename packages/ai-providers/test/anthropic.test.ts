import { describe, expect, it } from 'vitest';
import { ANTHROPIC_VERSION, AnthropicProvider, ProviderError } from '../src/index.js';
import { mockFetch, req, VALID } from './helpers.js';

const MODELS = { fast: 'claude-haiku-5-5', strong: 'claude-haiku-5-5' };

const ok = (text: string, extra: Record<string, unknown> = {}) => ({
  json: {
    model: 'claude-haiku-5-5',
    stop_reason: 'end_turn',
    content: [
      { type: 'thinking', thinking: '' },
      { type: 'text', text },
    ],
    usage: { input_tokens: 30, output_tokens: 9 },
    ...extra,
  },
});

const fail = async (p: Promise<unknown>) => {
  const e = await p.catch((err: unknown) => err);
  expect(e).toBeInstanceOf(ProviderError);
  return e as ProviderError;
};

describe('AnthropicProvider', () => {
  it('sends a Messages request with structured output and maps the answer', async () => {
    const m = mockFetch([ok(JSON.stringify(VALID))]);
    const a = new AnthropicProvider({ apiKey: 'ak', models: MODELS, fetch: m.fetch });
    const res = await a.complete(
      req({ images: [{ mediaType: 'image/png', dataBase64: 'iVBO' }], task: 'altText' }),
    );
    expect(res).toEqual({
      output: VALID,
      usage: { inputTokens: 30, outputTokens: 9 },
      model: 'claude-haiku-5-5',
    });
    const call = m.calls[0]!;
    expect(call.url).toBe('https://api.anthropic.com/v1/messages');
    expect(call.headers['x-api-key']).toBe('ak');
    expect(call.headers['anthropic-version']).toBe(ANTHROPIC_VERSION);
    expect(call.body.system).toBe('Be brief.');
    expect(call.body.max_tokens).toBe(200 + 1024);
    expect(call.body).not.toHaveProperty('temperature');
    const oc = call.body.output_config as { effort: string; format: { type: string } };
    expect(oc.effort).toBe('low');
    expect(oc.format.type).toBe('json_schema');
    const content = (call.body.messages as { content: { type: string }[] }[])[0]!.content;
    expect(content[0]).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: 'iVBO' },
    });
    expect(content[1]!.type).toBe('text');
  });

  it('maps errors: 429 rate_limit with retry-after, 529 overloaded, billing and credit → quota, 401 auth', async () => {
    const m = mockFetch([
      {
        status: 429,
        headers: { 'retry-after': '20' },
        json: { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } },
      },
      { status: 529, json: { error: { type: 'overloaded_error', message: 'Overloaded' } } },
      { status: 402, json: { error: { type: 'billing_error', message: 'pay up' } } },
      {
        status: 400,
        json: {
          error: {
            type: 'invalid_request_error',
            message: 'Your credit balance is too low to access the Anthropic API.',
          },
        },
      },
      {
        status: 401,
        json: { error: { type: 'authentication_error', message: 'invalid x-api-key' } },
      },
      { status: 400, json: { error: { type: 'invalid_request_error', message: 'bad field' } } },
    ]);
    const a = new AnthropicProvider({
      apiKey: 'k',
      models: MODELS,
      fetch: m.fetch,
      effort: 'medium',
      thinkingReserveTokens: 0,
      baseUrl: 'https://proxy.test/v1/',
    });
    const r1 = await fail(a.complete(req()));
    expect([r1.kind, r1.retryAfterMs]).toEqual(['rate_limit', 20000]);
    expect((await fail(a.complete(req()))).kind).toBe('overloaded');
    expect((await fail(a.complete(req()))).kind).toBe('quota');
    expect((await fail(a.complete(req()))).kind).toBe('quota');
    expect((await fail(a.complete(req()))).kind).toBe('auth');
    expect((await fail(a.complete(req()))).kind).toBe('bad_request');
    expect(m.calls[0]!.url).toBe('https://proxy.test/v1/messages');
    expect(m.calls[0]!.body.max_tokens).toBe(200);
    expect((m.calls[0]!.body.output_config as { effort: string }).effort).toBe('medium');
  });

  it('invalid then valid → repair turn (no empty assistant turn); refusal → invalid_output', async () => {
    const m = mockFetch([ok(''), ok(JSON.stringify(VALID)), ok('', { stop_reason: 'refusal' })]);
    const a = new AnthropicProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    expect((await a.complete(req())).output).toEqual(VALID);
    const msgs = m.calls[1]!.body.messages as { role: string; content: unknown }[];
    expect(msgs.map((x) => x.role)).toEqual(['user', 'assistant', 'user']);
    expect(msgs[1]!.content).toBe('{}');
    const e = await fail(a.complete(req()));
    expect(e.kind).toBe('invalid_output');
    expect(e.message).toMatch(/declined/);
  });

  it('an unexpected body → invalid_output; missing usage counts as 0', async () => {
    const m = mockFetch([
      { json: { content: 'nope' } },
      { json: { content: [{ type: 'text', text: JSON.stringify(VALID) }] } },
    ]);
    const a = new AnthropicProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    expect((await fail(a.complete(req()))).kind).toBe('invalid_output');
    const res = await a.complete(req());
    expect(res.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(res.model).toBe('claude-haiku-5-5');
  });
});
