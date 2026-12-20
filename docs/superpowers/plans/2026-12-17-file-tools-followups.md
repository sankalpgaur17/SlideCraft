# File tools hardening (2026-12-17 to 2026-12-20): follow-ups and rulings

Branch `claude/file-tools`. Scope: Compress, Merge, Split, Clean file, Extract, PDF to PPT
(picture mode), Quality scan; engine pieces in `packages/pptx-core`; stress cases.

## Done

- **Quality scan on slides with thousands of shapes**: overlapping text is found with a sweep by
  left edge and at most 10 pairs are listed per slide, the rest in one "N more pairs" line
  (4,000 stacked boxes: 29 s and 2.4 GB before, 0.65 s after). Near-miss left edges use the same
  sorted sweep.
- **Compress never returns a bigger file**: when the result is not smaller the original bytes
  come back unchanged with `report.alreadySmall` and the summary "This deck is already small
  (1.2 MB). Nothing was changed." Otherwise `report.summary` reads "12 MB to 3.1 MB (74%
  smaller)" (`formatBytes`).
- **Compress keeps text screenshots sharp**: `looksLikeText` (one flat tone over 55% of the
  picture, 2 to 45% strongly contrasting pixels) keeps at least 220 ppi and JPEG quality 0.9, and
  such PNGs are never turned into JPEG (`CompressedImage.sharp`).
- **Merge stores a shared design once**: `appendDeck(target, source, { shareDesigns: true })`
  reuses a target master when the source master is identical (XML apart from layout ids, theme,
  layouts and pictures, compared by content fingerprints, `matchSharedDesigns`). Merge turns it
  on and rebuilds with plain copies if the verifier objects. `report.sharedDesigns` counts them.
  182 of 182 decks merged with themselves shared their design in the stress run.
- **Split one file per slide 2.3x faster** (200 slides: 7.8 s to 3.4 s): `removeSlides` repairs
  links only in parts still reachable instead of reading every removed slide's relationships
  (quadratic); relationship and content type parts reuse the parse cache; part name collapsing is
  memoised.
- **Plain errors with a way forward**: `inspectFile(bytes)` (empty, over 150 MB, PDF, Word,
  Excel, old .ppt, password, damaged; for decks that open: slides, hidden slides, sections,
  macros, notes for macros/.potx/.ppsx/no slides) and `describeFileError(e)` for anything a tool
  throws. No long dashes in any message (tested).
- **Stress**: new hostile cases `template-potx`, `slideshow-ppsx`, `word-document` (refused
  `UNSUPPORTED_FORMAT`); new variant `mergeDecks:self` (the deck merged with itself, so shared
  designs are exercised on every family).

## Rulings (cost if wrong)

- **.pptm**: Clean file (macros on by default) and Merge remove macros and save .pptx; Compress,
  Split and Extract keep the macros as they are (the user's own file, kept faithful). `inspectFile`
  says so. Cost if wrong: a one-line change to strip macros in more tools.
- **.potx / .ppsx** keep their kind in Compress, Split and Clean; Merge saves .pptx.
- Design sharing compares raw part bytes: a master that differs only in an XML comment or
  attribute order is copied, not shared (safe side).
- Text-screenshot detection errs towards keeping quality: a few flat graphics compress less.
- Scan overlap issues per slide are capped at 11 (10 pairs + 1 summary); the score already counts
  at most 3 per rule, so the score is unchanged.

## Still open

- The web pages do not use `inspectFile` / `describeFileError` / `report.summary` /
  `alreadySmall` / `sharedDesigns` yet (builder D owns the pages; additive fields, nothing breaks).
- Custom shows and embedded fonts of appended decks are still not copied (reported as before);
  appended decks whose default text style differs still take the first deck's defaults (reported).
- PDF to PPT: page images still held in memory (page cap unchanged); pdf.js filters skipped in the
  worker (web worker code, not changed here).
- Quality scan rules still not calibrated on real decks (only generated ones).
- `hashBytes` paths in `shared-design.ts` (designs with pictures) are covered only by the stress
  run, not by a unit test.
- Playwright e2e for the file tool pages not re-run on this branch (pages are changing under
  builder D); the compress e2e uses a photo deck, so it still gets a smaller file.
