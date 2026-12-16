import { test as base, type ConsoleMessage } from '@playwright/test';

export { expect } from '@playwright/test';

const CSP = /Content Security Policy|Content-Security-Policy/i;

/**
 * `test` with an automatic check: any Content-Security-Policy violation reported by the page or
 * one of its Web Workers fails the test. Under `E2E_STATIC=1` the site is served with the real
 * headers and per-page CSP, so every tool is proven to work under the policy that ships.
 */
export const test = base.extend<{ cspGuard: void; pricingBaseline: void }>({
  // the shipped pricing.json has the paywall and payments on; the e2e tests start from the
  // closed state (honoured on localhost only) and opt in with `mockPass({ pricing })`
  pricingBaseline: [
    async ({ page }, use) => {
      await page.addInitScript(() => {
        try {
          localStorage.setItem(
            'slidedeck.pricingTest',
            JSON.stringify({ paywall: 'off', paymentsEnabled: false, earlyBirdEndsAt: null }),
          );
        } catch {
          // no storage: the shipped settings apply
        }
      });
      await use();
    },
    { auto: true },
  ],
  cspGuard: [
    async ({ page }, use) => {
      const violations: string[] = [];
      const onConsole = (m: ConsoleMessage) => {
        if (CSP.test(m.text())) violations.push(m.text());
      };
      page.on('console', onConsole);
      page.on('worker', (w) => w.on('console', onConsole));
      await use();
      if (violations.length)
        throw new Error(`Content-Security-Policy violations:\n${violations.join('\n')}`);
    },
    { auto: true },
  ],
});
