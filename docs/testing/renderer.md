# Slide renderer (`packages/render`)

Our own slide renderer: draws a slide from the deck model with no server. Used for the AI's
slide pictures, the before and after view, and later approximate PPT to images/PDF.

**It is an approximation of PowerPoint, not a pixel-exact copy.** Fonts, line breaks and some
shapes differ; say so wherever users see its pictures.

## How it works

`buildScene(deck, slide)` turns the model into a draw list (paths, placed text pieces, images,
groups with transforms and clips, in slide points). Two back ends draw the same list:
`sceneToSvg` (any runtime) and `drawScene` (Canvas 2D, browser or worker). `renderSlideToBlob`
draws on an OffscreenCanvas and measures text with it, so lines wrap with the viewer's fonts. In
Node, text widths come from `approxMeasurer` (Calibri advance widths, scaled per face).

## Covered

Slide background (solid, gradient, picture), master and layout shapes (honouring
`showMasterSp`), preset shapes common in business decks and custom geometry, solid and linear
gradient fills, outlines with dashes and arrow heads, rotation and flips (text is never
mirrored), nested groups, pictures with crop and stretch insets (clipped to round shapes), text
with wrapping, alignment, justification, bullets and auto numbering, indents, line and paragraph
spacing, `normAutofit` scale and line reduction, insets, anchor, `wrap="none"`, right-to-left
paragraphs, vertical text (`vert`, `vert270`), underline, strike, super/subscript, highlight,
hyperlink colour, slide number fields, tables (grid, rows growing to their text, merges, fills
including table styles, borders set on cells, cell margins and anchor), charts as a simple sketch
of their cached data.

## Not covered (drawn approximately or skipped, listed in `scene.notes`)

Effects (shadows, glow, 3-D, soft edges), WordArt warps, picture recolouring, EMF/WMF/TIFF
pictures (grey box), pattern fills (mixed colour), radial gradients (drawn linear), tiled
pictures (stretched), SmartArt, embedded objects and media (labelled boxes), table borders that
only a table style defines, text in layout or master shapes uses only its own run settings,
stacked East Asian text (rotated lines), kerning, tabs (four spaces), chart axes, legends and
labels. A shape that fails to draw is skipped with a note; the renderer never throws on a shape.

Alignment is visual: `algn="r"` is the right in both directions (as PowerPoint and LibreOffice
draw it); a right-to-left paragraph keeps its margin and bullet on the right.

## Comparing with LibreOffice

`pnpm --filter @slidecraft/render compare --family corporate-clean,cjk [--limit n] [--out dir]`
builds stress corpus decks, converts them with `soffice --headless --convert-to pdf`, rasterises
with `pdftoppm -r 50 -png`, and checks that every word LibreOffice drew lies inside one of our
text blocks (3% of the slide width tolerance). It writes `side-<n>.png` (ours left, LibreOffice
right) to look at. Not part of CI.

The machine needs LibreOffice, poppler and the metric-compatible fonts (Carlito, Caladea,
Liberation). Alias Calibri Light to Carlito in `~/.config/fontconfig/fonts.conf`, then run
`fc-cache -f`:

```xml
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig><alias binding="same"><family>Calibri Light</family><prefer><family>Carlito</family></prefer></alias></fontconfig>
```

Last run (2026-12-20, 20 families, first deck each): 96 to 99% of LibreOffice's words inside our
text blocks; charts lower (axis labels are not drawn). Known differences seen side by side:
LibreOffice centres `wrap="none"` auto-fit text boxes that PowerPoint keeps left; Node text
widths for Arabic are estimates (the browser measures real fonts).
