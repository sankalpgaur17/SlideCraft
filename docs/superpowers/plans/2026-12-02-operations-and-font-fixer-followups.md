# Step 3 (edit engine + font fixer) — follow-ups and rulings

## Deferred

- Theme font edits also restyle chart, SmartArt and master/layout decoration text that uses `+mj-*`/`+mn-*`; the verifier only compares slide runs. Report or verify these before release.
- Multi-master decks: a script entry needed on one theme is added to every theme; affected unplanned runs are listed in `fontNowDefined` (not silent).
- Planner retry path in `fixFonts` (a planned run missing its target) has no test.
- Rollback/undo leaves parts marked dirty (re-serialised, harmless).
- `checkChoice` doesn't reject control characters early (surfaces as `OP_INVALID`).
- Suggestion counts theme script fonts toward the 50% theme share (spec says major/minor only).
- AI classify input lacks shape position (the `top` signal covers it partly).
- Small cleanups: duplicated `contains` helper (apply/session), bare catch in `fontInheritors`, serializer path built twice, styleList-null not cached, no-arg `invalidate()` parses every part.
- No AI vendor adapter yet; slide images for AI need the render step; selectable-font list to verify against current Office installs.

## Rulings made during the build (cost if wrong)

- CI perf bound 6 s for 200 slides (spec 3 s ×2 margin) — none.
- Tools tests import pptx-core test helpers by relative path — path churn if layout changes.
- Any invalidation clears all derived caches — perf only.
- Differential origin rule refined: a theme-ref level has an origin while the resolver's source is `theme` — none.
- Op targets computed once per `apply` call — callers order ops accordingly.
- `planFontFix` plans via a trial edit then undoes it (not read-only; not safe concurrently on one Deck) — surprising side effect.
- Verifier ignores integrity problems already present in the original — masks nothing new.
- New public pptx-core helpers (`themeFonts`, `masterBodySize`, `styledText`, `fontView`) so tools never read XML.
- AI review reverts keep each run at plan or original; otherwise reverts are dropped with a note — AI review less effective.
- Per user speed instruction: Tasks 5–9 had no per-task review; one final whole-branch review (critical undo bug found and fixed) — defects found later.
- Some tests were written after code (RED reproduced by stashing) — weaker tests.
