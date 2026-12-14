import type { AiProvider, JsonSchema } from '../ai/provider.js';
import type { SlideyAnswer, SlideyTurn } from './types.js';

export const SLIDEY_MAX_TURNS = 6;
export const SLIDEY_MAX_INPUT_CHARS = 500;
export const SLIDEY_MAX_TOOLS = 3;
export const SLIDEY_MAX_REPLY = 600;
export const SLIDEY_MAX_OUTPUT_TOKENS = 350;

export const SLIDEY_OUTPUT_SCHEMA: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'tools'],
  properties: {
    reply: { type: 'string', maxLength: SLIDEY_MAX_REPLY },
    tools: { type: 'array', maxItems: SLIDEY_MAX_TOOLS, items: { type: 'string' } },
  },
};

export const slideySystemPrompt = '';

export interface SlideyInput {
  conversation: SlideyTurn[];
}

export function buildSlideyInput(history: readonly SlideyTurn[]): SlideyInput {
  return { conversation: [...history] };
}

export function parseSlideyReply(
  _raw: unknown,
  _history: readonly SlideyTurn[] = [],
): SlideyAnswer {
  return { reply: '', tools: [], source: 'rules' };
}

export interface AskSlideyOptions {
  history: readonly SlideyTurn[];
  provider: AiProvider | null | undefined;
}

export function askSlidey(_opts: AskSlideyOptions): Promise<SlideyAnswer> {
  return Promise.resolve({ reply: '', tools: [], source: 'rules' });
}
