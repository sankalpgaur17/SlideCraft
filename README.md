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
