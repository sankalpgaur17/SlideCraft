# SlideCraft

A website that fixes, cleans and redesigns existing PowerPoint decks into clean, still-editable decks. A deterministic engine (`pptx-core`) applies and verifies every change.

## Layout

- `packages/pptx-core` — isomorphic TypeScript engine that safely opens, edits and writes .pptx/.pptm/.potx/.ppsx packages.
- `packages/tools` — tools built on `pptx-core`: the font fixer (step 3), the free file tools and quality scan (step 5), and the Fix & polish fixers plus Make it professional (step 6).
- `apps/web` — the website (Next.js + Tailwind): home page and fifteen live tools, light/dark theme. The engine runs in the visitor's browser in Web Workers.
- `docs/` — product context, design specs and plans (start with `docs/slidecraft-context.md`).

## Run

```sh
pnpm install && pnpm test
```

Also: `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm format`.

Website: `pnpm build` then `pnpm --filter @slidecraft/web start` (http://localhost:3000), or `pnpm --filter @slidecraft/web dev` after building the engine packages once. End-to-end tests (Playwright, against the production build; run `pnpm build` first): `pnpm test:e2e`. Screenshots land in `apps/web/test-results/screens/`.

## Document model

`loadDeck(openPackage(bytes))` gives a read-only, lazily parsed view of a deck: slides, shapes, paragraphs, runs and tables with stable ids, plus `resolve*` methods that walk slide, layout, master and theme inheritance. Every resolved value says where it came from (`source`); anything unresolvable becomes `unknown` plus a warning, never an exception. The package is never modified.

```ts
import { loadDeck, openPackage } from '@slidecraft/pptx-core';

const deck = loadDeck(openPackage(bytes));
const run = deck.slides[0].shapes[0].paragraphs[0].runs[0];
const { size, effectiveFont } = deck.resolveRun(run.id);
console.log(size.value, size.source, effectiveFont.value, deck.warnings);
```

## Tools

`@slidecraft/tools` holds the fixing tools. `fixFonts` analyses every run, picks a heading and a body font, switches fonts to theme references through a verified edit session and checks the result against the original (text, sizes, colours and positions unchanged). With an `AiProvider` it also asks the AI to classify unsure runs and to review the fix (it can only revert or flag); without one it runs rules-only. No AI vendor is built in; `FakeProvider` is for tests.

Free file tools (rules only, every output re-opened and verified before it is returned):

| Tool         | Function                              | Output                                                                                 |
| ------------ | ------------------------------------- | -------------------------------------------------------------------------------------- |
| Clean file   | `cleanFile(bytes, options)`           | `<name>-clean.pptx` without notes/comments/metadata/macros… as chosen                  |
| Split        | `splitDeck(bytes, { mode })`          | one deck per group (every N, ranges, sections, each slide); ZIP when several           |
| Extract      | `extractContent(bytes, options)`      | original images + text/notes as Markdown, text, CSV or JSON                            |
| Compress     | `compressDeck(bytes, options, codec)` | `<name>-compressed.pptx` (images resized to their shown size)                          |
| Merge        | `mergeDecks([{ name, bytes }, …])`    | `merged.pptx`, each deck keeps its design, one section per file (engine: `appendDeck`) |
| Quality scan | `scanDeck(bytes)`                     | score 0–100 + issues by category; `scanReportMarkdown`                                 |
| PDF → PPT    | `createPictureDeck(…)` (engine)       | one picture slide per PDF page (pages rendered by pdf.js in the browser)               |

Fix & polish tools (rules only; each returns `{ bytes, changes, report: { fixed, kept, unsure, notes }, verify, expectations }` and is verified against its input):

| Tool                   | Function                                                | What it changes                                                                       |
| ---------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Font sizes             | `fixFontSizes(bytes, { scale, floor })`                 | one size per role (title/subtitle/body levels/caption), floor 12 pt; overflow flagged |
| Colours & theme        | `fixColours(bytes, { map, palette })`                   | off-theme colours → nearest theme colour (ΔE00 ≤ 12, contrast kept); palette swap     |
| Alignment & spacing    | `fixAlignment(bytes, { tolerance })`                    | near-equal edges snapped, even gaps in rows/columns; connectors follow                |
| Stretched images       | `fixStretchedImages(bytes, { minPpi })`                 | aspect ratio restored inside the same box; low-resolution pictures flagged            |
| Slide numbers & footer | `fixFooter(bytes, { slideNumber, footerText, date })`   | footer placeholders added/removed from the layouts; title slides skipped              |
| Find & replace         | `findMatches` / `replaceMatches(bytes, query, ids, to)` | text in slides, tables, notes, chart titles, alt text; numbers/URLs protected         |
| Empty placeholders     | `fixEmptyPlaceholders(bytes)`                           | empty placeholders removed (titles, filled, animated kept)                            |
| Off-slide nudges       | `fixOffSlide(bytes)`                                    | shapes fully off the slide moved inside; overlaps reported                            |
| Make it professional   | `makeProfessional(bytes, { steps, fonts })`             | all of the above in order, per-step report, final check against the original          |

```ts
import { fixFonts } from '@slidecraft/tools';

const { bytes, report, verify } = await fixFonts(input, { choice: { heading: 'Georgia' } });
console.log(report.fixed, report.kept.length, report.unsure.length, verify.ok);
// `bytes` is a new .pptx; `input` is never modified
```

## Website

`apps/web` is a static Next.js site with one page per live tool (`/tools/<slug>`, catalogue in `src/lib/tools.ts`). The file tools share one worker (`src/features/file-tools/worker.ts`) with a browser image codec (`createImageBitmap` + `OffscreenCanvas`) and pdf.js (`pdfjs-dist`, pinned; its data files are copied into `public/pdfjs/` at build, never loaded from a CDN). `/tools/fix-fonts` reads the file in the browser, sends it to a Web Worker (`src/features/fix-fonts/worker.ts`) that calls `analyseFonts` / `suggestFonts` / `fixFonts`, and offers the fixed copy as a download; nothing is uploaded. The theme (Light / Dark / System, stored in `localStorage`) is set by an inline script in `<head>` before first paint; colours are CSS variables in `src/app/globals.css`.
