# AI gateway (`apps/ai-gateway`)

A small Cloudflare Worker that sits between the website and the AI vendors. The browser reads the
deck, sends only the text as an `AiRequest`, and gets JSON back; it
validates and applies that JSON itself. The vendor keys live only in the Worker. The gateway never
stores or logs request content (logs only say "provider X failed (kind)"). For passes it keeps, in
Cloudflare D1, only what selling them needs: the buyer's e-mail, plan, expiry, payment reference,
hashes of browser tokens and links, and usage counters (see "Passes" and docs/payments.md).

Code: `apps/ai-gateway` (Worker), `packages/ai-providers` (vendor adapters + provider chain),
`packages/tools/src/ai` (the shared `AiRequest` / `AiResponse` contract, imported as
`@slidecraft/tools/ai`).

## Routes

| Route                        | What it does                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/complete`          | Body: an `AiRequest` (JSON). Answer: `{ output, usage, model, provider }`.                                                                                             |
| `GET /v1/health`             | `{ ok, mode, ready }` (pass mode also `pass`: `active`, `expired` or `none`); with the right `X-Dev-Token` also `allowMayLog`, `origins`, `providers`.                 |
| `OPTIONS`                    | CORS preflight for allowed origins only; allows `content-type, x-dev-token, x-pass-token` in every mode (a pass token sent in `dev` or `closed` mode changes nothing). |
| `/v1/checkout`, `/v1/pass/*` | Passes: checkout, claim, status, links, devices, reset (see "Passes"). Allowed origin required.                                                                        |
| `POST /v1/webhooks/dodo`     | Payment provider deliveries (Standard Webhooks signature; no CORS).                                                                                                    |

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

| Status | `error`                   | When                                                                                                             |
| ------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 402    | `AI_NOT_SWITCHED_ON`      | mode `closed` (the default)                                                                                      |
| 401    | `DEV_TOKEN_REQUIRED`      | mode `dev` (or `pass` on the payments-test gateway) without the right `X-Dev-Token` header                       |
| 401    | `PASS_REQUIRED`           | mode `pass` without a valid `X-Pass-Token` (402 while passes are off)                                            |
| 402    | `PASS_EXPIRED`            | mode `pass`, the pass ended, was refunded or revoked                                                             |
| 403    | `PLAN_TOO_LOW`            | mode `pass`, the task needs `needed` (`max`)                                                                     |
| 429    | `LIMIT_REACHED`           | mode `pass`, the day's runs, tokens or failed calls are used (`limit`: `runs`, `tokens`, `failures`; `resetsAt`) |
| 400    | `PROMPT_NOT_ALLOWED`      | mode `pass`, the system prompt or schema is not one of the tools'                                                |
| 403    | `ORIGIN_NOT_ALLOWED`      | an `Origin` not on the list (or no origin in `pass` mode)                                                        |
| 429    | `RATE_LIMITED`            | over the per-IP limit (`Retry-After` header)                                                                     |
| 429    | `SLIDEY_BUSY`             | task `slidey`: the daily fuse `SLIDEY_DAILY_CAP` is reached, or the free models failed (`Retry-After`)           |
| 429    | `AI_BUSY`                 | task `scanJudge`: the daily fuse `SCAN_AI_DAILY_CAP` is reached, or the free models failed (`Retry-After`)       |
| 413    | `TOO_LARGE`               | body over the cap (pictures count)                                                                               |
| 400    | `BAD_JSON`, `BAD_REQUEST` | not JSON, or not a valid `AiRequest` (`details` lists the problems)                                              |
| 503    | `AI_UNAVAILABLE`          | every provider failed or was skipped (`providers` lists the reasons)                                             |
| 502    | `AI_REQUEST_REFUSED`      | a vendor refused the request itself (for example moderation)                                                     |

Every answer has `Cache-Control: no-store`.

## Slidey (public task `slidey`)

Slidey is the assistant on the website: a visitor says what they want to change and Slidey
recommends tools. Its brain lives in `packages/tools/src/slidey/` (also importable as
`@slidecraft/tools/slidey`: `SLIDEY_TOOLS` catalogue, `recommendTools` offline recommender,
`slideySystemPrompt`, `buildSlideyInput`, `parseSlideyReply`, `askSlidey`, `normaliseQuestion`,
`firstQuestion`, `confidentAnswer`, `SLIDEY_PROMPT_VERSION`). The browser calls
`POST /v1/complete` with task `slidey`; on any refusal or failure (`SLIDEY_BUSY`, `RATE_LIMITED`,
a timeout) `askSlidey` answers from the rules, so the website never depends on the gateway for
Slidey.

- **Public:** in `pass` mode it needs **no pass** and never touches a pass budget (no
  `authorize`, no usage row), even when the browser sends its `X-Pass-Token`. It also needs no dev
  token on the payments-test gateway (it never reaches a paid model). `closed` refuses (402) and
  `dev` needs the dev token, as for every task.
- **Only its own prompt:** in `pass` mode the system prompt and schema must be on the allow-list
  (`slideySystemPrompt` is in `promptCatalogue()`, so `gen:allowlist` covers it); else
  `PROMPT_NOT_ALLOWED`.
- **Small and cheap:** no pictures, `maxOutputTokens` at most 350, `input` at most 6,000
  characters of JSON (about 1,500 tokens: the last 6 turns, 500 characters each; the gateway
  rebuilds the input with `buildSlideyInput`), system prompt at most 12,000 characters (400
  `BAD_REQUEST` or 413 `TOO_LARGE` with `maxChars`). The tier is always `fast` (the `general` free
  model) and the request is not `sensitive` (a visitor's question, no deck).
- **Free models only, always** (user decision): the chain runs as if `BETA_FREE_ONLY=true`
  whatever `BETA_FREE_ONLY` and `AI_CHAIN` say, at launch too. When the free models fail or are
  out of quota (or a vendor refuses), the answer is 429 `SLIDEY_BUSY` (`Retry-After: 60`) and the
  website answers from its rules.
- **Canned answers (no model, no limit):** a first question (the chat holds only that one user
  message) that the rules answer with high confidence gets `confidentAnswer`'s reply
  (`model: "rules"`, zero usage). The confidence rule (`SLIDEY_CONFIDENCE`): at most 12 words, no
  negation word (not, no, don't, without, never, avoid, stop, nor, doesn't), the top tool scores
  at least 1 (weak generic words alone score 0.5) and is not coming soon, and either no other
  tool matched, or the top scores at least 3 and at least 1.5 times the runner-up. Common
  questions (fonts, translate, compress, merge, 4:3, contrast, speaker notes) are
  answered this way; `askSlidey` applies the same rule in the browser before any call.
- **Cache (no model, no limit):** other first questions are cached after a usable model answer:
  the validated answer (`{reply, tools}` after `parseSlideyReply`; unusable answers are never
  cached) under SHA-256 of (`slidey`, the prompt hash, `normaliseQuestion(text)`: lower case,
  punctuation stripped, spaces collapsed) for 14 days, in D1 (`slidey_cache`, migration 0004,
  purged by the daily cron) through the pass service, else in memory per isolate
  (`MemorySlideyCache`, 1,000 entries). A hit answers `model: "cache"` with zero usage. Later turns
  are never cached. The website may also keep the last 50 answers in localStorage keyed by
  `SLIDEY_PROMPT_VERSION` and `normaliseQuestion`.
- **Limits** (`SLIDEY` in `src/slidey.ts`), for model calls only: per IP 10 a minute and 30 a UTC
  day (429 `RATE_LIMITED`, `Retry-After`), then a global daily fuse `SLIDEY_DAILY_CAP` (default 2000) after which every Slidey model request gets 429 `SLIDEY_BUSY` until the next UTC day.
  Counted in D1 through the pass service (fixed windows, HMACed keys) when passes are set up, else
  in memory per isolate (`MemoryWindowLimiter`, soft). Requests refused for their shape use no
  limit.
- Exact-origin CORS as for every route (a browser origin is required in `pass` mode).

## Quality scan AI check (public task `scanJudge`)

The free Quality scan's AI check (`judgeScan` in `@slidecraft/tools`): the page sends short facts
and snippets of slide text about each finding that needs judgement, and the AI says which are
false alarms (a name such as OLX, a deliberate design choice). Code: `src/scan-judge.ts`, sharing
`publicShape` / `publicLimits` / `freeOnlyEnv` with Slidey in `src/slidey.ts`.

- **Public in every open mode**: no pass, and no dev token even in `dev` mode (closed still
  answers 402). It never counts against a pass budget and the pass service refuses it.
- **Its own prompt only, in every mode**: the allow-list is checked even in `dev` mode, because
  anyone may call this task. No pictures; `maxOutputTokens` at most 4,000, `input` at most
  14,000 characters of JSON, system prompt at most 4,000 characters.
- **Free models only** (`freeOnlyEnv`, whatever `BETA_FREE_ONLY` or `AI_CHAIN` say), tier `fast`,
  always sent with `sensitive: false` (free models may log prompts; nothing else changes).
- **Limits** (`SCAN_JUDGE`): an allowed origin, per IP 12 a minute and 40 a UTC day (429
  `RATE_LIMITED`), then the global daily fuse `SCAN_AI_DAILY_CAP` (default 3000, 429 `AI_BUSY`).
  Counted in D1 through the pass service when passes are set up, else in memory per isolate.
- **Failures** of the free models answer 429 `AI_BUSY` with `Retry-After: 60`; the page then
  shows the rules-only report with a calm note.
- `GET /v1/health` answers `scan: true` in `dev` and `pass` mode, so the page knows the check is
  open without a pass or dev token.

## Slide pictures (task `slideEdit`)

For the tools that look at whole slides: the request may carry up to 6 slide pictures (PNG, JPEG,
GIF or WebP, at most 1 MB each before base64; the 4 MB body limit still holds, so send small JPEGs),
runs on the `strong` tier, asks for at most 4000 output tokens and needs Premium in pass mode. Its
prompt is a placeholder (`packages/tools/src/ai-tools/slide-edit.ts`), registered in the allow-list
like every other prompt; the tool that uses the task replaces it, then runs
`pnpm --filter @slidecraft/ai-gateway gen:allowlist` and the gateway is redeployed. Free vision
models answer it first when the request is `sensitive: false`, else Haiku.

## Before `pass` mode (done)

- **No general LLM proxy.** In `pass` mode the gateway accepts only the tools' own prompts: the
  SHA-256 of (task, system prompt, output schema with sorted keys) must be in
  `src/prompt-allowlist.gen.ts`, generated from `promptCatalogue()` in `@slidecraft/tools` (every
  prompt for every option value; the deck text travels in `input` and is never hashed). After
  changing a prompt, a schema or an option: `pnpm --filter @slidecraft/ai-gateway gen:allowlist`
  and commit the file; the test `prompt-allowlist.test.ts` fails while it is out of date, and a
  tools test checks that the prompts the tools really send are all in the catalogue. `dev` mode
  does not check (our own testing).
- **Per-pass budget:** AI runs and tokens per 6 hour usage window and plan, plus a 30 day token
  cap on month and year passes (`src/pass/plans.ts`), reserved before the call and settled with
  the real count.
- **Task shape:** the allow-list also says which model tier each prompt uses and whether pictures
  may go with it (none since 2026-12-14: Better titles and Alt text were taken off the website,
  so their prompts are no longer in `promptCatalogue()` and `pass` mode refuses them; their code
  and the `altText` / `betterTitles` task names stay in `@slidecraft/tools`, the provider tiers
  and `TASK_PLAN`). In `pass` mode the gateway sets the tier itself (the caller's is ignored) and
  refuses pictures with any prompt (`PROMPT_NOT_ALLOWED`).
- **Infographics** (2026-12-15): task `infographic`, tier `fast`, text only, plan Max. The AI only
  maps a slide's paragraphs into an infographic style's slots and may write short labels; every
  answer is checked in the browser (`checkMapping`: text copied exactly, numbers kept) and the
  rules' mapping is used when it fails. Adding the task changed the allow-list: redeploy the
  gateway.
- **Durable rate limits** (D1, fixed windows) per browser on completions and per IP on the open
  pass endpoints and on wrong tokens. The in-memory per-IP bucket stays as a first, cheap limit.

## Modes (`AI_MODE`)

- `closed` (default, also for any unknown value): AI is off, every completion gets 402.
- `dev`: for our own testing on previews. Needs the header `X-Dev-Token` equal to the secret
  `DEV_TOKEN`; works without an `Origin` (curl) and from allowed origins.
- `pass`: for launch. A browser origin and an `X-Pass-Token` of an active pass are required, the
  prompt must be on the allow-list, the plan must cover the task, and the day's limits apply
  (see "Passes"). The browser's `sensitive` flag is kept (absent means sensitive) and
  `BETA_FREE_ONLY` is ignored (the deploy workflow also sets it to false), so a paying user's
  sensitive deck only ever reaches Haiku with no retention. While passes are not set up (no `DB`
  or no `PASS_SIGNING_SECRET`) it denies everyone, as the old stub did.

## Provider chain

User decision 2026-12-17, later the same day (supersedes the free-only rule of PR #60): **free models first, then
`anthropic/claude-haiku-5.5` only when needed; never Sonnet or any other paid model.** Default
`AI_CHAIN=openrouter-free,openrouter`; one key, `OPENROUTER_API_KEY`, covers both steps.

1. `openrouter-free`: OpenRouter's free (`:free`) models. **Privacy `may_log`**: free models may keep
   or train on prompts, so this step only answers requests marked `sensitive: false`, and only with
   `ALLOW_MAY_LOG=true` (set in `wrangler.jsonc`). Each primary model has **three free fallbacks**
   that OpenRouter tries in order (`OPENROUTER_FREE_FALLBACKS` in `config.ts`, sent as `models`):
   text `nemotron-3-ultra` then `glm-5.3`, `gemma-4-31b-it`, `nemotron-3.5-lightning`; pictures
   `nemotron-3.5-super-vl` then `gemma-4-31b-it`, `gemma-4-26b-a4b-it`,
   `nemotron-3-nano-omni-30b-a3b-reasoning`. A 429, a daily limit or a removed model (404) counts as
   quota: the step cools down until the daily reset.
2. `openrouter`: the one paid step, **Haiku 5.5 for every tier, Translate and pictures** (it sees
   images). Privacy `no_retention`, enforced per request with
   `provider: { data_collection: 'deny', zdr: true, require_parameters: true }`. If no endpoint meets
   that, OpenRouter answers 404 "No endpoints found" and the adapter reports `unavailable`.

### Escalation (one call at a time, never in parallel)

Haiku is called only when:

- the request is **sensitive** (absent or `true`): the free step is skipped, Haiku answers directly;
- the free step **failed** (error, quota, all fallbacks down) or **timed out**: when Haiku follows,
  one free attempt (repair call included) gets at most `FREE_STEP_TIMEOUT_MS` = 15 s;
- the free answer **failed a check**: the adapter validates it against the task's `outputSchema`
  and makes one repair call; still invalid, it escalates. Then the gateway's own check
  (`src/answer-check.ts`): when the request sends `items` with ids, the answer may only use those
  ids, each once. A free answer that fails it escalates; Haiku's answer is returned as it is (the
  tools check every answer themselves);
- the tools say an earlier answer **failed their own checks**: they re-ask with `escalate: true`
  (`askItems` and `callValidated` in `packages/tools` do this on their second ask), and the
  gateway skips the free step.

Public free-only tasks (`slidey`, `scanJudge`) and `BETA_FREE_ONLY=true` (staging, outside pass
mode) never reach Haiku; there `escalate` is dropped and the free step keeps the request's whole time.

### Paid spend caps (`src/spend.ts`, D1 table `paid_spend`, migration 0006)

What Haiku cost is summed for all requests per UTC day and UTC month: OpenRouter's `usage.cost`
when the answer has it, else tokens times Haiku's price ($0.10 input / $0.50 output per million
tokens, `HAIKU_PRICE_PER_MTOK`). Free calls cost 0 here (they still count against a pass's usage
window, like every billed call). Over `PAID_DAILY_CAP_USD` (default 1) or `PAID_MONTHLY_CAP_USD`
(default 10) the paid step is skipped: `sensitive: false` requests are answered by the free models,
the others get the usual 503 `AI_UNAVAILABLE` (reason `skipped`, no pass usage kept). A failed D1
read counts as over the cap. Without D1 (dev mode on staging) the fuse lives in the isolate's
memory. `GET /v1/health` with the dev token shows `paidCapReached` (no amounts). Requests in flight
can overshoot a cap a little, so **also set a monthly credit limit on the OpenRouter key**.

Cost estimates at Haiku's price (Rs 85 a dollar): a Tighten text batch (about 3k in, 1k out) is
about Rs 0.07; a heavy Make it professional run with every AI step (about 50k in, 5k out, or 30k
in, 10k out) is about Rs 0.6 to 0.7. The default caps allow about Rs 85 a day and Rs 850 a month.

**OpenRouter account settings (do this once, before switching AI on):** in OpenRouter → Settings →
Privacy, turn off "Enable training and logging" for paid and free models (or leave free models on
only if `ALLOW_MAY_LOG=true` is wanted), turn on "Zero Data Retention endpoints only", and keep
"Input/output logging" (prompt logging in your account) off. The per-request fields above enforce
the same thing for paid calls even if the account setting is changed later; the account setting is
a second guard and also covers the free models' logging. Free models usually need training and
logging allowed for free endpoints; keep it off for paid models.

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
- Picture requests (pictures sent, or the `altText` and `slideEdit` tasks) only go to providers that support images.
- `escalate: true` skips `may_log` steps; the caller's `skip` leaves steps out (the spend cap);
  steps with `timeoutMs` get at most that long; `checked` steps' answers go through the caller's
  `check`. The answer lists every billed call (`spend`).
- Cooldowns live in the Worker isolate's memory, so each Cloudflare location keeps its own.

Every adapter asks for JSON with the output schema, validates the answer locally against the full
schema, and makes one repair call with the errors if it is invalid.

### Models (one file: `apps/ai-gateway/src/config.ts`)

| Step              | fast (rewrites, notes)                   | strong (judgement, charts)               | Translate                                | Pictures / Alt text                 |
| ----------------- | ---------------------------------------- | ---------------------------------------- | ---------------------------------------- | ----------------------------------- |
| `openrouter`      | `anthropic/claude-haiku-5.5`             | `anthropic/claude-haiku-5.5`             | `anthropic/claude-haiku-5.5`             | `anthropic/claude-haiku-5.5`        |
| `openrouter-free` | `nvidia/nemotron-3-ultra-550b-a55b:free` | `nvidia/nemotron-3-ultra-550b-a55b:free` | `nvidia/nemotron-3-ultra-550b-a55b:free` | `nvidia/nemotron-3.5-super-vl:free` |

**The OpenRouter slugs are not verified.** Check each one on https://openrouter.ai/models before
switching AI on (free models in particular come and go). Change them in `config.ts`, or per
environment with the variables below. Task tiers are in `packages/ai-providers/src/tiers.ts`.

## Environment

Plain variables go in `wrangler.jsonc` (`vars`, per environment: environments do not inherit
`vars`). Secrets go in with `wrangler secret put` and never into the repo.

| Name                                                                                               | Kind   | Default / notes                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AI_MODE`                                                                                          | var    | `closed`                                                                                                                                                                                                                                         |
| `AI_CHAIN`                                                                                         | var    | `openrouter-free,openrouter`                                                                                                                                                                                                                     |
| `ALLOW_MAY_LOG`                                                                                    | var    | code default `false`; `wrangler.jsonc` sets `true`: `may_log` steps (free models) answer `sensitive: false` requests first                                                                                                                       |
| `PAID_DAILY_CAP_USD` / `PAID_MONTHLY_CAP_USD`                                                      | var    | `1` / `10`: paid (Haiku) spend per UTC day / month for all requests, then the paid step is skipped                                                                                                                                               |
| `BETA_FREE_ONLY`                                                                                   | var    | `true` (staging): free models only outside pass mode; pass mode ignores it                                                                                                                                                                       |
| `ALLOWED_ORIGINS`                                                                                  | var    | extra **exact** origins, added to `https://slidedeck.in,https://www.slidedeck.in` (no wildcards)                                                                                                                                                 |
| `MAX_BODY_BYTES`                                                                                   | var    | `4194304` (4 MB)                                                                                                                                                                                                                                 |
| `RATE_LIMIT_PER_MINUTE`                                                                            | var    | `30` per IP                                                                                                                                                                                                                                      |
| `QUOTA_RESET_UTC_HOUR`                                                                             | var    | `0`                                                                                                                                                                                                                                              |
| `SLIDEY_DAILY_CAP`                                                                                 | var    | `2000`: Slidey requests per UTC day for everyone, then 429 `SLIDEY_BUSY` (the website answers from its rules)                                                                                                                                    |
| `SCAN_AI_DAILY_CAP`                                                                                | var    | `3000`: Quality scan AI check requests per UTC day for everyone, then 429 `AI_BUSY` (the page shows the rules' report)                                                                                                                           |
| `OPENROUTER_MODEL_FAST` / `_STRONG` / `_VISION` / `_TRANSLATE`                                     | var    | override the paid OpenRouter models                                                                                                                                                                                                              |
| `OPENROUTER_FREE_MODEL_FAST` / `_STRONG` / `_VISION` / `_TRANSLATE`                                | var    | override the free models                                                                                                                                                                                                                         |
| `GROQ_MODEL_FAST` / `_STRONG`, `GEMINI_MODEL_FAST` / `_STRONG`, `ANTHROPIC_MODEL_FAST` / `_STRONG` | var    | optional adapters' models                                                                                                                                                                                                                        |
| `GEMINI_NO_RETENTION`, `GROQ_NO_RETENTION`                                                         | var    | `false`; `true` only for a paid / zero-retention account (else the adapter is `may_log`)                                                                                                                                                         |
| `OPENROUTER_API_KEY`                                                                               | secret | the one key the default chain needs                                                                                                                                                                                                              |
| `DEV_TOKEN`                                                                                        | secret | long random string; `dev` mode (and `pass` on payments-test); one per gateway (below)                                                                                                                                                            |
| `GATEWAY_ENV`                                                                                      | var    | set per environment in `wrangler.jsonc`: `payments-test` asks for the dev token in pass mode too, `production` turns payments off unless `DODO_ENV=live`; missing or unknown is treated as the strictest (test mode refused, dev token required) |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`                                              | secret | only for the optional adapters                                                                                                                                                                                                                   |
| `DB`                                                                                               | D1     | pass database, bound by the deploy workflow (`scripts/with-d1.mjs`)                                                                                                                                                                              |
| `PASS_SIGNING_SECRET`                                                                              | secret | 32+ random characters; passes are off without it                                                                                                                                                                                                 |
| `SITE_URL`                                                                                         | var    | `https://slidedeck.in`; links in e-mails and the checkout return address                                                                                                                                                                         |
| `DODO_API_KEY`, `DODO_WEBHOOK_SECRET`, `DODO_ENV`, `DODO_PRODUCT_IDS`                              | secret | payments (docs/payments.md); checkout answers 503 without them                                                                                                                                                                                   |
| `RESEND_API_KEY`, `MAIL_FROM`                                                                      | secret | e-mails (receipts, links); none are sent without them                                                                                                                                                                                            |
| `OWNER_ALERT_EMAIL`                                                                                | secret | optional: mailed (best effort) when a paid payment makes no pass; every such payment is also stored in the `payment_issues` table                                                                                                                |

Origins: only `https://slidedeck.in` and `https://www.slidedeck.in` are allowed by default. There
is no wildcard (a `*.workers.dev` pattern would trust subdomains we may not own). Add a staging
site as one exact origin: `ALLOWED_ORIGINS` in `wrangler.jsonc`, or for the deploy workflow the
repository variable `AI_GATEWAY_STAGING_ORIGIN` (staging only; checked to be one exact https
origin). Entries with a `*`, a path or anything that is not one origin are ignored. `http://localhost`
is accepted for local tests with `wrangler dev`. `GET /v1/health` with the dev token lists the
effective list.

The per-IP rate limit is an in-memory token bucket per isolate (per Cloudflare location), so it is
a soft limit. It is keyed by `CF-Connecting-IP`; under local `wrangler dev` that header can be
missing and all callers then share one bucket (`unknown`). With passes on, the limits that matter
(per browser, per IP on the pass endpoints, wrong tokens) are kept in D1 and hold everywhere.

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

## Passes

Design: `docs/superpowers/specs/2026-12-09-passes-and-pricing-design-plan.md`; setting up
payments: `docs/payments.md`. Code: `src/pass/` (plans and limits in `plans.ts`, `PassStore` with
a memory and a D1 implementation, `PassService`, routes), `src/payments/` (`PaymentProvider`,
Dodo adapter, Standard Webhooks check, fake), `src/mail/` (`Mailer`, Resend, fake), tables in
`migrations/`.

| Route                          | Body / header                                                                            | Answers                                                                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/checkout`            | `{plan, period, currency, email}`, `X-Pass-Token` (optional: extend this browser's pass) | 200 `{url}`, 400 `BAD_REQUEST`, 429, 503 `PAYMENTS_UNAVAILABLE`                                                                                                      |
| `POST /v1/pass/claim`          | `{session, label?}`                                                                      | 200 `{token, status}`, or 200 `{extended: true, status}` (no token: this browser has the pass already), 202 `{pending}`, 404, 409 `ALREADY_CLAIMED` / `DEVICE_LIMIT` |
| `GET /v1/pass/status`          | `X-Pass-Token`                                                                           | 200 status (also `active: false` when it ended), 401                                                                                                                 |
| `POST /v1/pass/link/request`   | `{email}`                                                                                | always 200 `{ok}` (400 for a malformed address)                                                                                                                      |
| `POST /v1/pass/link/redeem`    | `{token, label?}`                                                                        | 200 `{token, status}` (+ `signedOut` for a manage link), 400 `BAD_LINK`, 409 `DEVICE_LIMIT`                                                                          |
| `GET /v1/pass/devices`         | `X-Pass-Token`                                                                           | 200 `{devices: [{id, label, createdAt, lastSeenAt, current}]}`                                                                                                       |
| `POST /v1/pass/devices/revoke` | `{id}`, `X-Pass-Token`                                                                   | 200 `{ok}`, 404 (not a device of this pass)                                                                                                                          |
| `POST /v1/pass/reset`          | `X-Pass-Token`                                                                           | 200 `{token}` (this browser's new token; the old one stops working)                                                                                                  |
| `POST /v1/webhooks/dodo`       | Standard Webhooks headers                                                                | 200, 401 `BAD_SIGNATURE`, 500 (the provider retries)                                                                                                                 |

- **Claim:** `/v1/checkout` makes a random claim secret, keeps only its HMAC (`link_tokens`, kind
  `claim`, 2 hours, single use) and sends the buyer back to `https://slidedeck.in/pass/welcome?session=<secret>`;
  the HMAC also goes into the payment's metadata. The payment webhook ties the claim to the pass;
  the thank-you page then claims once (202 until the webhook arrived). The page should remove the
  secret from the address bar after reading it (`history.replaceState`).
- **Tokens:** browser tokens and link secrets are 32 random bytes (base64url, 43 characters).
  Browser tokens are stored as SHA-256, link and claim secrets as HMAC-SHA256 with
  `PASS_SIGNING_SECRET`. Links in e-mails put the secret in the fragment (`/pass/connect#t=...`),
  work once and expire (30 minutes; the receipt's connect link 24 hours). A manage link connects
  the browser and signs out all others (for someone with all 3 browsers lost).
- **Limits:** up to 3 browsers per pass (one atomic insert, so racing claims cannot pass it);
  runs and tokens per 6 hour usage window by the plan in force (`LIMITS` in `plans.ts`: Premium 8
  runs and 100k tokens, Max 20 and 250k; a window starts at the first AI use after the last one
  ended, then usage starts again from zero), and for month and year passes a 30 day token cap
  (`MONTHLY_TOKEN_CAP`: 1.5M and 4M, `LIMIT_REACHED` with `limit: "MONTHLY_CAP"`). The status
  shows only a percentage and when the window ends; the cost note is in docs/payments.md.
  Requests of one
  task from one browser within 20 minutes of the run's **first** request are one run (the window
  does not slide, so a long session counts a run every 20 minutes). Before the call the gateway
  reserves an estimate: UTF-8 bytes of the system prompt and input divided by 3, 1600 per
  picture, plus the output budget, at least 1000. A success is charged the provider's reported
  input plus output (the estimate when it reports none). Only providers skipped before any
  request (privacy, disabled, cooldown, unsupported, deadline) give the tokens back, and the run
  when it started one. Every failure after a request went out (an error answer, a refused or
  failed repair call, bad output, a network cut, an unknown error) is billed: the reservation
  stays, or the usage the vendors reported for the calls that were answered (for example the
  first call before a failed repair call) when that is more, and it counts toward 20 such
  failures per pass and day (then 429 `LIMIT_REACHED`, `limit: "failures"`). If recording the
  usage fails after an answer, the answer is still returned (logged `pass: usage not recorded`).
- **Checkouts:** 10 an hour per IP (besides the per-minute IP limit). No limit per address, so
  nobody can block someone's purchase by typing their address.
- **Webhooks:** the signature (`webhook-id`, `webhook-timestamp`, `webhook-signature` over
  `id.timestamp.body`) is checked in constant time, deliveries older or newer than 5 minutes are
  refused, each delivery id is handled once (kept 7 days), and each payment reference once.
  **One pass per purchase:** a purchase extends a pass only when the checkout came from a browser
  connected to that active pass (the checkout's `X-Pass-Token`; the pass id then goes into the
  payment metadata, which only our checkout sets). A matching e-mail alone never binds or extends
  anything, and no answer says whether an address has a pass. The extension is one D1 batch:
  the payment row is inserted only while the pass is active, and the pass is recomputed in SQL
  (`expires_at` = the last end of the time grants, `src/pass/grants.ts`: each paid payment gives
  its plan for its own time, after that plan's earlier time; the plan in force at a moment is
  the highest plan granted then and is worked out per request from the payments), so two
  extensions at once both count. A new pass and its first payment are one batch
  too, and `passes.provider_ref` is unique, so a payment can never make two passes. If the pass
  ended before the payment arrived, the payment makes a new pass. The receipt is marked sent per
  payment; a webhook retried after a failure sends it if it was not sent, never twice.
  A refund marks that payment refunded and recomputes the pass from the payments still standing
  (none left: status `refunded`, browsers signed out). A dispute of any payment revokes the
  whole pass and signs out its browsers.
- **Privacy in logs:** only event names and failure kinds; never e-mails, tokens, ids or content.
  Rate-limit keys are HMACs (no raw IPs or addresses in D1).
- **Daily cron** (`17 3 * * *`): drops old rate-limit rows, run windows, webhook ids and links
  (refund and dispute records, `payment_reversals`, are kept).

### Launch step: a Cloudflare rate-limiting rule in front of `/v1/*`

The durable limits live in D1, so every request to an open endpoint, every wrong token and every
`/v1/health` with a token writes a row before it is refused. A flood from many addresses would
burn D1 writes and slow paying users down. Before `pass` mode goes live, add a rule at the edge
(it refuses before the Worker runs, so it costs no D1 writes):

1. The gateway needs a custom domain on the Cloudflare zone (for example `ai.slidedeck.in`, a
   Workers route or custom domain), since WAF rules do not apply to `*.workers.dev`. Point
   `apps/web/ai-gateway.json` and the Dodo webhook at it.
2. Cloudflare dashboard, the `slidedeck.in` zone, Security, WAF, Rate limiting rules, Create rule:
   when the hostname is the gateway's and the URI path starts with `/v1/` (but not
   `/v1/webhooks/`), counted per IP, about 60 requests per minute (above the per-browser 30 a
   minute plus pass calls), action Block for 1 minute. The free plan allows one such rule.
3. Optionally a second, tighter rule for `/v1/checkout`, `/v1/pass/claim`, `/v1/pass/link/*`
   (about 20 a minute per IP), if the plan allows it.

The D1 counters then only do the per-pass and per-browser work.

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

1. Repository Settings, Secrets and variables, Actions: add `OPENROUTER_API_KEY` (the vendor key) and a dev token per gateway, each a different long random string only you know: `DEV_TOKEN_STAGING` (or the older `DEV_TOKEN`) for staging, `DEV_TOKEN_PAYMENTS_TEST` for payments-test (required there), `DEV_TOKEN_PRODUCTION` only if you ever run production in mode `dev`. A browser keeps the token in localStorage, so one token per gateway means a token saved for staging never opens production. Without its own token, payments-test and production get a random one nobody knows (which also replaces a shared token an earlier deploy uploaded). `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are already there from the website deploy. For passes, also the secrets in docs/payments.md.
2. Actions, **Deploy AI gateway**, Run workflow: environment `staging`, mode `closed` first (AI off for everyone), then `dev` to test with your token. Staging is the gateway the live beta uses: mode `pass` is refused there and it gets no pass or payment secrets. Passes are tested on the separate `payments-test` environment (with a website preview, `AI_GATEWAY_TEST_ORIGIN`) and run for real on `production` (docs/payments.md). With that environment's pass signing secret set the run creates the D1 database `slidedeck-passes-<environment>` if missing and applies the migrations (the Cloudflare API token needs "D1 Edit").
3. The run uploads the secrets together with the code (`wrangler deploy --secrets-file`, so a new version never runs without them; secrets left out stay as they were), never prints them, and shows the Worker URL in its summary.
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
  Canva/Google exports, Spelling & consistency and Brand compliance have an "AI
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

Free first needs the browser to mark a request `sensitive: false` (for decks the user has not marked
private); requests without the flag are sensitive and go straight to Haiku. The fix tools send
`sensitive: true` today.
