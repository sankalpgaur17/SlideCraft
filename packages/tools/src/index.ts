export { ToolError, ToolErrorCode } from './errors.js';
export { analyseFonts, SCRIPT_SLOT } from './font-fixer/analyse.js';
export type { FontAnalysis, FontRole, RunFontInfo } from './font-fixer/analyse.js';
export { isSelectable, suggestFonts } from './font-fixer/suggest.js';
export type { FontChoice } from './font-fixer/suggest.js';
export {
  MONOSPACE_FONTS,
  SCRIPT_DEFAULT_FONTS,
  SELECTABLE_FONTS,
  SYMBOL_FONTS,
} from './font-fixer/fonts.js';
export { planFontFix } from './font-fixer/plan.js';
export type { FontFixPlan, UnsureItem } from './font-fixer/plan.js';
export { fixFonts } from './font-fixer/fix.js';
export type { FixFontsOptions, FontFixResult } from './font-fixer/fix.js';
export type { AiProvider, AiRequest, AiResponse, JsonSchema, Usage } from './ai/provider.js';
export type { ReviewFinding } from './ai/review.js';
export { FakeProvider } from './ai/fake-provider.js';
