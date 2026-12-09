# Fit guard: follow-ups (2026-12-09)

Known gaps after the fit guard (`packages/tools/src/fit/`, branch `claude/fit-guard`).

1. **The estimator is an estimate, not real font metrics.** Widths are per-font averages
   (lowercase letter in ems, regular and bold, measured on metric-compatible faces) with
   class factors for capitals, digits, spaces and punctuation, plus an 8% margin on width and
   height. It errs on the safe side (borderline text counts as not fitting), so some text is
   left smaller than it could be. Unknown fonts use a wide default. Kerning, ligatures,
   hyphenation, East Asian line breaking rules and tab stops are not modelled. A real metrics
   table (or measuring in the render service) would make it exact.
2. **Inherited body settings.** Insets, anchor and wrap come through the placeholder chain
   (`Deck.textBodyProps`); `normAutofit` uses the stored font scale (PowerPoint may recompute
   it when the text is edited).
3. **Overlap test is on text areas, full inner box width.** Two boxes whose short text does
   not really touch can count as overlapping; only new overlaps count, so this only makes the
   guard more careful.
4. **Contrast fixing is a separate item.** The real deck's slide numbers (3.5:1) stay
   untouched; low-contrast text needs its own fixer (Colours step or a contrast tool).
5. **Render check is not in CI.** The before/after LibreOffice render (`soffice --headless
--convert-to pdf`, `pdftoppm -r 50 -png`) was done by hand on the real deck. A CI job that
   renders the generated fixture decks and compares text boxes would catch layout regressions
   the estimator misses.
6. **Font sizes roles.** Short body text in cards can be classed as a caption (12 pt) while a
   longer one next to it is body text. Boxes drawn alike (same box size, starting size, font,
   weight and paragraph position) now end at one size, the smallest any of them takes, which
   can shrink a row slightly (13 to 12 pt on the real deck). Classing roles per group of alike
   boxes, before targets are set, would be cleaner.
7. **Pipeline re-run path.** The per-step re-run with `exclude` and the final fallback to an
   earlier state rarely trigger, because each tool's own guard already keeps its output clean;
   they are covered by the generated-deck property tests only indirectly.
8. **Deviation from the brief, recorded:** the Make it professional gate runs after each step
   (against the original) instead of only after the whole pipeline. A regression is then
   tied to the step that caused it, only that step is re-run without the shapes (other steps
   keep their changes to them, AI answers are replayed), and steps that cannot leave shapes out
   (slide numbers, off-slide, empty placeholders) are skipped instead of undoing everything.
   The final whole-output fit check is still done.
