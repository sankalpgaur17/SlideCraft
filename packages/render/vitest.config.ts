import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    // tests run against pptx-core's source, so no prior build is needed
    alias: {
      '@slidecraft/pptx-core/internal': src('../pptx-core/src/internal.ts'),
      '@slidecraft/pptx-core': src('../pptx-core/src/index.ts'),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      // render.ts needs OffscreenCanvas (browser and worker only)
      exclude: ['src/index.ts', 'src/render.ts'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 85 },
    },
  },
});
