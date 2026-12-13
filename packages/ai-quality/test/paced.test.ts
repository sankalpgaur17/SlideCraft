import { AllProvidersFailed, ProviderError } from '@slidecraft/ai-providers';
import { FakeProvider } from '@slidecraft/tools/ai';
import type { AiRequest, AiResponse } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import { CallsStopped, classifyError, errorText, PacedProvider } from '../src/paced.js';

const REQ: AiRequest = {
  task: 'tightenText',
  system: 's',
  input: { items: [] },
  outputSchema: {},
  maxOutputTokens: 10,
};
const OK: AiResponse = {
  output: { items: [] },
  usage: { inputTokens: 7, outputTokens: 3 },
  model: 'm',
  provider: 'openrouter-free',
};

/** A fake clock: sleeping moves time on. */
function clock() {
  let t = 0;
  const waits: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      waits.push(ms);
      t += ms;
    },
    waits,
  };
}

const perMin = () =>
  new AllProvidersFailed([
    {
      provider: 'openrouter-free',
      reason: 'quota',
      message: 'openrouter-free 429: Rate limit exceeded: free-models-per-min.',
    },
  ]);
const perDay = () =>
  new AllProvidersFailed([
    {
      provider: 'openrouter-free',
      reason: 'quota',
      message: 'openrouter-free 429: Rate limit exceeded: free-models-per-day.',
    },
  ]);

describe('classifyError', () => {
  it('tells a used-up daily quota from a busy provider', () => {
    expect(classifyError(perDay())).toBe('daily');
    expect(classifyError(perMin())).toBe('busy');
    expect(classifyError(new ProviderError('overloaded', 'openrouter-free 503: no backend'))).toBe(
      'busy',
    );
    expect(classifyError(new Error('AI call timed out after 5 ms'))).toBe('busy');
    expect(classifyError(new ProviderError('bad_request', 'openrouter-free 400: bad schema'))).toBe(
      'other',
    );
    expect(classifyError('weird')).toBe('other');
    expect(errorText(perMin())).toContain('free-models-per-min');
  });
});

describe('PacedProvider', () => {
  it('spaces calls, marks requests not sensitive and records usage', async () => {
    const c = clock();
    const fake = new FakeProvider([OK, OK]);
    const p = new PacedProvider({
      factory: () => fake,
      minIntervalMs: 4000,
      maxCalls: 10,
      backoffMs: [],
      ...c,
    });
    await p.complete(REQ);
    await p.complete({ ...REQ, sensitive: true });
    expect(fake.requests.map((r) => r.sensitive)).toEqual([false, false]);
    expect(c.waits).toEqual([4000]);
    expect(p.calls).toEqual([
      expect.objectContaining({
        task: 'tightenText',
        attempt: 1,
        ok: true,
        inputTokens: 7,
        outputTokens: 3,
        model: 'm',
        provider: 'openrouter-free',
      }),
      expect.objectContaining({ ok: true }),
    ]);
  });

  it('runs one call at a time even when asked in parallel', async () => {
    let running = 0;
    let most = 0;
    const slow = {
      complete: async () => {
        running++;
        most = Math.max(most, running);
        await new Promise((r) => setTimeout(r, 5));
        running--;
        return OK;
      },
    };
    const p = new PacedProvider({
      factory: () => slow,
      minIntervalMs: 0,
      maxCalls: 10,
      backoffMs: [],
    });
    await Promise.all([p.complete(REQ), p.complete(REQ), p.complete(REQ)]);
    expect(most).toBe(1);
    expect(p.calls).toHaveLength(3);
  });

  it('asks a busy provider again after a backoff (or its retry-after), with a fresh chain', async () => {
    const c = clock();
    const fake = new FakeProvider([
      perMin(),
      new ProviderError('rate_limit', 'openrouter-free 429: slow down', { retryAfterMs: 30_000 }),
      OK,
    ]);
    let built = 0;
    const p = new PacedProvider({
      factory: () => {
        built++;
        return fake;
      },
      minIntervalMs: 0,
      maxCalls: 10,
      backoffMs: [20_000, 10_000],
      ...c,
    });
    await expect(p.complete(REQ)).resolves.toBe(OK);
    expect(built).toBe(3);
    expect(c.waits).toEqual([20_000, 30_000]);
    expect(p.calls.map((x) => [x.attempt, x.ok, x.errorKind])).toEqual([
      [1, false, 'busy'],
      [2, false, 'busy'],
      [3, true, undefined],
    ]);
  });

  it('gives up after the last backoff and on errors that are not busy', async () => {
    const p = new PacedProvider({
      factory: () => new FakeProvider([perMin(), perMin()]),
      minIntervalMs: 0,
      maxCalls: 10,
      backoffMs: [1],
      ...clock(),
    });
    await expect(p.complete(REQ)).rejects.toBeInstanceOf(AllProvidersFailed);
    const q = new PacedProvider({
      factory: () => new FakeProvider([new ProviderError('bad_request', 'nope')]),
      minIntervalMs: 0,
      maxCalls: 10,
      backoffMs: [1],
      ...clock(),
    });
    await expect(q.complete(REQ)).rejects.toThrow('nope');
    expect(q.calls).toHaveLength(1);
    expect(q.stopped).toBeNull();
  });

  it('stops every later call once the daily quota is used up', async () => {
    const fake = new FakeProvider([perDay(), OK]);
    const p = new PacedProvider({
      factory: () => fake,
      minIntervalMs: 0,
      maxCalls: 10,
      backoffMs: [1],
      ...clock(),
    });
    await expect(p.complete(REQ)).rejects.toBeInstanceOf(AllProvidersFailed);
    expect(p.stopped).toBe('the free models daily quota was used up');
    await expect(p.complete(REQ)).rejects.toBeInstanceOf(CallsStopped);
    expect(fake.requests).toHaveLength(1);
  });

  it('stops at the call cap', async () => {
    const p = new PacedProvider({
      factory: () => new FakeProvider([OK, OK]),
      minIntervalMs: 0,
      maxCalls: 1,
      backoffMs: [],
      ...clock(),
    });
    await p.complete(REQ);
    await expect(p.complete(REQ)).rejects.toThrow('the cap of 1 calls was reached');
    expect(p.stopped).toBe('the cap of 1 calls was reached');
  });
});
