# Quality scan: AI checked, still free (2026-12-16)

## What

The free Quality scan keeps its rules, gains a spelling rule, and then a free AI pass checks the
findings, so the report shows only real problems. Example (user): a rule can flag "OLX" as a
misspelling, but the AI knows it is a company.

1. **Spelling rule** (`packages/tools/src/scan/scan.ts`): `scanDeck(bytes, { speller, variant })`
   adds a `spelling` finding (consistency, low, fix tool Spelling & consistency) per word the
   dictionary does not know, with every slide it is on and up to three suggestions; at most 40
   words. British or American spellings of a known word are not flagged. The dictionary follows the
   deck's language (`scanDictionaryFor`: en-GB for en-GB/en-IN/en-AU/en-NZ/en-IE/en-ZA text, else
   en-US). Without a speller the result is exactly the old one.
2. **AI judgement** (`packages/tools/src/scan/judge-scan.ts`): `judgeScan(bytes, result, { provider })`
   sends the findings of the judgement rules (fonts, sizes, small text, layout, density,
   contrast, colours, spelling) through the shared `judgeItems` machinery, with task `scanJudge`,
   tier `fast` and its own system prompt and kind meanings. Objective rules (file size, macros,
   hidden slides, language, oversized images, TODO notes, empty placeholders, alt text, titles)
   are never sent. A finding the AI keeps (false alarm, deliberate choice, name or term) leaves
   the issues and the score and is listed in `result.dismissed` with the AI's reason;
   `result.ai` says what was looked at. Score and counts are recomputed. If the AI fails before
   answering anything, the rules' result comes back unchanged with `ai.failed`; no AI problem
   ever throws. The Markdown report gets a "Checked by AI" section.
3. **Gateway** (`apps/ai-gateway/src/scan-judge.ts`): `scanJudge` is a public task like Slidey,
   but open in `dev` mode too (no pass, no dev token), its own prompt only (allow-list checked in
   every mode), free models only, never sensitive, per-IP limits (12 a minute, 40 a day) and a
   global daily fuse `SCAN_AI_DAILY_CAP` (3000). Failures and the fuse answer 429 `AI_BUSY`.
   Health answers `scan: true` when the check is open.
4. **Web**: the scan job loads the dictionary (as Spelling & consistency does), scans, then runs
   `judgeScan` when a gateway is configured and open for public tasks (a pass-mode gateway
   without a pass counts as open). No switch: it runs on every scan. Requests are not marked
   sensitive and carry no pass token. The result shows "AI checked N findings, dismissed M",
   a collapsed group "Checked by AI: not a problem" with the reasons, or the calm rules-only
   note when the AI is not available. With no gateway configured the page calls nothing.

## Why

Rules cannot tell a brand from a typo or a deliberate design choice from a slip. The scan is
the free front door of the site, so it should be trustworthy without asking for a pass.

## Limits and cost

At most 120 findings judged per scan, in batches of at most 40 items or 10,000 characters (one to
three calls). Free models only, so the scan costs nothing in model fees; the per-IP limits and
the daily fuse protect the free quota.

## Privacy

The file stays on the device. Only short facts and snippets (at most 200 characters each: the
flagged word with some context, the text of the shape a finding is about) are sent. Free models
may log prompts, so the requests are not marked sensitive; the gateway stores nothing. The page
says: "Your file stays on your device. Short snippets of slide text, such as flagged words, are
sent to our AI to check the findings; it does not store them."

## After merge

Redeploy the AI gateway (`deploy-ai-gateway.yml`, then `check-ai-gateway.yml`): new task
`scanJudge`, the prompt allow-list changed (the Slidey catalogue line for Quality scan changed
too).
