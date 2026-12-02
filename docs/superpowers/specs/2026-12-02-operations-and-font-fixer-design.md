# Step 3: Safe-change engine + font fixer — Design

Date: 2026-12-02 · Status: draft, awaiting approval
Builds on: step 1 (package reader/writer, merged) and step 2 (document model + resolver, merged). Context: `docs/slidecraft-context.md` §5 layers 5–7, tool 1.

## 1. Intent and why

Steps 1–2 let the engine open and understand a deck. Step 3 lets it **change a deck safely** and ships the first real tool, the **font fixer**.

Every later tool (and the AI) will change decks the same way: by producing small, checked, written instructions ("operations") that a deterministic engine applies, records and verifies. The original file is never touched, the AI never edits XML, and every change can be undone individually. This is the "AI decides, rules guarantee" promise made concrete.

The font fixer is the first consumer: one click makes fonts consistent (one heading font, one body font, correct fonts for Hindi/Arabic/CJK text), keeps deliberate choices, and asks the user nothing.

## 2. Decisions from brainstorming

| #   | Decision                                                                                                                                                                  | Who                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| E1  | Font choice: **SlideCraft suggests, the user can change it.** The suggestion is made by rules (no AI).                                                                    | user                                |
| E2  | Project principle: **rules first; AI only for judgment calls rules can't make** (save tokens).                                                                            | user                                |
| E3  | **Minimal user interaction, best possible output.** One click ("Fix fonts"); no questions by default.                                                                     | user                                |
| E4  | Heading vs body is decided **per piece of text**, not per box (headings typed into body boxes or text boxes count).                                                       | user (raised), Claude (rules)       |
| E5  | Unclear cases are **left unchanged** (safe) and **marked for the AI** to decide once the AI layer exists; until then they appear only in the collapsed report.            | Claude, per E2/E3                   |
| E6  | WordArt / styled text (warped text, outlines, gradient/picture text fills, 3D) is **kept as designed**, listed quietly in the report.                                     | Claude, accepted                    |
| E7  | Later (AI step): a **single AI review call at the end** of a fix looks over the result for anything abnormal. Not built in step 3; step 3 must leave a clean hook for it. | user                                |
| E8  | Changes are written **instructions (operations)** validated and applied by the engine; no direct object setters, no slide rebuilding.                                     | Claude (one sensible way), accepted |
| E9  | Selectable fonts: fonts shipped with PowerPoint on both Windows and Mac, plus the deck's own theme fonts.                                                                 | Claude, accepted                    |

## 3. Goals, non-goals, anti-goals

Goals

- Operation layer: schema-validated operations, applied atomically, each producing a change record (before/after) that supports per-change undo and accept/reject.
- Model invalidation after edits (resolver caches and namespace views stay correct).
- Verifier that compares before vs after and blocks output on any unexpected difference.
- Font fixer: analyse → suggest → plan operations → apply → verify, fully automatic.
- Prerequisites carried from steps 1–2 (§6.0).

Non-goals (step 3)

- A real AI vendor integration (E10: provider-neutral slot + fake provider only). No UI. Other tools.
- Changing font sizes, colours, bold/italic, words, notes text, chart text, SmartArt text.
- Removing embedded fonts (report only).

Anti-goals

- Any change to text content, numbers, run count, shape count, slide count.
- Touching text the rules aren't sure about.
- A "fixed" deck that renders worse on another computer (font not installed there).
- An output PowerPoint would offer to repair.

## 4. Approaches considered

|       | Approach                                                                                                            | Trade-off                                                                            | Verdict    |
| ----- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------- |
| **A** | **Operations as plain data, validated, applied to the XML trees by an engine that records before/after per change** | Serialisable (AI can propose them), checkable, per-change undo; needs a small engine | **Chosen** |
| B     | Setter methods on model objects                                                                                     | Simpler, but the AI can't propose them; no per-change records/undo                   | Rejected   |
| C     | Rebuild slides from the model                                                                                       | Loses everything the model doesn't understand (SmartArt, animations, unknown XML)    | Rejected   |

## 5. Font fixer behaviour

### 5.1 What the user sees (UI comes later; the engine provides the data)

```
Fonts in this deck: Calibri (41 places), Arial (9), Times New Roman (2)
Suggested:  Headings → Calibri Light    Body → Calibri     [Change]
Hindi text → Nirmala UI   (only when the deck has Hindi)
[ Fix fonts ]
Result: Fixed 48 · Kept on purpose 3 · Left for review 2   (collapsed)
```

### 5.2 Analysis (rules only)

For every run on every slide (via the step-2 resolver):

- **Role**: `heading` / `body` / `unsure`.
  - `heading` if the run's shape is a `title`/`ctrTitle` placeholder; **or** the paragraph scores ≥ 3 of: rendered size ≥ 1.3× the slide's body size (median rendered size of body-role text on that slide, else the master body level-1 size); ≤ 12 words; first paragraph of its shape or within the top 25% of the slide; bold or ALL CAPS; followed in the same shape by smaller text.
  - `body` if it scores ≤ 1 of those signals (and isn't a title placeholder).
  - `unsure` otherwise (score 2).
- **Script**: from step 2 (`Latn`, `Deva`, `Arab`, `Hebr`, `Hans`, `Hant`, `Jpan`, `Hang`, `Thai`, `other`) → slot `latin` / `eastAsian` / `complexScript`.
- **Keep (deliberate)**, never changed, listed under "Kept on purpose":
  - monospace fonts (Consolas, Courier New, Courier, Lucida Console, Menlo, Monaco, Cascadia Code/Mono, Source Code Pro, Fira Code, JetBrains Mono, Roboto Mono);
  - symbol fonts (Wingdings, Wingdings 2, Wingdings 3, Webdings, Symbol, Marlett, MT Extra, Segoe UI Symbol, Segoe UI Emoji, Segoe MDL2 Assets, Segoe Fluent Icons) and bullet fonts;
  - WordArt / styled text: body `prstTxWarp` other than `textNoShape`, run text outline (`a:ln` on rPr with a fill), run gradient/picture/pattern fill, body `scene3d`/`sp3d`;
  - field runs (slide numbers, dates) keep their font unless they share a paragraph with fixed text (then follow it).
- **Unsure (left unchanged, marked for AI)**:
  - role `unsure`;
  - a rare font (used in ≤ 2% of the deck's characters) appearing only in short texts (≤ 3 words) outside placeholders — could be a logo/wordmark or a mistake.
- Skipped by the model (SmartArt, charts, OLE, media) are untouched and reported.

### 5.3 Suggestion (rules only, E1)

- If ≥ 50% of the deck's characters already resolve to the theme's major/minor fonts → suggest the **theme fonts** (headings = major latin, body = minor latin).
- Otherwise → heading = most-used font among heading-role runs, body = most-used among body-role runs, each restricted to the selectable list (E9); if the most-used isn't selectable, use the theme font if selectable, else `Calibri Light` / `Calibri`.
- Per script present in the deck: the theme's script font if set and selectable; else the default for that script from the selectable list (`Deva` → Nirmala UI, `Arab` → Arial, `Hebr` → Arial, `Thai` → Leelawadee UI, `Jpan` → Yu Gothic, `Hans` → Microsoft YaHei, `Hant` → Microsoft JhengHei, `Hang` → Malgun Gothic).
- Selectable list lives in one data file; the initial list (to verify against current Office font lists before release): Aptos, Aptos Display, Calibri, Calibri Light, Cambria, Arial, Arial Black, Georgia, Verdana, Tahoma, Trebuchet MS, Times New Roman, Century Gothic, Garamond, Segoe UI, plus the script fonts above. Theme fonts of the deck are always selectable.

### 5.4 Plan → operations (minimal, clean edits)

The fixer points text at the theme rather than stamping fonts everywhere, so the deck stays clean and new slides match:

1. `setThemeFont` major latin = heading choice, minor latin = body choice; script entries (`<a:font script="Deva" …>`) and `ea`/`cs` slots for scripts present.
2. For every **non-kept, non-unsure** run whose effective font in its script slot differs from the target: find **where that font is defined** (step-2 provenance: run `rPr`, shape `lstStyle`, layout/master placeholder `lstStyle`, master `txStyles`, presentation `defaultTextStyle`, `p:style` fontRef) and emit `setFontRef` there, setting the slot to the theme reference (`+mj-lt` for heading, `+mn-lt` for body; `+mj-ea`/`+mn-ea`, `+mj-cs`/`+mn-cs` for other scripts).
   - Editing a shared level (master, layout, presentation default) is allowed only if **every** run inheriting from it is a non-kept, non-unsure run of the same role; otherwise the edit goes to the individual runs' `rPr` instead.
   - A heading-role run inside a body box inherits a body font from the list styles → edit that run's `rPr` to `+mj-lt`.
3. Re-resolve and confirm every planned run now resolves to its target; any that doesn't → revert its ops and report it (never guess).
4. Running the fixer again on its own output yields **zero operations** (idempotent).

### 5.5 AI steps — built in step 3, provider-neutral (E5, E7, E10)

- **E10 (user): no AI vendor or model is chosen yet.** Step 3 builds a provider-neutral slot; the vendor/model are configuration decided later. With no provider configured, the fixer runs rules-only (unsure items stay unchanged).
- **Provider interface** (`packages/tools/src/ai/provider.ts`):
  `interface AiProvider { complete(req: AiRequest): Promise<AiResponse> }` with
  `AiRequest { task: 'classifyFontRoles' | 'reviewFontFix'; system: string; input: unknown /* JSON data */; outputSchema: JsonSchema; maxOutputTokens: number }` and
  `AiResponse { output: unknown /* parsed JSON */; usage: { inputTokens: number; outputTokens: number }; model: string }`.
  A vendor adapter (later) implements this; step 3 ships only a scripted **fake provider** for tests.
- **AI call 1 — classify unsure items** (only if there are any; one call for the whole deck, items batched):
  input = the `unsure` list (`id`, text, current font, size, position, signals) as JSON **data**; output = `{ items: [{ id, role: 'heading'|'body'|'keep', reason }] }`.
  Rules validate the output (schema, every id known, no extra ids, role in the allowed set). Invalid → **retry once** with the validation error fed back; still invalid → leave those items unchanged and report. Valid roles become the same `setFontRef` operations the rules produce (or a pin for `keep`).
- **AI call 2 — final review** (E7, always one call when a provider is configured):
  input = a compact brief of the result (per slide: text snippets with role, before/after font, kept/unsure lists, change summaries); output = `{ findings: [{ changeId?: string, runId?: string, issue: string, action: 'revert'|'flag' }] }`.
  The AI can only **revert** a change or **flag** something — never propose new edits. Validation as above; `revert` undoes that change via the edit session (then the verifier re-runs); `flag` appears in the report.
- Safety: deck text is sent as data, never as instructions (system prompt says so); the AI never sees or edits XML; text cannot change because the AI only returns labels/ids. Token guard: at most 200 unsure items and a ~30k-character brief per call (excess → left unchanged / summarised); usage and cost per call recorded in the report.
- Without a provider, or on any provider error/timeout: rules-only result, with a note in the report.

## 6. Engine design

### 6.0 Prerequisites (from step 1–2 follow-ups)

- Serializer validates mutated trees: reject (typed `PptxError`) comment containing `--` or ending in `-`, CDATA containing `]]>`, PI body containing `?>`, characters not allowed in XML 1.0 (C0 controls except tab/LF/CR, U+FFFE/FFFF, lone surrogates) in text or attribute values, and element/attribute names that aren't valid XML names.
- Namespace views: invalidated for any document that is edited (new elements get correct scope).
- Deck caches moved out of `Deck` into a cache module with `invalidate(parts)`; `pkg`, theme and colour-map internals no longer return live mutable objects to callers outside the engine.
- Restore the `hasPart` guard in `themeFor` (single MISSING_THEME warning).

### 6.1 Operations

- Plain JSON objects: `{ op: string, …fields }`, validated by a hand-written schema validator (no new runtime dependency). Invalid → `PptxError(OP_INVALID)` with the field path; nothing applied.
- Step-3 operations (others added by later tools):
  - `setFontRef { target: FontTarget, slot: 'latin'|'eastAsian'|'complexScript', typeface: string }` — typeface may be a theme reference (`+mj-lt` …) or a font name.
  - `setThemeFont { theme: partName, collection: 'major'|'minor', slot: 'latin'|'eastAsian'|'complexScript', typeface: string }` and `setThemeScriptFont { theme, collection, script, typeface }`.
- `FontTarget` addresses where the font is defined: `{ kind: 'run', id }` (run `rPr`, created if absent) or `{ kind: 'listLevel', part, owner: 'shape'|'placeholder'|'txStyles'|'defaultTextStyle', ref, level }` — produced by the resolver's provenance, never hand-built by callers.
- XML writes respect DrawingML child order (e.g. in `a:rPr`: ln, fills, effects, highlight, uLnTx/uLn, uFillTx/uFill, latin, ea, cs, sym, hlinkClick, hlinkMouseOver, rtl, extLst).

### 6.2 Edit session

- `const edit = beginEdit(deck)` → `edit.apply(ops): ChangeRecord[]` (all-or-nothing per call) → `edit.undo(changeId)` / `edit.undoAll()` → `edit.result(): { bytes, report }` (writes via `writePackage`, then verifies).
- `ChangeRecord { id, opIndex, op, part, path /* element index path */, before: string /* XML of the element */, after: string, summary /* human text, e.g. "Slide 4 title: Arial → heading font" */, targets: string[] /* run ids affected */ }`.
- Undo restores the element from `before`; undoing a change that a later change touched also undoes the later one (reported).
- After each `apply`/`undo`, the deck's caches and namespace views for the touched parts are invalidated; the model is rebuilt lazily.

### 6.3 Verifier (before vs after)

`verifyEdit(originalBytes, outputBytes, expectations)` → report; any failure **blocks** the output (the caller offers the original).

- Step-1 integrity (`verifyPackage`) passes.
- Same slide count, same shape count and kinds per slide, same paragraph and run count per shape, **identical text per run** (so numbers, dates, names, URLs are preserved by construction).
- Only allowed parts changed (for the font fixer: slides, layouts, masters, theme, presentation).
- Only allowed properties changed (for the font fixer: resolved fonts per slot; size, colour, bold/italic etc. identical for every run).
- Report: before/after counts, changed parts, skipped items with reasons, kept/unsure lists.

### 6.4 Decisions settled after the builder check (Claude's calls)

1. **Font origin from the resolver.** pptx-core gains public `deck.fontOrigin(runId, slot): FontTarget | null` (where the run's effective font for that slot is defined) and `deck.fontInheritors(target, slot): string[]` (run ids whose effective font comes from that place; computed once by resolving all runs, cached). `FontTarget` is serialisable: `{ kind: 'run', id }` or `{ kind: 'level', part, path: number[] /* element index path from the part root */, owner: 'shapeListStyle'|'layout'|'master'|'masterTextStyle'|'presentationDefault'|'shapeStyle'|'tableStyle', level: number | null }`. Index paths stay valid because step-3 edits only add/replace children _inside_ `a:rPr`/`a:defRPr`/`a:fontRef`/theme font elements, or create an `a:rPr` as the first child of an `a:r` (which only shifts paths below that run).
2. **Ids are stable under step-3 edits**: no operation adds or removes shapes, paragraphs or runs, so positional ids (`s4-12/p0/r2`) don't change. The verifier enforces this.
3. **Verifier expectations are exact**: `expectations` = map run id → expected effective font per slot for every planned run; **every other run, including kept and unsure ones, must resolve to exactly the same fonts as before**. Therefore the planner **pins** kept/unsure runs that a theme or shared-level edit would otherwise change: it emits `setFontRef` on that run's `rPr` with its current concrete typeface.
4. **Theme operations**: `setThemeFont` sets the `typeface` of `a:latin`/`a:ea`/`a:cs` under `a:majorFont`/`a:minorFont`. `setThemeScriptFont` replaces the existing `<a:font script="X">` entry, or adds one. The fixer sets script entries for scripts present in the deck and leaves empty `ea`/`cs` slots empty (runs pointed at `+mn-cs`/`+mj-ea` then resolve through the script entry, as in step 2).
5. **Undo by identity, in place** (as built): each change records a precise undo step — an attribute edit restores only that element's attributes in place; an insertion is undone by removing the inserted element from its parent (by identity), restoring the parent's original self-closing form when it becomes empty. Steps locate elements by identity; if an element is no longer in its part, undo fails with `EDIT_UNDO_FAILED`. A later change "depends" on an earlier one if their anchor elements are the same, an ancestor, or a descendant; undoing the earlier one undoes dependents first (reported).
6. **Weak inputs**: role scoring uses `renderedSize`, falling back to `size`; if size is unknown the size signal counts as not met. The 2%-rare-font rule counts characters of text runs only (not fields or breaks), including kept runs.
7. **Packaging**: `packages/tools` joins the pnpm workspace with the same tsconfig/ESLint/Vitest setup and its own 90% coverage gate; CI already runs `pnpm -r`. Tools use only pptx-core's **public** API; pptx-core adds public exports for the operation types, `beginEdit`, `verifyEdit`, `fontOrigin`/`fontInheritors`.
8. **Performance budget** (< 3 s, 200 slides) includes the verifier's full re-open + re-resolve of the output.

## 7. Where code lives

- `packages/pptx-core/src/ops/` — validator, operations, edit session, change records, verifier.
- New package `packages/tools` (`@slidecraft/tools`) — `font-fixer/` (analyse, suggest, plan), selectable-font data. Depends on `@slidecraft/pptx-core` only. Same toolchain, CI and coverage gate.

## 8. Testing

- Prerequisites: serializer rejection cases; namespace view after inserting elements; cache invalidation (resolve → edit → resolve gives the new value).
- Operations: validator rejects malformed ops with field paths; each op on run / list levels / theme; child-order correctness; all-or-nothing on failure.
- Undo: undo one, undo all → re-serialised parts equal the originals; dependent-undo case.
- Verifier: catches a changed character, a dropped run, a changed size/colour, an unexpected part change.
- Font fixer fixtures (deck-builder): mixed fonts across slides; heading typed in a body box; bold big line in a text box; WordArt; code in Consolas; Wingdings bullets; rare-font short label (unsure); Hindi + English; Arabic; Japanese; master `txStyles` with an explicit Arial; layout overriding; tables (cell text). Each asserts the plan (ops, kept, unsure), the resolved fonts after applying, and the verifier passing.
- Idempotence (second run = zero ops), corpus-wide: every corpus deck fixes, verifies and reopens; output opens with step-1 `openPackage` and `verifyPackage`.
- Performance: 200-slide deck analysed + planned + applied + verified < 3 s (CI margin 2×).
- Coverage ≥ 90% lines in both packages.

## 9. Constraints

- Same as steps 1–2: TypeScript, isomorphic `src` (no Node/DOM-only APIs), typed `PptxError` only, no new runtime dependencies.
- Original bytes never modified; output is new bytes.

## 10. Left to the builder

Exact module layout inside `ops/` and `font-fixer/`, type names, the validator's internal structure, heading-score tie details within the stated rules, report wording.

## 11. Open, for later steps

- Choosing the AI vendor/models and writing its adapter; sending slide images (needs the render service).
- Removing embedded fonts; notes-page fonts; chart text fonts.
- Verifying the selectable-font list against current Office installs (before release).
