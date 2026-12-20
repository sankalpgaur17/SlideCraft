import { FakeProvider } from '@slidecraft/tools/ai';
import type { AiRequest, AiResponse } from '@slidecraft/tools/ai';
import { describe, expect, it } from 'vitest';
import {
  AllProvidersFailed,
  ChainProvider,
  nextUtcHour,
  ProviderError,
  usageOfError,
} from '../src/index.js';
import type { ProviderErrorKind } from '../src/index.js';
import { req } from './helpers.js';

const answer = (model: string): AiResponse => ({
  output: { items: [] },
  usage: { inputTokens: 1, outputTokens: 1 },
  model,
});
const err = (kind: ProviderErrorKind, retryAfterMs?: number) =>
  new ProviderError(kind, `x ${kind}`, { retryAfterMs });

function clock(start = Date.parse('2026-12-08T10:00:00Z')) {
  const c = { t: start, now: () => c.t };
  return c;
}

const allFailed = async (p: Promise<unknown>): Promise<AllProvidersFailed> => {
  const e = await p.catch((x: unknown) => x);
  expect(e).toBeInstanceOf(AllProvidersFailed);
  return e as AllProvidersFailed;
};

describe('ChainProvider', () => {
  it('answers from the first provider and records which one', async () => {
    const a = new FakeProvider([answer('a-model')]);
    const b = new FakeProvider([]);
    const chain = new ChainProvider([
      { name: 'groq', provider: a },
      { name: 'gemini', provider: b },
    ]);
    const res = await chain.complete(req());
    expect(res.provider).toBe('groq');
    expect(res.model).toBe('a-model');
    expect(b.requests).toHaveLength(0);
  });

  it.each([['quota'], ['rate_limit'], ['overloaded'], ['network'], ['invalid_output']] as const)(
    'moves on after %s',
    async (kind) => {
      const chain = new ChainProvider([
        { name: 'groq', provider: new FakeProvider([err(kind)]) },
        { name: 'gemini', provider: new FakeProvider([answer('g')]) },
      ]);
      expect((await chain.complete(req())).provider).toBe('gemini');
    },
  );

  it('cools a quota-exhausted provider down until the next UTC midnight (configurable hour)', async () => {
    const c = clock();
    const groq = new FakeProvider([err('quota'), answer('a')]);
    const gemini = new FakeProvider(() => answer('g'));
    const chain = new ChainProvider(
      [
        { name: 'groq', provider: groq },
        { name: 'gemini', provider: gemini },
      ],
      { now: c.now },
    );
    await chain.complete(req());
    expect(chain.status()[0]).toEqual({
      name: 'groq',
      state: 'cooldown',
      until: Date.parse('2026-12-09T00:00:00Z'),
    });
    c.t = Date.parse('2026-12-08T23:59:00Z');
    expect((await chain.complete(req())).provider).toBe('gemini');
    expect(groq.requests).toHaveLength(1);
    c.t = Date.parse('2026-12-09T00:00:01Z');
    expect((await chain.complete(req())).provider).toBe('groq');
    expect(chain.status()[0]).toEqual({ name: 'groq', state: 'ready' });

    const c2 = clock();
    const chain2 = new ChainProvider([{ name: 'g', provider: new FakeProvider([err('quota')]) }], {
      now: c2.now,
      quotaResetUtcHour: 8,
    });
    await allFailed(chain2.complete(req()));
    expect(chain2.status()[0]).toMatchObject({ until: Date.parse('2026-12-09T08:00:00Z') });
  });

  it('rate limit: retry-after or 60 s; overload: 30 s or a longer retry-after', async () => {
    const c = clock();
    const mk = (e: ProviderError, opts = {}) =>
      new ChainProvider([{ name: 'p', provider: new FakeProvider([e]) }], { now: c.now, ...opts });
    const cases: [ChainProvider, number][] = [
      [mk(err('rate_limit', 5000)), 5000],
      [mk(err('rate_limit')), 60_000],
      [mk(err('rate_limit'), { rateLimitCooldownMs: 1000 }), 1000],
      [mk(err('overloaded')), 30_000],
      [mk(err('overloaded', 90_000)), 90_000],
      [mk(err('overloaded', 1000)), 30_000],
      [mk(err('overloaded'), { overloadedCooldownMs: 5000 }), 5000],
    ];
    for (const [chain, wait] of cases) {
      await allFailed(chain.complete(req()));
      expect(chain.status()[0]).toMatchObject({ state: 'cooldown', until: c.t + wait });
    }
  });

  it('network and invalid output put no cooldown', async () => {
    for (const kind of ['network', 'invalid_output', 'unavailable'] as const) {
      const chain = new ChainProvider([{ name: 'p', provider: new FakeProvider([err(kind)]) }]);
      await allFailed(chain.complete(req()));
      expect(chain.status()[0]!.state).toBe('ready');
    }
  });

  it('auth disables that provider for the process and the chain moves on', async () => {
    const bad = new FakeProvider([err('auth')]);
    const chain = new ChainProvider([
      { name: 'groq', provider: bad },
      { name: 'gemini', provider: new FakeProvider(() => answer('g')) },
    ]);
    expect((await chain.complete(req())).provider).toBe('gemini');
    expect((await chain.complete(req())).provider).toBe('gemini');
    expect(bad.requests).toHaveLength(1);
    expect(chain.status()[0]).toEqual({ name: 'groq', state: 'disabled' });
  });

  it('bad_request is thrown at once, no other provider tried', async () => {
    const next = new FakeProvider([answer('g')]);
    const chain = new ChainProvider([
      { name: 'groq', provider: new FakeProvider([err('bad_request')]) },
      { name: 'gemini', provider: next },
    ]);
    await expect(chain.complete(req())).rejects.toMatchObject({ kind: 'bad_request' });
    expect(next.requests).toHaveLength(0);
  });

  it('all fail → AllProvidersFailed with per-provider reasons; failures reported', async () => {
    const seen: string[] = [];
    const chain = new ChainProvider(
      [
        { name: 'groq', provider: new FakeProvider([err('quota'), err('rate_limit')]) },
        {
          name: 'gemini',
          provider: {
            n: 0,
            complete() {
              // a non-Error throw (second call) is reported as text
              return Promise.reject(this.n++ ? 'oops' : new Error('boom'));
            },
          } as { n: number; complete(): Promise<AiResponse> },
        },
        { name: 'anthropic', provider: new FakeProvider([err('auth')]) },
      ],
      { onFailure: (name) => seen.push(name) },
    );
    const e = await allFailed(chain.complete(req()));
    expect(e.failures.map((f) => [f.provider, f.reason])).toEqual([
      ['groq', 'quota'],
      ['gemini', 'error'],
      ['anthropic', 'auth'],
    ]);
    expect(e.message).toBe(
      'all AI providers failed: groq (quota), gemini (error), anthropic (auth)',
    );
    expect(seen).toEqual(['groq', 'gemini', 'anthropic']);
    const again = await allFailed(chain.complete(req()));
    expect(again.failures.map((f) => f.reason)).toEqual(['cooldown', 'error', 'disabled']);
    expect(again.failures[1]!.message).toBe('oops');
  });

  it('skips providers whose tiers or capabilities do not fit', async () => {
    const strongOnly = new FakeProvider([]);
    const noPictures = Object.assign(new FakeProvider([]), {
      supports: (r: AiRequest) => !r.images?.length,
    });
    const chain = new ChainProvider([
      { name: 'big', provider: strongOnly, tiers: ['strong'] },
      { name: 'text', provider: noPictures },
      { name: 'any', provider: new FakeProvider(() => answer('z')), supportsImages: true },
    ]);
    const res = await chain.complete(
      req({ task: 'altText', images: [{ mediaType: 'image/png', dataBase64: 'x' }] }),
    );
    expect(res.provider).toBe('any');
    expect(strongOnly.requests).toHaveLength(0);
    expect(noPictures.requests).toHaveLength(0);
  });

  it('sends picture tasks only to providers that support images (Groq skipped)', async () => {
    const groq = Object.assign(new FakeProvider(() => answer('g')), { supportsImages: false });
    const plain = new FakeProvider(() => answer('p'));
    const vision = Object.assign(new FakeProvider(() => answer('o')), { supportsImages: true });
    const chain = new ChainProvider([
      { name: 'groq', provider: groq },
      { name: 'plain', provider: plain },
      { name: 'openrouter', provider: vision },
    ]);
    expect((await chain.complete(req({ task: 'altText' }))).provider).toBe('openrouter');
    expect((await chain.complete(req())).provider).toBe('groq');
    expect(groq.requests).toHaveLength(1);
    expect(plain.requests).toHaveLength(0);
    const off = new ChainProvider([{ name: 'x', provider: vision, supportsImages: false }]);
    const e = await allFailed(off.complete(req({ task: 'altText' })));
    expect(e.failures[0]!.reason).toBe('unsupported');
  });

  it('may_log entries only take sensitive:false requests, and only when allowed', async () => {
    const free = new FakeProvider(() => answer('free'));
    const paid = new FakeProvider(() => answer('paid'));
    const entries = [
      { name: 'free', provider: free, privacy: 'may_log' as const },
      { name: 'paid', provider: paid, privacy: 'no_retention' as const },
    ];
    const closed = new ChainProvider(entries);
    expect((await closed.complete(req({ sensitive: false }))).provider).toBe('paid');
    const open = new ChainProvider(entries, { allowMayLog: true });
    expect((await open.complete(req())).provider).toBe('paid');
    expect((await open.complete(req({ sensitive: true }))).provider).toBe('paid');
    expect((await open.complete(req({ sensitive: false }))).provider).toBe('free');
    expect(free.requests).toHaveLength(1);
    const only = new ChainProvider([entries[0]!], { allowMayLog: true });
    const e = await allFailed(only.complete(req()));
    expect(e.failures).toEqual([
      {
        provider: 'free',
        reason: 'privacy',
        message: 'may keep prompts: not used for this request',
      },
    ]);
  });

  it('an empty chain says no provider is configured', async () => {
    const e = await allFailed(new ChainProvider([]).complete(req()));
    expect(e.message).toBe('no AI provider is configured');
    expect(e.failures).toEqual([]);
  });

  it('nextUtcHour is strictly after now', () => {
    const t = Date.parse('2026-12-08T00:00:00Z');
    expect(nextUtcHour(t, 0)).toBe(Date.parse('2026-12-09T00:00:00Z'));
    expect(nextUtcHour(t, 5)).toBe(Date.parse('2026-12-08T05:00:00Z'));
  });

  it('shares an overall deadline: each provider gets what is left, none is tried with < 2 s', async () => {
    const seen: (number | undefined)[] = [];
    const slow = {
      complete: (_r: AiRequest, o?: { timeoutMs?: number }) => {
        seen.push(o?.timeoutMs);
        return Promise.reject(err('overloaded'));
      },
    };
    const chain = new ChainProvider(
      [
        { name: 'a', provider: slow },
        { name: 'b', provider: new FakeProvider(() => answer('b')) },
      ],
      { deadlineMs: 50_000 },
    );
    expect(chain.deadlineMs).toBe(50_000);
    expect((await chain.complete(req())).provider).toBe('b');
    expect(seen[0]).toBeGreaterThan(49_000);
    expect(seen[0]).toBeLessThanOrEqual(50_000);
    // the caller's own budget counts too
    const tight = new ChainProvider([{ name: 'a', provider: new FakeProvider([answer('a')]) }], {
      deadlineMs: 50_000,
    });
    const f = await allFailed(tight.complete(req(), { timeoutMs: 1000 }));
    expect(f.failures).toEqual([{ provider: 'a', reason: 'deadline', message: 'no time left' }]);
    expect(new ChainProvider([]).deadlineMs).toBeUndefined();
  });

  it('B1: usage of failed calls is kept on the failures and summed by usageOfError', async () => {
    const used = (i: number, o: number) =>
      new ProviderError('overloaded', 'x', { usage: { inputTokens: i, outputTokens: o } });
    const chain = new ChainProvider([
      { name: 'a', provider: new FakeProvider([used(100, 10)]) },
      { name: 'b', provider: new FakeProvider([err('rate_limit')]) },
      { name: 'c', provider: new FakeProvider([used(5, 1)]) },
    ]);
    const e = await allFailed(chain.complete(req()));
    expect(e.failures.map((f) => f.usage)).toEqual([
      { inputTokens: 100, outputTokens: 10 },
      undefined,
      { inputTokens: 5, outputTokens: 1 },
    ]);
    expect(usageOfError(e)).toEqual({ inputTokens: 105, outputTokens: 11 });
    // a bad request is thrown as it is, with its usage
    const bad = new ProviderError('bad_request', 'x', {
      usage: { inputTokens: 7, outputTokens: 3 },
    });
    const c2 = new ChainProvider([{ name: 'a', provider: new FakeProvider([bad]) }]);
    const e2 = await c2.complete(req()).catch((x: unknown) => x);
    expect(usageOfError(e2)).toEqual({ inputTokens: 7, outputTokens: 3 });
    expect(usageOfError(new Error('x'))).toEqual({ inputTokens: 0, outputTokens: 0 });
    // a reported cost is summed too
    const costly = (c: number) =>
      new ProviderError('overloaded', 'x', {
        usage: { inputTokens: 1, outputTokens: 1, costUsd: c },
      });
    const c3 = new ChainProvider([
      { name: 'a', provider: new FakeProvider([costly(0.25)]) },
      { name: 'b', provider: new FakeProvider([used(1, 1)]) },
      { name: 'c', provider: new FakeProvider([costly(0.5)]) },
    ]);
    expect(usageOfError(await allFailed(c3.complete(req())))).toEqual({
      inputTokens: 3,
      outputTokens: 3,
      costUsd: 0.75,
    });
  });

  describe('escalation (free step, then the paid step only when needed)', () => {
    const entries = (free: FakeProvider, paid: FakeProvider, extra: object = {}) => [
      { name: 'free', provider: free, privacy: 'may_log' as const, checked: true, ...extra },
      { name: 'paid', provider: paid, privacy: 'no_retention' as const },
    ];

    it('the free answer stands when it passes: the paid step is never called', async () => {
      const free = new FakeProvider(() => answer('free'));
      const paid = new FakeProvider(() => answer('paid'));
      const chain = new ChainProvider(entries(free, paid), { allowMayLog: true });
      const res = await chain.complete(req({ sensitive: false }));
      expect(res.provider).toBe('free');
      expect(res.spend).toEqual([{ provider: 'free', usage: { inputTokens: 1, outputTokens: 1 } }]);
      expect(paid.requests).toHaveLength(0);
    });

    it('a free failure escalates to the paid step; spend lists both billed calls', async () => {
      const free = new FakeProvider([
        new ProviderError('invalid_output', 'twice', {
          usage: { inputTokens: 9, outputTokens: 2 },
        }),
      ]);
      const paid = new FakeProvider([
        { ...answer('paid'), usage: { inputTokens: 5, outputTokens: 1, costUsd: 0.001 } },
      ]);
      const chain = new ChainProvider(entries(free, paid), { allowMayLog: true });
      const res = await chain.complete(req({ sensitive: false }));
      expect(res.provider).toBe('paid');
      expect(res.spend).toEqual([
        { provider: 'free', usage: { inputTokens: 9, outputTokens: 2 } },
        { provider: 'paid', usage: { inputTokens: 5, outputTokens: 1, costUsd: 0.001 } },
      ]);
    });

    it('a checked answer that fails the call check escalates; unchecked entries are not checked', async () => {
      const free = new FakeProvider(() => answer('free'));
      const paid = new FakeProvider(() => answer('paid'));
      const failures: string[] = [];
      const chain = new ChainProvider(entries(free, paid), {
        allowMayLog: true,
        onFailure: (n, e) => failures.push(`${n}:${(e as ProviderError).kind}`),
      });
      const check = () => ['$.items: missing id "a"'];
      const res = await chain.complete(req({ sensitive: false }), { check });
      // the paid answer is not checked (the tools check it), so it is returned
      expect(res.provider).toBe('paid');
      expect(failures).toEqual(['free:invalid_output']);
      expect(res.spend?.map((s) => s.provider)).toEqual(['free', 'paid']);
    });

    it('the free step has its own time budget; a slow free model escalates', async () => {
      const seen: (number | undefined)[] = [];
      const slow = {
        complete: (_r: AiRequest, o?: { timeoutMs?: number }) => {
          seen.push(o?.timeoutMs);
          return Promise.reject(err('network'));
        },
      };
      const chain = new ChainProvider(
        [
          { name: 'free', provider: slow, privacy: 'may_log', timeoutMs: 15_000 },
          { name: 'paid', provider: new FakeProvider(() => answer('paid')) },
        ],
        { allowMayLog: true, deadlineMs: 50_000 },
      );
      expect((await chain.complete(req({ sensitive: false }))).provider).toBe('paid');
      expect(seen).toEqual([15_000]);
      // without an overall deadline the entry budget alone applies
      const plain = new ChainProvider(
        [{ name: 'free', provider: slow, privacy: 'may_log', timeoutMs: 15_000 }],
        { allowMayLog: true },
      );
      await allFailed(plain.complete(req({ sensitive: false })));
      expect(seen[1]).toBe(15_000);
    });

    it('escalate: true and sensitive requests skip the free step; skip() leaves entries out', async () => {
      const free = new FakeProvider(() => answer('free'));
      const paid = new FakeProvider(() => answer('paid'));
      const chain = new ChainProvider(entries(free, paid), { allowMayLog: true });
      expect((await chain.complete(req({ sensitive: false, escalate: true }))).provider).toBe(
        'paid',
      );
      expect((await chain.complete(req())).provider).toBe('paid');
      expect(free.requests).toHaveLength(0);
      // the paid step over its cap: the free answer only, or nothing for a sensitive request
      const skip = (n: string) => n === 'paid';
      expect((await chain.complete(req({ sensitive: false }), { skip })).provider).toBe('free');
      const e = await allFailed(chain.complete(req(), { skip }));
      expect(e.failures.map((f) => [f.provider, f.reason])).toEqual([
        ['free', 'privacy'],
        ['paid', 'skipped'],
      ]);
    });
  });
});
