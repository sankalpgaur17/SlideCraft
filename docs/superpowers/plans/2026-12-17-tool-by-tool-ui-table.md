# Tool by tool UI table (one-click shell)

Date: 2026-12-17. Part of `docs/superpowers/specs/2026-12-17-simple-and-strong-design-plan.md`
section D. Built on branch `claude/one-click-ui`.

**Status: calls made by the builder, not approved yet.** Every row marked (call) is a judgement
that the owner can change afterwards; changing one is a small edit in that tool's component.

## The shell (every tool page)

1. One big drop zone.
2. After the file is read: the file line, **only the inputs that change the result**, ONE primary
   button, and a closed **More options** link with everything else (the defaults work).
3. A quiet line **AI included** (with a pass; the line also says the slide text goes to our AI and
   is not stored). No switch. Without a pass or gateway: one calm line, the tool runs on our rules.
4. The result: one plain sentence ("Fixed 24 things. 2 need a look."), the before and after view
   (`BeforeAfterView`, `beforeBytes` / `afterBytes`; empty until the slide renderer lands), one
   Download button, "Fix another file" as a quiet link, and a closed **Details** disclosure with the
   Fixed / Kept on purpose / Left for review lists, step lists, AI decisions and file lists.
5. The three-step stage header is removed (call): the drop zone, the button and the result already
   say where the user is. `data-step` stays on every tool for tests.
6. The paywall (download needs a pass), the pass and usage flow, Slidey, SEO, JSON-LD and FAQ stay.

"Need a look" items are never changed by the tool; they are listed in Details so the user can
check them in PowerPoint. Human choices remain only where the tool cannot decide (marked below).

## Fix and polish tools (Premium)

| Tool                     | Today                                                                         | New page                                                              | Inputs that stay (why)                                                              | Behind More options / Details                                                                           | Human checks |
| ------------------------ | ----------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------ |
| Make it professional     | 8 step checkboxes + 2 font selects in Customise; result: step list + 3 groups | Drop, button "Make it professional", "Fixed N things. M need a look." | None (call): every step has a safe default                                          | More options: the 8 steps, heading and body font. Details: steps, Fixed / Kept / Left lists, AI summary | None         |
| Fix fonts                | Font usage table + suggested fonts card + 3 groups                            | Drop, one line "Headings in X, body text in Y", button                | None visible (call): suggested fonts are right for most decks                       | More options: heading, body and per-script fonts, fonts in the deck. Details: changes, kept, left       | None         |
| Font sizes               | 5 number fields in Customise                                                  | Drop, button                                                          | None                                                                                | More options: the 5 sizes. Details: lists                                                               | None         |
| Colours & theme          | Map checkbox + palette picker in Customise                                    | Drop, button                                                          | None (call): keeping the theme is the safe default                                  | More options: map switch, palette swap. Details: contrast warnings, lists                               | None         |
| Alignment & spacing      | Tolerance in Customise                                                        | Drop, button                                                          | None                                                                                | More options: tolerance. Details: lists                                                                 | None         |
| Stretched images         | Blurry flag in Customise                                                      | Drop, button                                                          | None                                                                                | More options: flag blurry pictures. Details: lists                                                      | None         |
| Slide numbers & footer   | 3 action rows + text + skip title                                             | Drop, the 3 rows, button                                              | Slide numbers, footer text, date (call): the user's choice is the point of the tool | More options: skip title slides. Details: lists                                                         | None         |
| 4:3 to 16:9              | 2 radios, preselected                                                         | Same, one choice                                                      | Target shape (preselected to the other shape)                                       | Details: lists                                                                                          | None         |
| Fix Canva/Google exports | 3 repair checkboxes in Customise                                              | Drop, button                                                          | None                                                                                | More options: the 3 repairs. Details: lists, fonts hand-off link                                        | None         |

## Check tools

| Tool                   | Today                                                                   | New page                                                                         | Inputs that stay (why)                                       | Behind More options / Details                                                  | Human checks                                                             |
| ---------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Quality scan (free)    | Auto-start; score card + every category open                            | Drop runs it; score, "N issues found", up to 3 "Fix with" links, Download report | None                                                         | Details: every category, AI-dismissed findings, AI line                        | None                                                                     |
| Spelling & consistency | English variant + dictionary switch; every rule group open with buttons | Drop, English select, button; result: "N things to check" and the suggestions    | English variant (call): it decides which spellings are wrong | More options: dictionary switch. Details: applied changes, AI decisions        | Yes: one button per suggestion (names and terms only the user can judge) |
| Brand compliance (Max) | Rules from: reference deck or kit form                                  | Same choice, button; "N deviations on M slides"                                  | Reference deck or brand kit (the rules)                      | More options: remember kit. Details: deviations by slide, rules used, save kit | None                                                                     |

## File tools (free)

| Tool       | Today                       | New page                           | Inputs that stay (why)                                                              | Behind More options / Details                                               | Human checks |
| ---------- | --------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------ |
| Compress   | Level + 2 checkboxes        | Drop, level, button; "62% smaller" | Level (call): it changes the size a lot (110 / 150 / 220 ppi); Balanced recommended | More options: unused parts, PNG to JPEG. Details: images, left as they were | None         |
| Merge      | Drop many, drag list, merge | Same; result one line              | Order (drag or arrows)                                                              | Details: sections, notes; "Change the order and merge again"                | Order only   |
| Split      | 4 modes + fields            | Same picker, preview line          | How to split (every N, ranges, sections, one per slide)                             | Details: file list                                                          | None         |
| Clean file | 8 checkboxes visible        | Drop, button                       | None (call): the defaults remove only what is safe                                  | More options: the checklist. Details: removed, kept                         | None         |
| PDF to PPT | Size, quality, notes        | Drop, button                       | None                                                                                | More options: slide size, quality, notes                                    | None         |
| Extract    | 3 checkboxes + format       | Drop, button                       | None (call): everything in Markdown is the default                                  | More options: what and format. Details: notes, file list                    | None         |

## AI writing tools

Today every AI tool stops at a review list where each suggestion is ticked before anything is
applied. New (call): every suggestion that passed our checks is applied straight away; the result
shows the before and after view and one sentence; **Details** holds the before / after list with a
tick per item and "Update the download" (re-applies from the original without the unticked ones),
so nothing is lost and nobody has to approve every change.

| Tool                | Inputs that stay (why)                                         | Behind More options                                              |
| ------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------- |
| Translate (Max)     | Target language                                                | From language, speaker notes, alt text, slides                   |
| Tighten text        | None (call)                                                    | Strength, keep length, slides                                    |
| Tone                | Tone (formal, friendly, persuasive, neutral): it is the result | Slides                                                           |
| Speaker notes (Max) | None (call)                                                    | Length, language, replace existing notes, slides                 |
| Make charts (Max)   | None                                                           | Replace the table, slides; each chart can be unticked in Details |
| Infographics (Max)  | Which slide (the best slide is preselected)                    | Style gallery, colours, where (add or replace), most items       |

Infographics (call): the button builds the top-ranked style that fits; the result has a "Try
another style" button (the next style that fits) and Details has "Edit the text" (the mapping
editor) and the lists.

## Copy

- Home "How it works": Drop your deck / One click / Download (the details are there if you want
  them).
- Each tool page's how-to steps say the same three things in that tool's words.
- FAQ and JSON-LD unchanged except where they described the old review step.
