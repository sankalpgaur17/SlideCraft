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
  userText,
  type VendorAnswer,
  vendorSchema,
  stripTrailingSlashes,
} from './json-provider.js';

export const ANTHROPIC_BASE_URL = 'https://api.anthropic.com/v1';
export const ANTHROPIC_VERSION = '2026-10-21';

export interface AnthropicOptions extends JsonProviderOptions {
  /** `output_config.effort`; default `low` (short JSON answers, least thinking). */
  effort?: 'low' | 'medium' | 'high';
  /** Extra output tokens on top of `maxOutputTokens` for adaptive thinking; default 1024. */
  thinkingReserveTokens?: number;
}

type Block =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

/**
 * Anthropic Messages API via fetch, with structured outputs (`output_config.format`
 * json_schema). No prefill and no sampling fields (the 2026-10-21 API version refuses them).
 */
export class AnthropicProvider extends JsonProvider {
  readonly name = 'anthropic';
  private readonly baseUrl: string;
  private readonly effort: 'low' | 'medium' | 'high';
  private readonly reserve: number;

  constructor(opts: AnthropicOptions) {
    super(opts);
    this.baseUrl = stripTrailingSlashes(opts.baseUrl ?? ANTHROPIC_BASE_URL);
    this.effort = opts.effort ?? 'low';
    this.reserve = opts.thinkingReserveTokens ?? 1024;
  }

  protected async send(
    req: AiRequest,
    model: string,
    repair: Repair | undefined,
    timeoutMs: number,
  ): Promise<VendorAnswer> {
    const content: Block[] = [
      ...(req.images ?? []).map((img) => ({
        type: 'image' as const,
        source: { type: 'base64' as const, media_type: img.mediaType, data: img.dataBase64 },
      })),
      { type: 'text', text: userText(req) },
    ];
    const messages: { role: string; content: Block[] | string }[] = [{ role: 'user', content }];
    if (repair)
      messages.push(
        { role: 'assistant', content: repair.previous || '{}' },
        { role: 'user', content: repairText(repair) },
      );
    const res = await this.postJson(
      `${this.baseUrl}/messages`,
      { 'x-api-key': this.apiKey, 'anthropic-version': ANTHROPIC_VERSION },
      {
        model,
        max_tokens: req.maxOutputTokens + this.reserve,
        system: req.system,
        messages,
        output_config: {
          effort: this.effort,
          format: { type: 'json_schema', schema: vendorSchema(req.outputSchema) },
        },
      },
      timeoutMs,
    );
    const json = res.json;
    if (res.status !== 200) {
      const type = isRecord(json) && isRecord(json.error) ? json.error.type : undefined;
      const message = errorMessage(json, res.text);
      const retryAfterMs = retryAfterFromHeaders(res.headers);
      if (type === 'overloaded_error')
        throw new ProviderError('overloaded', `${this.name}: ${message}`, {
          status: res.status,
          retryAfterMs,
        });
      if (type === 'billing_error')
        throw new ProviderError('quota', `${this.name}: ${message}`, {
          status: res.status,
          retryAfterMs,
        });
      throw errorFromStatus(this.name, res.status, message, retryAfterMs);
    }
    if (!isRecord(json) || !Array.isArray(json.content))
      throw new ProviderError('invalid_output', `${this.name}: unexpected response shape`);
    if (json.stop_reason === 'refusal')
      throw new ProviderError('invalid_output', `${this.name}: the model declined the request`);
    const text = (json.content as unknown[])
      .map((b) => (isRecord(b) && b.type === 'text' && typeof b.text === 'string' ? b.text : ''))
      .join('');
    const usage = isRecord(json.usage) ? json.usage : {};
    return {
      text,
      usage: { inputTokens: num(usage.input_tokens), outputTokens: num(usage.output_tokens) },
      model: typeof json.model === 'string' ? json.model : model,
    };
  }
}
