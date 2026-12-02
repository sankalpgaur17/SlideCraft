import type { AiProvider, AiRequest, AiResponse } from './provider.js';

type Scripted = AiResponse | Error;

/**
 * A scripted AI provider for tests and local development only (no vendor). Answers from a queue
 * of responses, or from a function of the request; an `Error` makes the call reject.
 * Every request is recorded in `requests`.
 */
export class FakeProvider implements AiProvider {
  readonly requests: AiRequest[] = [];
  private readonly queue: Scripted[] | null;
  private readonly answer: ((req: AiRequest) => Scripted) | null;

  constructor(script: Scripted[] | ((req: AiRequest) => Scripted)) {
    this.queue = Array.isArray(script) ? [...script] : null;
    this.answer = Array.isArray(script) ? null : script;
  }

  complete(req: AiRequest): Promise<AiResponse> {
    this.requests.push(req);
    const next = this.answer ? this.answer(req) : this.queue!.shift();
    if (next === undefined) return Promise.reject(new Error('FakeProvider: no response queued'));
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  }
}
