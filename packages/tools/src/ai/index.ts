// The provider-neutral AI contract, without the deck tools: imported by the vendor adapters
// (`@slidecraft/ai-providers`) and the gateway Worker as `@slidecraft/tools/ai`.
export { AI_TASKS, MAX_OUTPUT_TOKENS } from './provider.js';
export type {
  AiImage,
  AiProvider,
  AiRequest,
  AiResponse,
  AiTask,
  AiTier,
  JsonSchema,
  Usage,
} from './provider.js';
export { FakeProvider } from './fake-provider.js';
export { validateJson } from './validate-json.js';
