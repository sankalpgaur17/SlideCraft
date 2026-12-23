# Infographics (Max): design and plan

Date: 2026-12-14. Pending feature 5 / action item G in CLAUDE.md. Plan: **Max**. Not on the home
page (tool page, `/tools`, pricing Max card, Slidey and About only).

## What the user does

1. Drops a deck. The tool reads every slide (rules, no AI) and lists the slides that have content
   to rebuild, with their title and item count. The first slide with a list is selected.
2. **Click 1: pick the slide.** The gallery shows the styles (33 since 2026-12-23, grouped by purpose), drawn by the same layout code
   that builds the slide (no render service). Styles that fit this slide come first, each with a
   one-line why ("4 points, each with a date"); styles that do not fit are greyed with why not.
3. **Click 2: pick a style.** The AI maps the slide's own text into the style's slots (and may
   write short labels). The review shows a live preview and the mapping, slot by slot: the user
   can edit any label or text, remove items, and open **Customise** (items shown, colours: one
   accent in shades or all theme accents, add a new slide after it or replace the slide).
4. **Add infographic** (or Replace the slide): built, verified, fit-checked; download.

Defaults (add after the slide, one accent in shades, all items that fit) give a good result.
Failure leaves the deck unchanged and says why in one plain sentence.

## Layouts (one definition each, `packages/tools/src/infographics/layouts.ts`)

Each layout is data (`id`, name, `min`/`max` items, which slots it uses: label, detail, value,
date, groups, centre) plus one geometry function `frame + items + style -> DrawShape[]`. The
gallery previews call the same function with the slide's real items and draw the shapes as SVG.

| Layout     | Items              | Shapes                                                                         |
| ---------- | ------------------ | ------------------------------------------------------------------------------ |
| process    | 3-6                | numbered badges on a thin line, label + detail under each (column on portrait) |
| timeline   | 3-6                | axis line, dots, date above, label + detail below (vertical on portrait)       |
| comparison | 2 groups, 1-6 each | two header bars + text cards, thin divider                                     |
| kpi        | 2-4                | cards: big value, label, accent bar (2x2 grid on portrait)                     |
| cycle      | 3-6                | ring of circles with curved arrows, text boxes outside                         |
| funnel     | 3-5                | trapezoid layers narrowing, label inside, detail beside                        |
| pyramid    | 3-5                | triangle split in layers (top triangle, trapezoids), detail beside             |
| hub        | 3-6                | centre circle (title or centre text), spokes to item cards                     |
| roadmap    | 3-5                | phase arrows (homePlate/chevron) in a band, detail under each                  |
| list       | 2-8                | numbered badges + label + detail rows (two columns when more than 4)           |

Style: theme fonts (`+mj-lt` labels, `+mn-lt` text), theme colours only (`accent1` shades by
default, accents 1-6 on request; text `tx1`, muted text `tx1` 75 %; text on fills picks `lt1` or
`dk1` by contrast), one line weight (1.5 pt), generous spacing (gaps 4-6 % of the frame), no
pictures, no emoji. Text sits in real text boxes (or inside the shape it labels). Font sizes per
role (value, label, detail) are the same for every item: the largest size where every item fits,
measured with the fit guard's own estimator (`estimateText`), never below 10 pt (value 14 pt).

Frame: the area under the title and above the footers, inside the slide margins (any slide size:
16:9, 4:3, A4/portrait; portrait frames switch the row layouts to columns). In replace mode,
pictures or other kept shapes in that area shrink the frame to the old text's area.

RTL (Arabic/Hebrew paragraphs or `rtl` set): the layout is mirrored left to right, directional
shapes flipped, paragraphs `rtl` and right aligned.

## Content and mapping

`readSlideContent(deck, slide)`: title, the text paragraphs of the slide's content shapes
(not title, footer, hidden or table) with level and id, a `groups` hint (two side-by-side text
boxes = comparison), and the shapes the infographic would replace.

`rankLayouts(content)`: for each layout `fits`, a score and a one-line `why` (counts in range,
dates on each item for timeline/roadmap, numbers on each item for KPI, two groups for
comparison, words such as step, phase, stage, funnel, cycle).

`rulesMapping(content, layout)`: level 0 paragraphs are items, deeper ones their detail;
`Label: detail` (or `-`) splits into label and detail; KPI value and timeline date are the
first number/date token. Used when the AI cannot be reached (with a note) and in tests.

AI task `infographic` (tier `fast`, text only, Max): input `{ slideTitle, layout: { id, min, max,
slots }, paragraphs: [{ id, level, text }] }`; output one item
`{ id, items: [{ paragraphs: [ids], label, detail, value, group }], groupTitles, centre }`.
Checks (`checkMapping`, sent back once as repair hints): ids exist and are used once, item count
in range, `detail` is verbatim text of its paragraphs, `value` is verbatim text of its paragraphs,
label at most 5 words / 40 characters, plain text, and the protected tokens (numbers, dates,
currency, %, URLs: `protectedTokens`) of every used paragraph are all kept in the item, with no
new ones (only tokens from the slide). Paragraphs not used are listed as "Not shown".

## Engine (`packages/pptx-core`)

- Op `addShapes { slide, group: { name, altText } | null, shapes: DrawShape[] }`: preset shapes
  (`rect`, `roundRect`, `ellipse`, `triangle`, `trapezoid`, `chevron`, `homePlate`,
  `blockArc`, `line` as `p:cxnSp`, text boxes), theme colour references with `lumMod`/`lumOff`,
  line width/dash/arrow end, rotation/flip, text paragraphs (size, bold, colour, align, font
  `major`/`minor`, rtl, lang) with insets and anchor, no autofit. Grouped in one `p:grpSp`
  (identity child transform) on top of the z-order. New `cNvPr` ids above the slide's maximum.
- `insertSlideCopy(pkg, index, keepIds)`: a new slide right after `index` on the same layout,
  with the background, colour map override, transition and only the kept shapes (title, footer
  placeholders), the relationships those use, a copy of the notes page, the slide id after the
  source in its section.
- Verifier: `expectedAddedShapes` (output slide → expected shapes: one new group with children
  in order, preset, bounds, text exactly, fills by theme name) and `insertedSlides` (output
  position, source slide, kept shape ids: every other slide compared one to one, the new slide
  compared with its source minus the dropped shapes, its notes equal to the source's).

## Verification and guards

1. `verifyEdit` against the original (only the target slide, or the new slide plus
   presentation parts, may change; shapes removed only in replace mode; notes kept).
2. Fit check on the target slide of the output: every new text shape fits (`estimateFit`), no new
   text overlaps any other text, every new shape inside the slide. On failure the sizes step down
   once more; then the tool refuses ("The text is too long for this style...").
3. Token check of the final plan against the slide text (user edits allowed and marked).

## Web

`/tools/infographics` (`ToolPage` + its own `InfographicTool` on the shared workspace), worker
jobs `infoRead`, `infoPlan` (AI), `infoApply`; SVG gallery and preview from the layout code;
mapping editor; Customise disclosure. Catalogue: `tools.ts` (ai, Max, live), `tool-pages.ts`
copy and JSON-LD, sitemap (automatic), pricing Max bullet "Infographics", Slidey catalogue live,
About mention. Gateway: `TASK_PLAN.infographic = 'max'`, tiers, allow-list regenerated, docs.

## Tests

- Engine: `addShapes` XML/undo/validation; `insertSlideCopy` (layout, notes, sections, rels);
  verifier modes (accepts the planned shapes, refuses changed text/bounds/extra shapes/slide
  changes).
- Tools: geometry of all layouts on 16:9, 4:3, portrait and long text (inside frame, no
  overlapping text boxes, sizes within limits, mirrored RTL); `rankLayouts`; `rulesMapping`;
  `checkMapping` and the AI round trip with `FakeProvider`; `buildInfographic` end to end
  (verified, fit-checked, numbers kept, add and replace, notes kept, deck unchanged on failure);
  prompt catalogue and allow-list.
- Web: unit (job protocol), e2e with a mocked gateway (pick slide, pick style, edit, add,
  download opens and has the new slide), screenshots light and dark.
- LibreOffice render of every layout on 16:9, 4:3 and a long-text deck, looked at by eye.

## Render check (2026-12-15)

Every layout built on 16:9, 4:3 and portrait (A4-like) slides, short and long text, converted with
LibreOffice and looked at: `docs/testing/infographics-render-16x9.png`,
`docs/testing/infographics-render-portrait.png`. Fixes from the check: row layouts are centred in
the free area (top-anchored text boxes shrink to their text), comparison cards have a height cap,
a single short line is body text (not a bold heading), KPI cards show the number once, the hub's
centre text is sized to the circle's inner square, the portrait cycle stays inside its area.
Known: with five long items the hub's cards get small text (the review warns below 14 pt; the
numbered list or pyramid reads better).

## Styles added 2026-12-23 (23 more, 33 in total)

Code: `kit.ts` (shared drawing helpers), `styles-a.ts`, `styles-b.ts` (geometry), ranking rules in
`content.ts` (`rankMore`), gallery groups from `LAYOUT_GROUPS` (`types.ts`), each style carries a
`group`. Same rules as the first ten: one definition draws gallery thumbnails and the built slide,
theme colours and fonts only, text sized by the fit estimate, mirrored for RTL, nothing off the
frame. No new engine geometry: only the presets `addShapes` already writes (ticks and crosses are
drawn with two lines each, Venn circles use a fill with alpha).

| Group     | Styles (new in bold)                                                                                |
| --------- | --------------------------------------------------------------------------------------------------- |
| Process   | process, cycle, **chevron steps**, **staircase**                                                    |
| Compare   | comparison, **pros and cons**, **before and after**, **2 x 2 matrix**, **SWOT**, **Venn**           |
| Numbers   | kpi, **bar stats**, **progress bars**, **big number**, **number row**                               |
| Hierarchy | funnel, pyramid, hub, **org chart**, **pillars**, **target**, **layer stack**                       |
| Time      | timeline, roadmap, **zigzag path**, **vertical timeline**                                           |
| Lists     | list, **numbered cards**, **feature grid**, **checklist**, **agenda**, **key takeaways**, **quote** |

Ranking (`rankMore`): counts must be in range; bars need a number of the same unit on each point,
progress a percentage on each point, big number a number in the first point, SWOT all four words,
quote exactly one statement, matrix exactly four points, pros and cons / before and after two
groups. Keywords raise a style (agenda, takeaways, checklist, org, pillars ...). A style that cannot
fit stays in the gallery, dimmed, with its plain reason. Dropped after rendering: none; considered
and not built: hexagon grid, donut and percent rings (no arc preset in the engine), Gantt plan,
swimlane (need ranges or lanes the slide text does not give).
