# AI edit layer (`packages/tools/src/ai-edit`)

The shared layer that lets an AI that sees a slide fix simple decks. The AI never edits the file:
it proposes operations from a fixed list, the engine applies them one by one, and every change is
checked. A bad proposal is dropped and reported, never applied.

## Using it from a tool

```ts
import { proposeEdits, applyEdits, RecordingProvider } from '@slidecraft/tools';

const result = await proposeEdits({
  deck: bytes, // never modified
  provider, // gateway client; task `slideEdit`, tier strong
  render, // (deckBytes, slide) => { mediaType, dataBase64 } | null
  goal: 'Make this slide look professional ...', // optional, DEFAULT_EDIT_GOAL
  slides: [1, 2, 3], // optional
  rounds: 2, // 1 or 2
  sensitive: true, // default
  deadlineMs: 600_000, // whole run; slideBudgetMs, callTimeoutMs per slide/call
});
result.bytes; // verified output (FixResult shape: changes, verify, report)
result.summary; // fixed {count, sentences}, leftAlone, failed, needsYourCall
result.ai; // calls, usage, models, failures, escalations
```

- `render` is injected: the web app passes the browser renderer (`renderSlideToBlob`, JPEG about
  900 px, from `packages/render`). Without a picture the model gets the brief only.
- A user's choice from `summary.needsYourCall` is applied with
  `applyEdits(result.bytes, [{ slide, ops: option.ops }])`.
- Replay (settle runs without new calls): wrap the provider in `RecordingProvider` and run again
  with `recorder.replay()`; requests are deterministic.
- Lower level: `describeSlide(deck, n)` (the brief), `checkEditOp` (strict check),
  `SlideEditor` (`apply(slide, ops)`, `bytes()`, `finish()`).

## What happens

1. `describeSlide`: short stable ids (`s` + the shape key, kept across rounds), boxes and text facts
   in points, reading order, overflow / overlap / off-slide lists from the fit estimate, colours,
   allowed fonts, `minBodyPt` (14 pt on a 13.33 in slide, scaled) and `marginPt`. At most 6000
   characters (long text cut, then paragraphs, then shapes).
2. The model answers `{slides: [{slide, ops, done, needsYourCall?}]}`. An answer that fails the
   schema, or whose every operation is refused, is asked once more with the errors and
   `escalate: true` (the gateway then goes to Haiku when its caps allow).
3. `SlideEditor` checks each op strictly (known op, exact fields, ids and paragraphs that exist,
   values in range, fonts from the deck), orders them (deletes, pictures, moves, fonts, sizes,
   paragraph format, fit, typo fixes last) and applies each through the engine. It is undone when
   it changes a word, puts a shape off the slide, makes text overflow, wrap or overlap where it did
   not in the original (fit guard), or makes a moved shape newly cover another. Ops refused by the
   fit or cover checks are tried once more at the end.
4. Round 2: the slide is drawn again and the model sees what was applied, what was refused and
   what remains; it is skipped when the model said done and nothing remains, or time is up.
5. `finish` writes and verifies against the original (`verifyEdit` with the union of allowances;
   paragraph format changes are checked by the editor itself). Edits the verifier objects to are
   undone; if it still objects, the original is returned unchanged.

Operations: setBounds, setFontSize, setFont, setAlignment, setParagraphSpacing, setIndent,
snapToMargin, alignShapes (first id is the anchor), distribute, setTextFit (shrink / none),
fixTypo (one word, edit distance at most 2, no digits, protected tokens unchanged), setPictureFit
(restore proportions inside the box), deleteEmptyShape (no text, nothing drawn, not animated).
Engine op added for this: `setParagraphFormat` in pptx-core.

## What it cannot do

- Add, reword or translate text; add shapes; recolour; change layouts or masters.
- Edit table cells, charts, SmartArt or shapes inside rotated groups; resize groups.
- A typo fix and a reformat of the same paragraph in one run (the second is refused; run again).
- Layout and master decorations are not in the brief (only in the picture).
- Quality depends on the model: free vision models may propose little; the checks keep the deck
  safe, not necessarily better.

After merging: `pnpm --filter @slidecraft/ai-gateway gen:allowlist` (done on this branch, redo if
the prompt or schema changes) and redeploy the AI gateway.
