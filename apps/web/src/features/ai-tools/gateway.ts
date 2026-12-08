import type { AiProvider, AiRequest, AiResponse } from '@slidecraft/tools';

/** Where the AI calls go: the gateway address and, for our own tests, a dev token. */
export interface GatewayConfig {
  /** Gateway address without a trailing slash; requests go to `<url>/v1/complete`. */
  url: string;
  /** Sent as `X-Dev-Token` (only the gateway's `dev` mode reads it; harmless otherwise). */
  devToken?: string;
}

/**
 * What went wrong with an AI call, in the words the page shows:
 * - `AI_NOT_SWITCHED_ON`: the gateway is closed (402, also 401 without a dev token and 402 for a
 *   missing pass): the calm "AI tools are coming soon" state;
 * - `AI_BUSY`: too many requests (429);
 * - `AI_NETWORK`: the gateway could not be reached;
 * - `AI_TOO_LARGE`, `AI_REFUSED`, `AI_UNAVAILABLE`: the other gateway answers.
 */
export type GatewayErrorCode =
  | 'AI_NOT_SWITCHED_ON'
  | 'AI_BUSY'
  | 'AI_NETWORK'
  | 'AI_TOO_LARGE'
  | 'AI_REFUSED'
  | 'AI_UNAVAILABLE';

export class GatewayError extends Error {
  readonly code: GatewayErrorCode;
  readonly status: number | null;
  constructor(code: GatewayErrorCode, status: number | null, message: string) {
    super(message);
    this.name = 'GatewayError';
    this.code = code;
    this.status = status;
  }
}

/** Gateway status (and its `error` field) → error code. */
export function codeForStatus(status: number, error: string | null): GatewayErrorCode {
  if (status === 402 || status === 401) return 'AI_NOT_SWITCHED_ON';
  if (status === 429) return 'AI_BUSY';
  if (status === 413) return 'AI_TOO_LARGE';
  if (status === 502 && error === 'AI_REQUEST_REFUSED') return 'AI_REFUSED';
  return 'AI_UNAVAILABLE';
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * The browser's AI provider: posts each `AiRequest` to the gateway (`POST <url>/v1/complete`)
 * and returns its `AiResponse`. Runs inside the tools' Web Worker. It never logs anything (deck
 * text travels only in the request body) and keeps the last failure in `lastError`, because the
 * tools turn a provider error into "the AI could not be reached" and the page needs the reason.
 */
export class GatewayProvider implements AiProvider {
  lastError: GatewayError | null = null;
  private readonly fetchFn: Fetch;

  constructor(
    private readonly config: GatewayConfig,
    fetchFn?: Fetch,
  ) {
    this.fetchFn = fetchFn ?? ((input, init) => fetch(input, init));
  }

  private fail(err: GatewayError): never {
    this.lastError = err;
    throw err;
  }

  async complete(req: AiRequest): Promise<AiResponse> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.config.devToken) headers['x-dev-token'] = this.config.devToken;
    let res: Response;
    try {
      res = await this.fetchFn(`${this.config.url}/v1/complete`, {
        method: 'POST',
        headers,
        body: JSON.stringify(req),
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      return this.fail(new GatewayError('AI_NETWORK', null, 'The AI service could not be reached'));
    }
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const obj = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
    if (!res.ok) {
      const error = typeof obj?.error === 'string' ? obj.error : null;
      return this.fail(
        new GatewayError(
          codeForStatus(res.status, error),
          res.status,
          `The AI service answered ${res.status}${error ? ` ${error}` : ''}`,
        ),
      );
    }
    if (!obj || !('output' in obj))
      return this.fail(
        new GatewayError('AI_UNAVAILABLE', res.status, 'The AI service sent an unreadable answer'),
      );
    const usage = (obj.usage ?? {}) as Record<string, unknown>;
    return {
      output: obj.output,
      usage: { inputTokens: num(usage.inputTokens), outputTokens: num(usage.outputTokens) },
      model: typeof obj.model === 'string' ? obj.model : '',
      ...(typeof obj.provider === 'string' ? { provider: obj.provider } : {}),
    };
  }
}
