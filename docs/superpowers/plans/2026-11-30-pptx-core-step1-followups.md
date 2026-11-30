# pptx-core step 1 — follow-ups and rulings

Carried from the step 1 build (subagent-driven, per-task review + final whole-branch review on 2026-11-30).

## Must fix before step 3 (editing operations accept user text)

- XML serializer does not validate mutated trees: comment containing `--`, CDATA containing `]]>`, invalid XML characters.

## Deferred (low risk)

- ZIP reader: archive with exactly 0xFFFF entries and no ZIP64 locator reports `ZIP_CORRUPT` instead of `ZIP_TOO_MANY_ENTRIES`; ZIP64 locator overrides non-saturated EOCD fields; more ZIP64 edge-case tests (values ≥ 2^53, missing extra field), EOCD-comment test.
- CFB: a legacy `.ppt` containing the UTF-16 text `EncryptionInfo` is reported as `ENCRYPTED` (message wording only).
- XML: literal U+FEFF characters in source (use escapes); no test pinning CRLF→LF normalisation in element content.
- OPC: `addRel` on an empty self-closing rels part not serialised in a test; encoded PartName lookup not tested.
- PptxPackage: `openPackage` builds the package twice (discards caches); `resolve` doesn't canonicalise `sourcePart`; `stripInternal` hides the constructor (make it non-constructible); `getXml` on a part set via `setPartBytes` is not cached.
- Tests: some weak assertions in write tests; `COUNT_CHANGED` only tested for `partCount`; corpus regenerated per test; `scripts`/`master` decks not content-asserted.
- `reachability.ts` builds keys with `toLowerCase()` rather than the shared `partKey`.

## Rulings made during the build (cost if wrong)

- R1: ran Prettier over all files once, docs included; `.prettierignore` for lockfile/dist/coverage/.superpowers — docs whitespace churn.
- R2: ESLint ignores dist, coverage, .superpowers, node_modules — none.
- R3: no-edit write keeps input entry order with `[Content_Types].xml` moved first — one test tweak.
- Task 4 implementer skipped the RED run; accepted, review judged the tests — weaker tests (review caught two bugs, both fixed).
- Subagent commits carry their own model's attribution trailer — cosmetic.
- DOCTYPE in the main part is rejected at `openPackage` (Strict detection parses it), not at `getXml` — none.
