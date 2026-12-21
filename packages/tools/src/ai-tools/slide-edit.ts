// The `slideEdit` task: the AI looks at pictures of slides (up to `SLIDE_EDIT_LIMITS.maxImages`)
// with their structured brief and proposes edits as data; the engine applies and verifies them.
// Any change to the prompt or schema changes the prompt's hash, so run `pnpm --filter @slidecraft/ai-gateway
// gen:allowlist` and redeploy the AI gateway.

/** Limits of one `slideEdit` request (the gateway checks the same numbers). */
export const SLIDE_EDIT_LIMITS = {
  /** Slide pictures per request. */
  maxImages: 6,
  /** Bytes of one picture before base64. */
  maxImageBytes: 1_000_000,
  /** Output budget of one request. */
  maxOutputTokens: 4000,
} as const;

// The real prompt and answer schema live with the AI edit layer.
export { SLIDE_EDIT_SYSTEM } from '../ai-edit/prompt.js';
export { SLIDE_EDIT_ANSWER_SCHEMA as SLIDE_EDIT_SCHEMA } from '../ai-edit/schema.js';
