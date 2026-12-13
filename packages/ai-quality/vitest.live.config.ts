import { defineConfig } from 'vitest/config';
import { alias } from './vitest.shared.js';

// The live run (GitHub Actions only): real free models through the gateway's provider chain.
export default defineConfig({
  resolve: { alias },
  test: {
    include: ['live/**/*.live.ts'],
    testTimeout: 3 * 60 * 60 * 1000,
    hookTimeout: 60_000,
  },
});
