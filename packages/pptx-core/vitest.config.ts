import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/env.d.ts', 'src/index.ts'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 90 },
    },
  },
});
