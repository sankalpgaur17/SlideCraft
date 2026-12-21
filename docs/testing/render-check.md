# Render check of a deck (LibreOffice)

Used to look at a deck before and after a tool, slide by slide.

```sh
soffice --headless --convert-to pdf --outdir <dir> <file.pptx>
pdftoppm -r 50 -png <dir>/<file>.pdf <dir>/s
```

Then look at every `s-<n>.png`, before and after.

## Fonts: map Calibri Light to Carlito first

LibreOffice has no Calibri or Calibri Light. Carlito is metric compatible with both, but
fontconfig only maps "Calibri" to it by default. Without a mapping for "Calibri Light" the render
falls back to a wider font and shows clipping that PowerPoint never shows (a first look at a real
deck was wrong because of this). Add the alias once per machine:

```xml
<!-- ~/.config/fontconfig/fonts.conf -->
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig><alias binding="same"><family>Calibri Light</family><prefer><family>Carlito</family></prefer></alias></fontconfig>
```

then run `fc-cache -f` and check with `fc-match "Calibri Light"` (it must print Carlito).

## Look-alike decks

Real user decks are never committed. The faults found on one are rebuilt with invented text in
`packages/tools/test/helpers/lookalike-deck.ts` (unit tests in
`packages/tools/test/professional-v2.test.ts`) and in the stress family `student-lookalike`
(`pnpm stress --family student-lookalike`).
