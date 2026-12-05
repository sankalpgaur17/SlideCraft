# Step 6 (Fix & polish tools) — follow-ups and rulings

Final whole-branch review found 12 items (2 blockers); all fixed on `claude/laughing-gauss-lr6lbc`.

## Deferred

- `deleteShape` still removes the whole `p:timing` when an animation targets a deleted shape
  (narrowing to the referencing nodes deferred: build lists, sequences and triggers interlink).
  Mitigation: no fixer deletes animated shapes — the scan keeps them, and Empty placeholders
  undoes any deletion whose record reports removed animations (test with an unusually written
  `spid`). Undo cascades to later deletions on the same slide; those are then reported as kept.
  Slide numbers & footer does the same for removals: animated footer placeholders are kept
  (scan, else a second pass after the engine's "animations removed" note) and reported as kept/`animated`.
- Stretched images: pictures with `a:fillRect` insets are skipped with a note (not measured).
- Groups without their own `a:xfrm` in `p:grpSpPr`: `setShapeBounds` refuses with `OP_INVALID`;
  Alignment skips them with a note.
- Font sizes: level (master/default/table style) edits are refused while a layout or master
  draws text of its own; the verifier still does not compare layout/master non-placeholder shapes.
- Overflow is an estimate (no font metrics); bent connectors not re-routed; the engine regex
  budget can't interrupt a single `exec` (the web worker timeout does).
- Fixers' TDD order not strict in the original build; screenshots and e2e Chromium only.

## Rulings made during the fix wave (cost if wrong)

- Off-slide shapes are never moved by Make it professional; listed under "Left for review" — a
  shape the user wanted back must be moved by hand.
- Gap equalising only when spreads ≤ 0.1 in; up to 0.5 in left for review.
- Replace re-checks only the selected paragraphs under a 6 s budget (Find keeps 2 s).
- Patterns that do not compile with the `u` flag fail with `INVALID_PATTERN` (no ASCII fallback).
- Colours: text on an unknown backdrop is left for review; a fill mapping is skipped if any text
  over it would drop below AA.

# Step 7 — follow-ups and gaps (chunks A and B, final review fixes)

## Chunk A (4:3 ↔ 16:9, Fix Canva/Google exports)

- `Deck.slideSize` is read at load; inside one edit session it keeps the old value after
  `setSlideSize` (the op reads `p:sldSz` itself).
- Layout/master shapes are still not compared by the verifier; the master/layout refit is covered
  by unit tests only.
- Connectors attached to stretched shapes may keep stale flips (bounds explicit, flips not re-derived).
- ~~Background pictures stretch with the slide~~ fixed in the review wave: stretched picture fills
  (slides, layouts, masters) and background pictures get an even centred crop (`cropForAspect`);
  only theme background pictures (`p:bgRef`) still stretch and are listed for review.
- Box merge and title promotion only for top-level, unrotated text boxes; word boxes on one line
  are only reported. `moveShapeToPlaceholder` not built (template tool held back).
- Decisions: PowerPoint default target sizes; "re-centred" = moved by half the size change; shapes
  never shrink 16:9 → 4:3 (wide content may go off-slide and is listed).

## Chunk B (Accessibility, Brand compliance, Spelling & consistency)

- Accessibility: reading order is a heuristic (title not first in z-order, or an object read
  before one directly above it); no reorder op, report only. Alt text and decorative marking are
  report only (AI alt text later). Latin text without a language gets the deck's most common
  Latin language (else en-US) — a French text in an English deck would be tagged English; Devanagari
  → hi-IN (Marathi/Nepali indistinguishable by script). Mixed-script runs are left for review.
  Header flag only when every first-row cell's fill and run look stay identical.
- Brand compliance: the logo is matched by exact file content (FNV-1a hash); a re-encoded or
  resized logo counts as missing. Theme colours checked: dk1/lt1/dk2/lt2 + accents (neutrals
  allowed by default). Only explicit (non-theme) run/fill/line colours are checked per slide;
  pictures and charts ignored. Fonts compared by effective Latin/script font name. Custom slide
  sizes in a stored kit show as "Any size" in the form. Kit lives in localStorage only.
- Spelling: no dictionary for en-IN (en-GB used) or Hindi (later; none licence-clean ≤ 5 MB on
  npm). Words capitalised mid-sentence, all-caps words and words with inner capitals are never
  spell-checked (names, acronyms, products). Only English (or no-language) paragraphs; notes always
  treated as English. Number/currency/date formats and bullet punctuation are report only (numbers
  are never rewritten). Mixed-spelling pairs come from suffix rules (our/or, ise/ize, yse/yze,
  tre/ter, ogue/og, ence/ense, ll/l, grey/gray) and need both forms in the deck; licence/license
  (noun/verb in British English) can be a false positive. Spelling capped at 150 unknown words;
  nspell suggestions re-ranked by edit distance (no frequency data). Dictionary cached in the worker
  and by the browser HTTP cache (no Cache Storage / offline install).
- Decisions I made: brand report downloads as Markdown; accessibility downloads a deck only when a
  safe fix was made; spelling applies one item per click and re-checks the whole deck after each;
  default English is Indian English.

## Final whole-branch review (16 findings: 3 blockers, 7 should-fix, 6 nits) — all fixed

- Canva merge: only boxes drawn alike (`Deck.shapeStyleKey`: resolved fill/outline, visible
  geometry, effects) with no alt text/links on the boxes that go (`mergeTextBoxesProblem`, also
  enforced by the op); verifier refuses a merge of differently drawn boxes. Chains are left for
  review (`mergeBoxesDiffer`, `mergeAnimated`, `mergeWidths`, `mergeLineSpacing`, `mergeCovered`)
  when the first box is animated, widths differ (unless `wrap="none"`), the line pitch is outside
  1.05–1.5 × size × line spacing (estimate, no font metrics), or another shape between them in
  z-order overlaps.
- Spelling: one-click fixes carry only the match ids of the reported tokens (paragraph + offset),
  re-found at the same position before replacing. Repeated words: English paragraphs only; valid
  doubles (that, had, is, …) and capitalised names ("Bora Bora") are report only.
- 4:3 ↔ 16:9: picture-filled shapes stretch with a crop (`setPictureFit` now also takes a shape
  with its own picture fill); inherited fills are cropped on their layout/master by
  `setSlideSize`; the verifier compares fill crops (`expectedCrops`) and background crops
  (`expectedBackgroundCrops`). A deck already of the target shape (e.g. 10 × 5.63 in 16:9) is
  returned unchanged.
- Accessibility: header flag only when the table style draws no header borders
  (`Deck.tableHeaderBorders`; unknown styles left alone) and fonts/underline/highlight stay;
  kanji-only text in a Japanese deck takes the deck's ja-* language (left for review when the deck
  also has Chinese); a language that would switch the theme script font is left for review.
- Canva: styled font names that are embedded under that name are left for review
  (`fontNameEmbedded`); title promotion pins character spacing, kerning and end-mark sizes and
  compares text effects (a title style adding an outline is refused).
- Nits: is-buffer licence row; brand logo honours `showMasterSp`; spelling buttons have an
  aria-label with the word and slide; `setSlideSize` change records snapshot the tree.
- Still open: line pitch is an estimate (no font metrics); header borders are not modelled, so any
  style header border blocks the flag; a slide placeholder with its own position inheriting a
  picture fill relies on the layout crop matching its own aspect change (true for uniform
  4:3 ↔ 16:9 at the same height).

## Step 7 scoped re-review notes (non-blocking)

- Verifier checks picture crops on slide shapes and slide backgrounds only; layout/master crops are
  checked through the slides that inherit them (a cropped layout shape no slide uses is unverified).
- A picture-filled placeholder that follows its layout gets an explicit (identical) `a:xfrm` from
  `setPictureFit`, detaching it from the layout position.
- Picture-filled shapes inside groups are shifted, never cropped (groups are never stretched).
- Line-box merge pitch check is a 1.05–1.5 × size estimate (no font metrics); errs towards review.
