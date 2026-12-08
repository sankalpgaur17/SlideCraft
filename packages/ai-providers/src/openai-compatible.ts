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
  protected override visionModel(): string | undefined {
    return this.models.vision;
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

  protected async send(req: AiRequest, model: string, repair?: Repair): Promise<VendorAnswer> {
    const res = await this.postJson(
      `${this.cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`,
      { authorization: `Bearer ${this.apiKey}` },
      this.bodyFor(req, model, repair),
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
      const message = errorMessage(json, res.text);
      throw errorFromStatus(
        this.name,
        res.status,
        message,
        retryAfterFromHeaders(res.headers) ?? retryAfterFromText(message),
      );
    }
    if (!isRecord(json) || !Array.isArray(json.choices))
      throw new ProviderError('invalid_output', `${this.name}: unexpected response shape`);
    const choice: unknown = json.choices[0];
    const message = isRecord(choice) && isRecord(choice.message) ? choice.message : {};
    const usage = isRecord(json.usage) ? json.usage : {};
    return {
      text: typeof message.content === 'string' ? message.content : '',
      usage: { inputTokens: num(usage.prompt_tokens), outputTokens: num(usage.completion_tokens) },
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
