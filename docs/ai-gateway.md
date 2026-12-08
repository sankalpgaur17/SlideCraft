# AI gateway (`apps/ai-gateway`)

A small Cloudflare Worker that sits between the website and the AI vendors. The browser reads the
deck, sends only the text (or one picture for Alt text) as an `AiRequest`, and gets JSON back; it
validates and applies that JSON itself. The vendor keys live only in the Worker. The gateway stores
nothing and never logs request content (logs only say "provider X failed (kind)").

Code: `apps/ai-gateway` (Worker), `packages/ai-providers` (vendor adapters + provider chain),
`packages/tools/src/ai` (the shared `AiRequest` / `AiResponse` contract, imported as
`@slidecraft/tools/ai`).

## Routes

| Route               | What it does                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `POST /v1/complete` | Body: an `AiRequest` (JSON). Answer: `{ output, usage, model, provider }`.                      |
| `GET /v1/health`    | `{ ok, mode, ready }`; with the right `X-Dev-Token` also `allowMayLog`, `origins`, `providers`. |
| `OPTIONS`           | CORS preflight for allowed origins only.                                                        |

Checks on `POST /v1/complete`, in order: origin, mode, per-IP rate limit, dev token, body size,
request shape, entitlement (pass mode), then the provider chain. The rate limit comes before the
token check, so dev token guesses are limited too (a health call that carries a token counts as
well).

`ready` in the health answer says whether **this caller** may use AI: `closed` never, `dev` only with
the right `X-Dev-Token`, `pass` when the entitlements say so (the stub: never). The website asks
`/v1/health` before it sends any deck text and sends nothing when `ready` is false (the AI check
switch then shows a calm "not switched on yet" line, and the AI tool pages show "coming soon").
Allowed origins get `Access-Control-Expose-Headers: retry-after`, so the browser can wait as
asked on a 429 or 503 (it retries once per batch, then lists what is left under "Need your call").

The gateway gives one request at most `GATEWAY_DEADLINE_MS` (50 s, `@slidecraft/tools/ai`) for all
vendor attempts and repair calls; the browser waits `AI_CALL_TIMEOUT_MS` (65 s), so it never gives
up on an answer the gateway is still producing. One request may ask for at most
`MAX_OUTPUT_TOKENS` (8000, same module); the tools keep every batch within it and list a text too
long for one answer under "Need your call" before any call (long Translate notes are sent by
groups of paragraphs and joined back).

| Status | `error`                   | When                                                                 |
| ------ | ------------------------- | -------------------------------------------------------------------- |
| 402    | `AI_NOT_SWITCHED_ON`      | mode `closed` (the default)                                          |
| 401    | `DEV_TOKEN_REQUIRED`      | mode `dev` without the right `X-Dev-Token` header                    |
| 402    | `PASS_REQUIRED`           | mode `pass` and the caller has no pass (stub: nobody has one yet)    |
| 403    | `ORIGIN_NOT_ALLOWED`      | an `Origin` not on the list (or no origin in `pass` mode)            |
| 429    | `RATE_LIMITED`            | over the per-IP limit (`Retry-After` header)                         |
| 413    | `TOO_LARGE`               | body over the cap (pictures count)                                   |
| 400    | `BAD_JSON`, `BAD_REQUEST` | not JSON, or not a valid `AiRequest` (`details` lists the problems)  |
| 503    | `AI_UNAVAILABLE`          | every provider failed or was skipped (`providers` lists the reasons) |
| 502    | `AI_REQUEST_REFUSED`      | a vendor refused the request itself (for example moderation)         |

Every answer has `Cache-Control: no-store`.

## Must fix before `pass` mode

- **The gateway is a general LLM proxy today.** `system`, `input` and `outputSchema` are chosen by
  the client (`validate-request.ts`), so anyone allowed in (a pass holder, or a script with a
  forged `Origin`) could run any prompt on our models at our cost, up to `MAX_OUTPUT_TOKENS` per
  call. Before `pass` mode: keep the system prompts server-side per `task` (the client sends a
  task and a prompt version id), or at least accept only a hash allow-list of the tools' prompts,
  and add a per-pass token budget. Not exploitable now: `closed` refuses everyone and `dev` needs
  our own token.
- Replace the in-memory rate limit with a Durable Object or the Workers Rate Limiting binding
  (see Environment).

## Modes (`AI_MODE`)

- `closed` (default, also for any unknown value): AI is off, every completion gets 402.
- `dev`: for our own testing on previews. Needs the header `X-Dev-Token` equal to the secret
  `DEV_TOKEN`; works without an `Origin` (curl) and from allowed origins.
- `pass`: for launch. A browser origin is required and `Entitlements.check()` decides. It is a stub
  that denies everyone until payments exist (`src/entitlements.ts`).

## Provider chain

Default `AI_CHAIN=openrouter-free,openrouter`: one key, `OPENROUTER_API_KEY`, covers both steps.

1. `openrouter-free`: OpenRouter's free (`:free`) models. **Privacy `may_log`**: free models may keep
   or train on prompts, so this step is skipped unless the gateway has `ALLOW_MAY_LOG=true` **and**
   the request says `sensitive: false`. Requests are sensitive unless they say otherwise (paid users'
   decks always are). A 429, a daily limit or a removed model (404) counts as quota: the step cools
   down until the daily reset and the chain falls through.
2. `openrouter`: paid OpenRouter. Privacy `no_retention`, enforced per request: every paid call
   sends `provider: { data_collection: 'deny', zdr: true, require_parameters: true }`, so OpenRouter
   only routes to endpoints that neither train on nor retain prompts (zero data retention) and that
   honour the JSON schema. If no endpoint of a model meets that, OpenRouter answers 404 "No endpoints
   found"; the adapter reports `unavailable` and the chain moves on to the next step (no cooldown,
   the provider stays on for other models). Free (`:free`) models do not send these fields.

**OpenRouter account settings (do this once, before switching AI on):** in OpenRouter → Settings →
Privacy, turn off "Enable training and logging" for paid and free models (or leave free models on
only if `ALLOW_MAY_LOG=true` is wanted), turn on "Zero Data Retention endpoints only", and keep
"Input/output logging" (prompt logging in your account) off. The per-request fields above enforce
the same thing for paid calls even if the account setting is changed later; the account setting is
a second guard and also covers the free models' logging.

Optional adapters, used only when listed in `AI_CHAIN` and given their own key: `groq`
(`GROQ_API_KEY`, text only, never sent pictures), `gemini` (`GEMINI_API_KEY`, direct Google API),
`anthropic` (`ANTHROPIC_API_KEY`, direct Anthropic API). `gemini` and `groq` count as **`may_log`**
(free tiers may use prompts; Gemini's unbilled API does) unless you confirm a paid or zero-retention
account with `GEMINI_NO_RETENTION=true` / `GROQ_NO_RETENTION=true`; as `may_log` they never see
sensitive requests.

How the chain behaves (`packages/ai-providers/src/chain.ts`):

- Tries providers in order. On `quota`, `rate_limit`, `overloaded`, `network`, `unavailable` or
  `invalid_output` (after the adapter's own repair call) it moves to the next one.
- Cooldowns: quota until the next daily reset (`QUOTA_RESET_UTC_HOUR`, default 0 = midnight UTC),
  rate limit for the vendor's retry-after or 60 s, overload 30 s (or a longer retry-after).
- `auth` (bad key, unknown model) skips that provider until the Worker restarts.
- `bad_request` stops at once (another vendor would refuse the same request).
- Picture requests (pictures sent, or the Alt text task) only go to providers that support images.
- Cooldowns live in the Worker isolate's memory, so each Cloudflare location keeps its own.

Every adapter asks for JSON with the output schema, validates the answer locally against the full
schema, and makes one repair call with the errors if it is invalid.

### Models (one file: `apps/ai-gateway/src/config.ts`)

| Step              | fast (rewrites, notes)       | strong (judgement, charts)     | Translate                    | Pictures / Alt text                 |
| ----------------- | ---------------------------- | ------------------------------ | ---------------------------- | ----------------------------------- |
| `openrouter`      | `anthropic/claude-haiku-5.5` | `anthropic/claude-haiku-5.5`   | `google/gemini-2.5-flash`    | `google/gemini-2.5-flash`           |
| `openrouter-free` | `google/gemma-4-31b-it:free` | `nvidia/nemotron-3-ultra:free` | `google/gemma-4-31b-it:free` | `nvidia/nemotron-3.5-super-vl:free` |

**The OpenRouter slugs are not verified.** Check each one on https://openrouter.ai/models before
switching AI on (free models in particular come and go). Change them in `config.ts`, or per
environment with the variables below. Task tiers are in `packages/ai-providers/src/tiers.ts`.

## Environment

Plain variables go in `wrangler.jsonc` (`vars`, per environment: environments do not inherit
`vars`). Secrets go in with `wrangler secret put` and never into the repo.

| Name                                                                                               | Kind   | Default / notes                                                                                  |
| -------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------ |
| `AI_MODE`                                                                                          | var    | `closed`                                                                                         |
| `AI_CHAIN`                                                                                         | var    | `openrouter-free,openrouter`                                                                     |
| `ALLOW_MAY_LOG`                                                                                    | var    | `false`; `true` lets `may_log` steps answer `sensitive: false` requests                          |
| `ALLOWED_ORIGINS`                                                                                  | var    | extra **exact** origins, added to `https://slidedeck.in,https://www.slidedeck.in` (no wildcards) |
| `MAX_BODY_BYTES`                                                                                   | var    | `4194304` (4 MB)                                                                                 |
| `RATE_LIMIT_PER_MINUTE`                                                                            | var    | `30` per IP                                                                                      |
| `QUOTA_RESET_UTC_HOUR`                                                                             | var    | `0`                                                                                              |
| `OPENROUTER_MODEL_FAST` / `_STRONG` / `_VISION` / `_TRANSLATE`                                     | var    | override the paid OpenRouter models                                                              |
| `OPENROUTER_FREE_MODEL_FAST` / `_STRONG` / `_VISION` / `_TRANSLATE`                                | var    | override the free models                                                                         |
| `GROQ_MODEL_FAST` / `_STRONG`, `GEMINI_MODEL_FAST` / `_STRONG`, `ANTHROPIC_MODEL_FAST` / `_STRONG` | var    | optional adapters' models                                                                        |
| `GEMINI_NO_RETENTION`, `GROQ_NO_RETENTION`                                                         | var    | `false`; `true` only for a paid / zero-retention account (else the adapter is `may_log`)         |
| `OPENROUTER_API_KEY`                                                                               | secret | the one key the default chain needs                                                              |
| `DEV_TOKEN`                                                                                        | secret | long random string; only for `dev` mode                                                          |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`                                              | secret | only for the optional adapters                                                                   |

Origins: only `https://slidedeck.in` and `https://www.slidedeck.in` are allowed by default. There
is no wildcard (a `*.workers.dev` pattern would trust subdomains we may not own). Add a staging
site as one exact origin: `ALLOWED_ORIGINS` in `wrangler.jsonc`, or for the deploy workflow the
repository variable `AI_GATEWAY_STAGING_ORIGIN` (staging only; checked to be one exact https
origin). Entries with a `*`, a path or anything that is not one origin are ignored. `http://localhost`
is accepted for local tests with `wrangler dev`. `GET /v1/health` with the dev token lists the
effective list.

The rate limit is an in-memory token bucket per isolate (per Cloudflare location), so it is a soft
limit. It is keyed by `CF-Connecting-IP`; under local `wrangler dev` that header can be missing and
all callers then share one bucket (`unknown`). Before opening `pass` mode to paying users, replace it with a Durable Object or the Workers
Rate Limiting binding.

## Deploy (by hand; CI does not deploy the gateway)

Nothing is deployed yet. From `apps/ai-gateway`:

```sh
npx wrangler@4.171.0 login                                   # once
pnpm check:bundle                                            # dry run, no upload
npx wrangler@4.171.0 deploy --env staging                    # slidedeck-ai-staging.<sub>.workers.dev
npx wrangler@4.171.0 secret put OPENROUTER_API_KEY --env staging
npx wrangler@4.171.0 secret put DEV_TOKEN --env staging
```

Then set `AI_MODE` to `dev` in the `staging` vars, deploy again and test:

```sh
curl https://slidedeck-ai-staging.<sub>.workers.dev/v1/health
curl -X POST https://slidedeck-ai-staging.<sub>.workers.dev/v1/complete \
  -H 'content-type: application/json' -H "X-Dev-Token: $DEV_TOKEN" \
  -d '{"task":"tightenText","system":"Shorten each text.","input":{"items":[{"id":"a","text":"This is a very long sentence."}]},"outputSchema":{"type":"object","properties":{"items":{"type":"array"}},"required":["items"]},"maxOutputTokens":200}'
```

Production is the same with `--env production`. The workspace packages are bundled from source
(`alias` in `wrangler.jsonc`), so no build step is needed first. No routes yet: only workers.dev.

## Adding a vendor

1. OpenAI-compatible API: use `OpenAiCompatibleProvider` (`baseUrl`, `jsonMode`, `headers`,
   `extraBody`) or subclass it as `GroqProvider` and `OpenRouterProvider` do. Otherwise subclass
   `JsonProvider` and implement `send()` (one HTTP call returning the answer text, usage and model);
   the base class does model choice, JSON parsing, validation and the repair call.
2. Map the vendor's errors to `ProviderError` kinds (`errorFromStatus` covers the usual statuses).
3. Tests with a mocked `fetch`: success, 429 with retry-after, quota exhausted, 5xx, invalid then
   valid JSON, auth error.
4. Add it to `KNOWN_PROVIDERS` and `buildChain` in `apps/ai-gateway/src/providers.ts` with its
   `privacy` and `supportsImages`, its key and model variables in `config.ts`, and this page.

## Vendor limits and prices

Free-tier limits, rate limits, data retention terms and prices change often and sources disagree.
Check them in each vendor's console (OpenRouter: the model page and your account's privacy
settings) before relying on them, and again before switching `pass` mode on.

## Deploying from GitHub (no local tools)

1. Repository Settings, Secrets and variables, Actions: add `OPENROUTER_API_KEY` (the vendor key) and `DEV_TOKEN` (a long random string only you know). `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are already there from the website deploy.
2. Actions, **Deploy AI gateway**, Run workflow: environment `staging`, mode `closed` first (AI off for everyone), then `dev` to test with your token.
3. The run pushes the secrets to the Worker without printing them and shows the Worker URL in its summary.
4. Keys never go in the repo or in chat. Rotate a key by changing the repository secret and re-running the workflow.

## Website side (`apps/web`)

- **Where the pages call:** `apps/web/ai-gateway.json`, `{ "url": "" }` by default. Empty means AI
  is not switched on: the seven AI pages show "AI tools are coming soon" and call nothing, and
  the CSP allows no AI origin. Set it to the deployed gateway (`https://...`, http only for
  localhost) and rebuild: `next.config.ts` passes it to the browser code as
  `NEXT_PUBLIC_AI_GATEWAY_URL`, and `scripts/finalize-static.mjs` adds exactly that origin to the
  page CSP `connect-src` and to the `/_next/static/*` worker policy in `out/_headers`.
- **Who calls:** the tools' Web Worker (`src/features/ai-tools/gateway.ts`, `GatewayProvider`),
  `POST <url>/v1/complete` with the `AiRequest`, no cookies, no referrer. It never logs. Before its
  first request it asks `GET <url>/v1/health` (with the dev token, if set) and sends **no deck
  text** unless `ready` is true. Not ready (closed, or no or a wrong dev token) shows the calm
  "coming soon" panel, 429 (after one wait for its `Retry-After`) "busy, try again in a minute",
  a network error a plain "couldn't reach our AI"; the file is never changed in those cases. When
  the gateway fails part-way, the answers already received are kept and the rest is listed under
  "Need your call".
- **Dev token (our own testing on previews):** in the browser console on the site,
  `localStorage.setItem('slidedeck.devToken', '<DEV_TOKEN>')`; it is sent as `X-Dev-Token`.
  Harmless in production (a closed or pass-mode gateway ignores it). Remove it with
  `localStorage.removeItem('slidedeck.devToken')`.
- **Test hook:** `localStorage['slidedeck.aiGatewayTest']` points the pages at a gateway on the
  site's own origin only (the e2e tests answer it with `page.route`); any other origin is ignored.
- **Flow:** drop a deck, options, Run (the AI proposes; every answer is checked by the rules),
  review before/after with a tick per item, Apply (only the ticked ones, through `applyAiEdits`
  or the chart ops, verified against the original in the worker), download `<name>-<tool>.pptx`
  with Fixed / Kept on purpose / Need your call and the refused items with their reasons.
- **AI check on the fix and check pages:** Make it professional, Fix fonts, Font sizes, Colours &
  theme, Alignment & spacing, Stretched images, Slide numbers & footer, 4:3 to 16:9, Fix
  Canva/Google exports, Accessibility, Spelling & consistency and Brand compliance have an "AI
  check" switch ("Let our AI decide the unclear items"). It is shown only when a gateway is
  configured (otherwise the pages are rules-only, exactly as before, and call nothing) and
  `GET /v1/health` says it is ready for this browser; when it is not (closed, no or a wrong dev
  token, unreachable) the page shows a calm line instead ("our AI is not switched on yet, so this
  page uses our rules only") and sends nothing. The switch is on by default and remembered in
  `localStorage['slidedeck.aiCheck']` (`off` / `on`). When on, the page sends `gateway` with the
  job and the worker passes an `AiCheckProvider` (`src/features/ai-check/engine.ts`: every
  request `sensitive: true`; after a 402 or network error the rest of the run fails at once; a
  429 is asked again once after its retry-after, at most 10 s, and a second 429 ends the asking)
  to the tool. If the AI
  layer failed, the tool runs again rules-only and the page shows "AI check was not available,
  rules only" instead of an error. Results show "AI looked at N items, kept M", the decisions
  with the AI's reasons (also inside the Fixed / Kept / Left for review groups), for Make it
  professional the AI's summary and the steps it undid, and next to each Spelling item and Brand
  deviation the AI's view (Spelling lists its pick first; the re-check after a change is
  rules-only and keeps the AI's views). The consent line shows only while the switch is on.
