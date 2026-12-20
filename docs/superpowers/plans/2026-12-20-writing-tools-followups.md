# Writing tools hardening: follow-ups (2026-12-20)

Branch `claude/writing-tools` (builder G). Scope: `packages/tools/src/ai-tools`.

## Root causes found

- **Skipped numbered heading** ("1.Unified Health Record Database using Blockchain :"): the AI
  answered "1. ..." (a space after the number) and `checkMarkup` refused it as an added list
  marker, because the source "1.Unified" has no space after the dot. After the repair call the
  item stayed in English under "Need your call". Fixed twice over: the enumerator, trailing colon
  and a bold lead-in are now kept by rule (`segments.ts`: the AI sees only the words, the parts are
  replaced in place with `replaceInParagraph`, so each run keeps its formatting), and
  `checkMarkup` accepts "1. " when the source starts with an enumerator.
- **Garbled word** ("यिफाइड" for "Unified"): a made-up letter-by-letter Devanagari spelling by a free
  model; nothing in the pipeline changes the AI's text. Not detectable for sure by rules. Now: the
  Hindi prompt asks for real Hindi words or the usual spelling of a technical term, or the English
  term kept (listed in "keep"); `checkWellFormed` refuses broken Devanagari, words mixing Latin and
  Devanagari/Arabic letters, U+FFFD and repeats; the deck glossary (terms from earlier answers,
  sent as `settings.glossary`) makes a drifting spelling get asked again; a refused item is retried
  with the failed check and the refused answer quoted. The gateway can escalate to Haiku on these
  repair calls (they carry `previousErrors`).

## Done

- Translate: `checkLeftover` (source words left untranslated; only names with a capital or digit
  may be kept), `checkTranslationLength`, `checkWellFormed`, glossary consistency (asked again
  once, then accepted and noted), kept names listed in the report, `summary`.
- Tighten text and Tone: enumerators and lead-ins kept, names kept and none invented
  (`checkNames`), negation kept (`checkNegation`), prompts with good/bad examples; Tone defaults to
  formal.
- Speaker notes: no invented names (Latin languages except German), default language = the deck's
  language (`deckLanguage`), prompt examples.
- Every AI tool result has a plain `summary`; AI failure says so plainly.
- Prompts and the translate answer schema changed: **run `pnpm gen:allowlist` (apps/ai-gateway)
  at integration and redeploy the gateway.**

## Not done (next)

- Make charts from numbers written as text or lists (tables only today), and a recommended pick
  when several candidates exist.
- Spelling and consistency: one-click "apply the cautious fixes" (double spaces, obvious repeated
  words, AI-confirmed misspellings).
- Stress families for Devanagari/Arabic/CJK/numbered headings/split runs for the writing tools.
- A paragraph whose words are in more than two formats is still rewritten in the first run's
  formatting.
- Translated text keeps the source punctuation outside the words (a trailing ":" stays ":", not
  "：" in Chinese).
