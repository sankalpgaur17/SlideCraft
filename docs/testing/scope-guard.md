# Scope guard

Owner rule: a tool changes only what it is meant to change. The template, fonts, colours and
everything else in the deck stay as they were. Only Make it professional may combine several
kinds of change, and only where needed (each step is fit-gated and verified).

## What is guaranteed

- Every tool has a declared scope (`packages/tools/src/scope/scope.ts`): the facets it may change.
- `diffDecks(original, output)` (`packages/tools/src/scope/diff.ts`) lists every difference
  between two decks as facets such as `slide.run.font`, `slide.shape.move`, `theme.fonts`,
  `part.added.media`. It skips parts with identical bytes without parsing, and ignores
  serialisation noise (attribute order, whitespace, relationship id renumbering).
- `checkScope(diff, scope)` returns every change outside the scope, optionally also limited to
  chosen slides and, for the footer tool, to footer placeholders.
- Tests: `packages/tools/test/scope-diff.test.ts` (the diff and the checker) and
  `packages/stress/test/scope.test.ts` (every tool variant, rules only and with the fake AI,
  on a spread of generated decks; `SCOPE_ALL=1` runs all 207 decks, `SCOPE_TOOL=fixFonts`
  one tool). A violation is a bug in the tool, or the scope entry gets a justified widening.
- Runtime gate: `assertScope(tool, input, output)` runs after each tool's own verification and
  throws `ToolError(OUT_OF_SCOPE)` with a plain reason, so the original file is kept.
  Wired into Fix fonts, Font sizes, Colours, Alignment, Stretched images, Footer, 4:3 to 16:9,
  Canva fix, Make it professional (final output), Tighten, Tone, Better titles, Translate,
  Speaker notes, Alt text, Make charts, Add logo or watermark and Compress. `SCOPE_GUARD.enabled`
  and `SCOPE_GUARD.maxInputBytes` switch it off or cap it.

## Property classes

Typeface (run fonts, theme font scheme), size (run sizes, autofit), colour (text, fill, line,
table cell, background, theme colours), geometry (move, resize, rotate), paragraph (spacing,
alignment, indent, bullets, direction), text (words), run style (bold, language, links), shapes
(added or removed), picture fit (crop), media (files), notes, alt text, slide size. A
single-purpose tool lists exactly the classes it may touch. Fix fonts never changes a size, even
to avoid overflow (it keeps the old font or leaves the item for review); Font sizes never
changes a typeface.

## Per-tool scope

| Tool                         | May change                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Fix fonts                    | typeface only                                                                                                    |
| Font sizes                   | size and autofit only                                                                                            |
| Colours & theme              | colours only                                                                                                     |
| Alignment & spacing          | shape position and size, paragraph spacing                                                                       |
| Stretched images             | picture crop and fit, picture shape size                                                                         |
| Slide numbers & footer       | footer, slide number, date placeholders only                                                                     |
| 4:3 to 16:9                  | slide size, geometry, crops, text size scaling, backgrounds                                                      |
| Fix Canva/Google exports     | font names, merged boxes, promoted titles (pins the old look)                                                    |
| Make it professional         | union of the steps above plus spelling and consistency; never theme format, media, notes, animations, slide size |
| Tighten, Tone, Better titles | words of targeted paragraphs                                                                                     |
| Translate                    | words, notes, direction of translated paragraphs, shrink-on-overflow of its box                                  |
| Speaker notes                | notes only                                                                                                       |
| Alt text                     | alternative text only                                                                                            |
| Make charts                  | adds charts; replaced source table or list is removed                                                            |
| Add logo or watermark        | adds shapes (and the picture)                                                                                    |
| Infographics                 | adds shapes or one slide                                                                                         |
| Compress                     | picture bytes only (unused layouts only when the option is ticked, default off)                                  |
| Clean file                   | the chosen removal categories                                                                                    |
| Split, Merge                 | slides kept or appended exactly as they were                                                                     |

## Adding a tool

1. Add an entry to `SCOPES` (`scope.ts`) built from `CLASS` groups; widen only with a `note`.
2. Add the tool to `packages/stress/src/harness/tools.ts` so the matrix runs it.
3. Call `assertScope('<id>', input, bytes)` after the tool's own verification.
4. Run `SCOPE_TOOL=<tool> pnpm --filter @slidecraft/stress exec vitest run test/scope.test.ts`.
