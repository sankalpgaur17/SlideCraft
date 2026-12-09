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

## Number checks (from the scoped re-review)

- **Minus signs in Translate are counted, not located (m2).** `checkTranslatedTokens` checks that the translation has as many minus signs as the source, but not on which number. `Loss -5% and gain 6%` to `Perte 5 % et gain -6 %` is accepted (the sign moved to the other number). Tighten and Tone are not affected (they compare ordered tokens). Fix: pair each signed number with its counterpart (same digits, in order where the language keeps it) and compare the sign per number.
- **A bare integer in brackets is not treated as negative (m3).** `PAREN_NEGATIVE` skips `(5)`, by design, so years like `(2024)` and list markers do not count as negatives. `Sales (5)` to `Sales 5` is therefore accepted, and accounting losses such as `(3)` can lose their meaning. Fix: treat a bracketed integer as negative when the slide shows accounting style elsewhere (other bracketed amounts with separators or currency, or a table column of amounts), and require the brackets to stay.

## Run time (R1, fixed)

- The worker stops asking the AI at a soft deadline of 240 s (`AI_SOFT_DEADLINE_MS`) and returns the answered batches, the rest listed as `timeUp` ("ran out of time, run again for the rest"); the 300 s kill of the Fix fonts client and the 180 s silence timeout of the tools client stay as backstops. Open: a call started just before the deadline can still take up to the 65 s call timeout; the gateway's own 50 s deadline keeps it within the kill today. If the call timeout grows, clamp it to the time left.
