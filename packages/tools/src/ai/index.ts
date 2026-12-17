// The provider-neutral AI contract, without the deck tools: imported by the vendor adapters
// (`@slidecraft/ai-providers`) and the gateway Worker as `@slidecraft/tools/ai`.
export {
  AI_CALL_TIMEOUT_MS,
  AI_TASKS,
  GATEWAY_DEADLINE_MS,
  MAX_OUTPUT_TOKENS,
} from './provider.js';
export type {
  AiCallOptions,
  AiDeadline,
  AiImage,
  AiProvider,
  AiRequest,
  AiResponse,
  AiSpend,
  AiTask,
  AiTier,
  JsonSchema,
  Usage,
} from './provider.js';
export { FakeProvider } from './fake-provider.js';
export { validateJson } from './validate-json.js';
