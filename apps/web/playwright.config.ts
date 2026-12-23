import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env['E2E_PORT'] ?? 3100);

/**
 * E2E runs against a production build, so the tests see exactly what ships: static pages, the
 * bundled worker and the engine packages. Two modes:
 * - default: `next build`, then `next start`;
 * - `E2E_STATIC=1`: `pnpm build:static`, then `out/` served like Cloudflare serves it (clean URLs,
 *   404 page, the `_headers` security headers and the per-page CSP) — what is deployed.
 */
const STATIC = !!process.env.E2E_STATIC;
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: STATIC ? 'test-results/output-static' : 'test-results/output',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: STATIC
      ? `node scripts/serve-static.mjs out ${PORT}`
      : `pnpm exec next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    // always a fresh server on the current build: a stale local server must never be tested
    reuseExistingServer: false,
    timeout: 60_000,
    env: { NEXT_TELEMETRY_DISABLED: '1' },
  },
});
