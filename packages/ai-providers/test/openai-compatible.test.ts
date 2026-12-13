import { describe, expect, it } from 'vitest';
import { GroqProvider, OpenAiCompatibleProvider, ProviderError } from '../src/index.js';
import { mockFetch, req, VALID } from './helpers.js';

const MODELS = { fast: 'openai/gpt-oss-20b', strong: 'openai/gpt-oss-120b' };

const ok = (content: string, model = 'openai/gpt-oss-20b') => ({
  json: {
    model,
    choices: [{ message: { role: 'assistant', content } }],
    usage: { prompt_tokens: 11, completion_tokens: 7 },
  },
});

async function failure(p: Promise<unknown>): Promise<ProviderError> {
  const e = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(ProviderError);
  return e as ProviderError;
}

describe('GroqProvider', () => {
  it('sends a json_schema request to the Groq chat endpoint and maps the answer', async () => {
    const m = mockFetch([ok(JSON.stringify(VALID))]);
    const groq = new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    const res = await groq.complete(req());
    expect(res).toEqual({
      output: VALID,
      usage: { inputTokens: 11, outputTokens: 7 },
      model: 'openai/gpt-oss-20b',
    });
    const call = m.calls[0]!;
    expect(call.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(call.headers.authorization).toBe('Bearer k');
    expect(call.body.model).toBe('openai/gpt-oss-20b'); // tightenText is a fast task
    expect(call.body.reasoning_effort).toBe('low');
    expect(call.body.max_completion_tokens).toBe(200 + 1024);
    const rf = call.body.response_format as { type: string; json_schema: { schema: object } };
    expect(rf.type).toBe('json_schema');
    // limits are checked locally, not sent to the vendor
    expect(JSON.stringify(rf.json_schema.schema)).not.toContain('maxItems');
    const messages = call.body.messages as { role: string; content: string }[];
    expect(messages.map((x) => x.role)).toEqual(['system', 'user']);
    expect(JSON.parse(messages[1]!.content)).toEqual(req().input);
  });

  it('uses the strong model for strong tasks', async () => {
    const m = mockFetch([ok(JSON.stringify(VALID))]);
    await new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(
      req({ task: 'translate' }),
    );
    expect(m.calls[0]!.body.model).toBe('openai/gpt-oss-120b');
  });

  it('429 with retry-after → rate_limit with the wait', async () => {
    const m = mockFetch([
      {
        status: 429,
        headers: { 'retry-after': '7' },
        json: { error: { message: 'Rate limit reached for requests per minute (RPM)' } },
      },
    ]);
    const e = await failure(
      new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
    );
    expect(e.kind).toBe('rate_limit');
    expect(e.retryAfterMs).toBe(7000);
    expect(e.status).toBe(429);
  });

  it('429 for a daily token limit → quota, wait read from the message', async () => {
    const m = mockFetch([
      {
        status: 429,
        json: {
          error: {
            message:
              'Rate limit reached for model on tokens per day (TPD): Limit 200000. Please try again in 7m54.5s.',
          },
        },
      },
    ]);
    const e = await failure(
      new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
    );
    expect(e.kind).toBe('quota');
    expect(e.retryAfterMs).toBe(474500);
  });

  it('5xx and 498 → overloaded; 401 → auth; 400 → bad_request; fetch failure → network', async () => {
    const cases: [object | Error, string][] = [
      [{ status: 503, text: 'busy' }, 'overloaded'],
      [{ status: 498, json: { error: { message: 'capacity' } } }, 'overloaded'],
      [{ status: 401, json: { error: { message: 'Invalid API Key' } } }, 'auth'],
      [{ status: 404, json: { error: { message: 'model not found' } } }, 'auth'],
      [{ status: 402, json: { error: { message: 'pay' } } }, 'quota'],
      [{ status: 400, json: { error: { message: 'messages: bad' } } }, 'bad_request'],
      [new TypeError('fetch failed'), 'network'],
    ];
    for (const [reply, kind] of cases) {
      const m = mockFetch([reply as never]);
      const e = await failure(
        new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
      );
      expect(e.kind, JSON.stringify(reply)).toBe(kind);
    }
  });

  it('invalid JSON then valid → one repair call with the errors, usage summed', async () => {
    const m = mockFetch([ok('not json'), ok('```json\n' + JSON.stringify(VALID) + '\n```')]);
    const res = await new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(
      req(),
    );
    expect(res.output).toEqual(VALID);
    expect(res.usage).toEqual({ inputTokens: 22, outputTokens: 14 });
    const messages = m.calls[1]!.body.messages as { role: string; content: string }[];
    expect(messages.map((x) => x.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(messages[2]!.content).toBe('not json');
    expect(messages[3]!.content).toMatch(/not valid JSON/);
  });

  it('the call budget is shared: no repair call when less than 1 s is left', async () => {
    const m = mockFetch([ok('not json'), ok(JSON.stringify(VALID))]);
    const p = new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch });
    const e = await failure(p.complete(req(), { timeoutMs: 500 }));
    expect([e.kind, e.message]).toEqual(['network', 'groq: no time left for a repair call']);
    expect(m.calls).toHaveLength(1);
    // with time left, the repair call is made as usual
    const m2 = mockFetch([ok('not json'), ok(JSON.stringify(VALID))]);
    const p2 = new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m2.fetch, timeoutMs: 100 });
    expect((await p2.complete(req(), { timeoutMs: 30_000 })).output).toEqual(VALID);
    expect(m2.calls).toHaveLength(2);
  });

  it('B1: a failed repair call carries the usage of the first call', async () => {
    const usage = { inputTokens: 11, outputTokens: 7 };
    for (const reply of [
      { status: 400, json: { error: { message: 'context too long' } } },
      { status: 429, json: {} },
      { status: 503, json: {} },
      new TypeError('socket closed'),
    ]) {
      const m = mockFetch([ok('not json'), reply]);
      const e = await failure(
        new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
      );
      expect(e.usage, String(e.kind)).toEqual(usage);
    }
    // no time left for the repair: the first call's usage too
    const m = mockFetch([ok('not json')]);
    const e = await failure(
      new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req(), {
        timeoutMs: 500,
      }),
    );
    expect(e.usage).toEqual(usage);
    // a first call that fails has no usage
    const m2 = mockFetch([{ status: 503, json: {} }]);
    const e2 = await failure(
      new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m2.fetch }).complete(req()),
    );
    expect(e2.usage).toBeUndefined();
  });

  it("B1: invalid twice carries both calls' usage", async () => {
    const bad = JSON.stringify({ items: [{ id: 'too-long-id' }] });
    const m = mockFetch([ok(bad), ok(bad)]);
    const e = await failure(
      new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
    );
    expect(e.usage).toEqual({ inputTokens: 22, outputTokens: 14 });
  });

  it('schema violation twice → invalid_output', async () => {
    const bad = JSON.stringify({ items: [{ id: 'too-long-id' }] });
    const m = mockFetch([ok(bad), ok(bad)]);
    const e = await failure(
      new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
    );
    expect(e.kind).toBe('invalid_output');
    expect(e.message).toMatch(/longer than 5/);
    expect(m.calls).toHaveLength(2);
  });

  it('Groq json_validate_failed (400) is repaired like an invalid answer', async () => {
    const m = mockFetch([
      {
        status: 400,
        json: {
          error: {
            code: 'json_validate_failed',
            message: 'Failed to validate JSON',
            failed_generation: '{"items": 3}',
          },
        },
      },
      ok(JSON.stringify(VALID)),
    ]);
    const res = await new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(
      req(),
    );
    expect(res.output).toEqual(VALID);
    const messages = m.calls[1]!.body.messages as { content: string }[];
    expect(messages[2]!.content).toBe('{"items": 3}');
    expect(messages[3]!.content).toMatch(/expected array/);
  });

  it('a response without choices → invalid_output', async () => {
    const m = mockFetch([{ json: { nope: true } }]);
    const e = await failure(
      new GroqProvider({ apiKey: 'k', models: MODELS, fetch: m.fetch }).complete(req()),
    );
    expect(e.kind).toBe('invalid_output');
  });

  it('never takes pictures or picture tasks, even with a vision model set', async () => {
    const img = { mediaType: 'image/png', dataBase64: 'iVBO' };
    const groq = new GroqProvider({ apiKey: 'k', models: { ...MODELS, vision: 'v' } });
    expect(groq.supportsImages).toBe(false);
    expect(groq.supports(req({ images: [img] }))).toBe(false);
    expect(groq.supports(req({ task: 'altText' }))).toBe(false);
    expect(groq.supports(req())).toBe(true);
    await expect(groq.complete(req({ images: [img] }))).rejects.toMatchObject({
      kind: 'bad_request',
    });
  });
});

describe('OpenAiCompatibleProvider', () => {
  it('sends pictures as data URLs to its vision model; none without one', async () => {
    const img = { mediaType: 'image/png', dataBase64: 'iVBO' };
    const m = mockFetch([ok(JSON.stringify(VALID))]);
    const p = new OpenAiCompatibleProvider({
      baseUrl: 'https://x.test/v1',
      apiKey: 'k',
      models: { fast: 'f', strong: 's', vision: 'vision-model' },
      headers: { 'x-extra': '1' },
      fetch: m.fetch,
    });
    expect(p.supportsImages).toBe(true);
    await p.complete(req({ task: 'altText', images: [img] }));
    expect(m.calls[0]!.body.model).toBe('vision-model');
    expect(m.calls[0]!.headers['x-extra']).toBe('1');
    const user = (m.calls[0]!.body.messages as { content: unknown }[])[1]!.content as {
      type: string;
      image_url?: { url: string };
    }[];
    expect(user[0]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/png;base64,iVBO' },
    });
    expect(user[1]!.type).toBe('text');
    const textOnly = new OpenAiCompatibleProvider({
      baseUrl: 'https://x.test/v1',
      apiKey: 'k',
      models: { fast: 'f', strong: 's' },
    });
    expect(textOnly.supports(req({ images: [img] }))).toBe(false);
  });

  it('routes models per task: task map over tier, vision over both', async () => {
    const m = mockFetch([0, 1, 2, 3].map(() => ok(JSON.stringify(VALID))));
    const p = new OpenAiCompatibleProvider({
      baseUrl: 'https://x.test/v1',
      apiKey: 'k',
      models: { fast: 'f', strong: 's', vision: 'v', tasks: { translate: 't' } },
      fetch: m.fetch,
    });
    await p.complete(req({ task: 'translate' }));
    await p.complete(req({ task: 'judgeItems' }));
    await p.complete(req({ task: 'altText' }));
    await p.complete(
      req({ task: 'translate', images: [{ mediaType: 'image/png', dataBase64: 'x' }] }),
    );
    expect(m.calls.map((c) => c.body.model)).toEqual(['t', 's', 'v', 'v']);
  });

  it('json_object mode puts the schema in the system prompt, max_tokens by default', async () => {
    const m = mockFetch([ok(JSON.stringify(VALID), 'm-1')]);
    const p = new OpenAiCompatibleProvider({
      name: 'deepinfra',
      baseUrl: 'https://api.example.test/v1/',
      apiKey: 'k',
      models: { fast: 'm-1', strong: 'm-2' },
      jsonMode: 'json_object',
      reasoningReserveTokens: 50,
      extraBody: { seed: 1 },
      fetch: m.fetch,
    });
    expect(p.name).toBe('deepinfra');
    const res = await p.complete(req());
    expect(res.model).toBe('m-1');
    const body = m.calls[0]!.body;
    expect(m.calls[0]!.url).toBe('https://api.example.test/v1/chat/completions');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.max_tokens).toBe(250);
    expect(body.seed).toBe(1);
    const system = (body.messages as { content: string }[])[0]!.content;
    expect(system).toMatch(/^Be brief\.\n\nReply with one JSON value only/);
    expect(system).toContain('"additionalProperties":false');
  });

  it('defaults its name and survives missing usage, model and content', async () => {
    const m = mockFetch([
      { json: { choices: [{ message: { content: null } }] } },
      { json: { choices: [{}] } },
    ]);
    const p = new OpenAiCompatibleProvider({
      baseUrl: 'https://x.test/v1',
      apiKey: 'k',
      models: { fast: 'f', strong: 's' },
      fetch: m.fetch,
    });
    expect(p.name).toBe('openai-compatible');
    const e = await failure(p.complete(req()));
    expect(e.kind).toBe('invalid_output');
    expect(e.message).toMatch(/empty answer/);
  });
});
