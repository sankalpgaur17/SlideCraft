# Step 5: Free file tools + Quality scan — Design & Plan

Date: 2026-12-03 · Status: proposed (combined design + plan, per the CLAUDE.md speed rule)
Builds on: pptx-core (reader/writer, model/resolver, ops + verifier), tools (font fixer), apps/web (sidebar shell, Fix fonts in a Web Worker).

## 1. What and why

Six free, rules-only tools — the mechanical tools people search for most, which bring visitors to the site — all running in the visitor's browser (no AI, no server, file never leaves the device):
**Clean file, Split, Extract, Compress, Merge, Quality scan.** Each gets its own page in the sidebar (becoming "live"), the same flow as Fix fonts (drop → options with sensible defaults → result + report → download), and the same safety rules (original untouched, every output re-opened and verified, unsupported content preserved and reported).

## 2. Tool behaviour (v1)

| Tool             | Options (defaults)                                                                                                                                                                                  | Output                                                         | Notes                                                                                                                                                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Clean file**   | checklist: speaker notes ☐, comments ☑, author/company/revision metadata ☑, custom properties ☑, thumbnail ☑, hidden slides ☐, hyperlinks ☐ (keep slide-to-slide jumps ☑), macros & ActiveX ☑       | `<name>-clean.pptx` (a `.pptm` without macros becomes `.pptx`) | Removes parts + relationships + content types; prunes anything left unreachable; reports external OLE links (not removed).                                                                                                    |
| **Split**        | by: every N slides (default 10) · ranges (e.g. `1-5, 6-12`) · sections · one file per slide                                                                                                         | one deck per group; ZIP when > 1                               | Each output keeps only its slides, prunes unused layouts/masters/media; notes kept.                                                                                                                                           |
| **Extract**      | what: images ☑, text ☑, speaker notes ☑; text format: Markdown (default) / plain text / CSV / JSON                                                                                                  | single file or ZIP                                             | Images: original bytes, named `slide-03-image-1.png`, de-duplicated by hash. Text: titles first, then body in reading order, tables as Markdown tables / CSV rows. Notes: per slide, empty slides listed.                     |
| **Compress**     | quality: Balanced (default: 150 ppi at displayed size, JPEG q 0.8) / Smaller (110 ppi, q 0.7) / Best quality (220 ppi, q 0.9); remove unused layouts & media ☑; convert opaque PNG photos to JPEG ☑ | `<name>-compressed.pptx` + before/after size                   | Downscale to the size each image is shown at (largest use across slides); keep transparency (PNG with alpha stays PNG); skip images already small; never touch audio/video in v1 (reported); de-duplicate identical media.    |
| **Merge**        | 2–20 files in chosen order; keep each deck's own design (v1)                                                                                                                                        | `merged.pptx`                                                  | Copies each deck's slides with their layouts, masters, themes, media, charts (incl. embedded workbooks), notes; remaps relationship ids and slide ids; section per source deck. "Map to the first deck's design" comes later. |
| **Quality scan** | none                                                                                                                                                                                                | on-screen report + score; download report (Markdown)           | ~20 rules (§3) with severity, slide, what's wrong, and which tool fixes it. Score = 100 − weighted penalties (floor 0).                                                                                                       |

## 3. Quality scan rules (v1)

Typography: more than 3 font families · inconsistent body sizes on same-level text · text under 12 pt · text set in a font not in the theme. Layout: shapes off the slide · overlapping text boxes · misaligned left edges (near-miss within 0.05 in) · empty placeholders. Density: more than 6 bullets on a slide · more than 12 words per bullet (avg) · slide with more than 90 words. Colour/contrast: text contrast below 4.5:1 (3:1 for ≥ 18 pt or bold ≥ 14 pt) against its shape fill or slide background · more than 6 distinct non-theme text colours. Consistency: missing slide titles · duplicate slide titles. Accessibility: pictures without alt text · missing language on text. File hygiene: file > 25 MB · images much larger than displayed · hidden slides · speaker notes containing "TODO"/"FIXME" · macros present.
Each issue: `{ rule, category, severity: 'high'|'medium'|'low', slide, shapeId?, message, fixTool? }`. Weights: high 6, medium 3, low 1 (capped per rule at 3 occurrences).

## 4. Engine additions (pptx-core, public API)

- **Structure operations** (same edit-session/undo model where practical; otherwise whole-package transforms with verification): `removeSlides(indexes)`, `keepSlides(indexes)`, `removeNotes()`, `removeComments()`, `removeMetadata(options)`, `removeThumbnail()`, `removeMacros()` (deletes `vbaProject.bin`, ActiveX parts, converts main content type to the non-macro type), `removeHyperlinks({ keepSlideJumps })`, `pruneUnreachable()`, `replaceMedia(part, bytes, contentType)`, `appendDeck(target, source)` for Merge.
- Slide ids stay ≥ 256 and unique; relationship ids unique per part; animation references (`p:timing`) to removed shapes repaired or the timing node removed (reported).
- **Verifier modes:** `verifyEdit` gains per-tool expectations: allowed slide-count change; per kept slide: shapes/text identical; allowed removed part kinds; media replaced only where listed. Integrity (`verifyPackage`) must pass on every output; any unexpected difference blocks the download.
- **Image codec interface** (Compress): `interface ImageCodec { decode(bytes, type) → { width, height, hasAlpha, pixels }; encodeJpeg(pixels, w, h, quality); encodePng(...); resize(...) }` injected by the caller — browser implementation in apps/web uses `createImageBitmap` + `OffscreenCanvas` in the worker; tests use a Node implementation built on dev-only `jpeg-js` + `pngjs`. No runtime dependency added to the engine.
- ZIP of several outputs via fflate (already a dependency).

## 5. Website

- Each tool gets `/tools/<slug>` (slugs from `apps/web/src/lib/tools.ts`), marked live in the sidebar, with the same page structure as Fix fonts (H1 search phrase, drop zone + privacy line, options, result, download, how-to + 5 FAQs, metadata/JSON-LD via `pageMetadata()`).
- Merge accepts multiple files with drag-to-reorder (keyboard reorder buttons too).
- Quality scan result: score card, issues grouped by category, each with "Fix with <tool>" links (live tools only).
- All processing in the existing worker pattern (one worker module per tool or a shared router).

## 6. Build chunks (one final review at the end)

1. **Engine structure ops + verifier modes + Clean file, Split, Extract** (pptx-core + tools), with fixtures: notes, comments, metadata, macros (`.pptm` built in fixtures), hyperlinks, hidden slides, sections, charts, images.
2. **Compress + Quality scan** (tools + codec interface; Node test codec), rule-by-rule fixtures, score tests, size reduction test on an image-heavy generated deck.
3. **Merge + all six web pages + e2e + docs** (sidebar live flags, worker wiring, e2e per tool: run → download → `openPackage` + `verifyPackage` on every output; Merge of 3 corpus decks; screenshots light/dark × desktop/mobile for each tool's result).
   Each chunk: tests first; `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build` + web e2e green; push; CI green.

## 7. Constraints

Same as previous steps: isomorphic `src`, no new runtime deps (dev-only test deps allowed), typed errors, original bytes never modified, every output verified, coverage ≥ 90% lines for engine packages.

## 8. Later (not in this step)

Merge "map to first deck's design"; Extract to Word (.docx); Compress for audio/video; shareable scan score card image; quality-scan rules beyond v1 (40+); bulk slide manager (dropped).
