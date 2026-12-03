# Step 6 (Fix & polish tools) — follow-ups and rulings

Final whole-branch review found 12 items (2 blockers); all fixed on `claude/laughing-gauss-lr6lbc`.

## Deferred

- `deleteShape` still removes the whole `p:timing` when an animation targets a deleted shape
  (narrowing to the referencing nodes deferred: build lists, sequences and triggers interlink).
  Mitigation: no fixer deletes animated shapes — the scan keeps them, and Empty placeholders
  undoes any deletion whose record reports removed animations (test with an unusually written
  `spid`). Undo cascades to later deletions on the same slide; those are then reported as kept.
  Slide numbers & footer does the same for removals: animated footer placeholders are kept
  (scan, else a second pass after the engine's "animations removed" note) and reported as kept/`animated`.
- Stretched images: pictures with `a:fillRect` insets are skipped with a note (not measured).
- Groups without their own `a:xfrm` in `p:grpSpPr`: `setShapeBounds` refuses with `OP_INVALID`;
  Alignment skips them with a note.
- Font sizes: level (master/default/table style) edits are refused while a layout or master
  draws text of its own; the verifier still does not compare layout/master non-placeholder shapes.
- Overflow is an estimate (no font metrics); bent connectors not re-routed; the engine regex
  budget can't interrupt a single `exec` (the web worker timeout does).
- Fixers' TDD order not strict in the original build; screenshots and e2e Chromium only.

## Rulings made during the fix wave (cost if wrong)

- Off-slide shapes are never moved by Make it professional; listed under "Left for review" — a
  shape the user wanted back must be moved by hand.
- Gap equalising only when spreads ≤ 0.1 in; up to 0.5 in left for review.
- Replace re-checks only the selected paragraphs under a 6 s budget (Find keeps 2 s).
- Patterns that do not compile with the `u` flag fail with `INVALID_PATTERN` (no ASCII fallback).
- Colours: text on an unknown backdrop is left for review; a fill mapping is skipped if any text
  over it would drop below AA.
