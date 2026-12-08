import { describe, expect, it } from 'vitest';
import { FakeProvider } from '../src/ai/fake-provider.js';
import { RecordingProvider } from '../src/ai/recorder.js';
import type { AiRequest } from '../src/ai/provider.js';

const req = (input: unknown): AiRequest => ({
  task: 'judgeItems',
  system: 's',
  input,
  outputSchema: { type: 'object' },
});

describe('RecordingProvider', () => {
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
