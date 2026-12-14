# AI quality run (free models)

`packages/ai-quality` runs every AI tool (Tighten text, Tone, Better titles, Translate, Alt text,
Speaker notes, Make charts (`dataToChart`), and the AI check on Alignment, Accessibility and Make it
professional) on 11 generated decks. It checks every change with rules, not with an AI judge:
numbers, addresses and names kept, script and length, refusal text, alt text, chart numbers from
the table, engine verification, fit guard, original unchanged. The result is a readable report.
Better titles, Alt text and Accessibility are off the website since 2026-12-14; their code stays
in `@slidecraft/tools` and is still run here.

## The budget (read this first)

The OpenRouter key's free models allow about **50 calls a day in total**. That allowance is
shared with real users of the site (the gateway runs on the same free models), and it resets at
00:00 UTC.

- One live run makes at most **25 calls** by default (input `max_calls`). Retries count. The cap
  is checked before every call.
- When the cap is reached or the daily quota answers `429 free-models-per-day`, the run stops at
  once (never retried) and still writes the partial report. The remaining runs show as skipped.
- Run it **at most once or twice a day**, early in the UTC day, and leave headroom for real users.
- Calls are paced at about 15 a minute, one at a time.
- Translate runs send one or two slides only. On free models a full batch (15 paragraphs) takes
  longer than the gateway deadline of 50 s and fails, so the big Hindi and German batches are
  not run.

## How to run it

The live run never starts on a push. Start it in one of two ways:

- **By hand:** Actions, "AI quality (live, free models)", Run workflow. Inputs:
  - `max_calls` (default 25)
  - `only`: a comma list of tools (`tighten`, `tone`, `titles`, `translate`, `altText`, `notes`,
    `dataToChart`, `aiCheck`, `aiCheck:alignment`) or run ids (`titles@quarterly-review`)
  - `mode`: `all` or `failed-only` (only the runs whose last status in `state.json` was not ok)
- **On a pull request:** add the label `run-live-ai`. Remove it and add it again to run again.

Runs go in value order: one run per tool on its smallest deck first, then the rest. So even a
small budget covers every tool once.

The key comes only from the repository secret `OPENROUTER_API_KEY`. It is never printed or
recorded. Without the secret (or on a pull request from a fork) the job skips with a notice.

Locally, with a key and network access: `OPENROUTER_API_KEY=... pnpm --filter @slidecraft/ai-quality live`
(report in `packages/ai-quality/out/`).

## Results, state and recorded answers

- The `ai-quality-report` artifact holds `report.md` (a table per tool, failed calls, the worst
  examples side by side, a sample of good ones), `results.json`, `state.json` and the refreshed
  fixtures. The job summary shows the table per tool.
- `packages/ai-quality/state.json` (committed) keeps the last status of every run id for
  `failed-only`.
- `packages/ai-quality/fixtures/` (committed, at most 64 KB each) keeps the raw model answers of
  each run: tool, deck, prompt hash, output or error. There are no secrets and no system prompts
  in them. A live run refreshes only the fixtures of the runs it made.
- The job log also carries the new state file and fixtures as `AIQ_FILE` lines. To commit them,
  download the log (`gh api repos/<owner>/<repo>/actions/jobs/<job id>/logs > job.log`) and run
  `node packages/ai-quality/scripts/take-from-log.mjs job.log`.

## Offline tests (normal CI)

Normal CI (`pnpm test`) never calls the network. It replays the recorded answers in `fixtures/`
through the real tools, apply, verify and checks (`test/replay.test.ts`), and tests the harness
with a scripted model. Only this workflow, started by hand or by the label, calls OpenRouter.
