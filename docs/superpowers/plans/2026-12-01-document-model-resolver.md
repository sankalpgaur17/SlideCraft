# Step 2: Document Model + Inheritance Resolver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A read-only, lazily built model of a deck (slides → shapes → paragraphs → runs, with stable ids) plus a resolver that returns the effective text, paragraph, shape and background properties with their provenance.

**Architecture:** New `src/model/` modules on top of the step-1 `PptxPackage` public API. A namespace-aware element helper underpins everything. `loadDeck` reads `presentation.xml` and discovers masters/layouts/themes; slides and shapes are parsed on first access; `resolve*` results are cached per id. XML pointers live in internal `WeakMap`s.

**Tech Stack:** TypeScript 6 (strict), Vitest 5, pptxgenjs (dev) — no new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-01-document-model-resolver-design.md` (§4.9 decisions are binding).

## Global Constraints

- `src/` stays isomorphic: no Node-only or DOM-only APIs.
- No new runtime dependencies.
- `loadDeck` and every `resolve*` never modify the package (bytes identical before/after).
- Semantic problems (missing layout/master/theme, unmatched placeholder, bad reference, reference loop, unknown colour transform, missing table style) never throw: they add a `DeckWarning` and yield `unknown` values. Only step-1 `PptxError`s (parse/package errors) propagate, plus `MODEL_ID_NOT_FOUND` for unknown ids.
- Element/attribute matching resolves prefixes through in-scope `xmlns` declarations — never compares qualified names like `"p:sp"`.
- Units: lengths EMU (number); font size points (number; OOXML `sz` ÷ 100); angles degrees (OOXML 60000ths ÷ 60000); percentages as fractions (OOXML 100000ths ÷ 100000); spacing `{ unit: 'pct' | 'pt', value }`.
- `builtInDefault` only for spec defaults: size 18 pt, bold/italic false, underline `none`, strike `noStrike`, caps `none`, baseline 0, alignment `l`, lineSpacing `{pct,1}`, spaceBefore/After `{pt,0}`, rtl false, level 0. Everything else (font face, colour) → `unknown` with a reason.
- Every resolved leaf is `Resolved<T>`; composite values (fill, gradient, colour with transforms) carry one source.
- Coverage ≥ 90% lines for `src` (existing gate). Conventional commits with the session attribution trailers.

## Review Focus

1. Decks exported by Google Slides / LibreOffice / Keynote using non-standard prefixes (e.g. `ns0:` for PresentationML) → model and resolver identical to the conventional-prefix version. Test in Task 3.
2. A slide whose layout part is missing, or a master with no theme → no throw; `DeckWarning` (`MISSING_LAYOUT` / `MISSING_THEME`); font face `unknown`, size still resolved from what exists. Tests in Tasks 2 and 5.
3. Copy-pasted shapes with duplicate `cNvPr@id` on one slide → ids `s1-5`, `s1-5~2`, stable across loads. Test in Task 3.
4. A run mixing Hindi and English, theme `cs` typeface empty but `<a:font script="Deva" typeface="Mangal"/>` present → `script: 'Deva'`, `mixedScript: true`, `effectiveFont` = Mangal from `theme`. Test in Task 5.
5. Placeholder with no `a:xfrm` on slide or layout → bounds from the master placeholder, `source: 'master'`. Test in Task 6.

---

## File Structure

```
packages/pptx-core/src/model/
  ns.ts            namespace constants + namespace-aware element queries
  types.ts         all public model/resolver types
  ids.ts           stable id builder + parser
  deck.ts          Deck class: loadDeck, slides, lookups, resolve* entry points, caches, warnings
  presentation.ts  presentation.xml: slide list, size, defaultTextStyle, sections
  shapes.ts        spTree → Shape tree (kinds, placeholders, groups, AlternateContent, text, tables)
  theme.ts         theme: colour scheme, font scheme (+ script fonts), format scheme
  colour.ts        colour element → ResolvedColour (clrMap, transforms, preset table)
  placeholders.ts  slide→layout→master placeholder matching
  text.ts          run + paragraph resolution chain, script detection
  geometry.ts      xfrm inheritance, group transforms
  fill.ts          fill / outline / background / p:style refs
  tables.ts        table style resolution for cells
src/index.ts       re-exports (Task 9)
src/errors.ts      add MODEL_ID_NOT_FOUND (Task 2)
test/helpers/deck-builder.ts   hand-built minimal decks from XML strings
test/model-*.test.ts           one per module + model-invariants.test.ts, model-perf.test.ts
```

---

### Task 1: Namespace helper and hand-built deck fixture builder

**Files:**

- Create: `src/model/ns.ts`, `test/helpers/deck-builder.ts`
- Test: `test/model-ns.test.ts`, `test/deck-builder.test.ts`

**Interfaces:**

- Consumes: `XmlDocument`, `XmlElement` (`src/xml/tree.ts`); `openPackage`, `writeZip`/`deflateEntry` or `test/helpers/zip-builder.ts`.
- Produces:
  - `NS` constants: `P = 'http://schemas.openxmlformats.org/presentationml/2006/main'`, `A = 'http://schemas.openxmlformats.org/drawingml/2006/main'`, `R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'`, `MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'`, `P14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main'`, `P15 = 'http://schemas.microsoft.com/office/powerpoint/2012/main'`, `A14 = 'http://schemas.microsoft.com/office/drawing/2010/main'`, `A16 = 'http://schemas.microsoft.com/office/drawing/2014/main'`, `DGM = 'http://schemas.openxmlformats.org/drawingml/2006/diagram'`, `CHART = 'http://schemas.openxmlformats.org/drawingml/2006/chart'`, `TABLE = 'http://schemas.openxmlformats.org/drawingml/2006/table'`, `OLE = 'http://schemas.openxmlformats.org/presentationml/2006/ole'`.
  - `class NsView` constructed with `(doc: XmlDocument)`; builds (once, cached in a module-level `WeakMap<XmlDocument, NsView>` via `nsView(doc)`) a map element → in-scope prefix table by one iterative walk.
  - `nsView(doc).uri(el): string | null` (element's namespace), `.local(el): string`, `.is(el, ns, local): boolean`, `.child(el, ns, local): XmlElement | undefined`, `.children(el, ns, local?): XmlElement[]`, `.attr(el, local, ns?: string | null): string | undefined` (unprefixed attributes have no namespace; `ns` given → prefixed attribute matched by URI), `.prefixUri(el, prefix): string | null`, `.parent(el): XmlElement | undefined`, `.text(el): string` (concatenated descendant text).
  - Test helper `buildDeck(spec: DeckSpec): Uint8Array` with
    ```ts
    interface DeckSpec {
      theme?: string; // full theme1.xml; default = DEFAULT_THEME
      master?: string; // full slideMaster1.xml; default = DEFAULT_MASTER
      layouts?: string[]; // default [DEFAULT_LAYOUT]
      slides: Array<{ xml: string; layout?: number; notes?: string /* notes slide xml */ }>;
      presentation?: (sldIdLst: string) => string; // default: 16:9, defaultTextStyle 18pt
      tableStyles?: string;
      omitTheme?: boolean;
      omitLayoutPart?: number[]; // hostile variants
      extraParts?: Array<{
        name: string;
        contentType: string;
        xml: string;
        relFrom?: string;
        relType?: string;
      }>;
    }
    ```
    plus exported `DEFAULT_THEME`, `DEFAULT_MASTER`, `DEFAULT_LAYOUT` and tiny snippet helpers `sp(opts)`, `txBody(paragraphsXml, opts?)`.
    - `DEFAULT_THEME`: colours dk1 `sysClr windowText lastClr="000000"`, lt1 `sysClr window lastClr="FFFFFF"`, dk2 `44546A`, lt2 `E7E6E6`, accent1 `4472C4`, accent2 `ED7D31`, accent3 `A5A5A5`, accent4 `FFC000`, accent5 `5B9BD5`, accent6 `70AD47`, hlink `0563C1`, folHlink `954F72`; major latin `Calibri Light`, minor latin `Calibri`, ea/cs typefaces empty, script fonts `Deva`→`Mangal`, `Arab`→`Times New Roman`, `Jpan`→`Yu Gothic`, `Hans`→`DengXian`; a fmtScheme with 3 fill styles (solid `phClr`, two gradients), 3 line styles (widths 6350, 12700, 19050), bg fill styles.
    - `DEFAULT_MASTER`: clrMap `bg1=lt1 tx1=dk1 bg2=lt2 tx2=dk2 accent1..6 hlink folHlink`; placeholders title (xfrm 838200,365125 / 10515600×1325563), body idx=1 (838200,1825625 / 10515600×4351338), dt idx=10, ftr idx=11, sldNum idx=12; txStyles: titleStyle lvl1 sz=4400 latin `+mj-lt` colour `tx1`; bodyStyle lvl1 sz=2800, lvl2 sz=2400, lvl3 sz=2000, latin `+mn-lt`, colour `tx1`, bullet char `•`; otherStyle lvl1 sz=1800 colour `tx1`.
    - `DEFAULT_LAYOUT`: "Title and Content" with title and body (idx=1) placeholders and **no** `a:xfrm` (inherit from master).
- [ ] **Step 1: Write failing tests**
  - `model-ns.test.ts`: on `<x:root xmlns:x="${NS.P}" xmlns:d="${NS.A}"><x:sp><d:t>hi</d:t></x:sp><x:sp xmlns:x="urn:other"/></x:root>`: `is(root, NS.P, 'root')` true; `children(root, NS.P, 'sp').length === 1` (the second rebinds `x`); `text(child(sp, NS.A,'t'))==='hi'`; `attr` on `<p:sldId id="256" r:id="rId2"/>` → `attr(el,'id')==='256'`, `attr(el,'id',NS.R)==='rId2'`; default namespace `xmlns="${NS.P}"` resolves unprefixed elements; `parent()` correct; same `NsView` instance returned twice for one doc.
  - `deck-builder.test.ts`: `openPackage(buildDeck({slides:[{xml: ...one title sp...}]}))` succeeds; `verifyPackage` on it `ok: true`; with `omitTheme: true` it still opens.
- [ ] **Step 2:** Run `pnpm --filter @slidecraft/pptx-core exec vitest run test/model-ns.test.ts test/deck-builder.test.ts` → FAIL (modules missing).
- [ ] **Step 3:** Implement `ns.ts` and `deck-builder.ts`.
- [ ] **Step 4:** Run → PASS; full gate (`pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`).
- [ ] **Step 5:** Commit `feat(pptx-core): namespace-aware XML view and hand-built deck fixtures`.

---

### Task 2: Types, ids, `loadDeck`, presentation, slides, warnings

**Files:**

- Create: `src/model/types.ts`, `src/model/ids.ts`, `src/model/presentation.ts`, `src/model/deck.ts`
- Modify: `src/errors.ts` (add `MODEL_ID_NOT_FOUND`)
- Test: `test/model-deck.test.ts`, `test/model-ids.test.ts`

**Interfaces:**

- Consumes: `PptxPackage` public API (`mainPart`, `getXml`, `relationships`, `resolve`, `hasPart`), `nsView`, `NS`.
- Produces (in `types.ts`, all exported later):
  ```ts
  type Source =
    | 'run'
    | 'paragraph'
    | 'shape'
    | 'shapeListStyle'
    | 'layout'
    | 'master'
    | 'masterTextStyle'
    | 'presentationDefault'
    | 'theme'
    | 'shapeStyle'
    | 'tableStyle'
    | 'builtInDefault'
    | 'unknown';
  // 'shape' = defined on the object itself (its own spPr/xfrm/tcPr, or the slide's own background).
  // Refinement of spec §4.3, which lists only text-oriented sources.
  interface Resolved<T> {
    value: T | undefined;
    source: Source;
    part?: string;
    reason?: string;
  }
  type WarningCode =
    | 'MISSING_LAYOUT'
    | 'MISSING_MASTER'
    | 'MISSING_THEME'
    | 'PLACEHOLDER_UNMATCHED'
    | 'BAD_REFERENCE'
    | 'REFERENCE_LOOP'
    | 'UNKNOWN_COLOUR_TRANSFORM'
    | 'TABLE_STYLE_MISSING';
  interface DeckWarning {
    code: WarningCode;
    part?: string;
    detail: string;
  }
  interface SkippedItem {
    slide: number;
    shapeId: string;
    kind: ShapeKind;
    reason: string;
  }
  interface SlideSize {
    cx: number;
    cy: number;
  }
  interface Section {
    name: string;
    slideIndexes: number[];
  }
  interface Slide {
    readonly index: number;
    readonly sldId: number;
    readonly partName: string;
    readonly hidden: boolean;
    readonly layoutPart: string | null;
    readonly masterPart: string | null;
    readonly shapes: readonly Shape[];
    readonly notesText: string | null;
  } // shapes/notesText lazy
  ```
  (`Shape`, `ShapeKind`, `Paragraph`, `Run` declared here too but filled in Task 3; resolver result types declared in Tasks 4–7.)
  - `ids.ts`: `shapeId(slideIndex, nvId, dupOrdinal)` → `s{i}-{nvId}` or `s{i}-{nvId}~{n}` (n ≥ 2); `paragraphId(ownerId, p)` → `{owner}/p{p}`; `runId(paraId, r)` → `{para}/r{r}`; `cellOwnerId(shapeId, row, col)` → `{shape}/c{row},{col}`; `parseId(id): { slideIndex: number; shapeKey: string; cell?: [number, number]; paragraph?: number; run?: number } | null`.
  - `deck.ts`: `loadDeck(pkg: PptxPackage): Deck`; `class Deck { readonly slideSize: SlideSize; readonly slides: readonly Slide[]; readonly sections: readonly Section[]; readonly warnings: readonly DeckWarning[]; get skipped(): readonly SkippedItem[] /* parses all slides */ }` plus `masterParts`, `layoutParts`, `themeParts` (`readonly string[]`). Internal: `warn(w)` de-duplicates identical warnings.
  - Relationship type URIs (transitional): `${R_BASE}/slide`, `/slideLayout`, `/slideMaster`, `/theme`, `/notesSlide`, `/notesMaster`, `/tableStyles` with `R_BASE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'`.
  - `notesText`: text of the notes slide's placeholder(s) with `type="body"`, paragraphs joined by `\n`; `null` if no notes slide.
  - Sections: `p14:sectionLst` (namespace `NS.P14`) inside `p:extLst`; `p14:sldId@id` mapped to slide indexes.
  - Slide size: `p:sldSz@cx/cy`; absent → `{ cx: 9144000, cy: 6858000 }` + no warning (spec default 4:3).
- [ ] **Step 1: Write failing tests**
  - `model-ids.test.ts`: `shapeId(4,12,1)==='s4-12'`, `shapeId(4,12,2)==='s4-12~2'`, `runId(paragraphId(cellOwnerId('s2-7',1,0),0),3)==='s2-7/c1,0/p0/r3'`; `parseId` round-trips each and returns `null` for `'x'`.
  - `model-deck.test.ts` (buildDeck + corpus):
    - corpus `notes-10` → `slides.length===10`, indexes 1..10, every `notesText` non-null; `text-basic` slideSize `{cx:12192000, cy:6858000}`; `layout-4x3` cx `9144000`.
    - slide with `show="0"` → `hidden === true`.
    - two sections → `sections` `[{name:'Intro', slideIndexes:[1]}, {name:'Body', slideIndexes:[2,3]}]`.
    - **Review Focus 2:** `omitLayoutPart: [0]` → `loadDeck` does not throw; slide `layoutPart === null`; warning `MISSING_LAYOUT`. `omitTheme: true` → warning `MISSING_THEME`.
    - layout rels pointing back to itself as master (loop) → warning `REFERENCE_LOOP`, no hang.
    - `loadDeck` leaves `writePackage(pkg)` output byte-identical to `writePackage` of a fresh open.
    - `.potx` with zero slides (content type rewritten) → `slides.length === 0`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): deck loading, slide list, sections and warnings`.

---

### Task 3: Shape tree, text structure, ids, skipped items

**Files:**

- Create: `src/model/shapes.ts`
- Modify: `src/model/types.ts`, `src/model/deck.ts`
- Test: `test/model-shapes.test.ts`

**Interfaces:**

- Consumes: Task 2 `Deck`, `Slide`, ids helpers, `nsView`.
- Produces:
  ```ts
  type ShapeKind =
    | 'shape'
    | 'picture'
    | 'group'
    | 'connector'
    | 'table'
    | 'chart'
    | 'smartart'
    | 'ole'
    | 'media'
    | 'unknown';
  type PlaceholderType =
    | 'title'
    | 'ctrTitle'
    | 'subTitle'
    | 'body'
    | 'obj'
    | 'dt'
    | 'ftr'
    | 'sldNum'
    | 'hdr'
    | 'pic'
    | 'chart'
    | 'tbl'
    | 'clipArt'
    | 'dgm'
    | 'media'
    | 'sldImg';
  interface Placeholder {
    type: PlaceholderType;
    idx: number | null;
    sz: string | null;
    orient: string | null;
  }
  interface Run {
    id: string;
    kind: 'text' | 'field' | 'break';
    text: string;
    fieldType: string | null;
  }
  interface Paragraph {
    id: string;
    level: number;
    runs: readonly Run[];
  }
  interface TableCell {
    id: string;
    row: number;
    col: number;
    gridSpan: number;
    rowSpan: number;
    hMerge: boolean;
    vMerge: boolean;
    paragraphs: readonly Paragraph[];
  }
  interface TableModel {
    rows: number;
    cols: number;
    cells: readonly TableCell[];
  }
  interface Shape {
    id: string;
    nvId: number;
    slideIndex: number;
    kind: ShapeKind;
    name: string;
    altText: string | null;
    altTitle: string | null;
    hidden: boolean;
    placeholder: Placeholder | null;
    parentId: string | null;
    children: readonly Shape[];
    paragraphs: readonly Paragraph[];
    table: TableModel | null;
    chartPart: string | null;
    alternateContent: boolean;
  }
  ```
  - `Deck.getShape(id): Shape`, `Deck.getParagraph(id): Paragraph`, `Deck.getRun(id): Run` — unknown → `PptxError(MODEL_ID_NOT_FOUND)`.
  - Internal: `elementOf(obj: Shape | Paragraph | Run | TableCell): XmlElement` via a module `WeakMap` (exported only from `src/internal.ts` in Task 9).
  - Placeholder `type` absent → `'obj'` (OOXML default).
  - Kind rules: `p:sp`→shape; `p:pic`→picture, but `media` if its `p:nvPr` has `a:videoFile`, `a:audioFile`, `a:quickTimeFile` or a `p14:media` ext; `p:grpSp`→group (recurse); `p:cxnSp`→connector; `p:graphicFrame` by `a:graphicData@uri`: `NS.TABLE`→table, `NS.CHART`→chart (resolve `c:chart@r:id` to `chartPart`), `NS.DGM`→smartart, `NS.OLE`→ole; anything else (incl. `p:contentPart`) → unknown.
  - `skipped` entries for kinds `chart`, `smartart`, `ole`, `media`, `unknown` with reasons `'chart internals not modelled'`, `'SmartArt not modelled'`, `'embedded object not modelled'`, `'media not modelled'`, `'unknown element <local>'`. SmartArt text is not exposed.
  - AlternateContent: first `mc:Choice` whose `Requires` (space-separated prefixes) all resolve to one of `NS.P14, NS.P15, NS.A14, NS.A16`; else `mc:Fallback`; else nothing. `alternateContent: true` on resulting shapes.
  - Paragraph `level` = `a:pPr@lvl` (default 0). Runs: `a:r` → text, `a:fld` → field (`fieldType` = `@type`), `a:br` → break (`text: '\n'`).
- [ ] **Step 1: Write failing tests**
  - corpus `table`: one shape of kind `table`, `table.rows===4`, `table.cols===5`, a cell id matches `/^s1-\d+\/c0,0$/`; `charts`: kinds include `chart`, `chartPart` starts with `/ppt/charts/`, `deck.skipped` has the chart with reason `'chart internals not modelled'`; `images`: kind `picture`.
  - buildDeck: group with two child sps → group `children.length===2`, child `parentId` = group id; nested group works.
  - **Review Focus 3:** two `p:sp` with `cNvPr id="5"` → ids `s1-5`, `s1-5~2`; reloading gives identical ids.
  - **Review Focus 1:** the same slide XML with prefixes `p`→`ns0`, `a`→`ns1` → identical `JSON.stringify` of the shape tree.
  - AlternateContent with `Requires="p14"` choice containing an sp and a fallback pic → chosen kind `shape`, `alternateContent:true`; with `Requires="xyz"` (unknown ns) → fallback used.
  - `a:fld type="slidenum"` run → kind `field`, `fieldType==='slidenum'`; `a:br` → kind `break`.
  - `getRun('s1-2/p0/r0').text` correct; `getShape('s99-1')` → `MODEL_ID_NOT_FOUND`.
  - SmartArt graphicFrame → kind `smartart`, `paragraphs.length===0`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): shape tree with stable ids and skipped items`.

---

### Task 4: Theme and colour resolution

**Files:**

- Create: `src/model/theme.ts`, `src/model/colour.ts`
- Modify: `src/model/types.ts`, `src/model/deck.ts` (theme lookup per master; colour map per slide)
- Test: `test/model-colour.test.ts`, `test/model-theme.test.ts`

**Interfaces:**

- Produces:
  ```ts
  type ColourRef =
    | { kind: 'srgb'; value: string }
    | { kind: 'scheme'; name: string }
    | { kind: 'system'; name: string }
    | { kind: 'preset'; name: string }
    | { kind: 'scrgb' }
    | { kind: 'hsl' };
  interface ColourTransform {
    name: string;
    val: number | null;
  } // val raw OOXML integer
  interface ResolvedColour {
    rgb: string /* 'RRGGBB' upper-case */;
    alpha: number;
    ref: ColourRef;
    transforms: readonly ColourTransform[];
  }
  interface ThemeFonts {
    latin: string;
    eastAsian: string;
    complexScript: string;
    scripts: ReadonlyMap<string, string>;
  }
  interface Theme {
    part: string;
    colours: ReadonlyMap<string, string /* RRGGBB */>;
    major: ThemeFonts;
    minor: ThemeFonts;
    fillStyles: readonly XmlElement[];
    lineStyles: readonly XmlElement[];
    bgFillStyles: readonly XmlElement[];
  }
  type ColourMap = ReadonlyMap<string, string>; // e.g. 'tx1' → 'dk1'
  ```
  - `parseTheme(pkg, part): Theme`.
  - `colourMapFor(deck, slide | layoutPart | masterPart): ColourMap` — master `p:clrMap`, replaced by layout's then slide's `p:clrMapOvr/a:overrideClrMapping` when present (`a:masterClrMapping` = keep).
  - `resolveColour(el: XmlElement /* one of srgbClr|schemeClr|sysClr|prstClr|scrgbClr|hslClr */, ctx: { theme: Theme | null; map: ColourMap; phClr?: ResolvedColour }, warn): ResolvedColour | undefined` — `undefined` + warning `UNKNOWN_COLOUR_TRANSFORM` for unknown transform names; scheme name not in theme → `undefined` with `BAD_REFERENCE`.
  - Transform maths (apply in document order; RGB components c ∈ [0,1]):
    - `lumMod`, `lumOff`: in HSL, `L = clamp(L * lumMod + lumOff)` (values ÷ 100000).
    - `satMod`/`satOff`, `hueMod`/`hueOff` (hue in 60000ths of a degree): in HSL likewise.
    - `shade`: linear-light `c_lin = c_lin * v`; `tint`: linear-light `c_lin = 1 - (1 - c_lin) * v`; sRGB↔linear with the standard sRGB transfer function.
    - `alpha` = v; `alphaMod` multiplies; `alphaOff` adds (clamped).
    - `comp`: hue + 180°; `inv`: `c = 1 - c` (sRGB); `gray`: `y = 0.3R + 0.59G + 0.11B` → (y,y,y).
    - `sysClr` uses `@lastClr`; `prstClr` uses the CSS named-colour table (OOXML names are camelCase; map `dk`→`dark`, `lt`→`light`, `med`→`medium`, e.g. `dkBlue`→darkblue); `scrgbClr` r/g/b are linear percentages; `hslClr` hue 60000ths, sat/lum 100000ths.
    - Round final channels with `Math.round(c * 255)`.
- [ ] **Step 1: Write failing tests** (`model-colour.test.ts`, with the default theme `accent1 = 4472C4`):
  - `schemeClr accent1 lumMod 75000` → `2F5597`; `lumMod 50000` → `203864`; `lumMod 60000 lumOff 40000` → `8FAADC`; `lumMod 20000 lumOff 80000` → `DAE3F3` (Office reference values; allow ±1 per channel).
  - `srgbClr FFFFFF shade 50000` → `BCBCBC`; `srgbClr 000000 tint 50000` → `BCBCBC` (±1).
  - `alpha 50000` → `alpha === 0.5`; `sysClr windowText lastClr 000000` → `000000`; `prstClr dkBlue` → `00008B`; `hslClr hue=0 sat=100000 lum=50000` → `FF0000`; `scrgbClr r=100000 g=0 b=0` → `FF0000`.
  - colour map: `schemeClr tx1` with default map → `000000`; slide `clrMapOvr` mapping `tx1→lt1` → `FFFFFF`; `ref` stays `{kind:'scheme', name:'tx1'}` and `transforms` listed.
  - `phClr` with `ctx.phClr` = accent2 → `ED7D31`.
  - unknown transform `<a:foo val="1"/>` → `undefined` + warning `UNKNOWN_COLOUR_TRANSFORM`.
  - `model-theme.test.ts`: default theme → `major.latin==='Calibri Light'`, `minor.scripts.get('Deva')==='Mangal'`, `fillStyles.length===3`; corpus decks parse their theme.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): theme parsing and colour resolution`.

---

### Task 5: Placeholder matching and text resolution

**Files:**

- Create: `src/model/placeholders.ts`, `src/model/text.ts`
- Modify: `src/model/types.ts`, `src/model/deck.ts` (`resolveRun`, `resolveParagraph`, caches)
- Test: `test/model-text.test.ts`, `test/model-placeholders.test.ts`

**Interfaces:**

- Consumes: Tasks 2–4.
- Produces:
  ```ts
  type Script =
    'Latn' | 'Deva' | 'Arab' | 'Hebr' | 'Hans' | 'Hant' | 'Jpan' | 'Hang' | 'Thai' | 'other';
  interface ResolvedRun {
    id: string;
    text: string;
    script: Script;
    mixedScript: boolean;
    fonts: {
      latin: Resolved<string>;
      eastAsian: Resolved<string>;
      complexScript: Resolved<string>;
      symbol: Resolved<string>;
    };
    effectiveFont: Resolved<string>;
    size: Resolved<number>;
    renderedSize: number | undefined;
    bold: Resolved<boolean>;
    italic: Resolved<boolean>;
    underline: Resolved<string>;
    strike: Resolved<string>;
    caps: Resolved<'none' | 'small' | 'all'>;
    baseline: Resolved<number>;
    colour: Resolved<ResolvedColour>;
    highlight: Resolved<ResolvedColour | null>;
    lang: Resolved<string>;
    hyperlink: string | null;
  }
  type Spacing = { unit: 'pct' | 'pt'; value: number };
  type Bullet =
    | { type: 'none' }
    | {
        type: 'char';
        char: string;
        font: string | null;
        colour: ResolvedColour | null;
        sizePct: number | null;
      }
    | { type: 'autoNumber'; scheme: string; startAt: number }
    | { type: 'picture' };
  interface ResolvedParagraph {
    id: string;
    level: number;
    alignment: Resolved<string>;
    indent: Resolved<number>;
    marginLeft: Resolved<number>;
    lineSpacing: Resolved<Spacing>;
    spaceBefore: Resolved<Spacing>;
    spaceAfter: Resolved<Spacing>;
    bullet: Resolved<Bullet>;
    rtl: Resolved<boolean>;
  }
  ```
  - `Deck.resolveRun(id): ResolvedRun`, `Deck.resolveParagraph(id): ResolvedParagraph` (cached, frozen objects).
  - `matchLayoutPlaceholder(slidePh, layoutShapes)`, `matchMasterPlaceholder(layoutPh, masterShapes)` per spec §4.6: slide→layout by `idx` when both have one, else by type; layout→master by type with `ctrTitle`→`title`, `subTitle`/`obj`/`body`→`body`; `dt`/`ftr`/`sldNum`/`hdr` own type. No match → `PLACEHOLDER_UNMATCHED` warning.
  - Master text style choice: `title`, `ctrTitle` → `titleStyle`; `body`, `obj`, `subTitle`, `pic`, `chart`, `tbl`, `clipArt`, `dgm`, `media` → `bodyStyle`; `dt`, `ftr`, `sldNum`, `hdr` → `otherStyle`.
  - Chains (first defined wins; within one list style, `a:lvl{level+1}pPr` before `a:defPPr`):
    - placeholder run: `a:rPr` (run) → `a:pPr` own (paragraph) → shape `a:lstStyle` (shapeListStyle) → layout placeholder `lstStyle` (layout) → master placeholder `lstStyle` (master) → master `txStyles` (masterTextStyle) → `p:defaultTextStyle` (presentationDefault) → theme / builtInDefault.
    - non-placeholder run: run → paragraph → shape `lstStyle` → `p:style/a:fontRef` (shapeStyle: `idx="major|minor"` font + its colour child) → `p:defaultTextStyle` → theme / builtInDefault. Mark with a code comment `// chain unverified against PowerPoint (spec §4.9-3)`.
  - Fonts: typefaces `+mj-lt|+mj-ea|+mj-cs|+mn-lt|+mn-ea|+mn-cs` → theme major/minor slot (source `theme`). `effectiveFont`: script `Latn`/`other` → latin slot; `Hans|Hant|Jpan|Hang` → eastAsian; `Deva|Arab|Hebr|Thai` → complexScript; if that slot resolves to an empty theme typeface, use the theme's script font for the script code (source `theme`); still empty → `unknown`.
  - Script detection by Unicode ranges: Devanagari U+0900–097F, Arabic U+0600–06FF/0750–077F/FB50–FDFF/FE70–FEFF, Hebrew U+0590–05FF, Thai U+0E00–0E7F, Hiragana/Katakana U+3040–30FF → Jpan, Hangul U+AC00–D7AF/1100–11FF → Hang, CJK U+4E00–9FFF/3400–4DBF → `Hant` if run `lang` starts with `zh-TW|zh-HK`, `Jpan` if `ja`, else `Hans`; Basic Latin letters/Latin-1/Latin Extended → Latn; digits, spaces, punctuation ignored. Dominant = most characters; `mixedScript` = more than one script present.
  - `renderedSize = size × fontScale` when the body has `a:normAutofit@fontScale` (fraction), else `= size`.
  - `hyperlink`: `a:hlinkClick@r:id` resolved through the slide rels to the target string (External kept verbatim).
- [ ] **Step 1: Write failing tests** (buildDeck with the default master: title 44 pt `+mj-lt`, body lvl1 28 pt / lvl2 24 pt `+mn-lt`, colour tx1):
  - slide title placeholder with plain text → `size {value:44, source:'masterTextStyle'}`, `effectiveFont {value:'Calibri Light', source:'theme'}`, `colour.value.rgb==='000000'`.
  - body paragraph `lvl="1"` → size 24 from `masterTextStyle`.
  - run `<a:rPr sz="3200" b="1"/>` → size `{32,'run'}`, bold `{true,'run'}`; italic `{false,'builtInDefault'}`.
  - layout placeholder `lstStyle` with `sz=3600` → size `{36,'layout'}`; slide shape lstStyle `sz=2000` beats layout → `shapeListStyle`.
  - text box (non-placeholder) with no rPr and presentation default 18 pt → size `{18,'presentationDefault'}`; with `p:style/a:fontRef idx="major"` → `effectiveFont` `Calibri Light` source `shapeStyle`.
  - `normAutofit fontScale="62500"` on a 32 pt run → `renderedSize === 20`.
  - **Review Focus 4:** run text `"नमस्ते world"` in body → `script:'Deva'`, `mixedScript:true`, `effectiveFont {value:'Mangal', source:'theme'}`.
  - Arabic run with `rtl="1"` paragraph → paragraph `rtl {true,'paragraph'}`, run `script:'Arab'`, effectiveFont `Times New Roman`.
  - **Review Focus 2 (cont.):** `omitTheme:true` → title `effectiveFont.source==='unknown'` with a reason; `size` still 44.
  - paragraph: master bodyStyle bullet `•` → `bullet {type:'char', char:'•'}` source `masterTextStyle`; `<a:buNone/>` on the paragraph → `{type:'none'}` source `paragraph`; `<a:lnSpc><a:spcPct val="150000"/></a:lnSpc>` → `{unit:'pct', value:1.5}`; `<a:spcBef><a:spcPts val="600"/></a:spcBef>` → `{unit:'pt', value:6}`; default alignment `{'l','builtInDefault'}`.
  - `hlinkClick` to `https://example.com/a` → `hyperlink === 'https://example.com/a'`.
  - unmatched placeholder (slide `ph idx="7" type="body"`, layout without it) → falls back to master body style, warning `PLACEHOLDER_UNMATCHED`.
  - `placeholders.test.ts`: `ctrTitle` layout ph matches master `title`; `subTitle` matches master `body`; slide ph `idx=1` with no type matches layout body `idx=1`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): placeholder matching and text property resolution`.

---

### Task 6: Geometry, fill, outline, autofit, background

**Files:**

- Create: `src/model/geometry.ts`, `src/model/fill.ts`
- Modify: `src/model/types.ts`, `src/model/deck.ts` (`resolveShape`, `resolveBackground`)
- Test: `test/model-geometry.test.ts`, `test/model-fill.test.ts`

**Interfaces:**

- Produces:
  ```ts
  interface Bounds {
    x: number;
    y: number;
    cx: number;
    cy: number;
  }
  interface LocalXfrm {
    off: [number, number];
    ext: [number, number];
    chOff: [number, number] | null;
    chExt: [number, number] | null;
  }
  type Fill =
    | { type: 'none' }
    | { type: 'solid'; colour: ResolvedColour }
    | {
        type: 'gradient';
        stops: readonly { pos: number; colour: ResolvedColour }[];
        angle: number | null;
      }
    | { type: 'picture'; relId: string | null }
    | { type: 'pattern'; preset: string; fg: ResolvedColour | null; bg: ResolvedColour | null }
    | { type: 'group' };
  interface Outline {
    fill: Fill;
    width: number | null /* EMU */;
    dash: string | null;
  }
  type Autofit =
    | { type: 'none' }
    | { type: 'normal'; fontScale: number; lineSpacingReduction: number }
    | { type: 'shape' };
  interface ResolvedShape {
    id: string;
    bounds: Resolved<Bounds>;
    localXfrm: LocalXfrm | null;
    rotation: Resolved<number>;
    flipH: boolean;
    flipV: boolean;
    groupTransformed: boolean;
    fill: Resolved<Fill>;
    outline: Resolved<Outline>;
    autofit: Resolved<Autofit>;
  }
  ```
  - `Deck.resolveShape(id): ResolvedShape`; `Deck.resolveBackground(slideIndex: number): Resolved<Fill>`.
  - Geometry: own `a:xfrm` (`p:spPr/a:xfrm` or `p:grpSpPr/a:xfrm` or `p:xfrm` for graphicFrame) → layout placeholder → master placeholder. Group mapping for each ancestor (innermost first): `x' = off.x + (x - chOff.x) * (ext.cx / chExt.cx)` (scale 1 when `chExt` is 0), same for y and sizes. `rotation` = own `rot` + ancestors' `rot` mod 360 (degrees); `groupTransformed` = any ancestor has non-zero `rot` or a flip (bounds then exclude that rotation).
  - Fill chain: `spPr` fill element (`a:noFill`, `a:solidFill`, `a:gradFill`, `a:blipFill`, `a:pattFill`, `a:grpFill`) → layout ph → master ph → `p:style/a:fillRef` (`idx` 0 → none, 1–999 → `fillStyles[idx-1]`, ≥1001 → `bgFillStyles[idx-1001]`, the ref's colour child becomes `phClr`) → `{type:'none', source:'builtInDefault'}` for non-placeholder shapes. Pictures: fill is the `p:blipFill` → `{type:'picture'}`.
  - Outline chain: `a:ln` in spPr (width `@w`, fill child, `a:prstDash@val`) → ph inheritance → `p:style/a:lnRef` (`lineStyles[idx-1]`, `phClr` from ref colour) → none.
  - Gradient `pos` as fraction; `angle` from `a:lin@ang` (degrees) else null.
  - Autofit from `a:bodyPr`: `a:noAutofit`→none, `a:normAutofit` → normal (`fontScale` default 1, `lnSpcReduction` default 0, as fractions), `a:spAutoFit` → shape; absent → inherit via ph chain, else `{type:'none'}` builtInDefault.
  - Background: slide `p:cSld/p:bg` → layout → master; `p:bgPr` fill, or `p:bgRef idx` into theme (`bgFillStyles` when ≥1001, `fillStyles` otherwise) with its colour as `phClr`. None found → `unknown`.
- [ ] **Step 1: Write failing tests**
  - **Review Focus 5:** default layout title has no xfrm, slide title has none → bounds `{x:838200, y:365125, cx:10515600, cy:1325563}` source `master`.
  - slide shape with its own `a:xfrm` → bounds `source:'shape'`.
  - group `off=(1000,1000) ext=(2000,2000) chOff=(0,0) chExt=(1000,1000)` with child `off=(100,100) ext=(500,500)` → child bounds `{x:1200,y:1200,cx:1000,cy:1000}`; nested group composes; group `rot=5400000` → child `rotation` includes 90 and `groupTransformed:true`.
  - fill: `solidFill schemeClr accent2` → solid `ED7D31` source `shape`; `p:style fillRef idx="1"` with `schemeClr accent1` → solid `4472C4` source `shapeStyle`; gradient with two stops → `stops[1].pos === 1`; `noFill` → none.
  - outline: `lnRef idx="2"` → width `12700` source `shapeStyle`; own `a:ln w="38100"` → `38100` source `shape`.
  - autofit: `normAutofit fontScale="90000" lnSpcReduction="10000"` → `{type:'normal', fontScale:0.9, lineSpacingReduction:0.1}`.
  - background: master `bgRef idx="1001"` with `schemeClr bg1` → fill from theme `bgFillStyles[0]`, source `master`; slide's own `p:bg/p:bgPr` solid → source `shape`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): geometry, fill, outline, autofit and background resolution`.

---

### Task 7: Table style resolution for cells

**Files:**

- Create: `src/model/tables.ts`
- Modify: `src/model/text.ts` (cell text chain), `src/model/deck.ts` (`resolveCellFill`)
- Test: `test/model-tables.test.ts`

**Interfaces:**

- Produces: `Deck.resolveCellFill(cellId: string): Resolved<Fill>`; cell runs resolved by `resolveRun` with the table-style step in the chain.
  - Table style: `a:tblPr/a:tableStyleId` text (GUID) looked up in `tableStyles.xml` (presentation rel `/tableStyles`); not found → warning `TABLE_STYLE_MISSING`, no table-style layer.
  - Flags on `a:tblPr`: `firstRow`, `firstCol`, `lastRow`, `lastCol`, `bandRow`, `bandCol` (`"1"` = on).
  - Parts applied low → high precedence: `wholeTbl` < `band1V`/`band2V` < `band1H`/`band2H` < `firstCol`/`lastCol` < `firstRow`/`lastRow` < `nwCell`/`neCell`/`swCell`/`seCell`. Banding counts data rows/cols only (excluding header row/col when `firstRow`/`firstCol`): first data row = `band1H`, second = `band2H`, alternating.
  - Cell run chain: run → paragraph → cell `txBody` `lstStyle` (shapeListStyle) → table style `a:tcTxStyle` (`@b`, `@i`, `a:fontRef`, colour child) (tableStyle) → `p:defaultTextStyle` → theme / builtInDefault.
  - Cell fill: `a:tcPr` fill (source `shape`) → table style `a:tcStyle/a:fill` or `a:fillRef` (tableStyle) → none.
- [ ] **Step 1: Write failing tests** (buildDeck with a table style `{5C22544A-…}`: wholeTbl fill lt1, band1H fill accent1 lumMod 20000 lumOff 80000, firstRow fill accent1 + `tcTxStyle b="on"` colour lt1):
  - `firstRow="1" bandRow="1"`, 4 rows: row 0 fill `4472C4` source `tableStyle`, header run bold `{true,'tableStyle'}` and colour `FFFFFF`; row 1 fill `DAE3F3` (band1H); row 2 fill `FFFFFF` (wholeTbl); row 3 `DAE3F3`.
  - cell with own `a:tcPr/a:solidFill srgbClr FF0000` → `FF0000` source `shape`.
  - unknown style GUID → warning `TABLE_STYLE_MISSING`, row 0 fill `{type:'none'}`.
  - corpus `table` deck: every cell run resolves without throwing.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; full gate.
- [ ] **Step 5:** Commit `feat(pptx-core): table style resolution for cells`.

---

### Task 8: Corpus invariants and performance

**Files:**

- Create: `test/model-invariants.test.ts`, `test/model-perf.test.ts`
- Modify: `test/helpers/corpus.ts` (add `generateLargeDeck(slides: number): Promise<Uint8Array>` — each slide: title + 6 bullets + one text box)

**Interfaces:**

- Consumes: whole model API.
- [ ] **Step 1: Write tests**
  - invariants (every corpus deck and every buildDeck fixture used above, collected in a shared list): every shape, paragraph and run resolves without throwing; every `Resolved` value has a `source`, and `source==='unknown'` implies `reason` is a non-empty string; ids unique within a deck; two `loadDeck` calls on fresh opens give identical id lists; `writePackage` output byte-identical before vs after loading and resolving everything.
  - perf: `generateLargeDeck(200)` → `loadDeck` + resolve every run, paragraph and shape + every slide background completes in < 4000 ms (spec target 2 s; CI margin); log the measured time with `console.info` **only** when it exceeds 2000 ms; per-test timeout 30_000.
- [ ] **Step 2:** Run; any failure is a bug in Tasks 2–7 → fix in the owning module (TDD: the failing invariant is the RED).
- [ ] **Step 3:** Run → PASS; full gate.
- [ ] **Step 4:** Commit `test(pptx-core): model invariants and performance budget`.

---

### Task 9: Public API, internal exports, docs

**Files:**

- Modify: `src/index.ts`, `src/internal.ts`, `CLAUDE.md`, `README.md`
- Test: `test/model-api.test.ts`

**Interfaces:**

- `src/index.ts` exports `loadDeck`, `Deck` and all public types from `src/model/types.ts` (`Source`, `Resolved`, `DeckWarning`, `WarningCode`, `SkippedItem`, `SlideSize`, `Section`, `Slide`, `Shape`, `ShapeKind`, `Placeholder`, `PlaceholderType`, `Paragraph`, `Run`, `TableCell`, `TableModel`, `ColourRef`, `ColourTransform`, `ResolvedColour`, `Script`, `ResolvedRun`, `Spacing`, `Bullet`, `ResolvedParagraph`, `Bounds`, `LocalXfrm`, `Fill`, `Outline`, `Autofit`, `ResolvedShape`). `Theme`/`ThemeFonts` stay internal.
- `src/internal.ts` additionally exports `elementOf` and `nsView`/`NS`.
- [ ] **Step 1: Write failing test** `model-api.test.ts`: importing `loadDeck` from `../src/index.js` works end-to-end on corpus `text-basic` (`resolveRun` of slide 1's first run returns size and font); `elementOf` is **not** exported from `../src/index.js` (`'elementOf' in index === false`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement exports.
- [ ] **Step 4:** Full gate passes; coverage ≥ 90%.
- [ ] **Step 5:** Update `CLAUDE.md` Status (step 2 complete on branch, test count, coverage, known gaps: non-placeholder text chain unverified until step 7; text measurement/overflow later; table borders later) and Next step (step 3: operation layer, writer integration, verifier, font fixer — brainstorm first; fix step-1 follow-up "serializer does not validate mutated text" first). Add a "Document model" paragraph to `README.md`.
- [ ] **Step 6:** Commit `feat(pptx-core): export document model API`; push; confirm CI green. No PR (controller handles after final review and user approval).
