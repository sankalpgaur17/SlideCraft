import type { AiProvider, AiRequest, AiResponse } from './provider.js';

const keyOf = (req: AiRequest): string =>
  JSON.stringify([req.task, req.system, req.input, req.tier ?? null, req.images?.length ?? 0]);

/**
 * Wraps a provider for a multi-step run: counts the real calls, usage, providers and models,
 * and remembers every answer so that a re-run (`replay`) can be served from them without new
 * calls (a request it has not seen is refused, which the tools treat as a provider failure).
 */
export class RecordingProvider implements AiProvider {
  readonly usage = { inputTokens: 0, outputTokens: 0 };
  calls = 0;
  failures = 0;
  /** Requests a replay could not serve (asked differently after a revert; not called). */
  missed = 0;
  readonly providers: string[] = [];
  readonly models: string[] = [];
  private readonly answers = new Map<string, AiResponse>();

  constructor(private readonly inner: AiProvider) {}

  /** The inner provider's soft deadline (a replay has none: it makes no calls). */
  get deadline(): AiProvider['deadline'] {
    return this.inner.deadline;
  }

  async complete(req: AiRequest): Promise<AiResponse> {
    this.calls++;
    let res: AiResponse;
    try {
      res = await this.inner.complete(req);
    } catch (e) {
      this.failures++;
      throw e;
    }
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    this.usage.inputTokens += n(res?.usage?.inputTokens);
    this.usage.outputTokens += n(res?.usage?.outputTokens);
    if (typeof res?.provider === 'string' && !this.providers.includes(res.provider))
      this.providers.push(res.provider);
    if (typeof res?.model === 'string' && !this.models.includes(res.model))
      this.models.push(res.model);
    this.answers.set(keyOf(req), res);
    return res;
  }

  /** A provider that only answers requests already answered once (no new calls). */
  replay(): AiProvider {
    return {
      complete: (req) => {
        const res = this.answers.get(keyOf(req));
        if (res) return Promise.resolve(res);
        this.missed++;
        return Promise.reject(new Error('not asked in the first run, so no new AI call was made'));
      },
    };
  }
}
