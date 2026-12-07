## What and why

<!-- One or two sentences: what changes for users, and why. -->

## How it was tested

- [ ] `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build` green
- [ ] `pnpm test:e2e` (server) and `pnpm --filter @slidecraft/web test:e2e:static` (what is deployed) green, if `apps/web` changed
- [ ] Tried it on the preview URL (comment below, once Cloudflare is set up)

## Checklist

- [ ] The original file is never modified; outputs are re-opened and verified
- [ ] No deck data leaves the browser (no new network requests, no third-party scripts)
- [ ] Docs / CLAUDE.md updated if a decision or status changed
