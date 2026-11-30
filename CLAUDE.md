# CLAUDE.md — SlideCraft

Read this first in every session. Keep it updated at the end of each session (status, decisions, next step).

## What we're building

SlideCraft: a website that fixes, cleans and redesigns **existing** PowerPoint decks into clean, professional, still-editable decks. AI reads the whole deck (slide images + structured brief) and decides what to fix and what to keep; a deterministic engine (`pptx-core`) applies and verifies every change.

- Original product context: `docs/slidecraft-context.md`
- Current design (overrides the context where they differ): `docs/superpowers/specs/2026-11-30-ai-fixing-and-pptx-core-design.md`

## Key decisions (log — newest last)

- 2026-11-30: AI in the loop for all fixing tools (rules measure → AI judges → rules apply + verify).
- 2026-11-30: Approach C — deck goes to server, every slide rendered, AI sees full slide + brief. Files deleted within 1 h, never used for training.
- 2026-11-30: Pricing (provisional) — quality scan free, no login; mechanical tools free; one free AI fix per account as working assumption. Overall and per-feature pricing to be decided later.
- 2026-11-30: Tool catalogue revised — see design §2a (4 new fix tools, Clean file = old 12+13, brand compliance kept, bulk slide manager dropped, redesign/summarise/editable OCR later).
- 2026-11-30: Translate — all 10 languages at launch: English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese, Italian.
- 2026-11-30: Step 1 execution — subagent-driven (builder + reviewer per task).
- 2026-11-30: UX — one click "Make it professional"; review groups: Fixed / Kept on purpose / Need your call.
- 2026-11-30: Test corpus — generated decks only for now (pptxgenjs + hostile fixtures in code). Never commit `corpus/`.
- 2026-11-30: Stack for step 1 — TypeScript, pnpm monorepo, Vitest, fflate, saxes-based order-preserving XML tree.

## Non-negotiables

Never modify the original file. Output is native, editable PowerPoint. AI never edits the file; it proposes schema-validated operations. Numbers, dates, names, currency, %, URLs always preserved (automatic check). Unsupported features: preserve, skip, report.

## How we work

- Nothing on the user's machine: all code lives in this GitHub repo; work happens in Claude Code cloud sessions.
- Process (Superpowers skills): brainstorm → design doc approved → writing-plans → test-driven implementation → verification → code review.
- One build step at a time; plan first and wait for user approval; tests first, shown passing before "done".
- Branches: push work-in-progress to the session's `claude/*` branch (containers are ephemeral). `main` only via PR after the user tests and agrees.
- Conventional commits; CI (lint, typecheck, test, build) must be green.
- Keep answers short.
- Run `pnpm install && pnpm test` from repo root; CI job `ci` must be green.

## Status

- Step 1 complete on branch claude/laughing-gauss-lr6lbc, awaiting final review + user approval for PR to main. 124 tests passing; coverage 99.08% lines (97.49% statements, 92.08% branches) for `packages/pptx-core/src`.
- Known gaps: LibreOffice open-check deferred to step 7; Strict OOXML refused (`STRICT_OOXML`); deferred minor findings tracked for step 3 (serializer does not validate mutated text, addPart special names).

## Next step

Step 2 — document model + inheritance resolver (brainstorm first).
