import { fileURLToPath } from 'node:url';

const src = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

/** Every package is used from source, so no build is needed (the gateway has none). */
export const alias = {
  '@slidecraft/pptx-core': src('../pptx-core/src/index.ts'),
  '@slidecraft/tools/ai': src('../tools/src/ai/index.ts'),
  '@slidecraft/tools': src('../tools/src/index.ts'),
  '@slidecraft/ai-providers': src('../ai-providers/src/index.ts'),
  '@slidecraft/ai-gateway/providers': src('../../apps/ai-gateway/src/providers.ts'),
};
