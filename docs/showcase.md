# Showcase slides (home page hero)

Eleven before/after pairs in `apps/web/public/showcase/` (22 webp files), listed in
`apps/web/src/lib/showcase.ts` in the order the hero plays them: strongest first, the same tool
never twice in a row and never two AI pairs in a row (also across the loop; a unit test checks
this). Each entry has the chip `label`, a one-sentence `caption` shown under the slide and a
`kind` (`fix` for a rules tool, `ai` for an AI tool).

All slides are original: built with pptxgenjs from invented content (an invented studio,
"Larkmoor", whose mark is drawn in SVG; no real companies, logos, stock pictures or copied
templates). They share one look: white page, the brand palette (terracotta `#D96846`, lavender
grey `#CDCBD6`, tints derived from both, dark ink text), Inter only (no serif heading font is
installed for LibreOffice, so Inter is used for headings too), 0.7 in margins, the mark top left
and a thin lavender rule at the bottom. The pictures (a landscape and a round emblem) are SVGs
drawn in the palette.

Every "after" is our own tool's output on the "before" deck, run by the generator (it stops if
the tool fixed nothing). AI tools run the real tool with a scripted AI answer (`scriptedAi()` in
`packages/stress/src/showcase/scenarios.ts`), so the engine checks, places, fits and verifies the
result exactly as on the site.

| Order | Pair           | Before                                                     | Tool (options)                                                                                       | After by           |
| ----- | -------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------ |
| 1     | 11-infographic | four "Step: what happens" bullets                          | Infographics, process steps, replace the text (scripted AI mapping: label = words before the colon)  | tool + scripted AI |
| 2     | 02-crowded     | seven bullets in 26 to 32 pt running off the slide         | Make it professional (Inter)                                                                         | tool               |
| 3     | 10-colours     | four tiles in a clashing theme (red, mustard, pink, brown) | Colours & theme: move off-theme colours, custom palette = the brand accents                          | tool               |
| 4     | 05-chart       | table of quarterly numbers                                 | Make charts, replace the table (scripted AI answer: clustered column)                                | tool + scripted AI |
| 5     | 01-fonts       | Cambria, Georgia, Arial, Times New Roman, Calibri          | Fix fonts (Inter picked as heading and body font)                                                    | tool               |
| 6     | 06-translate   | English slide with a picture                               | Translate to Hindi (scripted AI answer: fixed Hindi text, also for the alt text)                     | tool + scripted AI |
| 7     | 04-stretched   | round emblem pulled 35% wide                               | Stretched images                                                                                     | tool               |
| 8     | 08-cleanup     | survey cards: mixed faces, sizes, near-miss shades         | Make it professional (Inter, AI check on: scripted approvals and final review)                       | tool + scripted AI |
| 9     | 09-tighten     | three 30-word paragraphs spilling past the rule            | Tighten text, strong (scripted AI answer: three short rewrites, numbers kept)                        | tool + scripted AI |
| 10    | 03-alignment   | three cards with tops 0.12 in and 0.28 in off              | Alignment & spacing (Loose, 0.1 in, AI check on: scripted approval of the snaps the rules ask about) | tool + scripted AI |
| 11    | 07-widescreen  | full 4:3 slide, rendered 960 x 720                         | 4:3 to 16:9 (rendered 1280 x 720)                                                                    | tool               |

The scripted texts (Hindi, tightened bullets, process steps) are in
`packages/stress/src/showcase/decks.ts`.

Notes found while building the set:

- Infographics in replace mode fails its own check when the replaced text box is the slide's last
  shape: the new group gets the deleted box's id (seen on `claude/infographics`, PR #43). The
  process deck draws a small accent bar last so the tool works; fix the tool and drop the
  workaround.
- 4:3 to 16:9 re-centres small master shapes (a logo) while placeholders stretch, so the 4:3 deck
  has no master mark or rule; it carries a full-width top band instead, which stretches.
- pptxgenjs writes every run's face as latin, east Asian and complex script font, and LibreOffice
  draws digits with the east Asian one; the decks keep only the latin face, like PowerPoint decks.

## Still to add

Each is one scenario in `scenarios.ts`, one before deck in `decks.ts` and one manifest line (the
unit test accepts more entries; keep the loop rules):

- [ ] Add images (branch `claude/add-images`, not merged): a text-only slide, then the tool's
      picture placed in the free area.

## Regenerate

Needs LibreOffice (`soffice`), `pdftoppm` and the Inter and FreeSans (Devanagari) fonts.

```sh
pnpm --filter @slidecraft/stress showcase                       # writes apps/web/public/showcase/*.webp
pnpm --filter @slidecraft/stress showcase --only 01-fonts,05-chart
pnpm --filter @slidecraft/stress showcase --keep dir --sheet sheet.png  # keeps decks, PDFs, PNGs; contact sheet
```

The script (`packages/stress/src/showcase/main.ts`) builds each before deck, runs the tool,
renders both decks with LibreOffice and `pdftoppm` at twice the size, and saves webp with sharp
(lanczos down to 1280 x 720, or 960 x 720 for the 4:3 before; quality 82). `--sheet` writes a
contact sheet (before and after side by side, one row per pair): look at every pair before
committing. If an image changes size, update `apps/web/src/lib/showcase.ts`;
`apps/web/tests/unit/showcase.test.ts` checks the files, their sizes (each under 90 KB), the
loop order, kinds, captions and that every pair links to a live tool.
