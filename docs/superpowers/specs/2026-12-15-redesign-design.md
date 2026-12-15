# Redesign: editor's desk (2026-12-15)

Problem (user): the site "looks too vibe coded". Blue to pink gradient text and glows, every
section the same white rounded shadowed card with an icon in a tinted square, small tilted hero
cards, a "Premium" pill on nearly every sidebar item, Inter at every size, too many accents, and
the Slidey launcher covering "Buy Max" on /pricing.

Concept: **editor's desk**. Paper, ink, a terracotta pencil. Editing metaphors are used sparingly:
a hand-drawn highlighter stroke in the hero, proof-style section numbers, hairline rules instead
of boxes.

## Palette: exactly two brand colours

Brand colours from the user's reference: **lavender-grey `#CDCBD6`** and **terracotta `#D96846`**.
Everything else is a tint, shade or ink derived from these two hues. No green, blue, purple, pink
or gradients. Terracotta is the single accent (primary buttons, links, highlight stroke, key
words, focus rings, selected states). White on `#D96846` is only 3.49:1, so buttons with white
text and small accent text use deeper terracottas derived from it.

| Token             | Role                                        | Light     | Dark      |
| ----------------- | ------------------------------------------- | --------- | --------- |
| `--bg`            | page (lavender paper)                       | `#F6F5F8` | `#17151D` |
| `--surface`       | raised paper: inputs, plan cards, panels    | `#FDFCFD` | `#1F1C27` |
| `--surface-2`     | deeper tint: wells, hover, sidebar current  | `#ECEAF0` | `#2A2633` |
| `--ink`           | text (near-black from the lavender hue)     | `#1E1B26` | `#EDEBF2` |
| `--muted`         | secondary text                              | `#5C5869` | `#ABA7B8` |
| `--border`        | hairlines                                   | `#DCD9E2` | `#36323F` |
| `--border-strong` | stronger rule (the brand lavender in light) | `#CDCBD6` | `#4A4555` |
| `--brand`         | primary button / selected fill              | `#B4502E` | `#E0754F` |
| `--brand-hover`   | primary hover                               | `#9C4426` | `#EA8762` |
| `--on-brand`      | text on `--brand`                           | `#FFFFFF` | `#17151D` |
| `--brand-soft`    | selected / highlighted background           | `#F6E2DA` | `#3B2620` |
| `--brand-text`    | links and small accent text                 | `#A84A2A` | `#EE8A66` |
| `--accent`        | the brand terracotta: marks, logo, borders  | `#D96846` | `#D96846` |
| `--fixed`         | "fixed" states: ink, never green            | `#1E1B26` | `#EDEBF2` |
| `--warn`          | functional warning only (with icon + words) | `#8A5300` | `#F0B55A` |
| `--danger`        | functional error only (with icon + words)   | `#B42318` | `#FF8F80` |

Contrast (WCAG 2.x), checked by `tests/unit/tokens.test.ts` straight from `globals.css`:

| Pair                        | Light | Dark  | Needs |
| --------------------------- | ----- | ----- | ----- |
| ink on bg                   | 15.59 | 15.30 | 4.5   |
| ink on surface              | 16.55 | 14.17 | 4.5   |
| ink on surface-2            | 14.19 | 12.48 | 4.5   |
| muted on bg                 | 6.33  | 7.71  | 4.5   |
| muted on surface-2          | 5.76  | 6.29  | 4.5   |
| brand-text on bg            | 5.26  | 7.29  | 4.5   |
| brand-text on brand-soft    | 4.57  | 5.70  | 4.5   |
| on-brand on brand (buttons) | 5.09  | 5.88  | 4.5   |
| on-brand on brand-hover     | 6.43  | 7.01  | 4.5   |
| accent on bg (UI, large)    | 3.21  | 5.18  | 3.0   |
| warn on warn-soft           | 5.37  | 7.97  | 4.5   |
| danger on danger-soft       | 5.49  | 7.23  | 4.5   |

"Fixed" and success states use ink, a check icon and words. Warning and error colours exist only
where the meaning needs them, always with an icon and text.

## No glow (user rule, 2026-12-15)

The site is flat and crisp: hairline borders, minimal or no shadows. No glow, halo, blurred colour
wash, glowing border or glowing shadow anywhere: hero, cards, buttons, Slidey, sidebar, tool pages.
Restrained emphasis is allowed only on pay-related elements (plan cards, Buy buttons,
discount/offer badges, the launch banner), and only on-palette (a terracotta border or a soft
terracotta ring), never gradients. Those elements carry `data-pay`. An e2e check walks every
element of the main pages and fails on a `box-shadow` blur above 12 px, any `text-shadow` or
`drop-shadow` filter, or a radial/conic gradient background outside `[data-pay]`.

## Type

- Display: **Fraunces** (variable, `opsz` + `SOFT` axes), self-hosted by `next/font` (no request to
  Google from the browser). H1, H2, plan names, prices, big numerals.
- Body and UI: **Inter**.

| Style           | Size                             | Face / weight         |
| --------------- | -------------------------------- | --------------------- |
| Hero H1         | 40 px, 54 px from 640 px         | Fraunces 500, -0.02em |
| Page title (H1) | 34 px, 44 px from 640 px         | Fraunces 500          |
| Section (H2)    | 26 px, 30 px from 640 px         | Fraunces 500          |
| Eyebrow         | 12 px uppercase, 0.14em tracking | Inter 600, muted      |
| Body            | 15 to 16 px, 1.6 line height     | Inter 400             |
| Small / meta    | 13 px                            | Inter 500             |

Sections are 96 px apart on desktop (72 px on phones), with a hairline rule and a proof-style
number ("01") above each H2 on the home page.

## Home hero

Left-aligned, calm, no glow. On the left: an "Early bird" ticket (see below), H1 "The AI editor for
PowerPoint decks" with a hand-drawn highlighter stroke (inline SVG, terracotta at low opacity)
behind "AI editor" that draws in once (fully drawn and still under reduced motion), one line of
copy, the Slidey chat bar and the drop zone. On the right (below on screens under 1280 px) **one
large slide that plays by itself** (`BeforeAfter`, timings in `lib/showcase-player.ts`): the bad
slide for 2.5 s, a thin terracotta scan line sweeps left to right in 1.2 s revealing the fixed
slide (CSS `clip-path` and `left` only, no layout shift), the fixed slide holds for 3 s, then the
next scenario slides in, forever. A caption names what happens (the manifest's optional `caption`,
else `label`) and links to the tool; a dot per scenario (clickable, arrow keys) with a thin
progress fill. It pauses on hover, while anything in the hero has focus, off-screen
(IntersectionObserver) and in a hidden tab. Under reduced motion it never plays: the fixed slide
shows and the dots switch scenarios. The divider stays draggable and keyboard-operable as a bonus
(`role="slider"`, arrows, Page Up/Down, Home/End). Only the current scenario's two pictures are in
the page; the next one is preloaded once the current one is under way. Works with any number of
manifest entries (one or more). The floating tilted cards are removed.

## Early-bird and payments (the one place with emphasis)

- Announcement bar: solid brand terracotta `#D96846` with ink `#1E1B26` text (4.85:1) and an ink
  "See prices" button with paper text, in both themes. Closable for the session; always shown (no
  close) on /pricing; never on the pass pages.
- Hero ticket: "Early bird up to N% off", slightly turned, pops in once (still under reduced
  motion), links to /pricing.
- Home plans section: Day / Month / Year (Year marked "Best value") and INR / USD; Premium and Max
  cards with the struck list price, the early-bird price, a savings chip ("Save ₹150", computed by
  `savings()` from pricing.json) and Buy buttons that open that plan on /pricing
  (`?plan=max&period=year`). Max has a terracotta border, ring and soft terracotta glow
  (`.pay-glow`).
- /pricing: an offer band at the top ("Launch prices are locked in for early members"), the same
  card treatment and savings chips. An end date and countdown show **only** when pricing.json has
  `earlyBird.endsAt` (or `earlyBirdEndsAt`); absent means no end text and no countdown. The site
  never invents a deadline.
- Sidebar: a small "Early bird" pill above the theme switch.
- All numbers come from `apps/web/pricing.json`; list prices are the real prices after the offer.

## Components

- Radius: 10 px for controls, 14 px for cards and panels, full for chips.
- Cards only where they group real interactive content: pricing plans, the tool workspace areas,
  the drop zone, Slidey panel. Elsewhere: whitespace and hairline dividers.
- Shadows: none on cards; one small shadow (blur 12 px or less) for floating layers (Slidey panel,
  dialogs, launcher).
- Icons: the existing one line-icon set (`Icon.tsx`), used sparingly; no tinted icon squares.
- Buttons: primary = `--brand` fill with `--on-brand`; secondary = hairline border on surface;
  quiet = `--brand-text`. Focus ring 2 px `--focus` (terracotta).
- Sidebar: page background, hairline right border, group labels in small caps; the current item
  marked with a terracotta bar and `--brand-text`; no plan pill per item, only "Max" on Max tools
  and "Free" on the two free groups' labels.
- /tools: plain grouped list with hairlines and a plan marker in text.
- Pricing: two plan cards with the same structure; Max with a solid 2 px terracotta border and a
  "Best value" tab; no gradients, no tilt, no drifting art. The Slidey launcher is compact and pages
  reserve a bottom-right safe area so it never covers a primary CTA (e2e check at 1280x720,
  1440x900 and 390x844).
- Launch banner: ink bar with a terracotta dot, no pulse glow.
- Logo: the tilted-slide mark recoloured: front slide terracotta `#D96846`, back slide lavender
  `#CDCBD6` (light) or a deep lavender (dark); wordmark in ink. Favicons, app icons, social image
  and `public/brand/` exports updated. Slidey is the same mark with eyes and a smile.
- Motion: highlighter draw-in, slider, small hover states, section fade-in on scroll; all off under
  `prefers-reduced-motion`.
- New tool pages inherit everything through tokens, `ToolPage` and `ToolWorkspace` (names and
  props unchanged).
