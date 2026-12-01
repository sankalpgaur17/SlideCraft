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
  ThemeFonts,
  TableCell,
  TableModel,
  WarningCode,
} from './model/types.js';
export type { FontSlot, FontTarget } from './ops/types.js';
export type { ChangeRecord, FontCollection, Operation } from './ops/types.js';
export { validateOperation } from './ops/validate.js';
export type { OpError, ValidationResult } from './ops/validate.js';
export { beginEdit } from './ops/session.js';
export type { EditSession } from './ops/session.js';
export { assertEditOk, fontView, verifyEdit } from './ops/verify-edit.js';
export type { EditDifference, EditExpectations, EditReport } from './ops/verify-edit.js';
export type { StyledTextReason, ThemeFontScheme } from './model/text-info.js';
