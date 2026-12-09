import { describe, expect, it } from 'vitest';
import { FakeProvider } from '../src/ai/fake-provider.js';
import { RecordingProvider } from '../src/ai/recorder.js';
import type { AiRequest } from '../src/ai/provider.js';

const req = (input: unknown): AiRequest => ({
  task: 'judgeItems',
  system: 's',
  input,
  outputSchema: { type: 'object' },
  maxOutputTokens: 100,
});

describe('RecordingProvider', () => {
  it('carries the inner provider’s deadline; a replay has none (it makes no calls)', () => {
    const deadline = { at: 5, now: () => 1 };
    const rec = new RecordingProvider(Object.assign(new FakeProvider([]), { deadline }));
    expect(rec.deadline).toBe(deadline);
    expect(rec.replay().deadline).toBeUndefined();
    expect(new RecordingProvider(new FakeProvider([])).deadline).toBeUndefined();
  });

  it('replays answers without new calls and counts the requests it could not replay', async () => {
    const inner = new FakeProvider(() => ({
      output: { items: [] },
      usage: { inputTokens: 2, outputTokens: 3 },
      model: 'm',
      provider: 'p',
    }));
    const rec = new RecordingProvider(inner);
    await rec.complete(req({ a: 1 }));
    const replay = rec.replay();
    await expect(replay.complete(req({ a: 1 }))).resolves.toMatchObject({ model: 'm' });
    await expect(replay.complete(req({ a: 2 }))).rejects.toThrow(/not asked in the first run/);
    expect(inner.requests).toHaveLength(1);
    expect(rec.calls).toBe(1);
    expect(rec.failures).toBe(0);
    expect(rec.missed).toBe(1);
  });
});
