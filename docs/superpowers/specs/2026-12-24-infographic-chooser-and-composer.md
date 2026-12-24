# Infographics: the AI style chooser (built) and the layout composer (later)

Date: 2026-12-24. Status: chooser built on branch `claude/infographic-chooser`, composer planned.

## Chooser as built

Goal: the AI looks at the slide and decides what the content is and which of our 33 styles suit it; the user then picks.

- Step `chooseInfographics` (`packages/tools/src/infographics/choose.ts`), AI task `infographicChoose`, fast tier, Max plan, one optional slide picture (JPEG 900 px from `renderSlideToBlob`, at most 1 MB), free models first then Haiku 5.5 only when needed (the usual chain, never Sonnet).
- Input: slide title, paragraphs (id, level, text), a few facts (top-level points, two columns, other shapes kept) and the catalogue of styles that fit this slide at a readable size, each with its slot limits (min, max, value, groups, centre) and the text size the rules measured (`rankLayoutsFitted`). Styles that do not fit are never sent.
- Output (strict schema, enum of style ids): `kind` (process, comparison, numbers, hierarchy, timeline, list, quote, other), `noneFit` + `noneReason`, and up to 5 suggestions, each with style id, a one-line plain reason, a confidence and the slot mapping (same shape as the old mapping call). One call gives choice and mapping.
- Checks per suggestion: style must be in the fitting set and not repeated; item count within the limit; `checkMapping` (every slot text copied from the slide, numbers, dates, names and links untouched); drawn once with the deck's style, dropped if it cannot be drawn or its smallest text is under 10 pt. Dropped suggestions are logged (`result.dropped`, notes). If none survive, the answer is asked again once with `escalate`, then the rules take over.
- Fallback: no provider, failure, timeout or refused answer gives the rules' top 3 styles with the rules' mapping, exactly as before (`by: 'rules'`). A failed call with a picture is repeated once without it. The old `proposeInfographic` mapping call stays for gallery picks and as the path when the user builds before the AI has answered.
- `noneFit: true`: the page says so with the reason and shows the best standard styles; the composer would answer this case later.
- UI: after the slide is read, the page asks once per slide (skipped without a gateway or pass) and shows "Suggested for this slide" (previews drawn from the same definitions, a reason under each, "Chosen by AI" or "Chosen by our rules"); the first is preselected and the main button builds it from the AI's own mapping with no second call. The full gallery stays under More options.
- Scope guard: `packages/tools/test/infographic-scope.test.ts` diffs every package part after a build (add and replace, 16:9, 4:3, RTL, custom theme and fonts and layouts): only the slide list (add) or the slide's own shape tree (replace) may change; theme, masters, layouts, fonts, size, other slides and notes are identical; the only new shape is one group named "Infographic".

## Composer plan (not built)

For `noneFit` slides or when the user wants something different: the AI emits a strict layout schema, not XML.

- Schema: a list of elements from our shape kit only (rounded boxes, circles, chevrons, arrows, lines, number badges, text slots), each with a grid position (columns and rows on the slide's free frame, not free EMU numbers), a role (heading, body, value, label) and the slide paragraph ids that fill it.
- Engine, in order: validate the schema; snap to the grid; measure text with the fit estimate and shrink to a readable size; check overlaps, the slide edges and the title and footer; mirror for RTL; compare words (every word of the source appears once, nothing new); build with `addShapes` (theme colours only) and verify with the existing `expectedAddedShapes` mode. Any failure drops the composition and the standard options remain.
- Labelled "Custom" in the suggestions, Max only, at most one per slide per run, and always shown with a preview before building. The scope guard test above applies unchanged.
- Extension point: `ChooseResult.suggestions` entries carry `plan`; a custom layout would add a second kind of suggestion with `layoutSpec` instead of `layout`, handled by a `composeInfographic` step beside `chooseInfographics`.
