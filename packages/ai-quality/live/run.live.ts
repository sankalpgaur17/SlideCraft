import { buildChain } from '@slidecraft/ai-gateway/providers';
import { DEFAULT_MODELS } from '../../../apps/ai-gateway/src/config.js';
import { it } from 'vitest';
import { runLive } from '../src/live.js';

// The live run (GitHub Actions, `pnpm --filter @slidecraft/ai-quality live`): the gateway's own
// provider chain in beta mode (free OpenRouter models only), the key from the environment.
it('live AI quality run on free models', async () => {
  await runLive(process.env, {
    chain: (apiKey) => buildChain({ BETA_FREE_ONLY: 'true', OPENROUTER_API_KEY: apiKey }),
    models: { ...DEFAULT_MODELS['openrouter-free'] },
    // straight to the job log as it happens (the test runner holds console output until the end)
    log: (line) => process.stdout.write(`${line}\n`),
  });
});
