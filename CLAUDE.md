# CLAUDE.md — SlideDeck (formerly working name SlideCraft)

Read this first in every session. Keep it updated at the end of each session (status, decisions, next step).

## What we're building

SlideCraft: a website that fixes, cleans and redesigns **existing** PowerPoint decks into clean, professional, still-editable decks. AI reads the whole deck (slide images + structured brief) and decides what to fix and what to keep; a deterministic engine (`pptx-core`) applies and verifies every change.

- Original product context: `docs/slidecraft-context.md`
- Current design (overrides the context where they differ): `docs/superpowers/specs/2026-11-30-ai-fixing-and-pptx-core-design.md`

## Key decisions (log — newest last)

- 2026-11-30: AI in the loop for all fixing tools (rules measure → AI judges → rules apply + verify).
- 2026-11-30: Approach C — deck goes to server, every slide rendered, AI sees full slide + brief. Files deleted within 1 h, never used for training.
- 2026-12-01: No login / no sign-up. Free = quality scan + mechanical (non-AI) tools. All AI tools paid (no free AI try). Guest checkout: email + billing address + pincode at purchase; pass tied to email, browser token + magic link for other devices (max 3). Paid models (one-time, monthly, yearly…) and prices decided later. Supersedes the 2026-11-30 "one free fix + login" assumption.
- 2026-11-30: Tool catalogue revised — see design §2a (4 new fix tools, Clean file = old 12+13, brand compliance kept, bulk slide manager dropped, redesign/summarise/editable OCR later).
- 2026-11-30: Translate — all 10 languages at launch: English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese, Italian.
- 2026-11-30: Step 1 execution — subagent-driven (builder + reviewer per task).
- 2026-11-30: `main` is protected: PR required, status check `ci` required, branch must be up to date, no force pushes.
- 2026-11-30: UX — one click "Make it professional"; review groups: Fixed / Kept on purpose / Need your call.
- 2026-11-30: Test corpus — generated decks only for now (pptxgenjs + hostile fixtures in code). Never commit `corpus/`.
- 2026-11-30: Stack for step 1 — TypeScript, pnpm monorepo, Vitest, fflate, saxes-based order-preserving XML tree.
- 2026-12-02: Principle — rules first, AI only for judgment calls rules can't make (save tokens); minimal user interaction, best output. One AI review call at the end of a fix (built in step 3). AI vendor/models not chosen yet: provider-neutral `AiProvider` interface; decide later.
- 2026-12-01: Step 2 document model — lazy cached model; provenance (`source`) on every resolved value; namespace-aware element/attribute matching (never compare `p:sp`-style qualified names).

- 2026-12-02: Product name **SlideDeck**, domain **slidedeck.in** (user decision; Claude flagged generic-name risks: weak trademark, blends into category in AI answers, existing 'SlideDeck' app). Mitigation: always pair the name with a descriptor ("SlideDeck — all-in-one PowerPoint toolkit"), distinctive logo, consistent entity (same name/handles/schema everywhere). Code package names (`@slidecraft/*`) unchanged for now.
- 2026-12-02: slidedeck.in **purchased** on Hostinger (1 year; renews ~₹899/yr — keep domain auto-renew on). Also took Hostinger email-marketing Starter (free 12 months, then ₹129/mo — review before renewal). Hostinger hosting not used; site hosting to be chosen at launch.

- 2026-12-02: Website v1 design+plan approved: `docs/superpowers/specs/2026-12-02-web-app-v1-design-plan.md` (Next.js + Tailwind in `apps/web`, fixer runs in the browser, universal light/dark toggle, SEO/GEO basics).
- 2026-12-02: Step 4 website v1 (design: `docs/superpowers/specs/2026-12-02-web-app-v1-design-plan.md`): W1 Next.js App Router + Tailwind in `apps/web`; W2 pages `/`, `/tools/fix-fonts`, 404; W3 upload → report + changeable suggested fonts → fix → Fixed / Kept on purpose / Left for review → download `<name>-fixed.pptx`; W4 engine runs in a browser Web Worker (rules-only, no server); W5 universal theme Light/Dark/System, default system, localStorage, no flash; W6 SEO/GEO (titles, canonical on slidedeck.in, OG, JSON-LD, sitemap, robots, static); W7 hosting at launch; W8 refuse > 150 MB / non-PowerPoint, plain error messages.

- 2026-12-03: **AI check on almost every tool** (user): every non-obvious tool gets an AI judgement layer on top of its rules (unsure items, final review); purely mechanical tools (split, merge, extract, compress, clean, PDF→PPT) excepted. Built later, once an AI vendor is chosen; until then rules-only with unsure items left unchanged and listed. "Apply company template" held back until AI is connected.
- 2026-12-03: Steps 6–7 plan: `docs/superpowers/specs/2026-12-03-browser-fix-tools-design-plan.md` (step 6 = Font sizes, Colours & theme, Alignment & spacing, Stretched images, Slide numbers & footer, Find & replace, Make it professional; step 7 = 4:3↔16:9, Canva/Google fix, Accessibility, Brand compliance, Spelling & consistency).

## Non-negotiables

Never modify the original file. Output is native, editable PowerPoint. AI never edits the file; it proposes schema-validated operations. Numbers, dates, names, currency, %, URLs always preserved (automatic check). Unsupported features: preserve, skip, report.

## How we work

- Nothing on the user's machine: all code lives in this GitHub repo; work happens in Claude Code cloud sessions.
- Process (Superpowers skills): brainstorm → design doc approved → writing-plans → test-driven implementation → verification → code review.
- One build step at a time; plan first and wait for user approval; tests first, shown passing before "done".
- **Speed (user, 2026-12-02):** many tools to build this week. Group several tools per step; one short combined design+plan doc; few large build chunks; tests + CI on every push; one final whole-branch review instead of per-task reviews. Ask the user only when the answer changes what gets built.
- Branches: push work-in-progress to the session's `claude/*` branch (containers are ephemeral). `main` only via PR after the user tests and agrees.
- Conventional commits; CI (lint, typecheck, test, build) must be green.
- Keep answers short.
- Run `pnpm install && pnpm test` from repo root; CI job `ci` must be green.

## Status

- Step 1 (`pptx-core` reader/writer) complete on branch `claude/laughing-gauss-lr6lbc`: per-task reviews + final whole-branch review done, all findings fixed. 136 tests passing, ~99% line coverage, CI green. Merged to `main` via PR #1 on 2026-11-30.
- Step 2 (document model + inheritance resolver) complete on branch `claude/laughing-gauss-lr6lbc`: 310 tests passing, 99.48% line coverage; per-task reviews + final whole-branch review done, all blocking findings fixed; merged to `main` via PR #2 on 2026-12-01. Known gaps: non-placeholder text chain unverified against PowerPoint until step 7; text measurement/overflow later; table cell borders later.
- Known gaps (step 1): LibreOffice open-check deferred to step 7; Strict OOXML refused (`STRICT_OOXML`).
- Follow-ups and build rulings: `docs/superpowers/plans/2026-11-30-pptx-core-step1-followups.md` (one item must be fixed before step 3).
- Step 3 (edit engine in `pptx-core/src/ops` + font fixer and provider-neutral AI steps in `packages/tools`) complete on branch `claude/laughing-gauss-lr6lbc`; final whole-branch review done and all blocking findings fixed; merged to `main` via PR #3 on 2026-12-02: pptx-core 396 tests, 99.48% line coverage; tools 66 tests, 98.96% line coverage. Gaps: no AI vendor adapter yet (only `AiProvider` + `FakeProvider`); slide images for the AI need the render step; selectable-font list to verify; planner retry path (`fixFonts` re-plan after a missed target) untested.
- Step 2 follow-ups and rulings: `docs/superpowers/plans/2026-12-01-document-model-resolver-followups.md` (three items handled in step 3).
- Step 3 follow-ups and rulings: `docs/superpowers/plans/2026-12-02-operations-and-font-fixer-followups.md`.
- Step 4 website (`apps/web`, Next 16 + Tailwind 4): v1 (home + Fix fonts in a Web Worker, universal light/dark/system theme, SEO, privacy) + final-review fix wave + v1.1 sidebar layout and plainer style (`docs/superpowers/specs/2026-12-02-web-sidebar-redesign.md`) on branch `claude/laughing-gauss-lr6lbc`; unit + Playwright e2e green in CI; merged to `main` via PR #4 on 2026-12-02. Tool catalogue: `apps/web/src/lib/tools.ts`.
- Step 4 (website v1: `apps/web`, home + Fix fonts in a Web Worker, universal theme, SEO) built on branch `claude/laughing-gauss-lr6lbc`: web unit tests (vitest) + Playwright e2e (against `next build && next start`, run in CI after build; screenshots uploaded as the `web-screenshots` artifact). Notes: web typecheck uses engine sources (`tsconfig.typecheck.json`), the Next bundle uses the built `dist` of the engine packages (Turbopack can't map `.js` imports to `.ts` sources), so `pnpm build` must build packages first (`pnpm -r` does). Inter self-hosted via `next/font` (fetched at build). Final review done; merged via PR #4.

- Step 5 (free file tools + Quality scan: Clean file, Split, Extract, Compress, Merge, Quality scan, PDF → PPT picture mode; design+plan `docs/superpowers/specs/2026-12-03-file-tools-and-scan-design-plan.md`) built on branch `claude/laughing-gauss-lr6lbc` in 3 chunks: engine structure ops + `verifyStructure`, media ops, `createPictureDeck`, `appendDeck`/`setSections`/`verifyMerge` (pptx-core 463 tests, 98.89% lines); tools `cleanFile`/`splitDeck`/`extractContent`/`compressDeck`/`scanDeck`/`mergeDecks` (178 tests, 98.88% lines); web: 7 new live pages sharing one worker (browser image codec, pdf.js 6.5.438 rendering in the worker, data files from `public/pdfjs/`), web unit 49 tests, e2e 49 tests (every output opened + verified, privacy check, screenshots). Gaps: merge keeps duplicate masters when decks share a template; text boxes of appended decks whose presentation default text style differs take the first deck's defaults (reported, accepted by the verifier); custom shows and embedded fonts of appended decks not copied (reported); scan rules not calibrated on real decks; Compress/Merge show no per-image progress; PDF filters (transfer maps, blend SVG filters) are skipped in the worker; screenshots/e2e only in Chromium. Final review done (2 blockers fixed: verifier now compares geometry/fills/images/backgrounds; merge drift and integrity checks tightened) + 11 more fixes (Split 4–5× faster, progress messages, EXIF/ICC-safe Compress, scan false positives, zooms, tracking metadata, PDF memory cap); scoped re-review clean. pptx-core 476 tests, tools 190, web unit 51, e2e 49. Follow-ups: `docs/superpowers/plans/2026-12-03-file-tools-followups.md`. Merged to `main` via PR #5 on 2026-12-03.

- Step 6 (Fix & polish: Font sizes, Colours & theme, Alignment & spacing, Stretched images, Slide numbers & footer, Find & replace, Make it professional; plan `docs/superpowers/specs/2026-12-03-browser-fix-tools-design-plan.md`) built on branch `claude/laughing-gauss-lr6lbc` in 3 chunks: A engine ops (`setFontSize`, `setColour`, `setThemeColours`, `setShapeBounds`, `setPictureFit`, `replaceText`/`replaceInParagraph`, `deleteShape`, `setFooterElements`) + verifier modes + ΔE00; B the six fixers; C `makeProfessional` (8 steps, each verified, failing step skipped and reported, final output verified against the original with the union of the steps' expectations) + empty-placeholder removal + off-slide check + 7 live web pages (home CTA now opens Make it professional; Find & replace runs in a short-lived worker killed after 2 s for runaway regexes). pptx-core 535 tests (98.99% lines), tools 288 (98.9%), web unit 67, e2e 58. Gaps: overflow is an estimate (no font metrics); bent connectors not re-routed; regex budget inside the engine can't interrupt one `exec` (the web worker timeout does); fixers' TDD order not strict (tests written alongside code); screenshots Chromium only. Final whole-branch review done (12 findings, 2 blockers), all fixed: unicode-safe whole words/digits/URLs + `INVALID_PATTERN` + 6 s Replace budget; Colours verified against the plan + every backdrop; shared style levels refused while layouts/masters draw text; footer kinds verified per op; gap spread 0.1 in; off-slide shapes left in place and listed; group `grpSpPr` moves; stretch insets skipped; fixers never remove animations (incl. footer removals, found in the scoped re-review). After fixes: pptx-core 539 tests (98.99% lines), tools 302 (98.89%), web unit 67, e2e 58. Follow-ups: `docs/superpowers/plans/2026-12-03-browser-fix-tools-followups.md`.

## Next step

PR step 6 to `main` after the user tests → step 7 per the plan (4:3↔16:9, Canva/Google fix, Accessibility, Brand compliance, Spelling & consistency). Later: render service (PPT → PDF/images, slide previews, AI sees slides) — brainstorm briefly first. Still open: deploy the site (proposed: Cloudflare Pages now; Cloud Run + R2 later for AI/rendering — not yet confirmed by user); AI plan proposed, not decided: provider chain via `AiProvider` (cheap paid model default, stronger model on validation failure; candidates Groq/DeepInfra/OpenRouter/Claude Haiku 5.5) chosen by a test on real-style slides.
