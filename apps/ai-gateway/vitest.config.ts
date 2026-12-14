import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    // tests (and the wrangler bundle, see wrangler.jsonc `alias`) use the package sources
    alias: {
      '@slidecraft/ai-providers': src('../../packages/ai-providers/src/index.ts'),
      '@slidecraft/tools/ai': src('../../packages/tools/src/ai/index.ts'),
      '@slidecraft/tools/slidey': src('../../packages/tools/src/slidey/index.ts'),
      // the allow-list test reads the tools' prompt catalogue from source
      '@slidecraft/pptx-core': src('../../packages/pptx-core/src/index.ts'),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 90 },
    },
  },
});
