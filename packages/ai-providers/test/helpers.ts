import type { AiRequest, JsonSchema } from '@slidecraft/tools/ai';
import type { FetchLike } from '../src/index.js';

export const SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      maxItems: 2,
      items: {
        type: 'object',
        properties: { id: { type: 'string', maxLength: 5 } },
        required: ['id'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

export const req = (over: Partial<AiRequest> = {}): AiRequest => ({
  task: 'tightenText',
  system: 'Be brief.',
  input: { items: [{ id: 'a', text: 'Hello' }] },
  outputSchema: SCHEMA,
  maxOutputTokens: 200,
  ...over,
});

export interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

type Reply = { status?: number; json?: unknown; text?: string; headers?: Record<string, string> };

/** A fetch that answers from a queue (an `Error` rejects) and records every call. */
export function mockFetch(replies: (Reply | Error)[]): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const queue = [...replies];
  const fetch: FetchLike = (url, init) => {
    calls.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string) as Record<string, unknown>,
    });
    const next = queue.shift();
    if (!next) return Promise.reject(new Error('mockFetch: nothing queued'));
    if (next instanceof Error) return Promise.reject(next);
    const text = next.text ?? (next.json === undefined ? '' : JSON.stringify(next.json));
    return Promise.resolve(
      new Response(text, { status: next.status ?? 200, headers: next.headers ?? {} }),
    );
  };
  return { fetch, calls };
}

export const VALID = { items: [{ id: 'a' }] };
