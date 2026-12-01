# Step 2: Document model + inheritance resolver — Design

Date: 2026-12-01 · Status: draft, awaiting approval
Builds on: `docs/superpowers/specs/2026-11-30-ai-fixing-and-pptx-core-design.md` (step 1, merged) and `docs/slidecraft-context.md` §5 layers 3–4.

## 1. Intent and why

Step 1 can open a deck and read its raw parts. Step 2 makes the engine **understand** a deck: what is on each slide, and what every piece of text and every shape actually looks like once all inheritance is applied.

Most formatting in a PowerPoint file is not stored where it is shown. A title's font usually comes from layout → master → theme; a colour may be "accent 1", which becomes a real colour only after the theme and colour map are applied. Every later piece depends on knowing the real answer:

- the free **quality scan** ("fonts mismatch on 7 slides"),
- the **AI slide brief** (AI must know what each slide looks like),
- every **fix tool** (rules measure → AI judges → rules apply).

The resolver also records **where each value came from** (set on this run vs inherited from the template). That is what lets the AI tell "deliberate" from "default" — the core promise of the product.

Success: for every run, paragraph and shape in a supported deck, the engine returns the values PowerPoint would display, with their source, fast enough for a 200-slide deck, and never crashes on odd or broken decks.

## 2. Goals, non-goals, anti-goals

Goals

- Read-only model: deck → slides (in show order) → shapes (incl. groups, tables) → paragraphs → runs, each with a stable id.
- Resolver for text, paragraph, shape geometry, fill, outline and slide background, each value with provenance.
- Theme, colour map and per-script font resolution (Latin, East Asian, complex script — Hindi and Arabic matter).
- Clear reporting of what was skipped (SmartArt, charts' internals, OLE, media, ink) and of broken references.

Non-goals (this step)

- Editing (step 3), rendering or text measurement / overflow detection (needs fonts; later), chart data, animations, comments.

Anti-goals

- Silently wrong answers: if a value cannot be determined, say so (`unknown` with a reason), never guess.
- Throwing on odd-but-openable decks (missing layout, missing theme, unknown elements).
- Changing anything in the package.
- A model so heavy that a 200-slide deck is slow or memory-hungry.

## 3. Approaches considered (Claude's call; user handed over the how)

|       | Approach                                                                           | Trade-off                                                                                                | Verdict    |
| ----- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------- |
| **A** | **Lazy view over the step-1 XML trees; resolve on demand; cache results per deck** | Fast open, low memory, keeps pointers to XML nodes for step-3 edits; caching logic needed                | **Chosen** |
| B     | Compute every resolved value eagerly when the deck loads                           | Simple to reason about; slow and memory-heavy on big decks, wasted work for tools that need one property | Rejected   |
| C     | Convert to a separate JSON tree and drop the XML                                   | Clean model, but loses the link back to XML that edits need, and duplicates data                         | Rejected   |

## 4. Design

### 4.1 Entry point and lifetime

- `loadDeck(pkg: PptxPackage): Deck` — cheap: reads `presentation.xml` (slide list, slide size, notes size, default text style), discovers masters, layouts and themes via relationships. Slides and their shapes are parsed on first access.
- The `Deck` is read-only and valid only while its package is not edited. (Step 3 will define invalidation.)
- Parsing problems of individual parts surface as `PptxError` from step 1 (e.g. `XML_DOCTYPE_FORBIDDEN`); _semantic_ problems (missing layout, bad reference) never throw — they go into `deck.warnings`.

### 4.2 Model

- **Deck**: `slideSize {cx, cy}` (EMU), `slides` in `p:sldIdLst` order, `masters`, `layouts`, `themes`, `warnings`, `skipped`.
- **Slide**: `index` (1-based show order), `sldId`, `partName`, `hidden`, `layout`, `master`, `shapes` (top-level, in z-order), `notesText` (plain text of the notes slide, or `null`).
- **Shape** kinds: `shape` (`p:sp`, incl. text boxes and placeholders), `picture` (`p:pic`), `group` (`p:grpSp`, with children), `connector` (`p:cxnSp`), `table`, `chart`, `smartart`, `ole`, `media`, `unknown` (anything else, e.g. `p:contentPart`).
  - Common: `id`, `nvId` (`cNvPr@id`), `name`, `altText` (`descr`), `altTitle` (`title`), `hidden`, `placeholder` (`{type, idx, sz, orient}` or `null`), `parent` group.
  - Text-bearing shapes and table cells expose `paragraphs` → `runs` (kinds: `text`, `field` (`a:fld`, e.g. slide number), `break`), with `text` per run.
  - `mc:AlternateContent`: use the first `mc:Choice` whose `Requires` prefixes all resolve to namespaces in a known list (p14, p15, a14, a16, etc.); otherwise `mc:Fallback`; mark the shape `alternateContent: true`; never drop either branch from the package.
- **Stable ids** (used by AI decisions and later edits): shape `s{slideIndex}-{nvId}` (duplicate `nvId` on a slide → suffix `~2`, `~3` in document order); paragraph `{shapeId}/p{n}`; run `{shapeId}/p{n}/r{m}`; table cell text `{shapeId}/c{row},{col}/p{n}/r{m}`; group children use their own `nvId`. Ids are deterministic for the same file.
- Every model object keeps an internal pointer to its XML element (not in the public types) for step 3.

### 4.3 Resolver — what it returns

Every resolved value is `{ value, source }` where `source` is one of `run`, `paragraph`, `shapeListStyle`, `layout`, `master`, `masterTextStyle`, `presentationDefault`, `theme`, `shapeStyle` (`p:style` refs), `tableStyle`, `builtInDefault`, and names the part it came from. A value that genuinely cannot be determined is `{ value: undefined, source: 'unknown', reason }`.

- **Run**: fonts `latin`, `eastAsian`, `complexScript`, `symbol` (theme references such as `+mj-lt`, `+mn-ea` resolved to real typefaces; per-script theme fonts `<a:font script="Deva">` etc. applied using the run's detected script — §4.5); `size` (points; nominal and after `normAutofit` font scale); `bold`, `italic`, `underline`, `strike`, `caps`, `baseline`; `colour` (§4.4); `highlight`; `lang`; `hyperlink` (target, for preservation checks).
- **Paragraph**: `level`, `alignment`, `indent`, `marginLeft`, `lineSpacing`, `spaceBefore`, `spaceAfter` (percent or points as stored, plus points where computable), `bullet` (`none` / `char` / `autoNumber` / `picture`, with its font, colour, size), `rtl`.
- **Shape**: position and size in EMU in slide space (group transforms `chOff/chExt` applied), `rotation`, `flipH/V`, inherited from layout/master placeholder when the slide omits `a:xfrm`; `fill` (`none`, `solid`, `gradient` with resolved stops, `picture`, `pattern`, `group`), `outline` (colour, width, dash) — from `spPr`, then `p:style` refs into the theme's format scheme, then placeholder inheritance; `autofit` (`none`, `normal` with font scale and line-spacing reduction, `shape`).
- **Slide background**: slide → layout → master (`p:bg` `bgPr` or `bgRef` into the theme), resolved like fills. Needed for contrast checks.

### 4.4 Colours

- Inputs: `srgbClr`, `schemeClr`, `sysClr` (use `lastClr`), `prstClr`, `scrgbClr`, `hslClr`.
- `schemeClr` goes through the colour map: master `p:clrMap`, overridden by layout/slide `p:clrMapOvr` (`a:overrideClrMapping`), so `tx1/bg1/tx2/bg2` map to `dk1/lt1/dk2/lt2`; `phClr` takes the colour from the referencing style.
- Transforms applied in document order: `lumMod`, `lumOff`, `tint`, `shade`, `satMod`, `satOff`, `hueMod`, `hueOff`, `alpha`, `alphaMod`, `alphaOff`, `comp`, `inv`, `gray`. Unknown transforms → value `unknown` with reason.
- Result: `{ rgb: 'RRGGBB', alpha: 0–1, ref }` where `ref` keeps the original (e.g. `{scheme: 'accent1', transforms: [...]}`) — the colour tool must know a colour is a theme colour, not just its hex.

### 4.5 Fonts and scripts

- Theme font scheme: major/minor `latin`, `ea`, `cs`, plus the per-script list.
- Script detection per run (simple Unicode-block rules): Latin, Devanagari, Arabic, Hebrew, Han, Hiragana/Katakana, Hangul, Thai, others → `other`. Detection decides which of latin/ea/cs applies and which per-script theme font to use. Mixed-script runs report the dominant script and `mixedScript: true`.
- Matters for the Hindi/Arabic features and for "regional font repair".

### 4.6 Inheritance chains

- **Placeholders**: slide placeholder → matching layout placeholder → matching master placeholder.
  - Slide→layout match: by `idx` when both have one; otherwise by `type` (missing type means `body`).
  - Layout→master match: by `type`, with `ctrTitle`→`title` and `subTitle`/`obj`/`body`→`body`; `dt`, `ftr`, `sldNum` match their own type.
  - No match → warning, fall through to master text styles.
- **Text properties** (first defined wins): run `a:rPr` → paragraph-level properties for the run's level from the shape's own `a:lstStyle` → (placeholders) layout placeholder `lstStyle` → master placeholder `lstStyle` → master `p:txStyles` (`titleStyle` for title types, `bodyStyle` for body types, `otherStyle` otherwise) → `presentation.xml` `p:defaultTextStyle` → theme fonts → built-in defaults (18 pt, Calibri-equivalent not assumed: report `builtInDefault`).
  - Non-placeholder text: run → shape `lstStyle` → `p:style/a:fontRef` (font + colour) → `presentation.xml` default text style → theme.
  - The exact chain for non-placeholder shapes (`otherStyle` vs `defaultTextStyle`) must be confirmed against PowerPoint behaviour by the builder using fixtures that set both to different values; the chosen order is documented in code and tests.
- **Geometry and fill**: slide `spPr` → layout placeholder → master placeholder → `p:style` refs.

### 4.7 Skipped and unsupported

- SmartArt (`dgm`), charts (`c:chart` — the model exposes the chart part name and the shape's geometry only), OLE objects, video/audio, ink, 3D models: kind set accordingly, internals not modelled, an entry added to `deck.skipped` (`{slide, shapeId, kind, reason}`). SmartArt text is not exposed (per context: skip SmartArt text).
- Unknown elements are ignored for the model and left untouched in the package.

### 4.8 Performance and limits

- Lazy per-slide parsing; resolution results cached per object.
- Targets (generated corpus, Node, CI runner): `loadDeck` + resolving every run and shape of a 200-slide text-heavy deck < 2 s; no more than ~2× the memory of the parsed XML trees.
- Guard against reference loops (e.g. circular layout/master rels) with a visited set → warning.

## 4.9 Decisions settled after the builder check (Claude's calls)

1. **XML pointers**: model objects reference the package's cached XML trees (from `getXml`) through an internal `WeakMap`; the read-only model uses only the public `PptxPackage` API. Step 3 will edit those same trees and define invalidation.
2. **Namespaces**: element and attribute matching resolves prefixes through in-scope `xmlns` declarations (local name + namespace URI), never by assuming conventional prefixes. A small namespace helper comes first in the plan.
3. **Non-placeholder text chain**: implement the commonly documented behaviour (run → shape `lstStyle` → `p:style/fontRef` → `presentation.xml` `defaultTextStyle` → theme; master `otherStyle` applies to placeholders that are neither title nor body types). Tests are the oracle for now; the chain is marked "unverified against PowerPoint" in code comments until the step-7 visual check.
4. **API shape**: `deck.resolveRun(id)`, `deck.resolveParagraph(id)`, `deck.resolveShape(id)`, `deck.resolveBackground(slideIndex)` each return one immutable, cached object whose leaf properties are `Resolved<T>` (`{value, source, part}`). Composite values (a whole fill, a gradient, a colour with its transforms) carry one source for the composite.
5. **Units** (one convention everywhere): lengths and positions in EMU (number); font sizes in points (number); angles in degrees; spacing as `{unit: 'pct', value: 0–n}` (1 = 100%) or `{unit: 'pt', value}`; colours as in §4.4.
6. **Unknown vs built-in default**: `builtInDefault` is used only where the OOXML spec defines a default (e.g. size 18 pt, bold false, alignment left). Anything without a spec default — notably the font face when no theme is reachable — is `unknown` with a reason.
7. **Tables**: cell text resolution includes the table style (`tableStyles.xml`, `tcTxStyle`, honouring `firstRow`/`bandRow` etc. flags); cell fill from `tcPr`, then the table style. Cell borders are out of scope (later). Source value `tableStyle` added.
8. **Groups**: `nvId`-based ids are unique per slide across all nesting levels (duplicates get `~2`…). Geometry is reported in slide space; the raw group-local transform is kept as `localXfrm`.
9. **Notes and sections**: the notes master is exposed only as a reference (not resolved); `notesText` is the text of the notes slide's body placeholder(s). Hidden slides via `show="0"`. Sections (`p14:sectionLst`) exposed as `{name, slideIndexes}` — cheap and needed for split-by-section.
10. **Package kinds**: `.pptx`, `.pptm`, `.potx`, `.ppsx` handled identically; a template with zero slides is valid.

## 5. Testing

- **Generated decks** (pptxgenjs) for the basics: placeholders, text boxes, tables, pictures, groups, notes, 4:3 and 16:9, Hindi/Arabic text.
- **Hand-built fixtures** for cases pptxgenjs cannot produce: built by editing generated decks through the step-1 internal API (e.g. inject a layout `lstStyle`, `schemeClr` with `lumMod/lumOff`, `clrMapOvr`, group transforms, placeholders without `xfrm`, `+mj-lt`/`+mn-cs` refs, per-script theme fonts, `normAutofit fontScale`, `p:style` refs, AlternateContent, duplicate `nvId`, missing layout).
- Every fixture asserts the expected **value and source**. Colour transform maths checked against known reference values.
- Invariants over the whole corpus: every run and shape resolves without throwing; ids unique and identical across two loads; `loadDeck` never changes package bytes.
- Performance test for the 200-slide target (generous CI margin).
- Coverage ≥ 90% lines (same gate as step 1).

## 6. Constraints

- Same as step 1: TypeScript, isomorphic (no Node-only/DOM-only APIs in `src`), typed `PptxError` only, no new runtime dependencies unless MIT/Apache/BSD/ISC and justified.
- Public API additions only through `src/index.ts`; XML pointers stay internal.

## 7. Left to the builder

Module layout inside `pptx-core`, exact type names, cache structure, script-detection tables, the precise warning codes, and test file organisation.

## 8. Open, for later steps

- Text measurement and overflow (needs font metrics) — with the font-size normaliser.
- Model invalidation after edits — step 3.
- Chart titles/data, comments, animations — when the tools needing them are built.
