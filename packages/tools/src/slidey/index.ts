// Slidey, the SlideDeck assistant: catalogue, offline recommender, prompt and answer checks.
export { SLIDEY_TOOLS } from './catalogue.js';
export type { SlideyPlan, SlideyTool } from './catalogue.js';
export { recommendTools, slideyTokens } from './recommend.js';
export type { Recommendation } from './recommend.js';
export {
  askSlidey,
  buildSlideyInput,
  confidentAnswer,
  firstQuestion,
  normaliseQuestion,
  SLIDEY_CONFIDENCE,
  SLIDEY_PROMPT_VERSION,
  parseSlideyReply,
  SLIDEY_MAX_INPUT_CHARS,
  SLIDEY_MAX_OUTPUT_TOKENS,
  SLIDEY_MAX_REPLY,
  SLIDEY_MAX_TOOLS,
  SLIDEY_MAX_TURNS,
  SLIDEY_TIMEOUT_MS,
  slideyRequest,
  SLIDEY_OUTPUT_SCHEMA,
  slideySystemPrompt,
} from './slidey.js';
export type { AskSlideyOptions, SlideyInput } from './slidey.js';
export type { SlideyAnswer, SlideyToolPick, SlideyTurn } from './types.js';
