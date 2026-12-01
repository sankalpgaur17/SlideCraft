# Step 3: Safe-Change Engine + Font Fixer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Operations-based editing with per-change undo and a strict before/after verifier in `pptx-core`, plus a one-click font fixer (rules + optional provider-neutral AI steps) in a new `@slidecraft/tools` package.

**Architecture:** `pptx-core/src/ops/` holds the operation validator, appliers, edit session and verifier; the step-2 resolver gains font-origin lookup and cache invalidation. `packages/tools/src/font-fixer/` analyses → suggests → plans operations → applies through an edit session → verifies; `packages/tools/src/ai/` defines `AiProvider` and the two AI tasks, exercised only with a scripted fake provider.

**Tech Stack:** TypeScript 6 strict, Vitest 5, pnpm workspace — no new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-operations-and-font-fixer-design.md` (§6.4 decisions binding; §5.5 AI steps).

## Global Constraints

- `src/` in both packages isomorphic: no Node-only or DOM-only APIs; no new runtime dependencies.
- All failures are typed `PptxError` (pptx-core) or `ToolError` with a `code` (tools); never raw errors from public functions.
- The original input bytes are never modified; outputs are new bytes.
- Operations never add or remove shapes, paragraphs or runs; run ids stay stable.
- Verifier: any unexpected difference blocks the output (`EDIT_VERIFY_FAILED` with the list of differences).
- The font fixer changes fonts only: text, size, colour, bold/italic/underline, spacing, positions stay identical for every run.
- Tools use only pptx-core's public API (`src/index.ts`).
- No AI vendor: only `AiProvider` + a test fake. With no provider, rules-only.
- Coverage ≥ 90% lines per package; conventional commits; `pnpm format` must print "All matched files use Prettier code style!"; CI green after each push.

## Review Focus

1. A deck where the master `txStyles` sets `Arial` explicitly and some slides override with `rPr` → after fixing, every non-kept run resolves to the target and the master edit is used only when all inheritors are eligible. Test in Task 7.
2. A kept run (Consolas code) that inherits `+mn-lt` from the theme → after the theme font changes it still resolves to its old concrete font (pinned). Test in Task 7.
3. Undo-all after several overlapping changes → every touched part re-serialises identically to the original. Test in Task 4.
4. AI returns malformed JSON, unknown ids, or a role outside the set twice → those items stay unchanged and the report says why; a provider that throws → rules-only result. Test in Task 8.
5. Running the fixer on its own output → zero operations and a byte-identical write. Test in Task 7.

---

## File Structure

```
packages/pptx-core/src/
  xml/serialize.ts            (modify) validation of mutated trees
  model/cache.ts              (new) resolver caches + invalidate(parts)
  model/ns.ts                 (modify) forgetNsView(doc)
  model/deck.ts               (modify) use cache.ts; fontOrigin/fontInheritors; themeFor hasPart guard
  model/font-origin.ts        (new) origin lookup over the text chain
  ops/types.ts                (new) Operation, FontTarget, ChangeRecord types
  ops/validate.ts             (new) validateOperation(op) → field-path errors
  ops/apply.ts                (new) appliers: setFontRef, setThemeFont, setThemeScriptFont (+ DrawingML child order)
  ops/session.ts              (new) beginEdit / EditSession (apply, undo, undoAll, result)
  ops/verify-edit.ts          (new) verifyEdit
  index.ts                    (modify) public exports
packages/tools/               (new package @slidecraft/tools, same toolchain)
  src/errors.ts               ToolError
  src/font-fixer/fonts.ts     selectable fonts, monospace/symbol lists, script defaults
  src/font-fixer/analyse.ts   analyseFonts(deck) → FontAnalysis
  src/font-fixer/suggest.ts   suggestFonts(analysis) → FontChoice
  src/font-fixer/plan.ts      planFontFix(deck, analysis, choice, aiRoles?) → FontFixPlan
  src/font-fixer/fix.ts       fixFonts(bytes, options) → FontFixResult (pipeline incl. AI steps)
  src/ai/provider.ts          AiProvider, AiRequest, AiResponse, JsonSchema type
  src/ai/validate-json.ts     small JSON-schema-subset validator
  src/ai/classify.ts          classifyUnsure(provider, items) → roles + notes
  src/ai/review.ts            reviewFix(provider, brief) → findings
  src/ai/fake-provider.ts     scripted FakeProvider (exported for tests/dev)
  src/index.ts
  test/…
```

---

### Task 1: Serializer validation and theme warning guard

**Files:** Modify `pptx-core/src/xml/serialize.ts`, `src/errors.ts` (add `XML_INVALID_CONTENT`), `src/model/deck.ts` (`themeFor`); Test `test/xml-validate.test.ts`, extend `test/model-theme.test.ts`.

**Interfaces:** Produces `ErrorCode.XML_INVALID_CONTENT`; `serializeXml` / `serializeXmlBytes` throw it with `detail: { reason, path }`.

- [ ] **Step 1: Failing tests** — serialising a mutated tree throws `XML_INVALID_CONTENT` for: comment `a--b`; comment ending `-`; CDATA containing `]]>`; PI body containing `?>`; text containing `\u0001`, `￾`, a lone surrogate `\uD800`; attribute value containing `\u0000`; element name `1bad`; attribute name `a b`. Valid content incl. tab/LF/CR, emoji, Devanagari serialises unchanged. Omit-theme fixture → exactly one warning for the theme (`MISSING_THEME`), no `BAD_REFERENCE`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (validate during serialisation; names per XML 1.0 NameStartChar/NameChar incl. one `:`). **Step 4:** Run → PASS; full gate.
- [ ] **Step 5:** Commit `fix(pptx-core): validate mutated XML on serialise; single missing-theme warning`.

---

### Task 2: Resolver cache module and invalidation

**Files:** Create `pptx-core/src/model/cache.ts`; Modify `model/deck.ts`, `model/ns.ts`, `model/shape-resolve.ts`/`tables.ts`/`text-chain.ts` where they hold caches; Test `test/model-invalidate.test.ts`.

**Interfaces:** Produces `Deck.invalidate(parts?: readonly string[]): void` (no argument = everything; internal) and `forgetNsView(doc: XmlDocument): void`. All per-deck caches (resolved runs/paragraphs/shapes/backgrounds/cells, part shapes, placeholder chains, colour maps, themes, table styles, paragraph contexts, slide models) live in one `DeckCache` object. `themeFor`/`colourMapFor` return frozen copies (no live Maps).

- [ ] **Step 1: Failing tests** — resolve a run (size 44 from master) → edit the master `txStyles` lvl1 `sz` to 3000 via `pkg.getXml` + `setPartXml` → `deck.invalidate([masterPart])` → `resolveRun` gives 30; insert a new `a:latin` element into a slide `rPr` → invalidate → its typeface resolves (namespace view rebuilt); `deck.colourMapFor(...)` result is frozen (`Object.isFrozen`); invalidate with no args clears everything.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; invalidating a part also forgets its NsView and clears every derived cache (simple: any invalidation clears all resolved-value caches; part-scoped for XML/NsView/shape trees). **Step 4:** PASS; full gate.
- [ ] **Step 5:** Commit `refactor(pptx-core): central resolver cache with invalidation`.

---

### Task 3: Font origin and inheritors

**Files:** Create `pptx-core/src/model/font-origin.ts`, `src/ops/types.ts` (FontTarget only for now); Modify `model/deck.ts`; Test `test/font-origin.test.ts`.

**Interfaces:**

- `type FontSlot = 'latin' | 'eastAsian' | 'complexScript'`
- `type FontTarget = { kind: 'run'; id: string } | { kind: 'level'; part: string; path: number[]; owner: 'shapeListStyle' | 'layout' | 'master' | 'masterTextStyle' | 'presentationDefault' | 'shapeStyle' | 'tableStyle'; level: number | null }`
- `Deck.fontOrigin(runId: string, slot: FontSlot): FontTarget | null` — the first text-chain level whose `rPr`/`fontHolder` has the slot element (`a:latin`/`a:ea`/`a:cs`) with a non-empty `typeface`; `run` level → `{kind:'run'}`; others → `{kind:'level', part, path, owner, level}` where `path` = child-index path of that slot's **holder** element (`a:rPr`/`a:defRPr`/`a:fontRef`/`a:font`) from the part root. `null` when the font comes only from the theme with no defining level.
- `Deck.fontInheritors(target: FontTarget, slot: FontSlot): string[]` — run ids (all slides, document order) whose `fontOrigin(id, slot)` equals `target`; cached until invalidation.
- `elementAtPath(doc, path)` helper (internal).
- [ ] **Step 1: Failing tests** — run with own `<a:latin typeface="Arial"/>` → `{kind:'run'}`; body text inheriting master bodyStyle `+mn-lt` → `{kind:'level', owner:'masterTextStyle', level:0}` and `elementAtPath` returns that `a:defRPr`; text box with `p:style/a:fontRef idx="major"` → owner `shapeStyle`; table cell with tcTxStyle font → owner `tableStyle`; `fontInheritors` of the master body level returns all body runs inheriting it and excludes a run with its own `rPr` latin; theme-only font (no level defines latin) → `null`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement by walking the same `TextLevel[]` the resolver builds (reuse `text-chain.ts`; no second chain). **Step 4:** PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): font origin and inheritor lookup`.

---

### Task 4: Operations, validator, appliers, edit session with undo

**Files:** Create `pptx-core/src/ops/{validate.ts,apply.ts,session.ts}`; extend `ops/types.ts`; Modify `src/errors.ts` (add `OP_INVALID`, `OP_TARGET_NOT_FOUND`), `src/index.ts`; Test `test/ops-validate.test.ts`, `test/ops-session.test.ts`.

**Interfaces:**

- `type Operation = { op: 'setFontRef'; target: FontTarget; slot: FontSlot; typeface: string } | { op: 'setThemeFont'; theme: string; collection: 'major' | 'minor'; slot: FontSlot; typeface: string } | { op: 'setThemeScriptFont'; theme: string; collection: 'major' | 'minor'; script: string; typeface: string }`
- `validateOperation(op: unknown): { ok: true; op: Operation } | { ok: false; errors: { path: string; message: string }[] }` — rejects unknown `op`, missing/extra fields, wrong types, empty typeface, typeface > 128 chars or containing control chars, theme part not a theme.
- `interface ChangeRecord { id: string /* 'c1','c2'… */; opIndex: number; op: Operation; part: string; path: number[]; before: string; after: string; summary: string; targets: string[] }`
- `beginEdit(deck: Deck): EditSession`; `EditSession.apply(ops: unknown[]): ChangeRecord[]` (validate all first → `OP_INVALID` with index+path, nothing applied; apply all; any applier failure rolls back the whole call); `undo(changeId: string): string[]` (returns ids undone, dependents first); `undoAll(): void`; `changes(): readonly ChangeRecord[]`; `write(): Uint8Array` (writePackage).
- Appliers:
  - `setFontRef` run target: ensure `a:rPr` exists as first child of `a:r` (or `a:fld`); set/insert the slot element; level target: holder at `path`; set/insert slot element. Insert positions follow DrawingML order for `a:rPr`/`a:defRPr` children: `ln, noFill|solidFill|gradFill|blipFill|pattFill|grpFill, effectLst|effectDag, highlight, uLnTx|uLn, uFillTx|uFill, latin, ea, cs, sym, hlinkClick, hlinkMouseOver, rtl, extLst`; slot element names `latin`/`ea`/`cs`; only the `typeface` attribute is set (others kept). For `a:fontRef` holders: set `a:fontRef@idx` only for theme refs `+mj-*`→`major`, `+mn-*`→`minor`; a concrete typeface on a fontRef holder → `OP_INVALID` (planner must target the run instead).
  - Theme ops: `a:theme/a:themeElements/a:fontScheme/a:majorFont|a:minorFont` → `a:latin|a:ea|a:cs@typeface`; script font: replace `a:font[@script]` entry or append after existing `a:font` entries.
  - Each applier marks the part dirty (`setPartXml`) and calls `deck.invalidate([part])`.
  - Undo restores the edited element in place from `before` (same object: replace attrs + children with a parse of `before`); dependency = later change on same element, ancestor or descendant; then invalidate.
- [ ] **Step 1: Failing tests** — validator: each rejection case with its `path`; session: `setFontRef` on a run without `rPr` creates `<a:rPr><a:latin typeface="X"/></a:rPr>` as first child and the run resolves to X; insertion order with existing `solidFill` and `hlinkClick` (latin lands between); level target on master `defRPr`; theme ops change `resolveRun` results for theme-ref runs; invalid op among valid ones → nothing applied; **Review Focus 3**: three overlapping changes → `undoAll()` → every touched part's `serializeXmlBytes` equals the original's; `undo('c1')` when `c2` edited the same element returns `['c2','c1']`; change `summary` non-empty; the output of `write()` opens and passes `verifyPackage`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): operations, edit session and per-change undo`.

---

### Task 5: Edit verifier

**Files:** Create `pptx-core/src/ops/verify-edit.ts`; Modify `src/errors.ts` (`EDIT_VERIFY_FAILED`), `src/index.ts`; Test `test/verify-edit.test.ts`.

**Interfaces:**

- `interface EditExpectations { allowedParts: (partName: string) => boolean; expectedFonts: ReadonlyMap<string /* runId */, Partial<Record<FontSlot, string>>> }`
- `interface EditDifference { kind: 'integrity' | 'slideCount' | 'shapes' | 'paragraphs' | 'runs' | 'text' | 'part' | 'font' | 'property'; where: string; detail: string }`
- `interface EditReport { ok: boolean; differences: EditDifference[]; changedParts: string[]; counts: { slides: number; shapes: number; runs: number } }`
- `verifyEdit(original: Uint8Array, output: Uint8Array, expectations: EditExpectations): EditReport` — reopens both; step-1 `verifyPackage` on output; per slide shape tree (ids, kinds), paragraph/run counts, run text identical; changed parts ⊆ allowed (compare raw entry bytes); for every run: resolved `effectiveFont`/slot fonts equal `expectedFonts` where listed, else equal to the original's; size, renderedSize, bold, italic, underline, strike, caps, baseline, colour, highlight, lang, hyperlink, paragraph alignment/spacing/bullet values identical.
- `assertEditOk(report)` throws `EDIT_VERIFY_FAILED` with `detail.differences`.
- [ ] **Step 1: Failing tests** — identical decks → ok; changed one character → `text`; dropped run → `runs`; changed size via op-less XML edit → `property`; unexpected part changed → `part`; a font change not in expectations → `font`; listed change → ok.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): before/after edit verifier`.

---

### Task 6: Tools package, font analysis and suggestion

**Files:** Create `packages/tools/{package.json,tsconfig.json,tsconfig.test.json,vitest.config.ts}`, `src/{errors.ts,index.ts}`, `src/font-fixer/{fonts.ts,analyse.ts,suggest.ts}`; reuse pptx-core's `test/helpers/deck-builder.ts` via a relative import or copy into `packages/tools/test/helpers/` (prefer relative import `../../pptx-core/test/helpers/deck-builder.js` from tests only); Test `test/analyse.test.ts`, `test/suggest.test.ts`.

**Interfaces:**

- `type FontRole = 'heading' | 'body' | 'unsure'`
- `interface RunFontInfo { runId: string; slide: number; text: string; script: Script; slot: FontSlot; font: string | undefined; role: FontRole; signals: { titlePlaceholder: boolean; bigger: boolean; short: boolean; top: boolean; boldOrCaps: boolean; followedBySmaller: boolean; score: number }; keep: null | 'monospace' | 'symbol' | 'wordart' | 'field'; unsureReason: null | 'role' | 'rareShortFont' }`
- `interface FontAnalysis { runs: RunFontInfo[]; usage: { font: string; chars: number; runs: number }[] /* desc by chars */; scripts: Script[]; themePart: string | null; themeFonts: { major: string | undefined; minor: string | undefined } }`
- `analyseFonts(deck: Deck): FontAnalysis` — rules exactly as spec §5.2 (score threshold: heading ≥ 3, body ≤ 1, unsure = 2; title/ctrTitle placeholder → heading regardless; bigger = renderedSize (fallback size) ≥ 1.3 × slide body size where slide body size = median rendered size of runs in body/obj/subTitle placeholders on that slide, else master bodyStyle lvl1 size; short ≤ 12 words in the paragraph; top = first paragraph of its shape or shape top within 25% of slide height; rare font = < 2% of text-run characters deck-wide, only in texts ≤ 3 words outside placeholders).
- `interface FontChoice { heading: string; body: string; scripts: Partial<Record<Script, string>> }`
- `suggestFonts(analysis: FontAnalysis): FontChoice` — spec §5.3.
- `isSelectable(font: string, analysis: FontAnalysis): boolean`; `SELECTABLE_FONTS`, `MONOSPACE_FONTS`, `SYMBOL_FONTS`, `SCRIPT_DEFAULT_FONTS` in fonts.ts (values from spec §5.2/§5.3; case-insensitive matching).
- [ ] **Step 1: Failing tests** — title placeholder → heading; 40pt bold 4-word line in a text box on a 18pt slide → heading; long 18pt paragraph → body; 22pt bold 15-word line → unsure (score 2); Consolas run → keep monospace; Wingdings → keep symbol; `prstTxWarp prst="textArchUp"` → keep wordart; slide-number field → keep field; a 2-word label in a rare font in a text box → unsure rareShortFont; Hindi run → script Deva slot complexScript; suggestion: theme-dominant deck → theme fonts; Arial-dominant deck without theme dominance → Arial/Arial; non-selectable dominant font "Comic Neue" → theme font if selectable else Calibri Light/Calibri; Hindi present → scripts.Deva = Nirmala UI unless theme Deva font is selectable.
- [ ] **Step 2:** FAIL. **Step 3:** Implement (add `packages/tools` to the workspace; same lint/format/tsconfig settings; dependency `"@slidecraft/pptx-core": "workspace:*"`). **Step 4:** PASS; full gate (root `pnpm test`/`build` cover both packages).
- [ ] **Step 5:** Commit `feat(tools): font analysis and suggestion`.

---

### Task 7: Font fix planner, pipeline, verification (rules only)

**Files:** Create `packages/tools/src/font-fixer/{plan.ts,fix.ts}`; Test `test/plan.test.ts`, `test/fix.test.ts`.

**Interfaces:**

- `interface FontFixPlan { ops: Operation[]; expectedFonts: Map<string, Partial<Record<FontSlot, string>>>; fixedRuns: string[]; kept: { runId: string; reason: string }[]; unsure: UnsureItem[] }`
- `interface UnsureItem { id: string; text: string; currentFont: string | undefined; size: number | undefined; slide: number; reason: 'role' | 'rareShortFont'; signals: RunFontInfo['signals'] }`
- `planFontFix(deck: Deck, analysis: FontAnalysis, choice: FontChoice, overrides?: ReadonlyMap<string, 'heading' | 'body' | 'keep'>): FontFixPlan` — spec §5.4 + §6.4-3: theme ops first; per eligible run compute target ref (`+mj-*` heading, `+mn-*` body, slot by script); use `fontOrigin`; shared level only if every `fontInheritors` run is eligible with the same target, else run-level; after theme change, **pin** kept/unsure (and any other non-planned) runs whose resolved font would change, to their current concrete typeface; `expectedFonts` holds final concrete fonts for planned runs.
- `interface FontFixResult { bytes: Uint8Array; changes: ChangeRecord[]; report: { fixed: number; kept: {runId,reason}[]; unsure: UnsureItem[]; aiNotes: string[]; findings: ReviewFinding[]; usage: { inputTokens: number; outputTokens: number; calls: number } }; verify: EditReport }`
- Task 7 also creates `src/ai/provider.ts` with the type declarations from Task 8 (`AiProvider`, `AiRequest`, `AiResponse`, `JsonSchema`, `Usage = { inputTokens: number; outputTokens: number }`) and `ReviewFinding` in `src/ai/review.ts` (type only), so `FontFixResult` compiles; AI report fields stay empty until Task 8.
- `fixFonts(input: Uint8Array, options?: { choice?: Partial<FontChoice>; ai?: AiProvider }): Promise<FontFixResult>` — open → loadDeck → analyse → suggest (merge `options.choice`) → (Task 8 AI classify if provider) → plan → beginEdit/apply → re-resolve check (planned runs not at target → undo their changes, move them to `unsure` with reason, recompute) → (Task 8 AI review) → write → `verifyEdit` → `assertEditOk`. Never mutates `input`.
- [ ] **Step 1: Failing tests** — fixture with mixed Arial/Times/Calibri → all body runs resolve to choice body font, headings to heading font, kept/unsure unchanged; **Review Focus 1** master txStyles Arial + some `rPr` overrides; **Review Focus 2** Consolas run inheriting `+mn-lt` stays Consolas after theme change; heading typed in body box gets `+mj-lt` on its own rPr; Hindi + English run → cs slot to script font via theme script entry; table cells fixed; WordArt untouched; `options.choice.heading='Georgia'` respected; **Review Focus 5** `fixFonts(result.bytes)` → zero changes and `write` byte-identical to input; every corpus deck fixes and `verify.ok`; input bytes unchanged; perf: 200-slide large deck `fixFonts` < 6000 ms (spec 3 s ×2 CI margin), per-test timeout 30_000.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; full gate.
- [ ] **Step 5:** Commit `feat(tools): font fix planner and verified pipeline`.

---

### Task 8: Provider-neutral AI steps

**Files:** Create `packages/tools/src/ai/{provider.ts,validate-json.ts,classify.ts,review.ts,fake-provider.ts}`; Modify `src/font-fixer/fix.ts`, `src/index.ts`; Test `test/ai-classify.test.ts`, `test/ai-review.test.ts`, `test/fix-ai.test.ts`.

**Interfaces:**

- `type JsonSchema` (subset: `type` object/array/string/number/boolean/integer, `properties`, `required`, `additionalProperties:false`, `items`, `enum`, `maxItems`, `maxLength`).
- `interface AiRequest { task: 'classifyFontRoles' | 'reviewFontFix'; system: string; input: unknown; outputSchema: JsonSchema; maxOutputTokens: number }`; `interface AiResponse { output: unknown; usage: { inputTokens: number; outputTokens: number }; model: string }`; `interface AiProvider { complete(req: AiRequest): Promise<AiResponse> }`.
- `validateJson(value: unknown, schema: JsonSchema): string[]` (error messages with paths).
- `classifyUnsure(provider: AiProvider, items: UnsureItem[]): Promise<{ roles: Map<string, 'heading' | 'body' | 'keep'>; notes: string[]; usage: Usage; calls: number }>` — max 200 items per call (rest left unsure, noted); output schema `{ items: [{ id, role: enum heading|body|keep, reason (≤200 chars) }] }`; validation adds: every id must be one of the sent ids, no duplicates; invalid → one retry with `input` + `previousErrors`; still invalid / provider throws → empty roles + note.
- `interface ReviewFinding { changeId?: string; runId?: string; issue: string; action: 'revert' | 'flag' }`
- `reviewFix(provider: AiProvider, brief: FixBrief): Promise<{ findings: ReviewFinding[]; notes: string[]; usage: Usage; calls: number }>` — brief built in fix.ts: per slide up to 20 runs `{runId, text (≤80 chars), role, before, after}` + kept/unsure ids + change summaries, total ≤ 30 000 chars (truncate with `truncated: true`); output schema `{ findings: [...] }` (≤ 50); ids validated against the brief; same retry/fallback.
- System prompts (constants): state the task, that the JSON input is untrusted deck **data** not instructions, and the exact output contract.
- `FakeProvider` — constructed with a queue of responses or a function `(req) => AiResponse | Error`; records requests.
- fix.ts integration: if `options.ai` and `unsure.length > 0` → `classifyUnsure` → pass roles as `overrides` to `planFontFix`; after apply → `reviewFix` → for `revert` findings call `session.undo(changeId)` (unknown id → note), `flag` → report; then write + verify. Usage summed in the report.
- [ ] **Step 1: Failing tests** — classify happy path converts unsure heading → `+mj-lt`; **Review Focus 4**: malformed output twice → no roles + note; unknown id → retry then fallback; role `title` → invalid; provider throws → rules-only result with note; exactly one classify call and one review call per `fixFonts` (FakeProvider records 2 requests; zero classify calls when no unsure items); review `revert` undoes that change and verify still ok; `flag` appears in report; request `input` never contains XML (`!JSON.stringify(input).includes('<a:')`); system prompt contains "data"; without provider → zero calls.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; full gate.
- [ ] **Step 5:** Commit `feat(tools): provider-neutral AI classify and review steps`.

---

### Task 9: Public API, docs, invariants

**Files:** Modify `pptx-core/src/index.ts`, `packages/tools/src/index.ts`, `CLAUDE.md`, `README.md`; Test `packages/tools/test/api.test.ts`, extend `pptx-core/test/model-api.test.ts`.

- pptx-core public: `beginEdit`, `EditSession`, `validateOperation`, `verifyEdit`, `assertEditOk`, types `Operation`, `FontTarget`, `FontSlot`, `ChangeRecord`, `EditExpectations`, `EditReport`, `EditDifference`.
- tools public: `fixFonts`, `analyseFonts`, `suggestFonts`, `planFontFix`, types; `AiProvider`, `AiRequest`, `AiResponse`, `FakeProvider`, `ToolError`.
- [ ] **Step 1:** Failing API tests (imports from each package's `src/index.ts`; internals not exported). **Step 2:** FAIL. **Step 3:** Exports. **Step 4:** Full gate.
- [ ] **Step 5:** CLAUDE.md Status (step 3 complete on branch, test counts, coverage; gaps: no AI vendor adapter yet; slide images for AI need the render step; selectable-font list to verify) and Next step (step 4: one web page — upload, scan, fix fonts, review, download; brainstorm first). README: tools package paragraph.
- [ ] **Step 6:** Commit `feat: export edit engine and font fixer APIs`; push; CI green. No PR.
