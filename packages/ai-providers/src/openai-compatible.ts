import type { AiRequest } from '@slidecraft/tools/ai';
import { ProviderError } from './errors.js';
import {
  errorFromStatus,
  errorMessage,
  isRecord,
  JsonProvider,
  type JsonProviderOptions,
  num,
  type Repair,
  repairText,
  retryAfterFromHeaders,
  retryAfterFromText,
  systemWithSchema,
  userText,
  type VendorAnswer,
  vendorSchema,
} from './json-provider.js';

export interface OpenAiCompatibleOptions extends JsonProviderOptions {
  /** Shown in errors and chain reports. */
  name?: string;
  /** API root up to `/v1` (or `/openai/v1` for Groq); `/chat/completions` is appended. */
  baseUrl: string;
  /** `json_schema` (structured outputs) when the vendor supports it, else `json_object`. */
  jsonMode?: 'json_schema' | 'json_object';
  /** Name of the output limit field: `max_tokens` (most vendors) or `max_completion_tokens`. */
  maxTokensField?: 'max_tokens' | 'max_completion_tokens';
  /** Extra output tokens on top of `maxOutputTokens` for reasoning models (they think first). */
  reasoningReserveTokens?: number;
  /** Extra body fields, e.g. `{ reasoning_effort: 'low' }`. */
  extraBody?: Record<string, unknown>;
  /** Extra HTTP headers (the bearer key is added here). */
  headers?: Record<string, string>;
}

type Content =
  string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[];

/** Any OpenAI-compatible `/chat/completions` API (Groq, DeepInfra, OpenRouter, ...), via fetch. */
export class OpenAiCompatibleProvider extends JsonProvider {
  readonly name: string;
  private readonly cfg: OpenAiCompatibleOptions;

  constructor(opts: OpenAiCompatibleOptions) {
    super(opts);
    this.name = opts.name ?? 'openai-compatible';
    this.cfg = opts;
  }

  // chat-completions models are often text-only: only an explicit vision model sees pictures
  override get supportsImages(): boolean {
    return this.models.vision !== undefined;
  }

  /** Maps a vendor error (HTTP status, or an error object in a 200 body) to a ProviderError. */
  protected errorFor(status: number, json: unknown, text: string, headers: Headers): ProviderError {
    const message = errorMessage(json, text);
    return errorFromStatus(
      this.name,
      status,
      message,
      retryAfterFromHeaders(headers) ?? retryAfterFromText(message),
    );
  }

  protected bodyFor(req: AiRequest, model: string, repair?: Repair): Record<string, unknown> {
    const mode = this.cfg.jsonMode ?? 'json_schema';
    const user: Content = req.images?.length
      ? [
          ...req.images.map((img) => ({
            type: 'image_url' as const,
            image_url: { url: `data:${img.mediaType};base64,${img.dataBase64}` },
          })),
          { type: 'text' as const, text: userText(req) },
        ]
      : userText(req);
    const messages: { role: string; content: Content }[] = [
      { role: 'system', content: mode === 'json_schema' ? req.system : systemWithSchema(req) },
      { role: 'user', content: user },
    ];
    if (repair)
      messages.push(
        { role: 'assistant', content: repair.previous },
        { role: 'user', content: repairText(repair) },
      );
    return {
      model,
      messages,
      [this.cfg.maxTokensField ?? 'max_tokens']:
        req.maxOutputTokens + (this.cfg.reasoningReserveTokens ?? 0),
      response_format:
        mode === 'json_schema'
          ? {
              type: 'json_schema',
              json_schema: {
                name: 'answer',
                schema: vendorSchema(req.outputSchema),
                strict: false,
              },
            }
          : { type: 'json_object' },
      ...this.cfg.extraBody,
    };
  }

  protected async send(
    req: AiRequest,
    model: string,
    repair: Repair | undefined,
    timeoutMs: number,
  ): Promise<VendorAnswer> {
    const res = await this.postJson(
      `${this.cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      { ...this.cfg.headers, authorization: `Bearer ${this.apiKey}` },
      this.bodyFor(req, model, repair),
      timeoutMs,
    );
    const json = res.json;
    if (res.status !== 200) {
      const err = isRecord(json) && isRecord(json.error) ? json.error : undefined;
      // Groq: the model's answer failed the schema check; repair it like any invalid answer
      if (res.status === 400 && err?.code === 'json_validate_failed')
        return {
          text: typeof err.failed_generation === 'string' ? err.failed_generation : '',
          usage: { inputTokens: 0, outputTokens: 0 },
          model,
        };
      throw this.errorFor(res.status, json, res.text, res.headers);
    }
    // some gateways (OpenRouter) report a failed upstream call inside a 200 body
    if (isRecord(json) && isRecord(json.error)) {
      const code = Number(json.error.code);
      throw this.errorFor(Number.isInteger(code) ? code : 502, json, res.text, res.headers);
    }
    if (!isRecord(json) || !Array.isArray(json.choices))
      throw new ProviderError('invalid_output', `${this.name}: unexpected response shape`);
    const choice: unknown = json.choices[0];
    if (isRecord(choice) && isRecord(choice.error)) {
      const code = Number(choice.error.code);
      throw this.errorFor(
        Number.isInteger(code) ? code : 502,
        { error: choice.error },
        res.text,
        res.headers,
      );
    }
    const message = isRecord(choice) && isRecord(choice.message) ? choice.message : {};
    const usage = isRecord(json.usage) ? json.usage : {};
    // OpenRouter reports what the call cost (in US dollars) as `usage.cost`
    const cost = usage.cost;
    return {
      text: typeof message.content === 'string' ? message.content : '',
      usage: {
        inputTokens: num(usage.prompt_tokens),
        outputTokens: num(usage.completion_tokens),
        ...(typeof cost === 'number' && Number.isFinite(cost) && cost >= 0
          ? { costUsd: cost }
          : {}),
      },
      model: typeof json.model === 'string' ? json.model : model,
    };
  }
}

export interface GroqOptions extends Omit<OpenAiCompatibleOptions, 'baseUrl' | 'name'> {
  baseUrl?: string;
}

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

/**
 * Groq (OpenAI-compatible). Structured outputs via `json_schema`; GPT-OSS models reason before
 * answering, so they get `reasoning_effort: low` and 1024 extra output tokens.
 */
export class GroqProvider extends OpenAiCompatibleProvider {
  constructor(opts: GroqOptions) {
    super({
      maxTokensField: 'max_completion_tokens',
      jsonMode: 'json_schema',
      ...opts,
      name: 'groq',
      baseUrl: opts.baseUrl ?? GROQ_BASE_URL,
    });
  }

  // Groq's text models cannot see pictures: picture requests always go elsewhere in the chain
  override get supportsImages(): boolean {
    return false;
  }

  protected override bodyFor(
    req: AiRequest,
    model: string,
    repair?: Repair,
  ): Record<string, unknown> {
    const body = super.bodyFor(req, model, repair);
    if (/gpt-oss/i.test(model)) {
      body.reasoning_effort ??= 'low';
      body.max_completion_tokens = req.maxOutputTokens + 1024;
    }
    return body;
  }
}

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export interface OpenRouterOptions extends Omit<OpenAiCompatibleOptions, 'baseUrl' | 'name'> {
  baseUrl?: string;
  /** Default `openrouter` (`openrouter-free` for free models). */
  name?: string;
  /**
   * Free (`:free`) models: tight daily limits and models that come and go, so 429 and 404 count
   * as `quota` (cooldown until the daily reset, then try again) instead of rate limit or a
   * broken configuration.
   */
  free?: boolean;
  /** Site shown to OpenRouter (`HTTP-Referer`); default https://slidedeck.in. */
  referer?: string;
  /** App name shown to OpenRouter (`X-Title`); default SlideDeck. */
  title?: string;
  /**
   * Ask OpenRouter to route only to endpoints that neither collect (train on) nor retain
   * prompts: `provider.data_collection: 'deny'` and `provider.zdr: true` on every request.
   * Default true for paid models, false for free (`:free`) models, which mostly need data
   * collection allowed. Cannot be switched off through `extraBody`.
   */
  noRetention?: boolean;
  /**
   * Fallback models by primary model: when the primary fails (rate limit, outage, removed),
   * OpenRouter itself tries these in order (`models` in the request). A model with no entry
   * is sent alone.
   */
  fallbackModels?: Record<string, readonly string[]>;
}

/** OpenRouter's answer when no endpoint of the model meets the routing or privacy settings. */
const NO_ENDPOINT_RE = /no (?:allowed )?endpoints? (?:found|available)/i;

/**
 * OpenRouter: one key for many vendors, OpenAI-compatible. Asks for `json_schema` output and
 * `provider.require_parameters` so only backends that honour the schema serve the request, and
 * (paid models) `data_collection: 'deny'` plus `zdr: true` so only endpoints that keep nothing
 * serve it. Errors: 402 (no credits) → quota, 429 → rate limit, 403 moderation → bad request,
 * any 404 on a paid model and 400 "no endpoints found" → unavailable (only a real 401 or 403 is
 * auth, which disables the provider for the process), 502/503 (upstream down, no
 * backend) → overloaded; also when they arrive inside a 200 body.
 */
export class OpenRouterProvider extends OpenAiCompatibleProvider {
  constructor(opts: OpenRouterOptions) {
    const { referer, title, free, noRetention, fallbackModels, ...rest } = opts;
    const extra = opts.extraBody ?? {};
    const asked = isRecord(extra.provider) ? extra.provider : {};
    const privacy = (noRetention ?? free !== true) ? { data_collection: 'deny', zdr: true } : {};
    super({
      jsonMode: 'json_schema',
      ...rest,
      name: opts.name ?? (free ? 'openrouter-free' : 'openrouter'),
      baseUrl: opts.baseUrl ?? OPENROUTER_BASE_URL,
      headers: {
        'HTTP-Referer': referer ?? 'https://slidedeck.in',
        'X-Title': title ?? 'SlideDeck',
        ...opts.headers,
      },
      // free endpoints do not advertise structured output, so `require_parameters` would find none
      // (404); their answers are checked by the tools' validators anyway
      extraBody: {
        ...extra,
        provider: { ...(free === true ? {} : { require_parameters: true }), ...asked, ...privacy },
      },
    });
    this.free = free === true;
    this.fallbackModels = fallbackModels ?? {};
  }

  private readonly free: boolean;
  private readonly fallbackModels: Record<string, readonly string[]>;

  /**
   * Free endpoints are called without `require_parameters`, so a backend may ignore
   * `response_format`: the schema also goes into the system prompt, or the model never sees it.
   */
  protected override bodyFor(
    req: AiRequest,
    model: string,
    repair?: Repair,
  ): Record<string, unknown> {
    const body = super.bodyFor(req, model, repair);
    const fallbacks = this.fallbackModels[model];
    if (fallbacks?.length) body.models = [model, ...fallbacks];
    if (this.free) {
      const messages = body.messages as { role: string; content: Content }[];
      messages[0] = { role: 'system', content: systemWithSchema(req) };
    }
    return body;
  }

  protected override errorFor(
    status: number,
    json: unknown,
    text: string,
    headers: Headers,
  ): ProviderError {
    const err = super.errorFor(status, json, text, headers);
    const meta = isRecord(json) && isRecord(json.error) ? json.error.metadata : undefined;
    // 403 with moderation reasons: the input was flagged; another provider would see the same text
    if (status === 403 && isRecord(meta) && Array.isArray(meta.reasons))
      return new ProviderError('bad_request', err.message, { status });
    if (!this.free && (status === 404 || (status === 400 && NO_ENDPOINT_RE.test(err.message))))
      return new ProviderError('unavailable', err.message, { status });
    if (this.free && (status === 429 || status === 404))
      return new ProviderError('quota', err.message, { status, retryAfterMs: err.retryAfterMs });
    // only a real 401 or 403 disables OpenRouter for the process; other wordings just move on
    if (err.kind === 'auth' && status !== 401 && status !== 403)
      return new ProviderError('unavailable', err.message, { status });
    return err;
  }
}
