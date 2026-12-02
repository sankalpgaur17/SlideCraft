# Website v1.1 — sidebar layout + plainer style (approved by user 2026-12-02)

## Layout

- App shell on every page: fixed left **sidebar** (~248 px) + main content area. Sidebar: logo (links home) at top; tool categories with tool items; theme toggle (Light / Dark / System — still universal) at the bottom.
- Active tool highlighted (subtle background + left accent bar, brand colour). Live tools are links. Not-yet-built tools are greyed, not links, with a small plain "Soon" label (text, no pill).
- Mobile (< 1024 px): sidebar hidden; top bar with ☰ button opens it as a slide-in drawer (focus trapped, Esc / backdrop closes, closes on navigation). Theme toggle inside the drawer.
- Sidebar must be keyboard accessible (nav landmark, `aria-current="page"` on the active item, visible focus).

## Categories (exact order and labels)

1. **Fix & polish** — Make it professional, Fix fonts (live), Font sizes, Colours & theme, Alignment & spacing, Stretched images, 4:3 → 16:9, Apply company template, Fix Canva/Google exports
2. **Check** — Quality scan, Accessibility, Spelling & consistency, Brand compliance
3. **File tools** — Compress, Merge, Split, Clean file
4. **Convert & extract** — PDF → PPT, PPT → PDF/images, Extract text, images & notes
5. **AI writing** — Translate, Tighten text, Tone, Better titles, Speaker notes, Alt text, Data to chart
   Single source of truth: `src/lib/tools.ts` (category, slug, name, short description, live flag). Sitemap and any lists derive from it.

## Pages

- `/` = "Start here" inside the shell: left-aligned H1 ("Fix any PowerPoint in seconds" can stay but left-aligned, smaller), one-line sub, drop zone (opens Fix fonts with the file for now), then a compact list of categories → tools (plain rows, not big cards). SEO text kept.
- `/tools/fix-fonts` = same flow as now, inside the shell, left-aligned.

## Visual style — plainer, professional, not "AI-looking"

- No glow, gradients, shadows-as-decoration, or pill badges everywhere. Status shown with plain small text or a small dot.
- Left-aligned headings; no big centred hero. Max content width ~ 760–880 px.
- Thin 1 px borders, 8 px radius (not 16), tighter spacing, neutral greys; brand indigo only for primary buttons, links, the active nav item and focus rings. Teal only for a small "fixed" indicator.
- Typography: Inter; H1 28–32 px, body 15–16 px; no oversized display text.
- Keep contrast ≥ 4.5:1 in both themes; light and dark tokens as now (adjust if needed).

## Tests

- e2e: sidebar visible on desktop with all 5 categories and tool counts; active item has aria-current on the tool page; "Soon" items not links; mobile drawer opens/closes (button, Esc), theme toggle reachable in drawer; theme still persists across pages; previous flows (fix → download, privacy checks) still pass.
- Screenshots regenerated: home + fix-fonts result, light/dark × mobile/desktop; mobile also with drawer open.
