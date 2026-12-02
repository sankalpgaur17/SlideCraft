# Step 4: Website v1 (homepage + Fix fonts) — Design & Plan

Date: 2026-12-02 · Approved by user in chat ("yes we are good to go"; dark mode must be a universal site-wide toggle).
Process: combined design + plan (speed rule in CLAUDE.md); one build chunk; tests + CI; one final review.

## 1. What and why

First working version of **slidedeck.in**: a homepage and the **Fix fonts** tool page, in light and dark mode, using the brand in `brand/`. The font fixer runs **entirely in the visitor's browser** (the engine is isomorphic), so no server, no cost, strong privacy: "Your file never leaves your device." AI steps stay off until an AI vendor is chosen (then via a server route).

## 2. Decisions

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                       | Who              |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| W1  | Next.js (App Router) + Tailwind CSS in `apps/web`, TypeScript strict, same pnpm workspace and CI                                                                                                                                                                                                                                                                                                               | spec §3          |
| W2  | Pages: `/` (hero + drop zone + tool grid; only Fix fonts live, others "Coming soon"), `/tools/fix-fonts`, 404                                                                                                                                                                                                                                                                                                  | Claude, approved |
| W3  | Fix fonts flow: upload → font report + suggested fonts (changeable) → **Fix fonts** → summary (Fixed / Kept on purpose / Left for review) → download `<name>-fixed.pptx`. Original never modified.                                                                                                                                                                                                             | Claude, approved |
| W4  | Processing in a **Web Worker** calling `@slidecraft/tools` `analyseFonts`/`suggestFonts`/`fixFonts` (rules-only; no AI provider). UI never blocks.                                                                                                                                                                                                                                                             | Claude, approved |
| W5  | **Theme is universal**: every page; default = system preference; header toggle (Light / Dark / System) persisted in `localStorage`; no flash of wrong theme (inline script sets `data-theme` on `<html>` before paint); all colours via CSS variables from the brand (light + dark sets); logo switches `logo-light` / `logo-dark`.                                                                            | user + Claude    |
| W6  | SEO/GEO from day one: one page per tool; titles "Fix fonts in PowerPoint — SlideDeck"; site name always "SlideDeck — the all-in-one PowerPoint toolkit"; meta description; Open Graph image `brand/social-1200x630.png`; JSON-LD `Organization` + `WebSite` (home) and `SoftwareApplication` (tool page); `sitemap.xml`, `robots.txt`; canonical URLs on `https://slidedeck.in`; static rendering for content. | Claude, approved |
| W7  | Hosting decided at launch; v1 is verified by tests and screenshots.                                                                                                                                                                                                                                                                                                                                            | Claude, approved |
| W8  | Limits: refuse files > 150 MB (spec §5 browser limit) and non-PowerPoint files with a friendly message; typed engine errors mapped to plain messages (password-protected, old .ppt, damaged file).                                                                                                                                                                                                             | Claude           |

## 3. Design details

- **Look:** clean, flat, generous whitespace; Inter; brand indigo `#3B4BDB` (dark `#7C88F2`); ink `#1F2433`; muted `#6B7280`; accent teal `#14B8A6` for "fixed"; background `#F6F7FB` (dark `#0F1117`, cards `#171A23`). Rounded 12–16 px cards. Mobile-first, works at 360 px wide, no horizontal scroll.
- **Header:** logo (links home), "Tools", theme toggle. **Footer:** descriptor line, privacy line, © SlideDeck.
- **Home:** H1 "Fix any PowerPoint in seconds", sub "Fonts, sizes, colours, layout and more — free to start, no sign-up, your file stays on your device."; drop zone that routes to Fix fonts with the file; tool grid (cards: Fix fonts [live], Quality scan, Compress, Merge, Split, Clean file, Extract, PDF → PPT, Translate, Tighten text, Speaker notes, Alt text, Data to chart, Make it professional — "Coming soon").
- **Fix fonts page:** H1 "Fix fonts in PowerPoint"; privacy line under the drop zone; states: idle → analysing (progress) → report (fonts used with counts; suggested heading/body fonts with dropdowns from the selectable list; scripts found) → fixing → result (counts, three collapsible groups, Download button, "Fix another file") → error (plain message, try again). Short how-to + FAQ section below for SEO (5 Q&As).
- **Accessibility:** keyboard-operable drop zone (button + hidden file input), visible focus, `aria-live` status updates, colour contrast ≥ 4.5:1 in both themes, `prefers-reduced-motion` respected.

## 4. Files

```
apps/web/
  package.json, next.config.ts, tsconfig.json, postcss.config.mjs, eslint config as needed, playwright.config.ts
  public/  (copied brand assets: logo-light.svg, logo-dark.svg, favicon.svg, favicon-32.png, icon-app-180.png, icon-app-192.png, icon-app-512.png, social-1200x630.png)
  src/app/layout.tsx         theme script, header/footer, metadata defaults, JSON-LD Organization/WebSite
  src/app/page.tsx           home
  src/app/tools/fix-fonts/page.tsx  tool page (server shell + client component)
  src/app/not-found.tsx, sitemap.ts, robots.ts, globals.css (Tailwind + CSS variables, light/dark)
  src/components/{Header,Footer,ThemeToggle,Logo,DropZone,ToolGrid}.tsx
  src/features/fix-fonts/{FixFontsTool.tsx, worker.ts, client.ts (typed worker messages), messages.ts (error → text)}
  src/lib/{seo.ts, theme.ts, tools.ts (tool catalogue data)}
  tests/unit/*.test.ts       (vitest: messages, theme helpers, tool catalogue, worker protocol with real fixFonts on a generated deck)
  tests/e2e/*.spec.ts        (playwright: home renders both themes; toggle persists across reload and pages, no flash; upload a generated deck → report → fix → download a valid .pptx (open with @slidecraft/pptx-core and verifyPackage); wrong file type message; mobile 360 px no horizontal scroll; screenshots light/dark × mobile/desktop saved as artifacts)
```

## 5. Build chunk (single implementer) — tasks in order, commit after each

1. **Scaffold** `apps/web` (Next 16.4.x, React 19.3.x, Tailwind 4.3.x, `@playwright/test` pinned **1.63.0** to match the preinstalled browser), workspace deps on `@slidecraft/tools` and `@slidecraft/pptx-core`; transpile workspace packages; root scripts include the web app (`pnpm -r` covers lint/typecheck/test/build). Theme system (W5) + layout/header/footer + home with tool grid + SEO (W6). Unit tests for theme helpers and catalogue.
2. **Fix fonts tool**: worker + typed protocol + UI states + error mapping + download. Unit test running the worker logic (without a real Worker) on a generated deck.
3. **E2E + CI**: Playwright tests (above), served from `next build && next start` (or `next dev` in tests if build time is a problem — document choice); CI adds `pnpm exec playwright install --with-deps chromium` and runs the web e2e; upload screenshots as a workflow artifact. Update `CLAUDE.md` (status, decisions W1–W8 summary, next step) and `README.md`.

## 6. Constraints

- No new runtime dependencies beyond Next/React/Tailwind (and their required peers). No analytics or third-party scripts.
- The engine packages stay unchanged except for exports the web app needs (add to their `src/index.ts`).
- `pnpm format`, lint, typecheck, test, build green; CI green after each push.
- Coverage gate applies to engine packages; the web app is covered by unit + e2e tests (no coverage gate in v1).

## 7. Left to the builder

Component structure details, exact copy beyond what's stated, animation details, test file organisation.
