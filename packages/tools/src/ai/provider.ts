/** A JSON Schema document describing an expected AI output. */
export type JsonSchema = { [key: string]: unknown };

/** Tokens used by one AI call. */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
  /** What the vendor charged in US dollars, when it said so (OpenRouter's `usage.cost`). */
  costUsd?: number;
}

/** Every AI task the tools send (font fixer steps, the writing tools and the review layer). */
export const AI_TASKS = [
  'classifyFontRoles',
  'reviewFontFix',
  'tightenText',
  'changeTone',
  'betterTitles',
  'altText',
  'speakerNotes',
  'translate',
  'dataToChart',
  'infographic',
  'infographicChoose',
  'reviewFix',
  'judgeItems',
  'slidey',
  'scanJudge',
  'slideEdit',
] as const;

export type AiTask = (typeof AI_TASKS)[number];

/**
 * Largest `maxOutputTokens` one request may ask for. The gateway refuses more, so the tools
 * clamp their budgets to it and list items that would need more before any call.
 */
export const MAX_OUTPUT_TOKENS = 8000;

/**
 * Longest the gateway works on one request, all vendor attempts and repair calls included. The
 * browser waits longer (`AI_CALL_TIMEOUT_MS`), so it never gives up on an answer the gateway
 * is still producing (and billing).
 */
export const GATEWAY_DEADLINE_MS = 50_000;

/** How long the tools wait for one AI call by default: the gateway deadline plus network time. */
export const AI_CALL_TIMEOUT_MS = GATEWAY_DEADLINE_MS + 15_000;

/** Model tier: `fast` for rewrites, notes and alt text; `strong` for translation and judgement. */
export type AiTier = 'fast' | 'strong';

/** One picture sent with a request (only Alt text uses it). */
export interface AiImage {
  /** `image/png`, `image/jpeg`, `image/gif` or `image/webp`. */
  mediaType: string;
  dataBase64: string;
}

/** One provider-neutral AI call: deck content travels as JSON data, never as instructions. */
export interface AiRequest {
  task: AiTask;
  system: string;
  /** JSON data. */
  input: unknown;
  outputSchema: JsonSchema;
  maxOutputTokens: number;
  images?: AiImage[];
  /** Model tier; when absent the provider picks the task's default tier. */
  tier?: AiTier;
  /**
   * Whether the content must stay with providers that do not keep or train on it. Absent means
   * true (paid users' decks); only `false` lets a chain use providers marked `may_log`.
   */
  sensitive?: boolean;
  /**
   * `true`: an earlier answer to this request failed the tool's own checks, so the gateway skips
   * the free models and asks the paid model straight away (when its spend caps allow).
   */
  escalate?: boolean;
}

/** One vendor call made while answering a request (a provider chain lists them all). */
export interface AiSpend {
  provider: string;
  usage: Usage;
}

export interface AiResponse {
  /** Parsed JSON output. */
  output: unknown;
  usage: Usage;
  model: string;
  /** Name of the provider that answered (set by a provider chain). */
  provider?: string;
  /**
   * Every provider that was billed on the way (set by a provider chain): earlier attempts that
   * failed after a vendor answered, then the one that answered.
   */
  spend?: AiSpend[];
}

/**
 * The soft end of a run (the browser kills a run that takes too long and would lose everything):
 * once `now()` (default `Date.now()`) reaches `at`, the tools ask no further batch and return
 * what was answered, the rest listed as not done.
 */
export interface AiDeadline {
  at: number;
  now?: () => number;
}

/** A vendor adapter or a chain of them; tests use a scripted fake. */
export interface AiProvider {
  complete(req: AiRequest, opts?: AiCallOptions): Promise<AiResponse>;
  /** The run's soft deadline, when the caller set one. */
  readonly deadline?: AiDeadline | undefined;
}

/** Whether `extraMs` from now is at or past the provider's deadline (never without one). */
export function pastDeadline(provider: AiProvider, extraMs = 0): boolean {
  const d = provider.deadline;
  if (!d) return false;
  return (d.now ?? Date.now)() + extraMs >= d.at;
}

/** Per-call options a provider may honour. */
export interface AiCallOptions {
  /** Longest the whole call may take (ms), retries and repair calls included. */
  timeoutMs?: number;
}
