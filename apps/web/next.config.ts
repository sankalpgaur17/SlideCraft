import type { NextConfig } from 'next';
import { AI_GATEWAY_URL } from './scripts/ai-gateway-config.mjs';
import { DICT_DIR, PDFJS_DIR } from './scripts/asset-paths.mjs';

/**
 * `STATIC_EXPORT=1` builds plain files in `out/` (`pnpm build:static`) for serverless static
 * hosting on Cloudflare: every page is prerendered, all processing runs in the visitor's browser.
 * Without it the same app builds for `next start` (local runs and the server-mode e2e).
 */
const staticExport = !!process.env.STATIC_EXPORT;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // `/tools/fix-fonts` → `out/tools/fix-fonts.html`; the host serves it at the clean URL.
  ...(staticExport ? { output: 'export' as const, trailingSlash: false } : {}),
  // Versioned data-file folders (see scripts/asset-paths.mjs), inlined into browser and worker code.
  env: {
    NEXT_PUBLIC_PDFJS_BASE: `/${PDFJS_DIR}/`,
    NEXT_PUBLIC_DICT_BASE: `/${DICT_DIR}`,
    // the AI gateway from ai-gateway.json ('' = AI tools show "coming soon" and call nothing)
    NEXT_PUBLIC_AI_GATEWAY_URL: AI_GATEWAY_URL,
  },
  // The engine packages are TypeScript workspace packages shared with Node; bundle them for the browser.
  transpilePackages: ['@slidecraft/pptx-core', '@slidecraft/tools', '@slidecraft/render'],
};

export default nextConfig;
