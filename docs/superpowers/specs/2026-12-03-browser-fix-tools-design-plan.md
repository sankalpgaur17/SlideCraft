# Steps 6–7: Remaining browser-only tools — Design & Plan

Date: 2026-12-03 · Status: approved 2026-12-03 — with: "Apply company template" (tool 9) held back until AI is connected; every non-obvious tool will later get an AI check (user decision), so all fixers must emit `unsure` items in the shared shape.
Goal (user): finish every tool that can run in the browser before the server work (render service, AI vendor).

## 1. Scope — 13 tools in two steps

**Step 6 — Fix & polish (formatting fixers + one-click):**

1. **Font sizes** — one type scale per role (title / subtitle / body levels 1–3 / caption) with a floor (default 12 pt); respects `normAutofit`; warns on likely overflow (estimated from characters × size vs box area — no font metrics yet).
2. **Colours & theme** — map off-theme text/shape colours to the nearest theme colour (CIEDE2000, threshold ΔE ≤ 12; neutrals kept; logo/picture colours never touched); optional theme palette swap from 8 preset palettes or a custom 6 colours; re-check text contrast after mapping (never make contrast worse; skip that change if it would).
3. **Alignment & spacing** — cluster near-equal left/top/right/bottom edges (tolerance 0.05 in) and snap to the median; equalise gaps for 3+ shapes in a row/column; skip rotated, locked (`noMove`), grouped-child and placeholder-inherited-position shapes unless explicitly set on the slide; connector ends follow moved shapes.
4. **Stretched images** — restore original aspect ratio (from image pixel size + crop) when the displayed ratio differs by > 3 %: keep the frame's centre and fit inside the current box (letterbox, no crop); flag images whose effective resolution is < 96 ppi at displayed size (report only).
5. **Slide numbers & footer** — add/remove/restyle slide number, footer text and date using the layout's placeholders; option to skip title slides; warn if a layout lacks the placeholder (then place at the master position).
6. **Find & replace** — across slides, notes, tables, chart titles (text part only) and alt text; options: match case, whole word, regex; preview matches with context before applying; replacement keeps the first run's formatting of each match; never changes numbers/URLs unless the user's search matches them explicitly.
7. **Make it professional** — one click running, in order: Fix fonts → Font sizes → Colours (mapping only, no palette swap) → Alignment & spacing → Stretched images → empty-placeholder removal → overlap/off-slide nudges (only off-slide shapes moved fully inside; overlaps reported, not moved) → slide numbers (only if the deck already has them on some slides: make consistent). One combined report: Fixed / Kept on purpose / Left for review (grouped per fixer). Each fixer verified after its pass; final output verified against the original.

**Step 7 — Layout transforms + checks:** 8. **4:3 → 16:9** (and back) — change slide size; per slide: placeholders take the new layout positions (layouts/masters are rescaled), other shapes keep proportions and are re-centred horizontally (scale X only for full-width backgrounds/bars ≥ 90 % width); pictures never distorted; report shapes that would fall off-slide. 9. **Apply company template** — user gives the deck + a template (.potx/.pptx); each slide is mapped to the template layout with the same placeholder set (title / title+content / two content / section / blank, by placeholder types and counts); content moves into matching placeholders, other shapes keep relative positions; theme, fonts, colours and masters come from the template; unmatched slides use "Title and Content" or "Blank" and are reported. 10. **Fix Canva/Google exports** — detect and repair export artefacts: text split into one text box per line/word (merge adjacent boxes with the same style and left edge into one box with paragraphs), absolute font embedding names (`Montserrat Bold` → family + bold), missing placeholders (promote the top-most largest text on a slide to the title placeholder when the layout has one), images split into tiles (report only), off-theme fonts (hand off to Fix fonts). 11. **Accessibility checker** — alt text on pictures/charts (decorative allowed), slide titles present and unique, reading order (z-order vs visual order heuristic), contrast 4.5:1 / 3:1, text under 12 pt, table header rows, language set on text, link text not "click here"; report with fix links; auto-fix only safe items (mark obvious decorative shapes? no — report only in v1; set missing `lang` from detected script ✓; set table header row flag when the first row is bold ✓). 12. **Brand compliance** — rules from a reference deck or a simple brand kit (fonts, colour palette, logo image, slide size): report every deviation per slide with a fix link (Fix fonts / Colours / Font sizes / 4:3 → 16:9); brand kit saved in the browser (localStorage) only. 13. **Spelling & consistency** — consistency rules (no dictionary needed): mixed spellings of the same word (colour/color), inconsistent capitalisation of repeated terms, number/currency/date formats (₹1,00,000 vs ₹100,000; 1/2/2026 vs 2 Jan 2026), bullet punctuation consistency, double spaces, repeated words ("the the"). Spelling with a dictionary: English (en-IN/en-US/en-GB) via a small WASM Hunspell + dictionaries loaded on demand from the site (lazy, cached); Hindi dictionary in v1 if size ≤ 5 MB, else later. Suggestions only; applying a fix is one click per item (uses Find & replace engine).

The sidebar gets these pages live; "Find & replace" and "Slide numbers & footer" are added to Fix & polish.

## 2. AI policy for these tools

Rules only for now (AI not connected). Every fixer emits the same **unsure** items as the font fixer for cases rules can't decide (e.g. "is this colour a deliberate accent?", "is this slight misalignment intentional?"); they are left unchanged and listed under "Left for review" — the AI step will take them later via `AiProvider` (not in these steps).

## 3. Engine work

- **New operations** (validated, undoable, verified like `setFontRef`): `setFontSize`, `setColour` (run/shape fill/line, theme ref or sRGB), `setThemeColours`, `setShapeBounds` (x, y, cx, cy; children of groups via group-space conversion), `setPictureFit` (bounds + srcRect), `setSlideSize` (+ layout/master rescale), `setText`/`replaceText` (run-level, keeps run properties; joins/splits runs per paragraph with an index map), `deleteShape` (with `p:timing` repair), `setPlaceholder`, `moveShapeToPlaceholder`, `setLang`, `setTableHeader`, `addFooterElements`/`removeFooterElements`, `mergeTextBoxes`.
- **Verifier modes per tool**: what may change (e.g. Font sizes: run sizes only; Alignment: shape bounds only; Find & replace: text only in listed runs; 4:3→16:9: bounds + slide size; Template: masters/layouts/theme + placeholder bindings) and everything else must stay identical (existing geometry/fill/image/background/text comparisons).
- **Colour maths**: CIEDE2000 (ΔE00) implemented in tools with reference-value tests.
- **Spelling**: Hunspell compiled to WASM (MIT/LGPL-compatible build such as `hunspell-asm` or `nspell` (MIT, pure JS) with LibreOffice/wooorm dictionaries) — prefer **nspell** (pure JS, MIT) + `dictionary-en` family (licences checked: MIT/BSD-like; record in docs). Loaded lazily in the worker from `/dict/` on the site.

## 4. Website

Each tool: own page `/tools/<slug>` (catalogue `apps/web/src/lib/tools.ts`), same structure as existing tools (drop zone, options with defaults, progress, result groups, download, how-to + FAQ, metadata/JSON-LD). Find & replace: preview list with per-match include checkboxes. Apply template: two drop zones. Brand compliance: "use a reference deck" or "brand kit" form. Make it professional gets the home page's primary call-to-action (replaces "Starts with Fix fonts").

## 5. Build chunks (one final review per step)

- **Step 6:** chunk A = engine ops (`setFontSize`, `setColour`, `setThemeColours`, `setShapeBounds`, `setPictureFit`, `replaceText`, `deleteShape`, footer elements) + verifier modes + ΔE00; chunk B = tools 1–6; chunk C = Make it professional + 7 web pages + e2e + docs; final review → PR.
- **Step 7:** chunk A = `setSlideSize`, placeholder/template ops, `mergeTextBoxes`, `setLang`, `setTableHeader` + tools 8–10; chunk B = checks 11–13 (incl. nspell dictionaries) + 6 web pages + e2e + docs; final review → PR.
  Each chunk: tests first, full gate + e2e, CI green.

## 6. Constraints

As before: engine isomorphic, no new runtime deps in engine packages; `nspell` + dictionaries allowed in apps/web (or tools if pure JS, MIT) — licences recorded; original never modified; every output verified; typed errors; coverage ≥ 90 % lines in engine packages; privacy (no requests with deck data).

## 7. Later

AI judgement on unsure items; true text measurement (font metrics) for overflow; Hindi spelling if dictionary too large; template mapping by AI for unusual layouts.
