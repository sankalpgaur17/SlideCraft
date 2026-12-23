export { ErrorCode, PptxError } from './errors.js';
export { DEFAULT_LIMITS } from './limits.js';
export type { Limits } from './limits.js';
export { openPackage } from './open.js';
export type { OpenOptions } from './open.js';
export { PptxPackage } from './package.js';
export type { PackageKind } from './package.js';
export { writePackage } from './write.js';
export type { Relationship } from './opc/rels.js';
export type { XmlDocument } from './xml/tree.js';
export { verifyPackage } from './verify.js';
export type { IntegrityProblem, IntegrityReport } from './verify.js';
export { Deck, loadDeck } from './model/deck.js';
export type {
  Autofit,
  Bounds,
  Bullet,
  ColourRef,
  ColourTransform,
  DeckWarning,
  Fill,
  LocalXfrm,
  Outline,
  Paragraph,
  Placeholder,
  PlaceholderType,
  Resolved,
  ResolvedColour,
  ResolvedParagraph,
  ResolvedRun,
  ResolvedShape,
  Run,
  Script,
  Section,
  Shape,
  ShapeKind,
  Slide,
  SlideSize,
  SkippedItem,
  Source,
  Spacing,
  TextBodyProps,
  ThemeFonts,
  TableCell,
  TableModel,
  WarningCode,
} from './model/types.js';
export type { PartParagraph, PartRun } from './model/part-text.js';
export type { PictureInfo } from './model/picture-info.js';
export type { FontSlot, FontTarget } from './ops/types.js';
export type {
  ChangeRecord,
  ColourSpec,
  ColourTarget,
  FontCollection,
  Operation,
  PlaceholderBinding,
  SrcRect,
  TextFit,
  ThemeColourName,
} from './ops/types.js';
export {
  aspectChange,
  cropForAspect,
  FULL_EXTENT,
  mergeTextBoxesProblem,
  resizedBounds,
} from './ops/apply-layout.js';
export type { ResizeHow } from './ops/apply-layout.js';
export {
  chartWorkbook,
  columnLetters,
  readChartData,
  readWorkbookCells,
  showsLabels,
  showsLegend,
} from './ops/apply-chart.js';
export type { ChartData } from './ops/apply-chart.js';
export type { ChartExpect } from './ops/verify-chart.js';
export { checkAddedShapes, newTopShapes } from './ops/verify-draw.js';
export type { DrawExpect, PictureExpect } from './ops/verify-draw.js';
export type { ChartSpec, ChartType } from './ops/types.js';
export { DRAW_GEOMETRIES } from './ops/types.js';
export type {
  DrawColour,
  DrawGeometry,
  DrawLine,
  DrawParagraph,
  DrawShape,
  DrawText,
} from './ops/types.js';
export { DEFAULT_INSETS, unionBounds } from './ops/apply-draw.js';
export { validateOperation } from './ops/validate.js';
export type { OpError, ValidationResult } from './ops/validate.js';
export { beginEdit } from './ops/session.js';
export type { EditSession } from './ops/session.js';
export { assertEditOk, fontView, verifyEdit } from './ops/verify-edit.js';
export type {
  EditDifference,
  EditExpectations,
  EditReport,
  InsertedSlide,
  RunPropsExpect,
} from './ops/verify-edit.js';
export type { StyledTextReason, ThemeFontScheme } from './model/text-info.js';
export { pruneUnreachable } from './structure/common.js';
export { keepSlides, pruneUnusedLayouts, removeSlides } from './structure/slides.js';
export { insertSlideCopy } from './structure/insert-slide.js';
export type { InsertSlideResult } from './structure/insert-slide.js';
export type { PruneLayoutsResult, RemoveSlidesResult } from './structure/slides.js';
export { removeNotes } from './structure/notes.js';
export type { RemoveNotesResult } from './structure/notes.js';
export { removeComments } from './structure/comments.js';
export type { RemoveCommentsResult } from './structure/comments.js';
export {
  removeCustomProperties,
  removeMetadata,
  removeThumbnail,
  removeTrackingData,
  TRACKING_REL_TYPES,
} from './structure/metadata.js';
export type { RemoveMetadataOptions, RemoveMetadataResult } from './structure/metadata.js';
export { removeMacros } from './structure/macros.js';
export type { RemoveMacrosResult } from './structure/macros.js';
export { removeHyperlinks } from './structure/hyperlinks.js';
export type { RemoveHyperlinksOptions, RemoveHyperlinksResult } from './structure/hyperlinks.js';
export { repairTiming } from './structure/timing.js';
export { prepareOriginal, slideDependencies, verifyStructure } from './structure/verify.js';
export type {
  PreparedOriginal,
  StructureExpectations,
  StructureReport,
} from './structure/verify.js';
export { zipFiles } from './structure/zip.js';
export type { ZipFilesOptions, ZipInput } from './structure/zip.js';

export {
  deduplicateMedia,
  imageRefs,
  imageUsage,
  removeUnusedMedia,
  replaceMedia,
} from './structure/media.js';
export type { DeduplicateResult, ImageUse } from './structure/media.js';
export { createPictureDeck, fitPicture } from './create/picture-deck.js';
export type {
  PictureDeckImage,
  PictureDeckOptions,
  PictureDeckPage,
} from './create/picture-deck.js';
export {
  appendDeck,
  convertToPresentation,
  setSections,
  textDefaultsDiffer,
} from './structure/merge.js';
export type {
  AppendDeckOptions,
  AppendDeckResult,
  AppendNote,
  AppendNoteCode,
} from './structure/merge.js';
export { matchSharedDesigns } from './structure/shared-design.js';
export { verifyMerge } from './structure/verify-merge.js';
export type { MergeReport } from './structure/verify-merge.js';
