import type { JsonSchema } from '../ai/provider.js';
import { SYSTEM_DATA_RULE } from './common.js';

// The `slideEdit` task: the AI looks at pictures of slides (up to `SLIDE_EDIT_LIMITS.maxImages`)
// with their structured brief and proposes edits as data; the engine applies and verifies them.
// PLACEHOLDER: the real prompt and answer schema come with the tool that uses this task. Any
// change here changes the prompt's hash, so run `pnpm --filter @slidecraft/ai-gateway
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

/** Placeholder system prompt of the `slideEdit` task (replaced by the tool that uses it). */
export const SLIDE_EDIT_SYSTEM = [
  'You review pictures of PowerPoint slides together with a JSON brief of each slide.',
  'Propose edits only as items of the JSON answer; never rewrite numbers, dates, names, currency, percentages or links.',
  SYSTEM_DATA_RULE,
].join(' ');

/** Placeholder answer schema of the `slideEdit` task: proposed operations per slide. */
export const SLIDE_EDIT_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      maxItems: 50,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          slide: { type: 'integer', minimum: 1 },
          op: { type: 'string', maxLength: 40 },
          args: { type: 'object' },
          reason: { type: 'string', maxLength: 300 },
        },
        required: ['id', 'slide', 'op', 'args', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};
