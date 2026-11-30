# SlideCraft: Project Context

Working name: SlideCraft. This file is the source of truth for building the product. All prices, limits and targets are untested hypotheses.

## 1. What I want to build

A website of **33 PowerPoint tools** that fix, clean, compress, merge, translate, chart and redesign **existing** decks. It is not primarily a deck generator.

- Positioning: "Fix, shrink, merge, translate and redesign any PowerPoint in seconds. Free to start, no sign-up, and your file stays on your device." (Server tools are the exception, see §10.)
- Users: working professionals, students, job seekers, consultants, freelancers, teachers, sales and marketing teams.
- Revenue: weekly/monthly/yearly pass with credits; sponsor ads on free pages are a minor second source.
- Acquisition: search, one page per problem.

## 2. Non-negotiables

1. Never change the original file. Output a new file (e.g. `deck-fixed.pptx`).
2. Output stays an editable, native PowerPoint. No flattening to images unless the tool name says so.
3. **AI decides, rules guarantee.** AI proposes structured operations; a deterministic engine applies them; the user accepts or rejects.
4. Rules validate every AI output before it is shown. On failure: retry once with the failure fed back, then fall back to the rule-based result or leave the slide untouched and report. Never guess.
5. Numbers, dates, names, currency, percentages and URLs survive every AI edit (automatic checker).
6. Unsupported features (SmartArt, OLE, 3D etc.): preserve, skip, report.
7. No deck content is stored. The deck stays in the browser unless a tool needs a server; temporary files are deleted within 1 hour.

## 3. Current decisions

| Area     | Decision                                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------------------------- |
| Language | TypeScript end to end; Python only inside render/OCR workers (**to confirm**; earlier idea was FastAPI + python-pptx) |
| Web      | Next.js (App Router), Tailwind CSS                                                                                    |
| Engine   | `pptx-core`, runs in a Web Worker; same code on Node for tests                                                        |
| Server   | Next.js API routes + small Node service for AI and queue                                                              |
| Data     | PostgreSQL; Redis + BullMQ (or managed queue); private S3-compatible bucket with 1-hour expiry                        |
| Render   | Sandboxed containers: LibreOffice, poppler, OCR                                                                       |
| Payments | Razorpay (India); merchant-of-record option abroad                                                                    |
| Accounts | No sign-up to use (signed device token); email magic link only for pass buyers (**leaning**)                          |
| Release  | All tools in one launch; each has a release gate and feature flag; a failing tool stays hidden                        |

Out of current scope: advanced canvas editor, AI image generation, document-to-deck generation, team collaboration, full office suite in WASM.

## 4. Tool catalogue

Tiers: **Free** = rule-only, browser (limits in §9). **Limit** = free with server/daily cap. **AI** = free sample, then paid.

### Fix and clean (browser, Free)

| #   | Tool                           | Behaviour and edge cases                                                                                                                                                                                   |
| --- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Font fixer                     | Resolve effective font per run; replace with chosen heading/body fonts; set theme fonts; write `latin`, `ea`, `cs` separately. Leave theme refs (`+mj-lt`); flag/remove embedded fonts; skip SmartArt text |
| 2   | Font size normaliser           | Detect text role (placeholder type, else size clustering by character count); one type scale with floor; respect `normAutofit`; warn on overflow                                                           |
| 3   | Colour and theme changer       | Replace theme colours; map `srgbClr` to nearest palette colour (CIEDE2000), keep neutrals; recheck contrast; remap gradient stops; allow locking logo colours                                              |
| 4   | Alignment and spacing          | Cluster edges (~0.05 in tolerance) and snap to median; equalise gaps for 3+ shapes; handle group transforms; skip rotated/locked; move connector ends                                                      |
| 5   | Overlap and off-slide detector | Rotated bounding-box tests; ignore deliberate overlaps and full-bleed art; offer nudge/resize/send-to-back                                                                                                 |
| 6   | Empty placeholder remover      | Delete shapes with no text, picture or fill; optional keep-title; repair animations                                                                                                                        |
| 7   | Find and replace               | Join runs per paragraph with index map; case/word/regex; keep first run's formatting; preview matches; include notes, tables, chart titles, alt text                                                       |
| 8   | Slide number and footer        | Add/remove/restyle `sldNum`, `ftr`, `dt` using layout positions; optionally exclude title slides; warn if placeholder missing                                                                              |

### Size and file (browser, Free)

| #   | Tool                             | Behaviour and edge cases                                                                                                                                                                               |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 9   | Compressor (WASM)                | Re-encode JPEG, downscale to display size (150 ppi default), opaque PNG to JPEG, remove unused media/layouts/thumbnail, dedupe by hash, target-size mode; real cropping and audio/video changes opt-in |
| 10  | Merge decks                      | Keep source design or map to first deck's layouts; remap rels and ids; carry chart workbooks; update sections                                                                                          |
| 11  | Split deck                       | By range, every N, section or slide; prune unreachable parts; ZIP output                                                                                                                               |
| 12  | Remove notes, comments, metadata | User checklist; includes authors, company, revisions, custom properties, thumbnail, optional hidden slides                                                                                             |
| 13  | Remove hyperlinks and macros     | Optionally keep slide jumps; remove `vbaProject.bin`, ActiveX; fix content type; report external OLE links                                                                                             |
| 14  | Bulk slide manager               | Reorder, delete, duplicate, hide, sections; clone charts with workbooks; prune orphans                                                                                                                 |

### Extract and convert

| #   | Tool                  | Tier  | Behaviour and edge cases                                                                                    |
| --- | --------------------- | ----- | ----------------------------------------------------------------------------------------------------------- |
| 15  | Extract images        | Free  | Original bytes, named by slide; optional cropped view; dedupe; ZIP                                          |
| 16  | Extract text          | Free  | Titles first, groups and tables; txt, md, docx, csv, JSON                                                   |
| 17  | Extract speaker notes | Free  | Word or text; list empty slides                                                                             |
| 18  | PPT to PDF/images     | Limit | Server LibreOffice + pdftoppm; warn about font substitution                                                 |
| 19  | Images/PDF to PPT     | Limit | Picture mode in browser; editable mode via server OCR, labelled approximate; Indic OCR for scans            |
| 20  | Regional font repair  | Free  | Fix missing `cs` font and `lang`; convert legacy Hindi (e.g. Kruti Dev) to Unicode with before/after review |

### Checks (browser)

| #   | Tool                     | Tier  | Behaviour                                                                                                                                                                                                           |
| --- | ------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 21  | Quality scan             | Free  | 40+ rules in 7 categories (typography, layout, density, colour/contrast, consistency, accessibility, file hygiene); each issue has severity, location, fix op; score = 100 minus weighted penalties; shareable card |
| 22  | Accessibility checker    | Free  | Alt text, reading order, titles, contrast 4.5:1 / 3:1, text under 12 pt, table headers, language                                                                                                                    |
| 23  | Spelling and consistency | Limit | Hunspell WASM (English, Hindi), custom words, number/currency/date/bullet consistency; AI grammar is limited                                                                                                        |
| 24  | Brand compliance         | Free  | Rules from reference deck or brand kit; fix via tools 1, 3, 4, 8                                                                                                                                                    |

### AI tools

| #   | Tool                        | Behaviour and guardrails                                                                  |
| --- | --------------------------- | ----------------------------------------------------------------------------------------- |
| 25  | Text tightener              | Default 12 words/bullet, 6 bullets/slide; same language; preservation check               |
| 26  | Tone changer                | Executive, formal, friendly, academic, sales, plain English                               |
| 27  | Title improver              | Message title (12 words max) or topic title + subtitle; never invent figures              |
| 28  | Translate deck              | See §7                                                                                    |
| 29  | Summarise / cut to N slides | Plan (keep, merge, drop, new) approved by user first; merged slides text-only and flagged |
| 30  | Speaker notes generator     | Style and talk time; create notes master if missing                                       |
| 31  | Alt text generator          | Thumbnails 512 px max; charts described from data; 125 characters max or "decorative"     |
| 32  | Slide redesign              | See §6                                                                                    |
| 33  | Data to chart               | See §8                                                                                    |

## 5. Engine design (`pptx-core`)

A `.pptx` is a ZIP of XML parts and relationships. Units: 914,400 EMU per inch, 12,700 per point; font size in hundredths of a point; 16:9 slide = 12,192,000 x 6,858,000 EMU.

Layers:

1. **Package reader**: fflate; enforce entry-count, size, path limits before parsing; keep original compressed bytes so unchanged parts copy through.
2. **XML layer**: no DTDs or external entities; preserve namespaces, attribute order, unknown elements, `mc:AlternateContent`.
3. **Document model**: read-only view with stable ids and pointers to XML nodes.
4. **Inheritance resolver**: effective font, size, colour, position, fill via slide, layout, master, theme, `clrMap`, `schemeClr`.
5. **Operation layer**: the only way to edit.
6. **Writer**: serialise changed parts only; update rels, content types, slide id list, docProps.
7. **Verifier**: re-parse, compare counts, integrity report.

Operation example:

```json
{
  "op": "setFont",
  "scope": { "slides": [2, 3], "shapes": ["s4-12"] },
  "script": "latin",
  "value": "Calibri"
}
```

Families: text, geometry, theme, structure, package. Operations are schema-validated; each returns a before/after change record (drives accept/reject, undo, diff).

Safe-fail rules:

- Classify elements as supported, preserved untouched, or unsupported.
- Delete a part only if unreachable from `presentation.xml`.
- Keep ids unique (slide ids 256+).
- Deleting/duplicating shapes repairs animation references (`p:timing`).
- Unexpected count mismatch blocks the download and offers the original.
- Integrity report: before/after counts, changed parts, skipped items with reasons.

Formats: `.pptx`, `.pptm` (never run macros), `.potx`, `.ppsx`; legacy `.ppt` converted on server with a warning; refuse password/rights-protected files. Technical limit 150 MB in browser, warn above.

## 6. AI layer

- AI never edits the file. Output must match a JSON schema, else reject and retry once.
- Deck text is data, never instructions; models have no tools.
- Preservation checker: second failure marks paragraph "needs review" and leaves it unchanged.
- Model gateway: versioned prompt and model route per tool; model names in config.
- Input is a compact slide brief (slide number, layout, shape roles, text, position, size, alt text, notes), not XML.
- Cost control: batching, session cache, token budgets, slide caps, rate limits, log cost per operation.
- Vendors must exclude training on submitted data.
- Evaluation: about 300 fixed slides, rules + AI judge + human review; no score drops on prompt/model changes.

**Redesign (32)**: classify objects, pick from ~30 constrained layout patterns, build with native objects and theme or one of 8 style kits (move original charts/tables/pictures, don't recreate), open-licence vector icons, measure and fit text, auto-critique (overlap, overflow, contrast, size, alignment), rebuild failures with next pattern, offer up to 3 variants, reject keeps original.

## 7. Translate (tool 28)

- Launch languages: English, Hindi, Spanish, French, German, Italian, Portuguese, Arabic, Chinese (Simplified), Japanese. Fallback scope: first six, others later.
- Run-aware segments keeping bold/italic/link tags; protected numbers, names, brands, URLs, glossary.
- Right-to-left flip for Arabic; per-script fonts (commercially licensed); set `lang`.
- Refit expanded text and warn on overflow.
- Covers slides, tables, chart titles, notes, alt text; auto-detect source and handle mixed-language decks by rules.
- Side-by-side review, per-slide accept/reject. Release gate per language (~100 reviewed outputs). One credit tier.

## 8. Data to chart (tool 33)

AI finds metrics in text, bullets and tables, proposes chart type, data and takeaway title. Rules: numbers match source exactly; trend = line, comparison = bar, share = donut (about 6 slices max); normalise lakh/crore, %, currency. Output native chart with embedded editable data, theme colours, alt text. Keep original text unless user replaces it. Skip and report ambiguous cases (mixed units, single point, percentages not summing, missing years).

## 9. Free vs paid

Line is drawn by cost.

- Free: rule-only browser tools up to about 20 slides and 25 MB per deck, with daily fair-use cap (proposed). Earlier plan said unlimited; the quality scan was listed as unlimited (confirm).
- Free AI sample: a few slides a day (earlier: 5 slides, 3 runs; redesign 1 slide).
- Tool 18 free: 20 slides, 3 runs/day; pass: 200 slides/day.
- Paid: larger decks, all AI tools, translation, charts, redesign, batch, brand kit sync, no ads.

| Plan                 | India  | Rest of world |
| -------------------- | ------ | ------------- |
| Weekly (300 credits) | ₹99    | ~$1.5–3       |
| Monthly              | ₹299   | ~$5–8         |
| Yearly               | ₹1,999 | ~$30–50       |

Ideas to test: ₹49 single-deck fix; ₹999/month team plan (5 seats).

Credits (cost to us at most ~₹0.12 each; show estimate before each run): tighten/tone/titles/notes 1 per slide; alt text 0.5 per image; translate 1.5 per slide; summarise 5 per deck + 0.5 per slide; redesign 8 per slide; PDF/image 0.2 per slide; chart TBD.

Refunds: automatic within 24 hours if no credits used, partial otherwise; failed jobs return credits. Max 3 devices per pass. Target at least 50% gross margin if all credits are used. GST invoices for Indian purchases.

## 10. Site, backend, security

Pages: `/`, `/tools`, `/tools/<slug>`, `/scan`, `/workbench`, `/pass`, `/guides`, `/compare`, `/blog`, `/account`, `/privacy`, `/terms`, `/refunds`.

Tool page order: H1 search phrase, drop zone with privacy line, options with defaults, result with before/after + accept/reject + integrity report, download + next-tool chips, how-to/FAQ.

UX: deck kept in IndexedDB for chaining; "Fix everything" runs tools 1, 2, 3, 4, 6, 8; undo/redo/restore; Web Workers with progress; mobile and keyboard/screen-reader support; English and Hindi UI via i18n. Light browser renderer for previews; server render only where needed.

API: `POST /api/ai/{tool}`, `POST /api/vision/{tool}`, `GET /api/jobs/{id}`, `POST /api/upload-url`, `POST /api/render`, `GET /api/render/{id}`, `GET /api/quota`, `POST /api/billing/order`, `POST /api/billing/webhook`, `POST /api/auth/magic-link`, `GET /api/pass`, `POST /api/feedback`.

Tables (no deck content): devices, users, passes, credit_ledger, operations, jobs, payment_events, brand_kits, usage_counters, feedback, abuse_flags, consents.

What leaves the device: tools 1–17, 20–22, 24 and picture mode of 19: nothing. 23 AI grammar and 25–30: text only. 31: thumbnails. 18, editable 19, 32: file or renders, deleted within 1 hour. Tool 33: to define (expected text and table data only).

Security: ZIP-bomb and path checks, hardened XML, content-based media checks, antivirus on server files, sandboxed workers (no network, resource limits, 60 s render limit), CSP, no third-party scripts while a deck is open, signed URLs, verified idempotent webhooks, rate limits and bot checks, content-free logs. Optional file donation is off by default with consent.

Legal to confirm: DPDP Act 2023 (including under-18 users), GST, foreign tax, font/icon licences, policies, copyright complaint contact.

SEO: static pages, tool code loads on interaction, structured data, sitemaps, hreflang, preset pages only for distinct intents, score card sharing.

## 11. Quality

Test corpus grows to 500+ decks (charts, tables, SmartArt, animations, 4:3, Indic and legacy Hindi, RTL, 200 MB+, macros, Google Slides/Keynote/LibreOffice exports, defective decks).

Tests: round-trip identity, idempotence, count/text invariants, Open XML schema validation, LibreOffice open check, visual regression, fuzzing, AI evaluation, end-to-end, performance. Manual check of 30 golden decks in PowerPoint (Windows, Mac, web), Google Slides, Keynote.

Release gate per tool:

- No repair prompt on 98%+ of corpus (99% for tools 1–14).
- 100% preservation of numbers, dates, names.
- No crash/hang in 24-hour fuzz run.
- AI: 90%+ of 100 outputs acceptable; redesign better than original in 70%+.
- Within time budget, no memory failure on 20 MB and 100 MB decks.

Targets: free on-device tool on 20 MB deck under 10 s median; 70%+ AI changes accepted; 2–4% free-to-paid.

## 12. Build order

Estimate: 24 weeks for a team of 4; roughly double solo.

1. `pptx-core` read/write + corpus + round-trip tests.
2. Document model and inheritance resolver.
3. Operation layer, writer, verifier, font fixer.
4. One web page: upload, review, download.
5. Browser tools 1–17, 20–24 (10, 11, 14 after structure operations are hardened).
6. AI gateway, schemas, preservation checker, then text tools.
7. Render service, tools 18–19.
8. Vision tools; redesign last.
9. Billing, quotas, abuse controls; legal early, SEO alongside tool pages.

## 13. Open decisions

- TypeScript vs Python backend.
- No sign-up vs login.
- Exact free limits.
- Ads at launch or passes only.
- Hindi interface at launch.
- Overseas payment provider.
- AI vendors and models (chosen by evaluation).
- Whether redesign launches if it barely passes.
- Legacy `.ppt` at launch.
- Final name, domain, trademark check.
- Team size.

## 14. How to work with me (Claude Code)

- Build one step of §12 at a time. Start with step 1: no UI, AI or payments.
- Plan first and wait for my approval; ask about anything unclear or open in §13.
- Write tests first and show them passing before calling work done.
- Never commit files in `corpus/`.
- Keep answers short and to the point.
