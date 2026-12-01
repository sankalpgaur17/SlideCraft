# Step 2 (document model + resolver) — follow-ups and rulings

From the step 2 build (subagent-driven, per-task review + final whole-branch review, 2026-12-01).

## Must handle in step 3 (editing)

- `NsView` is a snapshot per XmlDocument: elements added later have no namespace scope, so lookups miss silently. Step 3 invalidation must cover the NsView cache as well as the resolved-value caches.
- Move Deck's cache maps and `softXml`/`warn` plumbing into a resolver/cache module (deck.ts is ~500 lines, text.ts ~440) and add invalidation.
- Mutable internals reachable at runtime (`pkg`, `themeFor`, `colourMapFor` return live Maps/trees; tagged `@internal` only).

## Deferred (low risk)

- Missing theme part now raises both MISSING_THEME and BAD_REFERENCE (PART_NOT_FOUND) — restore the `hasPart` guard in `themeFor`; fix its docstring.
- A corrupt non-slide part is re-parsed on every lookup (warning is de-duplicated; cost only).
- Autofit: a layout's `normAutofit fontScale` is inherited into the slide's `renderedSize`; fontScale is computed per text body, so inheriting only the autofit _type_ may be more faithful. Verify in step 7.
- Table-style part precedence pairs (bandV/bandH, firstCol/lastCol, firstRow/lastRow) unverified against PowerPoint (comment in code).
- Group flips not applied to child rotation; inherited xfrm from a grouped layout placeholder skips the layout's group transform.
- Spec wording: §4.3 lists spPr → p:style → placeholders, §4.6 spPr → placeholders → p:style; code follows §4.6. Align the spec.
- Script detection edge cases: ª µ º, Hebrew presentation forms, CJK Ext B+, Korean Hanja with `lang="ko"` → Hans; `lang=""` stops the chain.
- Provenance labels: fontRef / style-derived fill/outline report the level's part, not the theme part; a slide's own `bgRef` reports `shape` though theme-derived.
- Warnings raised lazily on resolve (PLACEHOLDER_UNMATCHED, hyperlink/notes BAD_REFERENCE): the list depends on what has been resolved.
- Tests: weak assertions in model-api (effectiveFont), layout/master/notes shapes not covered by invariants, sldId NaN unvalidated, notes text ignores `a:br`, alternateContent flag only on top-level Choice shapes, `sp()` fixture helper doesn't escape names, README example lacks `!` under `noUncheckedIndexedAccess`.

## Rulings made during the build (cost if wrong)

- Placeholder with no `type` reports `obj` (OOXML default) and matches as body — one mapping tweak.
- Plan's expected slide size for the pptxgenjs 16:9 deck was wrong; tests assert the real `sldSz` — none.
- Extra module `text-chain.ts` added to keep files small — none.
- Warnings raised lazily at resolve time — order-dependent warning list.
- Paragraph `indent`/`marginLeft` default `{0, builtInDefault}` (OOXML defaults) — one tweak.
- `renderedSize` uses the inherited autofit — see deferred autofit note.
- Hyperlinked runs without explicit colour take theme `hlink` — matches PowerPoint.
- Placeholder with no fill anywhere → `none` / `builtInDefault` — one tweak.
- Outline merges per property; composite source = highest-priority contributing level — imprecise provenance for mixed outlines.
- Slide's own `bgRef` → source `shape` — label tweak.
- deck.ts over the ~400-line guideline accepted until step 3's cache rework — refactor later.
- Two implementers wrote code before tests (RED captured afterwards); reviews judged the tests discriminating — weaker tests.
