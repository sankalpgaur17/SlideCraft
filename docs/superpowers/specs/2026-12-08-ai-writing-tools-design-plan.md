# AI gateway + AI writing tools: design and plan (2026-12-08)

User request: build all the AI tools today; the payment model is embedded later.

## Goals

- Seven AI tools, each producing a normal, editable `.pptx` with every change verified: **Tighten text, Tone, Better titles, Alt text, Speaker notes, Translate (10 languages, layout kept), Data to chart**.
- A provider-neutral AI path that works with any vendor; first adapter Claude (Anthropic API). The vendor can change without touching any tool.
- Everything testable today with `FakeProvider`; going live needs only an API key as a Worker secret.

## Provider chain (user decision 2026-12-08: Groq first, then fall back)

The gateway runs a `ChainProvider`: try providers in order; on quota/rate-limit/overload (HTTP 429, 402, 503, "quota", daily-limit errors) or an invalid JSON answer twice, move to the next provider and remember the exhausted one for a cooldown. Each tool/task has a model tier (`fast` for rewrite/notes/alt, `strong` for Translate/Data to chart/judgement). Order and models are configuration (Worker env), not code:

1. **Groq** (OpenAI-compatible API): free-tier open models (GPT-OSS 120B / 20B, Qwen); fastest and cheapest, tiny daily limits, so it is exhausted first.
2. **Gemini Flash-Lite** class: cheap, large free allowance, JSON schema output.
3. **Claude Haiku 5.5**: most reliable structured output; last resort and quality floor.

Vendor facts and prices change and sources disagree: verify limits in each vendor's console before relying on them.

## Non-goals / anti-goals

- No payments, accounts or pass checks today (an `Entitlements` interface is built and stubbed).
- No slide images for the AI yet (render service is separate); Alt text sends the picture itself only.
- Never let the AI edit the file: it proposes JSON, rules validate, the engine applies and verifies. Anti-goal: an open public endpoint anyone can use to spend the API key.

## Approaches

1. **Browser orchestrates, a small Cloudflare Worker proxies AI calls (chosen).** The browser reads the deck (engine in a Web Worker, as today), sends only the text (or one picture for Alt text) to the gateway, gets JSON back, validates and applies it locally. Cheap, serverless, the file never leaves the device, the API key stays on the server.
2. Full server pipeline (upload the deck, run the engine on a server). Rejected: needs file upload, storage, servers, and breaks the privacy promise.
3. Browser calls the vendor directly. Rejected: the key would be public.

## Design

- **Gateway** `apps/ai-gateway` (Cloudflare Worker, TypeScript, wrangler): `POST /v1/complete` takes the existing `AiRequest`, returns `AiResponse`. Vendor adapter behind it (`AnthropicProvider`; model from an env var). Checks origin (slidedeck.in and previews), a size cap, a per-IP rate limit, and `Entitlements.check(request)`. Stores and logs no deck content. Default mode is **closed** (returns 402 "AI is not switched on yet") until payments exist; a `DEV_TOKEN` secret opens it for our own testing on previews. API key = Worker secret `ANTHROPIC_API_KEY`, set by the user in Cloudflare.
- **Engine ops (pptx-core):** `setAltText` (incl. decorative flag), `setNotes` (create/replace speaker notes), `replaceParagraphText` (new text, first-run formatting kept, runs/links/fields handled), `createChart` (native bar/column/line/pie from a table, editable data), plus autofit for translated text.
- **Tool functions (packages/tools)**, each: read text with ids, batch to the AI (small batches, JSON schema), **validate** (numbers/dates/names/currency/URLs unchanged for Tighten, Tone, Better titles, Translate; length limits; language check for Translate; refuse empty/unchanged), apply through ops, verify against the original. Anything failing validation stays unchanged and is listed under "Need your call". Output groups stay Fixed / Kept on purpose / Need your call.
- **Web:** one shared AI tool page shell: drop deck, choose options (tone, target language, which slides), **preview of before/after per item with accept/skip**, apply, download. Plain note: "Your slide text is sent to our AI to do this and is not stored; the file stays on your device." Until the gateway is switched on the page shows "AI tools are coming soon" with the tool fully built. Tool pages move from "Soon" to live when the gateway is on (flag).
- **Tests:** FakeProvider scripted outputs per tool, validator failures, e2e with a mocked gateway; verifier modes extended for notes, alt text and charts.

## Plan (chunks, one final review)

- **A:** engine ops + verifier modes; gateway + adapter + entitlement stub; shared web shell + mocked-gateway e2e.
- **B:** Tighten text, Tone, Better titles, Translate (shared paragraph pipeline).
- **C:** Alt text, Speaker notes.
- **D:** Data to chart (native charts; table-shaped data only, others listed).
- Final whole-branch review, fix wave, scoped re-review; PR; user tests with `DEV_TOKEN` once the key is added.

## Calls made (user can change)

Claude is the first vendor (adapter swappable); gateway ships closed; Translate keeps layout by shrinking text to fit (never resizing shapes); charts only from real tables; consent note on every AI page.
