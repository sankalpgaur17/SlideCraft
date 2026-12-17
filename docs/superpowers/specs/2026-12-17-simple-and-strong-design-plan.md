# Simple and strong: design and plan for every tool

Date: 2026-12-17. Status: proposed, waiting for approval.

## Why

User feedback on 2026-12-17, tried on a real deck: results are vague, Make it professional made a
deck worse in places, Infographics is worse, and the pages ask for too many inputs and show too
much about the edit. Goal (user): be "the next iLovePDF of PowerPoint": every tool strong and robust,
easy to use, best possible results. Constraints: no spending until there is traffic, except a small
capped pool for the few steps free models cannot do. Haiku is the most expensive model allowed
(no Sonnet).

## Principles

1. **Inputs only where they change the result.** Everything else has a good default. No jargon, no
   step names, no slide internals on the main screen.
2. **A short result, not a report.** "Fixed 24 things, 2 need a look", a before and after picture,
   Download. The long Fixed / Kept / Left lists sit behind a small "Details" link.
3. **Human in the loop only when the tool cannot decide**, as a few clear choices with a
   recommended one. Never "approve every change".
4. **Rules do the exact work, AI does the judging, the engine verifies.** Words, numbers, links
   and names are never changed (except clear typo fixes), the original is never modified, the
   output is native and editable.
5. **Free first, Haiku only when needed.** A step tries the free vision/text models; it escalates
   to `anthropic/claude-haiku-5.5` only when the free answer fails, times out or does not pass our
   checks. Sensitive decks skip the free models. No Sonnet, no other paid model.

## Approaches considered

- **Rules only** (today): predictable, but cannot judge design; results feel vague. Rejected as the
  only layer.
- **AI designs everything from text facts**: cheap, but the AI cannot see, so it guesses.
- **AI sees a picture of each slide and proposes edits that the engine checks and applies**
  (chosen). Needs a slide picture without a server: we draw it in the browser.

## Design

### A. Slide eyes: our own browser renderer

- Draws a slide from the document model to an image: shapes, fills, lines, pictures, text with
  real wrapping and the fit estimate's metrics, tables, simple charts as boxes. Fonts: Calibri maps
  to Carlito-like metrics in the browser; Indic/Arabic/CJK through the fonts we already ship or the
  system.
- Used three ways: the AI's input, the before and after view for the user, and (later, approximate)
  PPT to images/PDF. Honest limits: not pixel exact with PowerPoint; stated on the tool page.
- Tested against LibreOffice renders of the generated decks (structure and rough pixel
  difference), not as a promise of exactness.

### B. Edit operations the AI may propose

- A small schema over engine operations that exist: set bounds, set font size, set font, set
  alignment/spacing, set paragraph indent, snap to margin, fix a typo (word preserving), replace
  picture fit, set text fit. Each operation names the shape id from the structure list.
- The engine validates (schema, shape exists, no words changed) and applies, the verifier and the
  fit guard check the result, a bad operation is dropped and reported, never applied.
- Up to two rounds: apply, redraw, the AI looks again.

### C. Model use (cost control)

- Chain per task: free vision chain first (Nemotron 3.5 Super VL, Gemma 4 with fallbacks), then
  `anthropic/claude-haiku-5.5`. Text only tasks: free text chain, then Haiku.
- Sensitive decks go straight to Haiku (no retention). Free steps are skipped for them.
- Escalation, not parallel calls: Haiku is only called after a free failure or a failed check.
- Hard monthly credit cap on the OpenRouter key, per-pass window limits as now, a global daily
  fuse for the free public tasks as now. Expected cost: about Rs 0.1 to 0.7 per heavy run when
  Haiku is used, nothing when free answers pass.
- Gateway change: restore the paid step (Haiku only) after the free chain, escalation on failure or
  failed check, sensitive rule back; remove nothing else.

### D. One-click interface for every tool

- One shell for every tool page: drop zone, the few real inputs, one big button, result summary,
  before and after, Download. Today's three-step stages, the "Customise" block, the review groups
  and step lists move behind "Details".
- Per tool the inputs that stay: Translate (language), Split (which slides), Merge (order, drag),
  Compress (nothing, or a level only if it changes the size a lot), PDF to PPT (nothing), Brand
  compliance (the reference deck or kit), Find the rest in a tool by tool table in the build
  plan (approved before any page changes).
- The AI is always on with a pass; no switch; one quiet line "AI included".
- Slidey stays; the paywall flow stays; copy has no long dashes.

### E. Tools on the layer (order)

1. Make it professional (fonts, sizes, boxes, alignment, light consistency, spelling) with the
   fit guard repaired first (slide bounds, no wrap boxes, one size per list, bottom overflow).
2. Infographics: the AI sees the slide and proposes the layout and the text mapping; rules build
   native shapes; fit checked.
3. Fix fonts, Font sizes, Alignment, Stretched images, 4:3 to 16:9, Fix Canva/Google exports,
   Colours: share the same layer and guard; individual pages stay as shortcuts.
4. Brand compliance, Make charts.
5. Writing tools (Translate, Tighten, Tone, Speaker notes, Spelling): tighter prompts, output
   validators, fit checks; free first, Haiku on failure.
6. File tools (Compress, Merge, Split, Clean, Extract, PDF to PPT, Quality scan): robustness only
   (no AI cost): stress families, edge cases, speed, clear errors.

### F. Quality gate

- Stress programme becomes the gate: every tool is run on generated real-world style decks, rendered
  before and after (LibreOffice with Calibri Light mapped to Carlito, documented), looked at;
  a tool is not "done" with any P0 or P1.
- The user tries their own decks after each tool; their judgement decides "good enough".

## Plan (chunks, one final review each)

1. Fit guard repair + font sizes + typo fix (Make it professional base). Look-alike fixture deck.
2. Slide renderer + before/after view + tests against LibreOffice.
3. AI edit operations + vision client + gateway Haiku escalation + sensitive rule (redeploy).
4. Make it professional on the layer; user tries their deck.
5. One-click shell + tool by tool input table (approved first) applied to all pages.
6. Infographics on the layer.
7. The other visual tools, then writing tools, then file tool hardening.

## Open points

- Free vision model quality is unproven; the escalation and the "this slide needs your call"
  choice are the safety nets. Decided with real decks as we go.
- PPT to PDF with full fidelity needs a render server (cost): not now; an approximate version from
  the browser renderer later.
- Early-bird, pricing and which tools sit in which plan: unchanged.
