// The AI edit layer: the `slideEdit` model sees a slide (picture + brief) and proposes operations
// from a fixed safe list; the engine applies them one by one, gated and verified.
export {
  deckFonts,
  describeSlide,
  MAX_PARAGRAPH_CHARS,
  MAX_STRUCTURE_CHARS,
  shortIdOf,
  slideFit,
} from './describe.js';
export type {
  FactKind,
  ParagraphFacts,
  ShapeFacts,
  SlideDescription,
  SlideStructure,
} from './describe.js';
export {
  checkEditOp,
  checkEditOps,
  EDIT_OP_SCHEMA,
  EDIT_OPS,
  editDistance,
  SLIDE_EDIT_ANSWER_SCHEMA,
} from './schema.js';
export type {
  Align,
  Edge,
  EditOp,
  EditOpName,
  ProposedChoice,
  RejectedOp,
  SlideAnswer,
  SlideEditAnswer,
} from './schema.js';
export { applyEdits, sentenceOf, SlideEditor } from './editor.js';
export type { EditOutcome, EditorResult } from './editor.js';
export { SLIDE_EDIT_SYSTEM } from './prompt.js';
export { DEFAULT_EDIT_GOAL, proposeEdits } from './propose.js';
export type {
  AiEditRunInfo,
  AiEditSummary,
  NeedsYourCall,
  ProposeEditsInput,
  ProposeEditsResult,
  RenderSlide,
} from './propose.js';
export { polishSlides, slidesNeedingALook } from './polish.js';
export type { PolishInput, PolishResult } from './polish.js';
