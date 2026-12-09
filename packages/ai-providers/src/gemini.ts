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
  userText,
  type VendorAnswer,
  vendorSchema,
  stripTrailingSlashes,
} from './json-provider.js';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Seconds in a Gemini `RetryInfo.retryDelay` ("12s", "1.5s") in the error details. */
function retryDelayOf(json: unknown): number | undefined {
  const details = isRecord(json) && isRecord(json.error) ? json.error.details : undefined;
  if (!Array.isArray(details)) return undefined;
  for (const d of details as unknown[])
    if (isRecord(d) && typeof d.retryDelay === 'string') {
      const s = Number(d.retryDelay.replace(/s$/, ''));
      if (Number.isFinite(s)) return Math.round(s * 1000);
    }
  return undefined;
}

/**
 * The quota a 429 names in its `QuotaFailure` details: `day` for a daily allowance, `short` for a
 * per-minute one, undefined when the details name none (then the message decides). Gemini's
 * per-minute messages also say "quota", so the details come first.
 */
function quotaWindow(json: unknown): 'day' | 'short' | undefined {
  const details = isRecord(json) && isRecord(json.error) ? json.error.details : undefined;
  const ids = Array.isArray(details) ? JSON.stringify(details).match(/"quotaId":"[^"]*"/g) : null;
  if (!ids) return undefined;
  return ids.some((id) => /PerDay/i.test(id)) ? 'day' : 'short';
}

/** Google Gemini `generateContent` with a JSON response schema, via fetch. */
export class GeminiProvider extends JsonProvider {
  readonly name = 'gemini';
  private readonly baseUrl: string;

  constructor(opts: JsonProviderOptions) {
    super(opts);
    this.baseUrl = stripTrailingSlashes(opts.baseUrl ?? GEMINI_BASE_URL);
  }

  protected async send(
    req: AiRequest,
    model: string,
    repair: Repair | undefined,
    timeoutMs: number,
  ): Promise<VendorAnswer> {
    const parts: Part[] = [
      ...(req.images ?? []).map((img) => ({
        inlineData: { mimeType: img.mediaType, data: img.dataBase64 },
      })),
      { text: userText(req) },
    ];
    const contents: { role: string; parts: Part[] }[] = [{ role: 'user', parts }];
    if (repair)
      contents.push(
        { role: 'model', parts: [{ text: repair.previous }] },
        { role: 'user', parts: [{ text: repairText(repair) }] },
      );
    const res = await this.postJson(
      `${this.baseUrl}/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': this.apiKey },
      {
        systemInstruction: { parts: [{ text: req.system }] },
        contents,
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: vendorSchema(req.outputSchema),
          maxOutputTokens: req.maxOutputTokens,
        },
      },
      timeoutMs,
    );
    const json = res.json;
    if (res.status !== 200) {
      const message = errorMessage(json, res.text);
      const err = errorFromStatus(
        this.name,
        res.status,
        message,
        retryAfterFromHeaders(res.headers) ?? retryDelayOf(json) ?? retryAfterFromText(message),
      );
      const window = res.status === 429 ? quotaWindow(json) : undefined;
      if (window === undefined) throw err;
      throw new ProviderError(window === 'day' ? 'quota' : 'rate_limit', err.message, {
        status: err.status,
        retryAfterMs: err.retryAfterMs,
      });
    }
    if (!isRecord(json))
      throw new ProviderError('invalid_output', `${this.name}: unexpected response shape`);
    const candidate: unknown = Array.isArray(json.candidates) ? json.candidates[0] : undefined;
    const content = isRecord(candidate) && isRecord(candidate.content) ? candidate.content : {};
    const text = Array.isArray(content.parts)
      ? (content.parts as unknown[])
          .map((p) =>
            isRecord(p) && typeof p.text === 'string' && p.thought !== true ? p.text : '',
          )
          .join('')
      : '';
    const usage = isRecord(json.usageMetadata) ? json.usageMetadata : {};
    return {
      text,
      usage: {
        inputTokens: num(usage.promptTokenCount),
        outputTokens: num(usage.candidatesTokenCount) + num(usage.thoughtsTokenCount),
      },
      model: typeof json.modelVersion === 'string' ? json.modelVersion : model,
    };
  }
}
