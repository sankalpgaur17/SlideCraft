import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@slidecraft/pptx-core/internal': src('../pptx-core/src/internal.ts'),
      '@slidecraft/pptx-core': src('../pptx-core/src/index.ts'),
      '@slidecraft/tools/ai': src('../tools/src/ai/index.ts'),
      '@slidecraft/tools': src('../tools/src/index.ts'),
    },
  },
  test: { include: ['test/**/*.test.ts'], testTimeout: 120000 },
});
