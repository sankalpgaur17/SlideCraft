import type { Env } from './config.js';
import { createHandler, type WaitUntil } from './handler.js';
import { passesFromEnv } from './pass/from-env.js';

const handle = createHandler();

/** Cloudflare Worker entry point (module syntax). */
export default {
  fetch(request: Request, env: Env, ctx?: WaitUntil): Promise<Response> {
    return handle(request, env, ctx);
  },
  /** Daily cron (`triggers` in wrangler.jsonc): drops old rate-limit rows, links and webhook ids. */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const service = passesFromEnv(env, {
      now: () => Date.now(),
      log: (m) => console.warn(m),
    });
    await service?.purge();
  },
};
