import { defineConfig } from 'vitest/config';
import { alias } from './vitest.shared.js';

// Offline unit tests of the harness (FakeProvider only, never the network).
export default defineConfig({
  resolve: { alias },
  test: { include: ['test/**/*.test.ts'], testTimeout: 60_000 },
});
