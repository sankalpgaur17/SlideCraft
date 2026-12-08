# AI tools: follow-ups (2026-12-08)

The review fix wave on the AI tools (B1 to B3, I1 to I7, M1 to M11) left these items open, on purpose. Each item says why it was left open and what to do.

## Must fix before `pass` mode (paying users)

- **Prompts kept on the server, and a token budget for each pass (I7).** The gateway still takes the system prompt, the input and the schema from the client, so it works as a general LLM proxy. Keep each tool's prompt server-side under its `task` and a version id, or use a hash allow-list. Add a token budget for each pass. Details: `docs/ai-gateway.md`, "Must fix before `pass` mode".
- **Rate limiter.** The limiter is in memory and per isolate, and callers without `cf-connecting-ip` share the bucket `unknown` (M11 is documented). Replace it with a Durable Object or the Workers rate limiting binding.
- **Entitlements.** The `pass` stub denies everyone. Wire it to the real pass check, which must also answer `ready` for the health probe.

## Tests

- **Cross-origin end-to-end test (M8).** The e2e mock gateway is same-origin, so the CORS preflight with `x-dev-token` and the worker CSP `connect-src` are covered only by unit tests and the manual finalize check. Add one static-mode e2e that:
  - serves the mock from a second localhost port;
  - sets it through a test-only gateway config.

  This was left out because it needs a second server in the Playwright config for both legs.

- **Make it professional replay misses (M3).** A replay miss is now counted and noted. That path is tested on the recorder only, because no generated deck makes a later step ask differently after an undo. Add a fixture deck where it does.

## Website behaviour

- **When health is checked.** AI tool pages check gateway health only when the user clicks Run, not when the page loads. The AI check on the fix tools probes health once per page load.
- **A busy answer on health.** If health answers busy (429), the AI check is off until the next page load. It shows the calm line and does not retry. Consider retrying once after retry-after.

## Engine

- **Notes fields (M9).** `setNotes` writes plain runs, so slide number and date fields in speaker notes become text. Translate now says so for each slide. A field-preserving notes edit would remove the cause.
