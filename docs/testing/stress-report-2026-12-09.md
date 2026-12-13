# Stress test report (2026-12-09)

Branch `claude/stress-tests`. Harness and corpus in `packages/stress`. Every deck in the corpus went through every tool variant, and LibreOffice rendered the outputs.

## Summary

- **Corpus:** 207 generated decks in 24 families (12 harness families, 66 decks; 12 corpus families, 141 decks). Every deck is seeded and deterministic, and none is a real user deck. The user's real deck was also run, locally only (see "Real deck").
- **Tools:** 66 tool variants cover every engine entry point the website calls: rules, the AI judge with a plausible fake and with a hostile fake, the AI writing tools, translate into 5 languages, and the file tools.
- **Jobs:** 13,662 in total (207 x 66).
  - 11,706 ok.
  - 1,841 refused. Most are the 29 refusal decks x 66 variants, plus the option checks of split.
  - 113 timeouts. 104 of them are the deliberate runaway regex.
  - 2 errors.
- **Render pass:** LibreOffice rendered 2,949 outputs. That is every Make it professional output, plus a 4-per-tool sample for the other tools.
- **Failures after triage:** P0 39, P1 547, P2 189. Of the P0s:
  - 2 are a crash I fixed in this phase (Alignment on 5,000 shapes).
  - The other 37 are real product issues, grouped below into 7 root causes.
- **Clean results.** Every one of these held on every deck:
  - O3: the original was never modified.
  - O2: no corrupt package and no malformed XML.
  - O8: every result was deterministic.
  - O11: no Node API in the engine code that runs in the web worker.
  - No crash in any AI tool, including with the hostile fake provider.
  - Compress changed pixels by at most 0.6%.
  - Stretched images, Colours (rules), Accessibility, Brand, Spelling, Extract, Merge, Split and Picture deck had no failures after triage.

### Top issues (fix first)

1. **P0. 4:3 / 16:9 on portrait and A4 decks moves shapes off the slide.** The title and footer vanish (render 11). The shapes are shifted, not refitted.
2. **P0. Make it professional (and Font sizes / Fix fonts in AI mode) makes slides that already overflow worse.** The fit guard only blocks _newly_ overflowing text, so a box that already overflows can grow further. LibreOffice shows more overlaps and text pushed off the page (renders 3, 6, 7).
3. **P0/P1. Slide numbers & footer places its boxes on top of existing content.**
   - It does not detect a hand-typed page number box, so "2" is drawn over "2".
   - It puts "Company confidential" and the number over a full-width source line at the bottom (render 2).
   - This produced 106 fit failures and 8 render P0s.
4. **P1. Make it professional and Alignment are not idempotent.**
   - Make it professional: on 74 decks, a second run fixes 9 to 109 more items.
   - Alignment: same on 41 decks, because chains keep snapping.
   - A user who clicks twice gets a different deck.
5. **P1. Translate overflows text.** 260 fit failures and 29 render failures. The new text is longer (German, Hindi) or wider (Japanese), and shrink-to-fit does not cover enough.
6. **P1. Find & replace with a catastrophic regex hangs the engine.** 104 of 104 decks. The web worker kill after 2 s already covers this on the site, but the engine has no internal guard.
7. **P1. Very large decks are slow.**
   - Font sizes takes 340 s on a 1,000-row table.
   - Colours takes 141 to 171 s on 5,000 shapes.
   - Make it professional times out at 900 s on the 1,000-row table.
   - 4:3 / 16:9 takes 577 s on 5,000 shapes.

## After fixes (fix wave, 2026-12-10 to 2026-12-13)

The whole corpus was run again with render (`pnpm stress --render --render-sample 4`, 207 decks x 66 variants, 13,662 jobs, 96 min). The two P0s that run still found were fixed afterwards and checked again on their deck (see the last row).

| Severity | Before (triaged) | After (full rerun) | After the last fix |
| -------- | ---------------- | ------------------ | ------------------ |
| P0       | 39               | 2                  | 0                  |
| P1       | 547              | 247                | 246                |
| P2       | 189              | 212                | 212                |

- **P0 render failures: 0** (before: 25 on Make it professional / Font sizes / Fix fonts, 8 on Slide numbers & footer, 2 on 4:3 / 16:9).
- **Of the 246 P1 left:**
  - 104 are the deliberate runaway regex in Find & replace (skipped, covered by the 2 s worker kill on the site).
  - 76 are translated one-line text that now wraps but still fits its box (`moreLines`; overflow and overlap after Translate: 0, before 120 plus 29 render).
  - 32 are Alignment in AI mode not being idempotent, 4 Make it professional in AI mode, 1 Font sizes (AI), 1 Colours (palette).
  - 11 fit findings on 4:3 / 16:9 for the poster and portrait decks: a slide number box (`s1-25`) and the poster title, which the scaled refit squeezes; nothing goes off the slide any more.
  - 5 Fix fonts `role` items reported as left for review but changed through a shared master style (masters-layouts decks), and 1 Canva `splitWords` item; both were there before.
- **The P2 count went up** because idempotence and wrapping findings that were P1 before are now small (they count as P2 below the harness threshold), not because anything new broke.

### What was fixed

| Priority                        | Fix                                                                                                                                                                                                                                                                                               | Commit(s)                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| 1. 4:3 / 16:9 on portrait decks | Content that would leave the new slide is moved and scaled as one block (bars keep their thickness), text shrinks with it                                                                                                                                                                         | `e3b2fcb`                       |
| 2. Fit guard                    | Text that already overflowed counts again when it overflows more; overlaps are measured paragraph by paragraph and count again when they clearly grow; text the estimate cannot judge (vertical, rotated) is an obstacle                                                                          | `725cbf4`, `f38b5e9`            |
| 3. Slide numbers & footer       | Hand-typed page numbers are found and their slides kept; a number or footer that would cover text is left out for that slide (reported); a deck without slides is "nothing to do"                                                                                                                 | `f7c6592`                       |
| 4. Idempotence                  | Alignment keeps shapes that already share an exact edge with another shape, so a second rules run changes nothing (before: 41 decks); Make it professional's second-run extra fixes 2,193 → 1,038 items                                                                                           | `0ca8bc0`                       |
| 5. Translate overflow           | The fit estimate checks every translated box: it shrinks in 5% steps while the text fits worse than before (overflow or overlap), and below `minFontScale` leaves it in the original language (`tooLongToFit`); the estimate breaks Japanese between any characters and measures Devanagari wider | `a7e56ac`                       |
| 6. Huge decks                   | Engine: edits inside one run, shape or paragraph keep the slide model (only that part is re-read), undo of such edits too, and change paths climb parent links; tools: no `push(...list)` on big lists, AI judgements matched by slide and id                                                     | `05e8a81`, `0b117a2`, `6471a0d` |
| 7. Smaller                      | Fix fonts lets a slide number or date field on the theme font follow the theme (no longer pinned while reported as kept); Clean file removing ActiveX controls and their pictures is by design (it is in the report), so the harness no longer counts it as media loss                            | `42a9679`                       |

### Huge decks, before and after

| Tool                         | Deck                     | Before         | After |
| ---------------------------- | ------------------------ | -------------- | ----- |
| Font sizes                   | 1,000-row table          | 340 s          | 10 s  |
| Colours                      | 5,000 shapes             | 141 to 171 s   | 4 s   |
| Make it professional (rules) | 1,000-row table          | timeout, 900 s | 15 s  |
| Make it professional (AI)    | 5,000 shapes             | 154 to 186 s   | 28 s  |
| 4:3 / 16:9                   | 5,000 shapes             | 577 s          | 12 s  |
| 4:3 / 16:9                   | 4,000 boxes on one slide | timeout, 180 s | 6 s   |
| Translate                    | 1,000-row table          | 88 to 152 s    | 3 s   |
| Translate                    | 4,000 boxes on one slide | timeout, 180 s | 32 s  |
| Alignment (AI)               | 5,000 shapes             | timeout, 900 s | 14 s  |

Every tool now finishes the huge decks within the 60 s budget. Normal decks still go over 5 s in a few places (Make it professional on tables-heavy-5 at 5.1 s and hostile-huge-attributes at 8 to 10 s; Find & replace and scan on hostile-repetitive-xml).

### Second fix wave (2026-12-13, after merging `main`)

| Open item                               | Fix                                                                                                                                                                                                                                                                                                                                           | Result                                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Make it professional second run         | After the pass, Fix fonts, Font sizes and Alignment run again on the result (gated against the original; the AI is asked once more only while there is time) until nothing changes. The causes were order effects: a heading role decided only once Font sizes ran, roles changing once captions shrank, a slide number added after Alignment | Second-run extra fixes over the corpus (no huge decks): rules 145 → 15, AI 928 → 33        |
| Alignment in AI mode                    | Edges snap until the slide settles; an approved near miss never moves a shape that already lines up exactly with another on that axis, nor brings its edges within the tolerance of a third shape                                                                                                                                             | Second-run extra fixes with an AI that approves everything: 741 → 36                       |
| 4:3 / 16:9 poster and portrait          | A full-width box with text (a poster's title band) scales with the content instead of keeping its thickness; a box the new size makes smaller (a flattened slide number box) shrinks its text just enough to fit as well as before                                                                                                            | No fit regression on custom-sizes-portrait-4x5 and the academic poster, either direction   |
| Translated one-line text that now wraps | Treated like overflow: the box shrinks in 5% steps (to `minFontScale`), else stays in the original language                                                                                                                                                                                                                                   | Over de and ja on the corpus, 1 more box out of 8,124 is left in the original language     |
| Low-contrast text (new safe fix)        | Accessibility (`fixContrast`, on by default, a switch on the page) gives text below 4.5:1 (3:1 large) on a known backdrop the nearest (ΔE00) theme or neutral colour that reaches it; only the text colour changes, verified, reported; logos (named so, or grouped with a picture) and text on pictures are left alone                       | 337 shapes fixed across the corpus, 0 low-contrast issues left; a second run fixes nothing |

Tests: `packages/stress/test/fixes.test.ts` (each fix on its corpus decks), `packages/tools/test/accessibility.test.ts` (contrast), web unit and e2e updated for the third Accessibility switch.

#### Subset re-run (not the full corpus)

The user asked to skip the full 13,662-job run. Re-run with the final code:

| Run                                                                                           | Jobs | P0  | P1  | P2  |
| --------------------------------------------------------------------------------------------- | ---- | --- | --- | --- |
| Make it professional (rules, AI) and Alignment (rules, AI), 2 decks per family, render 2/tool | 192  | 2   | 0   | 2   |
| 4:3 / 16:9 both ways, custom-sizes and legacy-4x3 (render 2/tool) plus the academic poster    | 24   | 0   | 0   | 0   |
| Translate de and ja, 1 deck per family, render 2/tool                                         | 48   | 0   | 0   | 1   |
| Accessibility (rules, AI), 2 decks per family                                                 | 96   | 0   | 0   | 0   |
| The idempotence cases from the report (5 decks x 4 variants)                                  | 20   | 0   | 0   | 5   |
| **Total**                                                                                     | 380  | 2   | 0   | 8   |

- **The 2 P0** were one deck (messy-mixed-fonts-2, Make it professional rules and AI): in LibreOffice a grey card already covers the body text in the original; Font sizes takes the body from 24 to 20 pt and more words run under the card (overlapping words 4 → 11 on slide 9). Not caused by this wave (same with the old code after merging `main`).
- **Fixed after the run:** the fit guard now counts the characters of each paragraph that lie under another shape's box (`covered` in `fitSnapshot`); a paragraph with clearly more characters under a card that already covered it (more than 10% and 2 characters) is an overlap regression, so Font sizes leaves that box for review and Make it professional's gate does the same. Re-run of messy-mixed-fonts-1/2/3 x Make it professional and Font sizes (rules, AI), with render, 12 jobs: P0 1, P1 0, P2 1. The P0 left is Make it professional AI on slide 9, overlapping words 4 → 6 (was 4 → 10), the render looks like the original; the P2 is Font sizes AI on a slide that already overflowed.
- **P2:** Make it professional over the 5 s budget on 12 to 14 slide decks (5.4 to 6.9 s, the settle pass costs time), and Alignment on contest-5-cards fixes 5 more on a second run (gaps evened out after snaps).
- **Harness:** the honesty fingerprint of a shape now includes its runs' text colours (the contrast fixes were counted as "fixed but unchanged").
- **Not re-run:** the other 55 tool variants, the rest of each family, the 104 runaway-regex jobs (expected), huge decks, and the real deck.

### Third fix wave (2026-12-13, user: fix every open item)

| Item                                                                                                           | Fix                                                                                                                                                                                                                                                                             | Check                                                                                        |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Words under a card that already covered text (messy-mixed-fonts-2, Make it professional AI 4 → 6)              | The fit guard no longer trusts its estimate there: when two boxes already overlap, any change to either one's box or text lines is an overlap regression for the shape that changed, so the step leaves that box for review                                                     | `fit.test.ts`; re-run below: P0 0 on the deck                                                |
| Make it professional 5 to 7 s on 6 to 14 slide decks                                                           | Each step reopened the previous output and parsed every part again: parsed XML is now reused by content (a copy per package, `parseXmlBytesCached`) and inflated parts by their compressed bytes; the settle pass is skipped when the first pass changed nothing                | Single run 1.0 to 2.2 s (was 2.9 to 3.8 s); in the 4-worker re-run at most 2.5 s (was 6.9 s) |
| Alignment moves shapes on a second run (contest-5-cards: 5)                                                    | Snaps and gap evening run as whole passes on their own result, as a second run would, until nothing moves; only the last pass's questions are asked                                                                                                                             | `fixes.test.ts`: second run moves nothing (rules and AI)                                     |
| 4:3 / 16:9 on poster and portrait: footer or slide number flush with the edge, a thick band kept its thickness | Content near an edge (within 10% of the slide) keeps its margin's share of the new slide; only a thin bar (at most 3% of the slide) keeps its thickness                                                                                                                         | `fixes.test.ts`: no edge shape ends nearer its edge, no shape takes 1.5x its share           |
| Translate calls near the gateway's 50 s limit                                                                  | At most 12 paragraphs and 2,400 characters of item JSON per call (about 1,500 input tokens at most), asked one after another; a chunk that fails leaves only its own items unchanged and listed (`aiUnavailable`), the rest is still translated; the review screen is unchanged | `ai-translate.test.ts`: chunk sizes, a failed middle chunk                                   |

Re-run of the touched cases with render (12 decks x Make it professional, Font sizes, Alignment (rules, AI), 4:3 and 16:9, Translate de and ja; 120 jobs): P0 2, P1 3, P2 1. Make it professional, Font sizes and Alignment: no failure. The rest is listed below; none comes from this wave (the 4:3 ones fail the same with the old 4:3 code).

### Fourth fix wave (2026-12-13, the items the third wave left open)

| Item                                                                       | Fix                                                                                                                                                                                                                                                                                                                                                                                                              | Check                                                                                                                                                       |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 16:9 to 4:3 on messy-mixed-fonts-2 and -5 (P0, words 4 to 11 under a card) | The cause was placement, not wrapping: the body box stretched down while the card on it was re-centred on its own, so it landed on other lines. A text box sitting on a stretched text box now keeps its distance from that box's top (its lines stay where they were). The fit guard judges overlapping boxes in each other's frame, so moving both together (a new slide size) is not a change                 | `fixes.test.ts`: no fit regression on both decks, both directions                                                                                           |
| Translate ja on messy-mixed-fonts-2 (slide 4: 12 to 24 words under cards)  | The fit estimate cannot vouch for a new script's line breaks under a card, and LibreOffice draws a box shrunk by autofit at full size. Text in a box that overlaps another box (and the box lying on it) now stays in the original language, listed as "wouldOverlap"; the Translate fit gate counts any growth in characters under another box                                                                  | `ai-translate.test.ts`: under a card kept, the same text away from it translated                                                                            |
| A second run of the AI judge changing a few items                          | Font sizes with the AI now runs again on its own result with the AI's answers replayed (no new call), until nothing changes; a run that would change an item the AI chose to keep, fail verification against the original, or make text fit worse is dropped (`settleRuns`). Make it professional's settle pass also includes Colours (a slide number added at the end got its colour changed on the second run) | `fixes.test.ts`: Font sizes AI on messy-mixed-fonts-3 and Make it professional AI on messy-mixed-fonts-3 and contest-5-cards change nothing on a second run |

Re-run of those cases with render (messy-mixed-fonts-2, -3, -5 and contest-5-cards x 4:3, 16:9, Translate ja and de, Font sizes AI, Make it professional rules and AI; 28 jobs): P0 0, P1 0, P2 0, and no second-run changes.

Translate now asks at most 12 items per call, so the gateway's prompt allow-list was regenerated: the AI gateway must be deployed again with this change.

### Still open

- Find & replace runaway regex inside the engine (covered by the 2 s worker kill on the site; the CodeQL alert is dismissed by the user).
- Not re-run: the full corpus (only the touched cases above).

## How to run

```
pnpm install
pnpm stress                                   # whole corpus, every tool, no render
pnpm stress --render --render-sample 4        # plus LibreOffice render: all of Make it professional, 4 per other tool
pnpm stress --family dense-text --tool makeProfessional --render
pnpm stress --case finance-numbers-5 --tool fixFooter:all --render
pnpm stress --resume --out out/full           # continue an interrupted run
STRESS_EXTRA_DECKS=/path/a.pptx,/path/b.pptx pnpm stress --family local --render   # local decks, never committed
pnpm --filter @slidecraft/stress test         # small smoke subset, no soffice
```

- **Flags:**
  - `--family`, `--tool` (name or `name:variant`, comma lists), `--case`, `--limit`;
  - `--jobs` (default: CPU count);
  - `--render`, `--render-tools`, `--render-sample`;
  - `--out` (default `packages/stress/out`, git-ignored), `--resume`.
- **Outputs:**
  - `results.jsonl`: one line per job;
  - `run.json`;
  - `report.md`;
  - the saved outputs, PDFs and PNGs under `files/` and `png/`.
- **Run time:** the full run with render took 94 min on 4 cores (`--jobs 4`).
- **Requirements:** the render pass needs `soffice`, `pdftotext` and `pdftoppm`.

### How the harness works

- **Child processes:**
  - Each job runs in a forked child, one job at a time. A job that runs out of time is SIGKILLed.
  - Children are recycled after 60 jobs.
  - The time limit is 180 s per job, 900 s for decks tagged `huge`, and 30 s for the runaway regex.
- **How tools are called:** the same way the web engine calls them (`apps/web/src/features/file-tools/engine.ts`).
- **AI fakes:** the AI tools use a scripted `FakeProvider` with two moods.
  - "plausible" keeps tokens and pseudo-translates by script.
  - "hostile" drops digits, invents ids and returns bad types.
- **Oracles O1 to O11** are as defined in the brief. Notes:
  - O7 (idempotence) and O8 (determinism) are skipped after a first run of 20 s or more.
  - O6 converts with LibreOffice in its own profile per batch, then compares `pdftotext -bbox-layout` word boxes. A word is overlapping when it covers more than 30% of the smaller box; off-page words are counted too. Pages are compared with a tolerance of 1.
  - Near-identical tools also get a pixel diff at 12 dpi, flagged above 4%.

## Totals

The numbers below are after the rerun of the tools whose harness false positives I fixed (see "Harness false positives"). LibreOffice failures from the full run are included. The 7 `convertFailed` rows for the 1,000-row table are counted here but are harness timeouts (see the P0 triage), so the triaged P0 total is 46 - 7 = 39.

### Per tool

| Tool                           | Jobs | OK  | Refused | Error | Timeout | P0  | P1  | P2  |
| ------------------------------ | ---- | --- | ------- | ----- | ------- | --- | --- | --- |
| betterTitles:hostile           | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| betterTitles:plausible         | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| changeTone:hostile             | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| changeTone:plausible           | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| checkAccessibility:ai          | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| checkAccessibility:rules       | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 1   |
| checkBrand:ai                  | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| checkBrand:other               | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| checkBrand:self                | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| checkSpelling:ai               | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| checkSpelling:dict             | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| cleanFile:all                  | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 1   |
| cleanFile:default              | 207  | 183 | 24      | 0     | 0       | 1   | 1   | 1   |
| compressDeck:balanced          | 207  | 183 | 24      | 0     | 0       | 1   | 0   | 0   |
| compressDeck:best              | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| compressDeck:smaller           | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| convertSlideSize:ai            | 207  | 183 | 24      | 0     | 0       | 0   | 4   | 0   |
| convertSlideSize:to16x9        | 207  | 183 | 24      | 0     | 0       | 3   | 6   | 0   |
| convertSlideSize:to4x3         | 207  | 182 | 24      | 0     | 1       | 6   | 11  | 0   |
| createPictureDeck:media        | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| dataToChart:hostile            | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| dataToChart:plausible          | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| extractContent:markdown        | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| findReplace:plain              | 207  | 182 | 25      | 0     | 0       | 2   | 0   | 7   |
| findReplace:regex              | 207  | 182 | 25      | 0     | 0       | 0   | 0   | 28  |
| findReplace:runaway            | 207  | 73  | 30      | 0     | 104     | 0   | 104 | 0   |
| fixAlignment:ai                | 207  | 182 | 24      | 1     | 0       | 1   | 36  | 5   |
| fixAlignment:rules             | 207  | 182 | 24      | 1     | 0       | 1   | 11  | 9   |
| fixCanvaExport:ai              | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 1   |
| fixCanvaExport:rules           | 207  | 183 | 24      | 0     | 0       | 1   | 0   | 1   |
| fixColours:ai                  | 207  | 183 | 24      | 0     | 0       | 0   | 1   | 1   |
| fixColours:map                 | 207  | 183 | 24      | 0     | 0       | 0   | 1   | 0   |
| fixColours:palette             | 207  | 183 | 24      | 0     | 0       | 0   | 2   | 5   |
| fixFontSizes:ai                | 207  | 183 | 24      | 0     | 0       | 4   | 1   | 4   |
| fixFontSizes:rules             | 207  | 183 | 24      | 0     | 0       | 0   | 1   | 7   |
| fixFonts:ai                    | 207  | 183 | 24      | 0     | 0       | 2   | 4   | 1   |
| fixFonts:rules                 | 207  | 183 | 24      | 0     | 0       | 0   | 9   | 1   |
| fixFooter:add                  | 207  | 182 | 25      | 0     | 0       | 0   | 35  | 0   |
| fixFooter:ai                   | 207  | 182 | 25      | 0     | 0       | 1   | 25  | 0   |
| fixFooter:all                  | 207  | 182 | 25      | 0     | 0       | 8   | 45  | 0   |
| fixFooter:remove               | 207  | 182 | 25      | 0     | 0       | 0   | 1   | 0   |
| fixStretchedImages:ai          | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| fixStretchedImages:noPpi       | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| fixStretchedImages:rules       | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| generateAltText:hostile        | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| generateAltText:plausible      | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| generateSpeakerNotes:hostile   | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| generateSpeakerNotes:plausible | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| makeProfessional:ai            | 207  | 182 | 24      | 0     | 1       | 6   | 6   | 68  |
| makeProfessional:ai-hostile    | 207  | 182 | 24      | 0     | 1       | 0   | 9   | 24  |
| makeProfessional:rules         | 207  | 182 | 24      | 0     | 1       | 6   | 3   | 23  |
| mergeDecks:withClean           | 207  | 181 | 26      | 0     | 0       | 0   | 0   | 0   |
| scanDeck:default               | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 1   |
| spellFix:first                 | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| splitDeck:each                 | 207  | 181 | 26      | 0     | 0       | 0   | 0   | 0   |
| splitDeck:every3               | 207  | 182 | 25      | 0     | 0       | 0   | 0   | 0   |
| splitDeck:ranges               | 207  | 124 | 83      | 0     | 0       | 0   | 0   | 0   |
| splitDeck:sections             | 207  | 2   | 205     | 0     | 0       | 0   | 0   | 0   |
| tightenText:hostile            | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| tightenText:plausible          | 207  | 183 | 24      | 0     | 0       | 2   | 0   | 0   |
| translateDeck:ar               | 207  | 182 | 24      | 0     | 1       | 0   | 31  | 0   |
| translateDeck:de               | 207  | 182 | 24      | 0     | 1       | 0   | 46  | 0   |
| translateDeck:fr               | 207  | 182 | 24      | 0     | 1       | 1   | 25  | 0   |
| translateDeck:fr-hostile       | 207  | 183 | 24      | 0     | 0       | 0   | 0   | 0   |
| translateDeck:hi               | 207  | 182 | 24      | 0     | 1       | 0   | 55  | 0   |
| translateDeck:ja               | 207  | 182 | 24      | 0     | 1       | 0   | 74  | 0   |

### Per family

| Family                | Decks | Jobs | P0  | P1  | P2  |
| --------------------- | ----- | ---- | --- | --- | --- |
| animations-media      | 6     | 396  | 0   | 8   | 4   |
| canva-export          | 10    | 660  | 0   | 16  | 4   |
| charts-native         | 5     | 330  | 0   | 10  | 0   |
| cjk                   | 5     | 330  | 1   | 1   | 2   |
| corporate-clean       | 6     | 396  | 0   | 32  | 6   |
| custom-sizes          | 6     | 396  | 4   | 24  | 9   |
| dense-text            | 6     | 396  | 12  | 46  | 7   |
| devanagari-mixed      | 5     | 330  | 0   | 0   | 2   |
| finance-numbers       | 6     | 396  | 3   | 30  | 13  |
| google-slides-export  | 8     | 528  | 0   | 14  | 17  |
| groups-transforms     | 8     | 528  | 1   | 9   | 2   |
| hostile               | 38    | 2508 | 1   | 52  | 12  |
| images-heavy          | 6     | 396  | 0   | 6   | 1   |
| language-mix          | 8     | 528  | 0   | 2   | 1   |
| legacy-4x3            | 5     | 330  | 0   | 15  | 13  |
| masters-layouts       | 9     | 594  | 1   | 53  | 9   |
| messy-mixed-fonts     | 6     | 396  | 8   | 54  | 30  |
| notes-hidden-sections | 9     | 594  | 0   | 9   | 9   |
| real-world-patterns   | 17    | 1122 | 2   | 80  | 34  |
| rtl-arabic-hebrew     | 5     | 330  | 0   | 0   | 1   |
| smartart-ole-embedded | 9     | 594  | 1   | 6   | 1   |
| tables-heavy          | 5     | 330  | 0   | 10  | 2   |
| text-boxes-only       | 10    | 660  | 3   | 45  | 8   |
| tiny-huge             | 9     | 594  | 9   | 25  | 2   |

## Failures by root cause

Every repro command runs from the repo root, as `pnpm --filter @slidecraft/stress stress ...`, shortened below to `stress ...`. Add `--render` to get the PDF and PNG under `packages/stress/out/files/<deck>/`.

### R1. 4:3 / 16:9 shifts shapes on portrait and very tall decks instead of refitting (P0)

- **Oracles:** O5 offSlide (6 jobs, P0), O6 overlap (3, P0), O5 overflow/overlap/moreLines (11, P1), O10 keptChanged (8, P1).
- **Decks:** custom-sizes-a4-portrait, custom-sizes-portrait-4x5, real-world-patterns-academic-poster. Overlap also on messy-mixed-fonts-5, dense-text-5 and smartart-ole-embedded-alternate-shapes (to 4:3).
- **What happens:**
  - Converting a portrait deck to 16:9 keeps the shapes at their size and moves them up. The title, which sat near the top, and the footer end up outside the slide.
  - On landscape A4 and 21:9 decks, shapes that were already off the slide are reported as "kept" but are moved anyway (O10).
- **Repro:** `stress --case custom-sizes-a4-portrait --tool convertSlideSize:to16x9 --render`

### R2. The fit guard ignores text that already overflows, so it can overflow more (P0)

- **Oracles:** O6 overlap and off-page (P0).
  - Make it professional: 12 jobs on 7 decks (dense-text-2, dense-text-6, messy-mixed-fonts-2, messy-mixed-fonts-5, cjk-ja-plain, groups-transforms-rotated-flipped, text-boxes-only-huge-fonts).
  - Font sizes (AI): 3 jobs.
  - Fix fonts (AI): 2 jobs.
  - Font sizes (rules), rendered separately, also regresses dense-text-2 (17 words off the page).
  - The same pattern also gives 6 P1 for `ai-hostile`.
- **What happens:**
  - These decks start out with text that is already too big for its box.
  - `fitRegressions` only flags text that is _newly_ overflowing, one-line text that now wraps, and _newly_ overlapping text. A box that was already over keeps growing: a larger title, larger body, a wider font.
  - LibreOffice then shows 8 to 21 more overlapping words per deck, and up to 17 words pushed below the page.
  - The estimator (O5) did not catch it, for the same reason.
- **Likely fix:** in `packages/tools/src/fit/`, treat "already overflowing and now overflowing more" (more lines or more overflow height) as a regression.
- **Repro:** `stress --case dense-text-2 --tool makeProfessional:rules --render`

### R3. Slide numbers & footer collides with existing bottom content (P0 render, P1 fit)

- **Oracles:** O5 overlap (102 P1 on 44 decks), O6 overlap (8 P0).
- **Two causes:**
  1. **A hand-typed page number is not detected.** In corporate-clean-1, `s2-4` is a 0.6 x 0.4 in text box at the bottom right that holds "2". The tool adds a slide-number placeholder in the same place, so the deck now shows two numbers.
  2. **No collision check with a full-width bottom line.** Source notes or footnotes span the slide's width at the bottom (finance-numbers, tables-heavy, charts-native). "Company confidential" and the number are drawn on top of them (render 2).
- **Repro:** `stress --case finance-numbers-5 --tool fixFooter:all --render`
- **Expected:**
  - Treat a number-only box near a corner as an existing slide number: replace it or keep it, and report it.
  - Leave footer elements for review when their box would cover visible content.

### R4. Make it professional, Alignment, Font sizes and Colours are not idempotent (P1/P2)

- **Oracle:** O7. Make it professional 113 P1 + 107 P2 on 74 decks. Alignment 61 P1 + 14 P2 on 41 decks. Font sizes 10 P2. Colours 7 P1 + 6 P2.
- **Make it professional:** running it again on its own output fixes 9 to 109 more items.
  - finance-numbers-5: 71 more after 284.
  - images-heavy-gallery: 63 more after 42.
  - Real deck: 73 more after 131.
- **Alignment** snaps chains step by step: 21, then 13, then 8 on successive runs.
- **Colours on 5,000 shapes:** a second run maps 200 more colours.
- **Why it matters:** the button promises "one click"; a second click should do nothing.
- **Repro:** `stress --case messy-mixed-fonts-1 --tool fixAlignment:rules`

### R5. Translate output overflows (P1)

- **Oracles:** O5 overflow 111, moreLines 72, overlap 9 (all P1); O6 overlap 25 and off-page 4 (P1).
  - By language: Japanese 74, Hindi 55, German 46, Arabic 31, French 25.
- **What happens:**
  - The fake translation is realistic in length: German adds "ungen" to words of 4 letters or more. Japanese uses wide CJK glyphs at half the character count.
  - Even so, text grows out of its box and onto neighbouring boxes.
- **Caveat:** some Arabic overlaps (0 to 2 per page on corporate-clean-1) may be LibreOffice placing right-aligned RTL text next to the slide number box, rather than real overflow.
- **Repro:** `stress --case messy-mixed-fonts-2 --tool translateDeck:ja --render`

### R6. Catastrophic-backtracking regex hangs the engine (P1, mitigated on the site)

- **Oracle:** O1 timeout on 104 of 104 decks with text. The pattern was `(a+)+$` over long runs of "a"; the harness kills it at 30 s.
- **Known gap:** the engine budget can't interrupt one `exec`. The website's short-lived worker kills it after 2 s.
- **Related:** on hostile-huge-attributes, plain search and regex search both return `SEARCH_TIMEOUT`, which is fine.
- **Repro:** `stress --case corporate-clean-1 --tool findReplace:runaway`

### R7. Very large decks are slow or time out (P1 perf)

| Tool                                            | Deck                      | Time                                    |
| ----------------------------------------------- | ------------------------- | --------------------------------------- |
| fixFontSizes (rules/ai)                         | tiny-huge-table-1000-rows | 340 s / 333 s                           |
| fixColours (ai/map/palette)                     | tiny-huge-shapes-5000     | 171 s / 141 s / 140 s                   |
| makeProfessional (all)                          | tiny-huge-shapes-5000     | 154 to 186 s                            |
| makeProfessional (all)                          | tiny-huge-table-1000-rows | timeout at 900 s                        |
| convertSlideSize:to4x3                          | tiny-huge-shapes-5000     | 577 s (rerun), 900 s timeout (full run) |
| convertSlideSize:to4x3, translateDeck (5 langs) | hostile-repetitive-xml    | timeout at 180 s                        |
| translateDeck                                   | tiny-huge-table-1000-rows | 88 to 138 s                             |
| scanDeck                                        | hostile-repetitive-xml    | 54 s, 2 GB heap (a very large report)   |

The pattern looks quadratic: per-shape or per-cell work that scans the whole slide again each time. Nothing on a normal deck exceeded the 5 s budget except Make it professional on tables-heavy-5 (5.1 s) and the real deck in `ai-hostile` (5.4 s).

### R8. Smaller product issues

- **P0, fixed in this phase. Alignment crashed with `RangeError: Maximum call stack size exceeded`** on tiny-huge-shapes-5000. The cause was `report.kept.push(...analysis.kept)` with thousands of items. Commit `1ece943` replaces the spreads with loops; the deck now passes in 21 s, and the tools alignment tests pass.
- **P1. Clean file (default) changes one media part on smartart-ole-embedded-activex** (O4 media). An ActiveX or OLE binary seems to be dropped or rewritten by default cleaning; it should be preserved and reported.
- **P1. Slide numbers & footer refuses a valid zero-slide deck** with `INVALID_OPTION: Slides must be existing slide numbers`. It should return "nothing to do".
- **P2. Fix fonts pins field runs.** It reports slide-number field runs as "kept (field)", but writes an explicit `latin` font with the same value (the source moves from theme to run). The look is unchanged, but the field no longer follows later theme font changes, and the report says kept while the run was edited. Seen on 9 decks; the harness counts these as P1 (O10), and I downgrade them to P2.
- **P2. Find & replace lengthens text past its box without saying so** (O5, 35 jobs), for example "18%" becoming "18 per cent". Expected for the user's own replacement, but the result could mention the boxes that now overflow.
- **P2. Refusal codes on hostile decks that are valid but odd:**
  - Merge refuses hostile-missing-slide-part with `PART_EXISTS`.
  - Split "each" and Merge refuse hostile-dangling-sldid with `EDIT_VERIFY_FAILED`.
  - Both are safe refusals, but the codes don't explain the cause to the user.

## LibreOffice render: the 10 worst cases

I rendered each case at 40 dpi and looked at the original and the output side by side.

| #          | Deck / tool                                         | Page | What the render shows                                                                                                                                                                                                                                                                                                                                                                     |
| ---------- | --------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1          | messy-mixed-fonts-5 / translateDeck:ar              | 2    | The original already overlaps: grey cards sit on body text. In Arabic the lines wrap more, the cards cover more of the text and the bottom paragraph runs into the footer line. 157 overlapping words become 266. Partly the pseudo-translation, but there is no shrink where the box is full.                                                                                            |
| 2          | finance-numbers-5 / fixFooter:all                   | 2    | Four tidy KPI cards; at the bottom, a small full-width source line. The output adds "Company confidential" and "2" directly on top of the source line, so both are unreadable. Clear P0 (R3).                                                                                                                                                                                             |
| 3          | dense-text-2 / makeProfessional:rules               | 2    | The body was already longer than the slide. The output enlarges the title and makes the body slightly larger, so the bullets run further past the footer text and off the page (17 words off-page). The right-hand card and long-word box are unchanged (R2).                                                                                                                             |
| 4          | text-boxes-only-spacing-variants / translateDeck:ja | 1    | Columns of text boxes with tight line spacing. In Japanese the wide glyphs wrap into extra lines, and several boxes stack into each other in the middle column (35 to 87 overlaps).                                                                                                                                                                                                       |
| 5          | hostile-unicode-edge / translateDeck:ar             | 1    | The title and line 1 translate cleanly. The edge-case block (emoji, flags, ZWJ, combining marks, a very long unbroken word) fills with tofu boxes and the long word wraps over the lines above. The input was adversarial, so this is a P1 at most.                                                                                                                                       |
| 6          | messy-mixed-fonts-2 / fixFontSizes:ai               | 5    | The AI judge enlarges the mixed body runs to one size. The wider lines now run under the grey card on the right, which hides the ends of two lines (97 to 118 overlaps). The rules variant on the same deck adds only 1 overlap (rendered separately), so the AI judge's choice of sizes is looser than `limitSizesToFit`. On dense-text-2 both variants push 17 words off the page (R2). |
| 7          | dense-text-6 / makeProfessional:ai                  | 1    | The title becomes larger and bolder; the body wraps one more line and the last bullet sits on the slide edge. Looks a little worse, not broken.                                                                                                                                                                                                                                           |
| 8          | dense-text-2 / tightenText:plausible                | 2    | The text is shorter ("It is important that we keep churn under 2.5%"), but the bottom bullets still run over the footer line, and LibreOffice counts more overlaps than before (37 to 52). Shorter text should not overlap more. One possible cause, not confirmed, is that the rewrite resets the box's autofit scale (`setTextFit`).                                                    |
| 9          | text-boxes-only-autofit-variants / translateDeck:ar | 1    | Six boxes with different autofit modes. The `noAutofit` and `spAutoFit` boxes overflow downwards in Arabic, and one long URL breaks across lines over the next box. The normAutofit boxes behave.                                                                                                                                                                                         |
| 10         | messy-mixed-fonts-5 / convertSlideSize:to4x3        | 2    | 16:9 to 4:3. The cards on the right are scaled and moved left onto the body text, and the slide number stays at the bottom while the rule line moves up. More overlap than before (22 to 26).                                                                                                                                                                                             |
| 11 (extra) | custom-sizes-a4-portrait / convertSlideSize:to16x9  | 1    | A4 portrait to 16:9. The title and the "Page 1" footer are gone (off the slide); the picture and bullets keep their size and position relative to the middle. P0 (R1).                                                                                                                                                                                                                    |

Of the cases that were not regressions:

- Make it professional on the 10 contest decks and on the real deck rendered with no new overlaps, so the fit guard works where text starts inside its box.
- Compress at every level changed at most 0.54% of pixels (canva-export-bg-picture-fill).
- Merge and split only changed the page count, as expected.

## Suspicious but not failing

- **Hostile but valid decks are accepted by every tool.** These are the decks with missing slide rels, a missing layout part, duplicate shape ids, NaN numbers, negative sizes, deep groups and unknown parts. Outputs pass integrity, so this is good, but no tool reports that the input was damaged. A short "the file had problems we left as they were" note would help.
- **Refusal behaviour (confirming the corpus builder's note 6):**
  - Invalid XML in a slide, invalid UTF-8, a lone surrogate character reference, a bad CRC and DOCTYPE/external entities are refused by every tool with the right code: `XML_MALFORMED`, `CRC_MISMATCH` or `XML_DOCTYPE_FORBIDDEN`.
  - Split "ranges" and "sections" are the only exception: they return `INVALID_OPTION` first, because the option check runs before the parse.
  - So the refusal is effectively at open, not lazy per slide.
- **Fix fonts reports `kept` for runs it rewrites** (R8). In the same spirit, 4:3 / 16:9 reports off-slide shapes as kept, but they move with the refit.
- **Split "sections" refuses 205 of 207 decks** because they have no sections. The refusal is correct, but the website should hide the option when a deck has no sections.
- **Memory.** Child RSS reached 3.6 GB, but children run up to 60 jobs each, so this is cumulative. The 85 MB image deck peaked at 1.3 GB in Compress. scanDeck on hostile-repetitive-xml used a 2 GB heap for a 41 KB file, because its report is unbounded.
- **Slow but under budget.** createPictureDeck (6.0 s), compressDeck:best (5.7 s) and extractContent (4.9 s) on the 85 MB deck, and splitDeck:each on 200 slides (15 s), are all within the 60 s budget for large decks.
- **AI hostile mood.** Every hostile fake response (dropped digits, invented ids, wrong types) was rejected or fell back to rules. No AI tool damaged numbers, dates or URLs (O4 clean for every AI variant).

## Real deck (local only)

I ran the user's real deck (12 slides) with `STRESS_EXTRA_DECKS` through all 66 variants, with render for the layout tools. It is not committed, and no output from it is in the repo.

- 0 P0, 15 P1, 2 P2.
- **Make it professional, Fix fonts, Font sizes, Alignment, Slide numbers & footer and 4:3 / 16:9:** no new overlaps or off-page text in LibreOffice. The fit guard bug fixed earlier holds on this deck.
- **P1 idempotence:** Make it professional fixes 73 more items on a second run (131 on the first), and Alignment 73 more (72 on the first).
- **P1 translate:** German overflows on 21 boxes; Arabic adds 19 overlaps in the render.
- **Better titles:** the plausible fake's longer title overflows one title box.

## Performance

First run per tool, ok jobs only, in ms.

| Tool                       | Jobs  | Median | p95   | Max     |
| -------------------------- | ----- | ------ | ----- | ------- |
| makeProfessional           | 546   | 585    | 3,634 | 186,180 |
| fixFontSizes               | 366   | 90     | 952   | 340,450 |
| fixColours                 | 549   | 48     | 324   | 171,458 |
| translateDeck              | 1,093 | 78     | 515   | 137,762 |
| splitDeck                  | 489   | 81     | 368   | 15,147  |
| createPictureDeck          | 183   | 18     | 310   | 5,960   |
| fixCanvaExport             | 366   | 77     | 469   | 5,812   |
| compressDeck               | 549   | 78     | 733   | 5,720   |
| extractContent             | 183   | 17     | 274   | 4,893   |
| fixAlignment               | 364   | 69     | 427   | 4,174   |
| spellFix                   | 183   | 146    | 676   | 2,810   |
| fixFonts                   | 366   | 62     | 501   | 2,724   |
| fixFooter                  | 728   | 54     | 386   | 2,436   |
| findReplace (plain, regex) | 437   | 54     | 391   | 2,043   |
| generateAltText            | 366   | 43     | 270   | 2,006   |
| cleanFile                  | 366   | 70     | 354   | 1,989   |
| fixStretchedImages         | 549   | 42     | 357   | 1,967   |
| tightenText                | 366   | 51     | 265   | 1,916   |
| checkAccessibility         | 366   | 48     | 351   | 1,896   |
| changeTone                 | 366   | 51     | 293   | 1,844   |
| dataToChart                | 366   | 37     | 296   | 1,806   |
| betterTitles               | 366   | 42     | 276   | 1,703   |
| mergeDecks                 | 181   | 122    | 409   | 1,676   |
| generateSpeakerNotes       | 366   | 49     | 322   | 1,585   |
| convertSlideSize           | 547   | 44     | 220   | 1,489   |
| checkSpelling              | 366   | 89     | 611   | 1,173   |
| checkBrand                 | 549   | 32     | 221   | 1,047   |
| scanDeck                   | 182   | 18     | 142   | 618     |

Timeouts are not included (see R7). The per-variant table is in `out/full/report.md` after a run.

## Harness false positives (fixed, rerun)

These came from the harness, not the product. I fixed them during the run and reran the affected tools (4,140 jobs, `out/rerun`); the totals above use the rerun.

- **Split and merge duplicate ids (14 P0).** pptxgenjs itself writes duplicate shape ids across slides of the source (for example tables-heavy-1, slides 1 and 3). The check now compares each output slide with its own source slide.
- **Accessibility, 44 P1.**
  - "Fixed tableHeader unchanged": the fingerprint now includes the table header flag.
  - "Kept missing-title changed": slide-level items are skipped, because a slide-level fingerprint can't separate them from other edits on that slide.
  - Slide-level items were likewise the cause of 8 4:3 / 16:9 `fixedUnchanged` and 8 Canva `keptChanged` failures.
- **Data to chart, "fixed unchanged" (2 P1).** The fixed item is the source table, which is kept on purpose. The variant is now excluded from the honesty check.
- **Spelling fix, notes changed (16 P1).** Fixing a word everywhere legitimately includes the notes, so notes changes are allowed for this tool.
- **scanDeck crash on hostile-repetitive-xml (1 P0).** The harness did `JSON.stringify` on a huge report. The digest is now a streamed hash (commit `1730fa3`).
- **7 `convertFailed` (P0) on tiny-huge-table-1000-rows.** LibreOffice needs about 183 s for this deck on its own and timed out inside a parallel batch. I converted `fixFooter:ai` again on its own and it succeeded. These are not product failures. The render timeout should be raised for huge decks.

### Process note

Early on, `git add packages/stress/src/corpus` also committed the corpus builder's in-progress `tiny-huge.ts` and `support/pkg.ts` changes, and a prettier run reformatted their `smartart-ole-embedded.ts`. All of them typechecked, and nothing was lost. Since then I have added only explicit paths.
