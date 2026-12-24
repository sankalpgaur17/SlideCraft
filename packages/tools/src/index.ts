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
export {
  AI_CALL_TIMEOUT_MS,
  AI_TASKS,
  GATEWAY_DEADLINE_MS,
  MAX_OUTPUT_TOKENS,
  pastDeadline,
} from './ai/provider.js';
export type {
  AiDeadline,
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
export { pptToMarkdown } from './file-tools/markdown.js';
export type { MarkdownOptions, MarkdownReport, MarkdownResult } from './file-tools/markdown.js';
export { tablesToExcel } from './file-tools/tables-to-excel.js';
export type {
  ExportedTable,
  TablesToExcelOptions,
  TablesToExcelReport,
  TablesToExcelResult,
} from './file-tools/tables-to-excel.js';
export { addMark, MARK_POSITIONS, POSITION_LABEL } from './branding/add-mark.js';
export type {
  AddMarkOptions,
  AddMarkReport,
  AddMarkResult,
  MarkLogo,
  MarkMove,
  MarkPosition,
  MarkSlides,
} from './branding/add-mark.js';
export type { ImageCodec, MaybePromise, RgbaImage } from './file-tools/codec.js';
export { compressDeck, COMPRESS_LEVELS, formatBytes } from './file-tools/compress.js';
export type {
  CompressedImage,
  CompressLevel,
  CompressOptions,
  CompressReport,
  CompressResult,
  SkippedMedia,
  SkipReason,
} from './file-tools/compress.js';
export {
  MAX_COUNTED,
  MAX_SCAN_SPELLING,
  SCAN_RULES,
  scanDeck,
  scanDictionaryFor,
  scanResultOf,
  scoreOf,
  SEVERITY_WEIGHT,
} from './scan/scan.js';
export {
  judgeScan,
  MAX_SCAN_JUDGE_ITEMS,
  SCAN_JUDGE_KINDS,
  SCAN_JUDGE_SYSTEM,
  SCAN_JUDGED_RULES,
} from './scan/judge-scan.js';
export type {
  ScanAiReport,
  ScanCategory,
  ScanCounts,
  ScanDismissal,
  ScanOptions,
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
  estimateFit,
  FIT_MARGIN,
  FONT_WIDTHS,
  LINE_HEIGHT,
  textWidthPt,
  UNKNOWN_FONT_WIDTH,
} from './fit/estimate.js';
export type { FitArea, FitEstimate, FitOverrides, RunOverride } from './fit/estimate.js';
export {
  FIT_DETAIL,
  FIT_REASON,
  fitRegressions,
  fitSnapshot,
  fitSnapshotOf,
  EDGE_MARGIN,
  leavesSlide,
} from './fit/report.js';
export type { FitRegression, FitRegressionKind, FitSnapshot, ShapeFit } from './fit/report.js';
export { FIT_ROUNDS, FitGate, fitItems, unchangedResult } from './fit/guard.js';
export { closeFixes, fixTypos } from './fixers/spelling-step.js';
export { fixConsistency, planConsistency, SNAP_MAX_PT } from './fixers/consistency.js';
export type { ConsistencyOptions } from './fixers/consistency.js';
export type { TypoOptions, TypoResult } from './fixers/spelling-step.js';
export type { ExcludeOptions, FitCheck } from './fit/guard.js';
export {
  analyseFontSizes,
  DEFAULT_SIZE_FLOOR,
  DEFAULT_TYPE_SCALE,
  fixFontSizes,
  limitSizesToFit,
  planFontSizes,
  SHRINK_FLOOR,
  stepAbove,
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
  ProAiReport,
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
  applyCautiousFixes,
  applySpellingFix,
  checkSpelling,
  isCautious,
  MAX_SPELLING_ITEMS,
  rankSuggestions,
  SPELL_RULES,
  spellingVariants,
} from './checks/spelling.js';
export type {
  CautiousFixed,
  CautiousResult,
  EnglishVariant,
  SpellFix,
  SpellingOptions,
  SpellingResult,
  SpellItem,
  Speller,
  SpellRule,
  SpellSuggestion,
} from './checks/spelling.js';
export { promptCatalogue, TASK_SHAPE } from './ai-tools/prompt-catalogue.js';
export type { PromptEntry } from './ai-tools/prompt-catalogue.js';
export { SLIDE_EDIT_LIMITS, SLIDE_EDIT_SCHEMA, SLIDE_EDIT_SYSTEM } from './ai-tools/slide-edit.js';
// AI writing tools (each takes an injected AiProvider; the deck bytes are never modified)
export { tightenText, changeTone, betterTitles } from './ai-tools/rewrite.js';
export type {
  TightenOptions,
  TightenStrength,
  Tone,
  ToneOptions,
  TitleOptions,
} from './ai-tools/rewrite.js';
export {
  notesParts,
  translateDeck,
  TRANSLATE_BATCH_CHARS,
  TRANSLATE_BATCH_ITEMS,
} from './ai-tools/translate.js';
export type { TranslateOptions } from './ai-tools/translate.js';
export { generateAltText } from './ai-tools/alt-text.js';
export type { AltTextOptions } from './ai-tools/alt-text.js';
export { generateSpeakerNotes, NOTES_LIMITS } from './ai-tools/speaker-notes.js';
export type { NotesLength, SpeakerNotesOptions } from './ai-tools/speaker-notes.js';
export { applyAiEdits, fitScale, textWidth } from './ai-tools/apply.js';
export type { AiEdit, ApplyOptions, ApplyResult } from './ai-tools/apply.js';
export type { AiCommonOptions, AiToolInput, AiToolResult } from './ai-tools/common.js';
export type { AiRunInfo } from './ai-tools/run.js';
export * from './ai-tools/data-to-chart.js';
export {
  AI_LANGUAGES,
  checkNumberWords,
  LANGUAGE_NAMES,
  LANGUAGE_TAGS,
  MAX_ALT_TEXT,
  protectedTokens,
} from './ai-tools/validate.js';
export type { AiLanguage, Rejection, RejectReason, Token, TokenKind } from './ai-tools/validate.js';
export { JUDGE_KINDS, judgeItems, MAX_JUDGE_ITEMS } from './ai/judge.js';
export type { JudgeDecision, JudgeItem, JudgeKind, JudgeOptions, JudgeResult } from './ai/judge.js';
export type { AiDecisionRecord, AiOptions, AiReport } from './ai/judged.js';
// Slidey, the SlideDeck assistant (catalogue, offline recommender, prompt, answer checks)
export * from './slidey/index.js';

// ── Infographics ────────────────────────────────────────────────────────────
export { measureText } from './fit/estimate.js';
export type { PlainMeasure, PlainParagraph } from './fit/estimate.js';
export { LAYOUT_GROUPS, LAYOUT_IDS, LAYOUTS } from './infographics/types.js';
export type { LayoutGroup } from './infographics/types.js';
export type {
  Frame,
  InfoItem,
  InfoPlan,
  InfoStyle,
  LayoutDef,
  LayoutId,
} from './infographics/types.js';
export { drawInfographic, hexOf, isWide, MAX_LEVEL, MIN_LEVEL } from './infographics/layouts.js';
export type { DrawInput, Drawn } from './infographics/layouts.js';
export {
  dateIn,
  frameFor,
  numberIn,
  rankLayouts,
  readSlideContent,
  rulesMapping,
  isMetric,
  splitLabel,
} from './infographics/content.js';
export { rankLayoutsFitted } from './infographics/rank.js';
export { INFOGRAPHIC_POLISH_GOAL, polishInfographic } from './infographics/polish.js';
export type { PolishOptions, PolishResult } from './infographics/polish.js';
export type { LayoutFit, Mapping, SlideContent, SourceParagraph } from './infographics/content.js';
export {
  buildInfographic,
  GROUP_NAME as INFOGRAPHIC_GROUP,
  planProblems,
  styleFor,
} from './infographics/build.js';
export type { BuildOptions, InfographicResult } from './infographics/build.js';
export {
  checkMapping,
  INFOGRAPHIC_ANSWER_SCHEMA,
  INFOGRAPHIC_SYSTEM,
  planOfAnswer,
  planOfMapping,
  proposeInfographic,
} from './infographics/ai.js';
export type { InfographicAnswer, Proposal, ProposeOptions } from './infographics/ai.js';
export {
  CHOOSE_ANSWER_SCHEMA,
  CHOOSE_SYSTEM,
  chooseInfographics,
  CONTENT_KINDS,
  MIN_READABLE_PT,
  styleFacts,
} from './infographics/choose.js';
export type {
  ChooseAnswer,
  ChooseOptions,
  ChooseResult,
  ChooseSuggestion,
  ChooseSuggestionAnswer,
  ContentKind,
  StyleFact,
} from './infographics/choose.js';

// ── AI edit layer (slideEdit) ────────────────────────────────────────────────
export * from './ai-edit/index.js';
export { describeFileError, inspectFile, MAX_INPUT_BYTES } from './file-tools/inspect.js';
export type { FileInfo, FileProblem, InspectResult } from './file-tools/inspect.js';
export * from './scope/index.js';
