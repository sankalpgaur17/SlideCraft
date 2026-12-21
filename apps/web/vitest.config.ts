import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    // unit tests run against the engine sources, so no prior build is needed
    alias: {
      '@slidecraft/pptx-core/internal': src('../../packages/pptx-core/src/internal.ts'),
      '@slidecraft/pptx-core': src('../../packages/pptx-core/src/index.ts'),
      '@slidecraft/render': src('../../packages/render/src/index.ts'),
      '@slidecraft/tools': src('../../packages/tools/src/index.ts'),
      '@': src('./src'),
    },
  },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
