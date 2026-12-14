# Showcase slides (home page hero)

Eight before/after pairs in `apps/web/public/showcase/` (16 webp files), listed in
`apps/web/src/lib/showcase.ts`. All slides are original: built with pptxgenjs from invented
content (no real companies, logos, stock pictures or copied templates; the picture is an SVG drawn
in the script). Every "after" is our own tool's output on the "before" deck.

| Pair          | Before                                                                     | Tool (options)                                                                                       |
| ------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 01-fonts      | title and bullets in four faces                                            | Fix fonts (Inter picked as heading and body font)                                                    |
| 02-crowded    | big mixed sizes running off the slide                                      | Make it professional (Inter)                                                                         |
| 03-alignment  | three cards with tops 0.14 in and 0.19 in off                              | Alignment & spacing (Loose, 0.1 in, AI check on: scripted approval of the snaps the rules ask about) |
| 04-stretched  | 4:3 picture pulled into a wide box                                         | Stretched images                                                                                     |
| 05-chart      | table of quarterly numbers                                                 | Make charts, replace the table (scripted AI answer: column)                                          |
| 06-translate  | English slide                                                              | Translate to Hindi (scripted AI answer: fixed Hindi text)                                            |
| 07-widescreen | full 4:3 slide: title, two columns, a full-width band (rendered 720 x 540) | 4:3 to 16:9: placeholders and band stretched (rendered 960 x 540)                                    |
| 08-cleanup    | off-palette shades, mixed faces and sizes                                  | Make it professional (Inter)                                                                         |

The AI pairs (and the AI check of pair 03) run the real tools with a scripted provider (the Hindi text is in
`packages/stress/src/showcase/decks.ts`), so the engine places, fits and verifies the result.

## Regenerate

Needs LibreOffice (`soffice`), `pdftoppm` and the Inter and FreeSans (Devanagari) fonts.

```sh
pnpm --filter @slidecraft/stress showcase            # writes apps/web/public/showcase/*.webp
pnpm --filter @slidecraft/stress showcase --keep dir # also keeps the decks, PDFs and PNGs
```

The script (`packages/stress/src/showcase/main.ts`) builds each before deck, runs the tool (and
stops if it fixed nothing), renders both decks with LibreOffice and `pdftoppm -r 110`, and saves
webp at 540 px high, quality 80, with sharp. If an image changes size, update
`apps/web/src/lib/showcase.ts`; `apps/web/tests/unit/showcase.test.ts` checks the files, their
sizes (each under 60 KB) and that every pair links to a live tool.
