# Step 5 (file tools + quality scan) — follow-ups and rulings

## Deferred

- Merge keeps duplicate masters when decks share a template; custom shows and embedded fonts of appended decks not copied (reported).
- Merge "map to the first deck's design" mode; Extract to Word (.docx); Compress audio/video; shareable scan score card.
- Split one-file-per-slide on 100 slides ≈ 3 s (removeSlides dominates).
- Summary zoom (`psuz`) not handled (slide and section zooms are).
- Compress orientation/colour-profile guard is JPEG-only (PNG with ICC not checked).
- PDF → PPT holds all page images in memory (100-page cap on low-memory devices, 300 otherwise); incremental deck building needs an API change.
- Quality scan rules not calibrated on real decks; contrast over pictures/partial shapes is skipped (not reported as "check manually").
- pdf.js filters (transfer maps, blend SVG filters) skipped in the worker.
- Testing in Chromium only.

## Rulings made during the build (cost if wrong)

- PNG→JPEG renames the part to .jpeg and updates every reference — none.
- Only opaque photo-like PNGs (≥ 512 colours sampled) become JPEG — some photos stay PNG.
- Identical media always de-duplicated — none.
- Scan rule severities chosen by the builder (plan gave only weights).
- Merge: one section per source deck; inner sections flattened.
- Clean keeps custom XML items that a slide links to.
- No per-chunk reviews (speed rule); one final review (2 blockers found and fixed: verifier compared only text; merge drift too lenient) + scoped re-review — defects found later.
- Some code written before tests (RED captured afterwards where possible).
