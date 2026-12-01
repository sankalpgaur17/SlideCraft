# SlideCraft: AI-led fixing + `pptx-core` v1 — Design

Date: 2026-11-30 · Status: draft, awaiting approval
Base document: `docs/slidecraft-context.md` (the original product context). This design **overrides** it where they differ; §2 lists every change.

## 1. Intent and why

SlideCraft takes a messy existing PowerPoint and returns a clean, professional, still-editable copy. Rules alone cannot tell a deliberate choice (bold for emphasis, a red warning word) from a mistake (one slide in Arial 17 among Calibri 18). The product therefore needs an AI that reads the whole deck like a professional designer and decides **what to fix and what to keep**, while a deterministic engine applies and verifies every change so the file is never corrupted and content is never altered.

Success: a user drops in a deck, clicks one button, and gets a deck they would present without further edits, with a short, honest account of what was changed and kept.

## 2. Decisions taken in brainstorming (changes to the context doc)

| #   | Decision                                                                                                                                                                                                                                                                                                                                          | Replaces                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| D1  | AI is in the loop for **all fixing tools** (fonts, sizes, colours, alignment, spacing, page numbers, etc.), not only tools 25–33. Rules measure, AI judges, rules apply and verify.                                                                                                                                                               | §4 "Free = rule-only browser" for tools 1–8         |
| D2  | **Approach C**: the whole deck goes to the server; every slide is rendered to an image; the AI sees the full slide image plus a structured brief of the slide.                                                                                                                                                                                    | §2.7 / §10 "deck stays in browser" for fixing tools |
| D3  | ~~One free fix per account.~~ **Superseded 2026-12-01:** no free AI use at all. Free = quality scan + mechanical (non-AI) tools; every AI tool is paid.                                                                                                                                                                                           | §9 free limits; §13 "no sign-up"                    |
| D4  | ~~Free-fix rules.~~ **Superseded 2026-12-01** (no free AI fix). Still applies to paid runs: one deck run includes follow-ups (answering questions, undo, re-download) for 24 h; failed or rejected-by-checks runs return credits.                                                                                                                 | —                                                   |
| D5  | **No login / no sign-up (2026-12-01).** Anonymous signed device token in the browser. Guest checkout only when buying: email + billing address + pincode (GST place of supply) via the payment provider. After payment the pass is tied to the email; a signed token is set in the browser and a magic link restores it on other devices (max 3). | §3 Accounts                                         |
| D6  | UX default: one click **"Make it professional"**; result screen shows before/after and three groups: **Fixed** (collapsed, each change undoable), **Kept on purpose** (with reason), **Need your call** (only low-confidence items, target 0–3 per deck). _(Claude's proposal; user asked Claude to decide.)_                                     | §10 per-change accept/reject as default             |
| D7  | Test corpus: **generated decks only** for now; real decks added later in a private store.                                                                                                                                                                                                                                                         | §11 corpus sourcing                                 |
| D8  | Git: work is pushed to the session's `claude/*` branch as it goes (the cloud container is ephemeral); `main` only receives code through a PR after the user has tested and agreed.                                                                                                                                                                | —                                                   |
| D10 | **Pricing is provisional.** Settled: quality scan and mechanical tools (compress, merge, split, clean file, extract, PDF→PPT picture mode, PPT→PDF/images) free with no login; all AI tools paid. Multiple paid models (one-time, monthly, yearly, etc.) — plans, prices and per-feature costs to be decided later.                               | §9                                                  |
| D11 | Tool catalogue revised (see §2a).                                                                                                                                                                                                                                                                                                                 | §4                                                  |
| D12 | Translate deck launches with all 10 languages: English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese, Italian. The context doc's "first six" fallback scope is dropped.                                                                                                                                     | §7                                                  |
| D9  | Everything lives in the GitHub repo or cloud sessions; nothing on the user's machine. `CLAUDE.md` holds the running context and is updated every session.                                                                                                                                                                                         | —                                                   |

## 2a. Tool catalogue (revised, agreed 2026-11-30)

🤖 = AI judges what to do (rules measure, apply, verify).

**Make it professional** 🤖 (one click): fonts, font sizes, colours/theme, alignment and spacing, overlaps/off-slide, empty placeholders, slide numbers/footer, stretched/blurry images, table and chart tidy-up.

| Group           | Launch tools                                                                                                                                                                                                                                                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix 🤖          | Font fixer · Font size normaliser · Colour/theme changer · Alignment and spacing · Find and replace · Slide numbers and footer · **Convert 4:3 → 16:9** (new) · **Apply my company template** (new) · **Fix Canva/Google Slides exports** (new) · **Stretched/blurry image fixer** (new) · Brand compliance (rules from reference deck or brand kit) |
| Free mechanical | Compressor · Merge decks · Split deck · **Clean file** (notes, comments, metadata, links, macros — old tools 12 + 13) · Extract images · Extract text · Extract speaker notes · PDF/images → PPT (picture mode) · Quality scan · PPT → PDF/images                                                                                                    |
| Checks 🤖       | Accessibility checker · Spelling and consistency · Regional/Hindi font repair                                                                                                                                                                                                                                                                        |
| AI writing 🤖   | Text tightener · Tone changer · Title improver · Translate deck · Speaker notes generator · Alt text generator · Data to chart                                                                                                                                                                                                                       |

Inside Make it professional and the scan only (no own page): overlap/off-slide detector, empty placeholder remover, table and chart tidy-up.

Later releases: Slide redesign, Summarise / cut to N slides, editable PDF→PPT (OCR).
Dropped: Bulk slide manager.

Unchanged non-negotiables: original file never modified; output is native editable PowerPoint; AI never edits the file directly (it proposes schema-validated operations); numbers, dates, names, currency, percentages, URLs are preserved by an automatic checker; unsupported features are preserved, skipped and reported; files deleted from the server within 1 hour; vendors must not train on submitted data.

New privacy line (replaces "your file stays on your device"): **"Scan runs in your browser. When you fix a deck, it's processed on our servers, never used for AI training, and deleted within 1 hour."** Exact wording to be confirmed with legal.

## 3. Goals, non-goals, anti-goals

Goals

- One-click professional clean-up of an existing deck with designer-level judgment of intent.
- Every change explainable, reversible individually, and verified by rules.
- `pptx-core` round-trips any supported deck with zero corruption.

Non-goals (now)

- Generating decks from scratch, image generation, canvas editor, collaboration (unchanged from context §3).
- Per-change approval as the default flow.

Anti-goals (failure even if it "works")

- The AI changes wording, numbers or names during a formatting fix.
- A deliberate emphasis is silently removed.
- PowerPoint shows a repair prompt on the output.
- Output flattened to images.
- AI cost per paid run exceeds what the pass price can sustain.

## 4. Approaches considered for the AI layer

|       | Approach                                                                   | Trade-off                                                                                           | Verdict                           |
| ----- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------- |
| A     | Text-only structured brief sent to AI; file stays in browser               | Cheapest, most private; AI never sees the slide, misses visual intent                               | Rejected                          |
| B     | Brief always + slide images only for ambiguous slides                      | Good judgment, low cost; needs browser rendering                                                    | Recommended by Claude, not chosen |
| **C** | **Whole deck to server; every slide rendered; AI gets full image + brief** | **Best judgment, simplest pipeline; ends "file stays on device" for fixing, highest cost per deck** | **Chosen by user**                |

## 5. Target architecture (for context; not built in step 1)

```
Browser                          Server (sandboxed workers)
-------                          --------------------------
upload ─► free scan (pptx-core
          in Web Worker, rules)
"Make it professional" ─────────► upload to private bucket (1 h expiry)
                                  pptx-core (Node): parse, inventory, resolve styles
                                  render: LibreOffice → PDF → PNG per slide
                                  AI gateway: image + brief per slide (batched)
                                    └─► JSON decisions (schema-validated)
                                  rules: validate → apply ops → verify → preservation check
                                  render "after" slides
review screen ◄──────────────────  result: new deck + change records + report
download (new file, original untouched)
```

AI decision record (draft shape; final schema in the AI-gateway design):

```json
{
  "slide": 7,
  "target": "s7-12/p0/r2",
  "kind": "fix|keep|ask",
  "op": { "op": "setFont", "script": "latin", "value": "Calibri" },
  "reason": "Body text elsewhere is Calibri 18",
  "confidence": 0.93
}
```

`kind: ask` and low confidence → "Need your call". Invalid output → retry once with the failure fed back → otherwise leave the slide untouched and report.

Because `pptx-core` must run both in the browser (scan) and on Node (fixing), it stays isomorphic: no Node-only or DOM-only APIs in the core.

Impact on build order (§12 of context): steps 1–3 unchanged. The AI gateway and render service are now needed by every fixing tool, so they move up to right after step 4 (single web page), ahead of the browser-only tool batch. A dedicated design will be written for each step.

## 6. Step 1 scope: `pptx-core` package reader/writer

Built now, with tests first. No UI, AI, payments, or render.

### 6.1 Approaches for the XML layer (Claude's call; user handed over the how)

1. **Chosen**: copy unchanged parts byte-for-byte using their original compressed bytes; parse only parts that are read or edited, with a small order-preserving XML tree on top of `saxes` (strict, no DTD/entity support).
2. `@xmldom/xmldom` DOM for everything — less code, but normalises whitespace/quotes and needs careful hardening.
3. `fast-xml-parser` to JS objects — rejected: loses mixed-sibling order (breaks text runs).

### 6.2 Package reader

- Input: `Uint8Array`. Uses `fflate`.
- Before inflating, from the central directory, enforce configurable limits (defaults): max 10,000 entries; max 500 MB total uncompressed; max 100 MB per entry; max compression ratio 200:1 per entry; reject paths that are absolute, contain `..`, backslashes, NUL, or duplicate (case-insensitive) names.
- Refuse ISO 29500 **Strict** OOXML (namespaces under `purl.oclc.org/ooxml/`) with its own error code; transitional only for now. _(Claude's call: PowerPoint almost never saves Strict.)_
- Detect and refuse: OLE/CFB files (`D0 CF 11 E0` signature — encrypted/rights-protected OOXML and legacy `.ppt`), with distinct error codes so the UI can say "password-protected" vs "old .ppt format".
- Parse `[Content_Types].xml` and `_rels/.rels`; locate the main presentation part; accept `.pptx`, `.pptm`, `.potx`, `.ppsx` by main content type. Never execute or interpret `vbaProject.bin`.
- Lazily parse parts on demand; keep each entry's original compressed bytes, method and CRC.
- Errors are typed (`PptxError` with `code`), never raw exceptions.

### 6.3 XML layer

- Parser rejects any `<!DOCTYPE`; no entity expansion beyond the five XML built-ins and numeric references.
- Tree preserves: element/attribute order, namespace declarations and prefixes, the XML declaration (incl. `standalone`), comments, processing instructions, whitespace text nodes, CDATA, unknown elements, `mc:AlternateContent`.
- Serialiser: `parse → serialise` of an untouched part yields byte-identical output for the generated corpus; at minimum, canonically equivalent output for any well-formed input (tested).

### 6.4 Relationships and content types

- Read/write `*.rels` parts; resolve relative targets to absolute part names; preserve `TargetMode="External"` targets untouched.
- Helpers: add part (with content type Default/Override), remove part, add/remove relationship with unique `rId`.
- Reachability walk from `/_rels/.rels`: a part may be deleted only if unreachable.
- **API surface** _(Claude's call)_: the public entry exports only `openPackage`, `writePackage`, `verifyPackage`, read accessors and error types. Raw part editing (replace a part's tree, add/remove parts and rels) lives in an internal module used by tests and by the step-3 operation layer, so the operation layer stays "the only way to edit" for consumers.

### 6.5 Writer

- Unchanged parts: write original compressed bytes as-is (no re-inflate).
- Changed/new parts: serialise and deflate.
- `[Content_Types].xml` first in the archive; keep original entry order otherwise.
- Never mutates the input buffer; returns a new `Uint8Array`.

### 6.6 Verifier (basic, extended in step 3)

- Re-open the output; compare part counts, relationship counts, slide count; every relationship target exists (except External); every part has a content type. Returns an integrity report object.

### 6.7 Tests (written first; Vitest)

- **Generated corpus** (`pptxgenjs`, built at test time into a temp dir, never committed): text-only, multi-slide with notes, tables, charts, images, 4:3 and 16:9, master/layout variety.
- **Hostile fixtures** (generated in code): zip bomb (ratio), too many entries, `../` path, absolute path, duplicate names, DOCTYPE/entity payload in XML, CFB-signature file, missing `[Content_Types].xml`, missing main part.
- **Invariants**: open→write without edits gives identical part list and identical bytes per part (uncompressed content and, for unchanged parts, the original compressed bytes); whole-archive byte identity with the _input_ is not required _(Claude's call)_; output of our own writer is deterministic (fixed timestamps), so idempotence is whole-archive: `write(open(write(open(x))))` is byte-identical to `write(open(x))`; edit one part → only that part differs; verifier reports clean on all generated decks; input buffer unchanged.
- Coverage target: 90% lines on `pptx-core`.
- LibreOffice "opens without error" check deferred to step 7 (render service), noted as a gap.

### 6.8 Repo and DevOps setup

- pnpm workspace monorepo: `packages/pptx-core` now; `apps/web` and services later.
- TypeScript strict, ES2022 modules, no Node-only APIs in `pptx-core` (CI check: build for browser target).
- Vitest, ESLint (typescript-eslint), Prettier, EditorConfig.
- GitHub Actions on push/PR: install (frozen lockfile), lint, typecheck, test with coverage, build.
- `CLAUDE.md` (project rules, current status, decisions log, how to resume from any account), `docs/` for context and designs.
- `.gitignore` includes `corpus/`, `node_modules`, build output, coverage, `.env*`.
- Conventional commit messages; small commits; PR to `main` per step.

### 6.9 Done means

CI green on the branch; every test above present and passing (output shown); verifier clean on all generated decks; user has reviewed and approved the PR to `main`.

## 7. Left to the builder

Internal module layout, exact limit defaults (within the stated bounds), error-code names, choice of tiny helper libraries (must be MIT/Apache/BSD), test file organisation.

## 8. Open, for later designs (not blocking step 1)

- AI vendor and models (by evaluation); per-deck cost of approach C and margin per paid run at expected deck sizes; maximum deck size for the free fix.
- Updated credit costs (context §9 assumed text-only AI).
- Legal review of the new privacy line (DPDP Act).
- Other items in context §13 not touched here.
