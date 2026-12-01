export type Source =
  | 'run'
  | 'paragraph'
  | 'shape'
  | 'shapeListStyle'
  | 'layout'
  | 'master'
  | 'masterTextStyle'
  | 'presentationDefault'
  | 'theme'
  | 'shapeStyle'
  | 'tableStyle'
  | 'builtInDefault'
  | 'unknown';
// 'shape' = defined on the object itself (its own spPr/xfrm/tcPr, or the slide's own background).
// Refinement of spec §4.3, which lists only text-oriented sources.

export interface Resolved<T> {
  value: T | undefined;
  source: Source;
  part?: string;
  reason?: string;
}

export type WarningCode =
  | 'MISSING_LAYOUT'
  | 'MISSING_MASTER'
  | 'MISSING_THEME'
  | 'PLACEHOLDER_UNMATCHED'
  | 'BAD_REFERENCE'
  | 'REFERENCE_LOOP'
  | 'UNKNOWN_COLOUR_TRANSFORM'
  | 'TABLE_STYLE_MISSING';

export interface DeckWarning {
  code: WarningCode;
  part?: string;
  detail: string;
}

/** Filled in by Task 3. */
export type ShapeKind = string;
/** Filled in by Task 3. */
export interface Run {
  readonly id: string;
}
/** Filled in by Task 3. */
export interface Paragraph {
  readonly id: string;
}
/** Filled in by Task 3. */
export interface Shape {
  readonly id: string;
  readonly kind: ShapeKind;
}

export interface SkippedItem {
  slide: number;
  shapeId: string;
  kind: ShapeKind;
  reason: string;
}

export interface SlideSize {
  cx: number;
  cy: number;
}

export interface Section {
  name: string;
  slideIndexes: number[];
}

export interface Slide {
  readonly index: number;
  readonly sldId: number;
  readonly partName: string;
  readonly hidden: boolean;
  readonly layoutPart: string | null;
  readonly masterPart: string | null;
  /** Lazy. */
  readonly shapes: readonly Shape[];
  /** Lazy. */
  readonly notesText: string | null;
}
