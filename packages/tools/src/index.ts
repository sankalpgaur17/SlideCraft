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
export { AI_TASKS } from './ai/provider.js';
export type {
  AiImage,
  AiProvider,
  AiRequest,
  AiResponse,
  AiTask,
  AiTier,
  JsonSchema,
  Usage,
} from './ai/provider.js';
export type { ReviewFinding } from './ai/review.js';
export { FakeProvider } from './ai/fake-provider.js';
export { cleanFile } from './file-tools/clean.js';
export type { CleanOptions, CleanReport, CleanResult } from './file-tools/clean.js';
export { parseRanges, splitDeck } from './file-tools/split.js';
export type { SplitMode, SplitOptions, SplitPart, SplitResult } from './file-tools/split.js';
export { extractContent } from './file-tools/extract.js';
export type {
  ExtractedFile,
  ExtractedImage,
  ExtractOptions,
  ExtractReport,
  ExtractResult,
  TextFormat,
} from './file-tools/extract.js';
export type { ImageCodec, MaybePromise, RgbaImage } from './file-tools/codec.js';
export { compressDeck, COMPRESS_LEVELS } from './file-tools/compress.js';
export type {
  CompressedImage,
  CompressLevel,
  CompressOptions,
  CompressReport,
  CompressResult,
  SkippedMedia,
  SkipReason,
} from './file-tools/compress.js';
export { MAX_COUNTED, SCAN_RULES, scanDeck, scoreOf, SEVERITY_WEIGHT } from './scan/scan.js';
export type {
  ScanCategory,
  ScanCounts,
  ScanIssue,
  ScanResult,
  ScanRule,
  ScanRuleInfo,
  ScanSeverity,
} from './scan/scan.js';
export { scanReportMarkdown } from './scan/markdown.js';
export { contrastRatio } from './scan/contrast.js';
export {
  MERGE_MAX_BYTES,
  MERGE_MAX_FILES,
  MERGE_MIN_FILES,
  mergeDecks,
} from './file-tools/merge.js';
export type {
  MergedFile,
  MergeDecksReport,
  MergeInput,
  MergeOptions,
  MergeNote,
  MergeNoteCode,
  MergeResult,
} from './file-tools/merge.js';
export { deltaE00, hexToLab, srgbToLab } from './colour/delta-e.js';
export type { Lab } from './colour/delta-e.js';
export type { FixItem, FixReport, FixResult, UnsureFixItem } from './fixers/common.js';
export {
  analyseFontSizes,
  DEFAULT_SIZE_FLOOR,
  DEFAULT_TYPE_SCALE,
  fixFontSizes,
  planFontSizes,
} from './fixers/font-sizes.js';
export type {
  FontSizeAnalysis,
  FontSizeOptions,
  FontSizePlan,
  ParagraphSizeInfo,
  SizeRole,
  TypeScale,
} from './fixers/font-sizes.js';
export {
  analyseColours,
  DEFAULT_DELTA_E,
  fixColours,
  NEUTRAL_CHROMA,
  planColours,
} from './fixers/colours.js';
export type {
  ColourAnalysis,
  ColourCandidate,
  ColourOptions,
  ColourPlan,
} from './fixers/colours.js';
export { COLOUR_PALETTES } from './fixers/palettes.js';
export type { ColourPalette } from './fixers/palettes.js';
export {
  analyseAlignment,
  DEFAULT_ALIGN_TOLERANCE,
  fixAlignment,
  GAP_SPREAD,
  GAP_UNSURE,
  planAlignment,
} from './fixers/alignment.js';
export type { AlignmentAnalysis, AlignmentOptions, AlignMove } from './fixers/alignment.js';
export {
  analyseStretchedImages,
  DEFAULT_MIN_PPI,
  DEFAULT_STRETCH_THRESHOLD,
  fixStretchedImages,
  HEAVY_STRETCH,
  planStretchedImages,
} from './fixers/stretched-images.js';
export type { PictureFitInfo, StretchAnalysis, StretchOptions } from './fixers/stretched-images.js';
export { analyseFooter, fixFooter, planFooter } from './fixers/footer.js';
export type { FooterAnalysis, FooterOptions, FooterState } from './fixers/footer.js';
export {
  compileQuery,
  expandReplacement,
  FIND_SCOPES,
  findInDeck,
  findMatches,
  MAX_MATCHES,
  REPLACE_BUDGET_MS,
  replaceMatches,
  SEARCH_BUDGET_MS,
} from './fixers/find-replace.js';
export type {
  FindMatch,
  FindOptions,
  FindQuery,
  FindResult,
  FindScope,
  ReplaceResult,
} from './fixers/find-replace.js';
export { analyseEmptyPlaceholders, fixEmptyPlaceholders } from './fixers/empty-placeholders.js';
export type { EmptyPlaceholderInfo } from './fixers/empty-placeholders.js';
export { analyseOffSlide, fixOffSlide, OVERLAP_SHARE } from './fixers/off-slide.js';
export type { OffSlideAnalysis, OffSlideShape } from './fixers/off-slide.js';
export {
  makeProfessional,
  PRO_STEP_LABELS,
  PRO_STEPS,
  unionExpectations,
} from './fixers/make-professional.js';
export type {
  MakeProfessionalOptions,
  MakeProfessionalReport,
  MakeProfessionalResult,
  ProStep,
  ProStepReport,
} from './fixers/make-professional.js';
export {
  analyseSlideSize,
  aspectOf,
  convertSlideSize,
  planSlideSize,
  SLIDE_SIZES,
} from './fixers/slide-size.js';
export type {
  SizeMove,
  SlideAspect,
  SlideSizeAnalysis,
  SlideSizeOptions,
} from './fixers/slide-size.js';
export {
  analyseCanvaExport,
  fixCanvaExport,
  LEFT_EDGE_TOLERANCE,
  splitStyledName,
  TILE_TOLERANCE,
} from './fixers/canva.js';
export type {
  CanvaAnalysis,
  CanvaOptions,
  CanvaResult,
  FontNameFix,
  MergeChain,
  TitleCandidate,
} from './fixers/canva.js';
export {
  A11Y_RULES,
  checkAccessibility,
  MIN_TEXT_PT,
  SCRIPT_LANG,
} from './checks/accessibility.js';
export type {
  A11yIssue,
  A11yRule,
  A11yRuleInfo,
  AccessibilityOptions,
  AccessibilityResult,
} from './checks/accessibility.js';
export {
  BRAND_RULES,
  brandKitFromDeck,
  checkBrand,
  DEFAULT_BRAND_TOLERANCE,
  imageHash,
  parseBrandKit,
} from './checks/brand.js';
export type {
  BrandDeviation,
  BrandKit,
  BrandOptions,
  BrandResult,
  BrandRule,
} from './checks/brand.js';
export {
  applySpellingFix,
  checkSpelling,
  MAX_SPELLING_ITEMS,
  rankSuggestions,
  SPELL_RULES,
  spellingVariants,
} from './checks/spelling.js';
export type {
  EnglishVariant,
  SpellFix,
  SpellingOptions,
  SpellingResult,
  SpellItem,
  Speller,
  SpellRule,
  SpellSuggestion,
} from './checks/spelling.js';
