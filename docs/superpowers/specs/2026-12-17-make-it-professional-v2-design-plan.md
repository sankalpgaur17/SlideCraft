# Make it professional v2: design and plan

Date: 2026-12-17. Status: proposed, waiting for approval.

## Why

A real user deck (a 9 slide hackathon deck, kept out of the repo) went through Make it
professional and came out worse in places. The user's definition of the tool: **keep my layout,
fix the fonts, the boxes, the alignment, some design consistency and the spelling.** It is not a
redesign (a hand made card layout was rejected as "not what I want"). The wanted quality is
that kind of clean, consistent, finished look, reached by fixing what is there.

## What we found (reproduced locally on the real deck, rules only)

Rendered with LibreOffice. Note: the render needs "Calibri Light" mapped to Carlito, or it falls
back to a wider font and shows false clipping (our first look was wrong because of this; titles
on slides 7 and 8 were fine).

Real faults after the fix:

1. **Text cut at the left edge** (slides 1 and 4): sizes grew in boxes that do not wrap, so the
   text spread sideways past the slide edge.
2. **Mixed sizes in one list** (slides 4, 5, 7, 8): some bullets were enlarged and their
   neighbours were not, so a list looks uneven.
3. **Slide 3 overflows the bottom**: long paragraphs, text cut off.
4. **The typo is still there** ("andecentralizedd", split across runs). Spelling is not part of
   Make it professional.
5. **The fit guard said 0 regressions** while 1 to 3 were visible. It has a blind spot: slide
   bounds, boxes that do not wrap, and growth beyond the original size of a list.
6. **Nothing made alike things alike**: titles at slightly different heights and sizes,
   justified paragraphs with wide gaps, different left edges on neighbouring slides.

## Goals

- Same layout, same words, same pictures and logos; the file stays editable.
- After a run, no slide is worse than before (text inside the slide, nothing cut, no new overlap),
  checked on the slide and not only per box.
- Alike things end alike: one size per list level, one position and size per slide title,
  one left margin, consistent bullet indents and paragraph gaps.
- Clear typos fixed; names, acronyms and unsure words listed, not changed.
- Fewer clicks: one button; options under "Customise".

## Non-goals

- No new layouts, no cards, no colour redesign (that stays with Apply to my deck and the template
  library later).
- No AI that edits the file. AI only picks between actions the rules already planned.

## Approaches considered

- **A. Rebuild slides into layouts** (my hand made deck): rejected by the user.
- **B. AI designs each slide**: needs slide images (render service not built), costs more.
- **C. Repair and extend the existing eight steps** (chosen): fix the faults above, add a
  spelling step and a consistency step, make the guard check the slide.

## Design

### 1. Fit guard (the base, built first)

- Check against the slide: a text shape must stay inside the slide, and inside the original margin
  if it was inside it. Boxes that do not wrap: width comes from the text, growth direction from
  the paragraph alignment, so growth to the left of x=0 is caught.
- Bottom overflow past the slide counts as a regression.
- Regression test deck: a generated look alike of the faults (never the user deck): no-wrap
  boxes, a list with mixed sizes, a long paragraph slide, a split-run typo.

### 2. Font sizes

- One size per list: all paragraphs of one level in one shape end at one size; heading level one
  step above. If the list cannot grow together, none grows.
- Never grow text in boxes the guard cannot place (no-wrap, rotated, vertical) unless the final
  size still fits the slide with margin; otherwise leave and list.
- Long paragraph slides that overflow: shrink to the smallest size that is still at least 14 pt
  (12 pt for tables and footnotes); below that, leave and list ("too much text for this slide").

### 3. Spelling step (new step, after Fonts)

- Reuses `checkSpelling` and the dictionaries (en-US, en-GB, en-IN as en-GB), loaded lazily.
- Auto-fix only a word that is not in the dictionary, has exactly one close suggestion, is not
  a name, acronym, URL or all caps; the whole paragraph is checked across split runs, so
  "andecentralizedd" is found. Everything else is listed.
- AI judgement (task `scanJudge`-style, free models): confirms a fix or says it is a name or a
  term. Rules-only when AI is off or fails.
- Applied with `replaceMatches` on the reported occurrences only, run formatting kept, verified
  by the word-preserving check (only the fixed words differ).

### 4. Consistency step (extends Alignment and spacing)

- Titles: when most slides agree on a title box, titles that nearly agree snap to it (position
  and size); a deliberate cover or closing slide is left.
- One left margin for body boxes that nearly agree; bullets alike get the same indent and gap;
  justified paragraphs with big word gaps become left aligned only if the original has them on
  most paragraphs (listed as a design touch, on by default, one switch under Customise).
- Majority rule, small moves only (at most 0.25 in), never into an overlap, never past the guard.

### 5. AI step

- The final review (exists) also sees the new facts: what the guard rejected, what spelling and
  consistency changed. It can still ask to undo a step; the engine re-runs without it.
- Later, with the render service: a before and after picture check per slide.

### 6. Checks

- Unit tests per piece, then the guard fixture end to end.
- LibreOffice render before and after on the fixture decks in the stress programme (with the
  Calibri Light to Carlito mapping documented in `docs/testing`).
- The user re-runs their deck and looks at it.

## Plan (chunks, tests first, one final review)

1. **Guard and fonts sizes**: slide bounds, no-wrap growth, bottom overflow, one size per list,
   fixture deck, stress family. Done when the fixture and the stress run show 0 regressions.
2. **Spelling step**: new `spelling` step in the pipeline, labels, report groups, web progress
   list, dictionary loading in the worker.
3. **Consistency step**: titles, margins, bullets, justified text; verifier allowances.
4. **AI and wrap up**: final review facts, copy on the tool page, docs, CLAUDE.md, whole branch
   review, PR.

## My calls (change any of them)

- Spelling auto-fix is cautious: unsure words are listed, not changed.
- Justified paragraphs become left aligned by default (a design touch, switch under Customise).
- No colour or layout changes in this tool.
- Minimum 14 pt body text; below that the slide is left and listed.
