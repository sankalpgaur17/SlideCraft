import type { Env } from './config.js';
import { createHandler } from './handler.js';

const handle = createHandler();

/** Cloudflare Worker entry point (module syntax). */
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};
