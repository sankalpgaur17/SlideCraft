# SlideCraft

A website that fixes, cleans and redesigns existing PowerPoint decks into clean, still-editable decks. A deterministic engine (`pptx-core`) applies and verifies every change.

## Layout

- `packages/pptx-core` — isomorphic TypeScript engine that safely opens, edits and writes .pptx/.pptm/.potx/.ppsx packages.
- `docs/` — product context, design specs and plans (start with `docs/slidecraft-context.md`).

## Run

```sh
pnpm install && pnpm test
```

Also: `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm format`.

## Document model

`loadDeck(openPackage(bytes))` gives a read-only, lazily parsed view of a deck: slides, shapes, paragraphs, runs and tables with stable ids, plus `resolve*` methods that walk slide, layout, master and theme inheritance. Every resolved value says where it came from (`source`); anything unresolvable becomes `unknown` plus a warning, never an exception. The package is never modified.

```ts
import { loadDeck, openPackage } from '@slidecraft/pptx-core';

const deck = loadDeck(openPackage(bytes));
const run = deck.slides[0].shapes[0].paragraphs[0].runs[0];
const { size, effectiveFont } = deck.resolveRun(run.id);
console.log(size.value, size.source, effectiveFont.value, deck.warnings);
```
