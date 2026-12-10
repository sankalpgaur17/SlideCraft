import type { XmlElement } from '../xml/tree.js';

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

export type ShapeKind =
  | 'shape'
  | 'picture'
  | 'group'
  | 'connector'
  | 'table'
  | 'chart'
  | 'smartart'
  | 'ole'
  | 'media'
  | 'unknown';

export type PlaceholderType =
  | 'title'
  | 'ctrTitle'
  | 'subTitle'
  | 'body'
  | 'obj'
  | 'dt'
  | 'ftr'
  | 'sldNum'
  | 'hdr'
  | 'pic'
  | 'chart'
  | 'tbl'
  | 'clipArt'
  | 'dgm'
  | 'media'
  | 'sldImg';

export interface Placeholder {
  type: PlaceholderType;
  idx: number | null;
  sz: string | null;
  orient: string | null;
}

export interface Run {
  readonly id: string;
  readonly kind: 'text' | 'field' | 'break';
  readonly text: string;
  readonly fieldType: string | null;
}

export interface Paragraph {
  readonly id: string;
  readonly level: number;
  readonly runs: readonly Run[];
}

export interface TableCell {
  readonly id: string;
  readonly row: number;
  readonly col: number;
  readonly gridSpan: number;
  readonly rowSpan: number;
  readonly hMerge: boolean;
  readonly vMerge: boolean;
  readonly paragraphs: readonly Paragraph[];
}

export interface TableModel {
  readonly rows: number;
  readonly cols: number;
  readonly cells: readonly TableCell[];
}

export interface Shape {
  readonly id: string;
  readonly nvId: number;
  readonly slideIndex: number;
  readonly kind: ShapeKind;
  readonly name: string;
  readonly altText: string | null;
  readonly altTitle: string | null;
  readonly hidden: boolean;
  /** Marked decorative (`adec:decorative val="1"`): screen readers skip it, no alt text needed. */
  readonly decorative: boolean;
  /** Locked against moving (`noMove` on the shape's `*Locks` element). */
  readonly noMove: boolean;
  /** Locked against resizing (`noResize`). */
  readonly noResize: boolean;
  readonly placeholder: Placeholder | null;
  readonly parentId: string | null;
  readonly children: readonly Shape[];
  readonly paragraphs: readonly Paragraph[];
  readonly table: TableModel | null;
  readonly chartPart: string | null;
  readonly alternateContent: boolean;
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

// Theme and colour (step 2, task 4)

export type ColourRef =
  | { kind: 'srgb'; value: string }
  | { kind: 'scheme'; name: string }
  | { kind: 'system'; name: string }
  | { kind: 'preset'; name: string }
  | { kind: 'scrgb' }
  | { kind: 'hsl' };

export interface ColourTransform {
  name: string;
  /** Raw OOXML integer, or null when the attribute is absent. */
  val: number | null;
}

export interface ResolvedColour {
  /** 'RRGGBB', upper-case. */
  rgb: string;
  /** 0 to 1. */
  alpha: number;
  ref: ColourRef;
  transforms: readonly ColourTransform[];
}

export interface ThemeFonts {
  latin: string;
  eastAsian: string;
  complexScript: string;
  scripts: ReadonlyMap<string, string>;
}

export interface Theme {
  part: string;
  /** Scheme name (dk1, lt1, dk2, lt2, accent1-6, hlink, folHlink) to RRGGBB. */
  colours: ReadonlyMap<string, string>;
  major: ThemeFonts;
  minor: ThemeFonts;
  fillStyles: readonly XmlElement[];
  lineStyles: readonly XmlElement[];
  bgFillStyles: readonly XmlElement[];
}

/** Colour-map slot to scheme colour, e.g. 'tx1' to 'dk1'. */
export type ColourMap = ReadonlyMap<string, string>;

// Text resolution (step 2, task 5)

export type Script =
  'Latn' | 'Deva' | 'Arab' | 'Hebr' | 'Hans' | 'Hant' | 'Jpan' | 'Hang' | 'Thai' | 'other';

export interface ResolvedRun {
  readonly id: string;
  readonly text: string;
  /** Dominant script of the run's text (neutral-only text reports 'Latn'). */
  readonly script: Script;
  readonly mixedScript: boolean;
  readonly fonts: {
    readonly latin: Resolved<string>;
    readonly eastAsian: Resolved<string>;
    readonly complexScript: Resolved<string>;
    readonly symbol: Resolved<string>;
  };
  /** The typeface PowerPoint uses for this run's script. */
  readonly effectiveFont: Resolved<string>;
  /** Points. */
  readonly size: Resolved<number>;
  /** Points after `normAutofit@fontScale`; undefined when the size is unknown. */
  readonly renderedSize: number | undefined;
  readonly bold: Resolved<boolean>;
  readonly italic: Resolved<boolean>;
  readonly underline: Resolved<string>;
  readonly strike: Resolved<string>;
  readonly caps: Resolved<'none' | 'small' | 'all'>;
  /** Fraction (0.3 = 30% superscript). */
  readonly baseline: Resolved<number>;
  readonly colour: Resolved<ResolvedColour>;
  readonly highlight: Resolved<ResolvedColour | null>;
  readonly lang: Resolved<string>;
  /** Hyperlink target (External targets verbatim, internal ones as part names). */
  readonly hyperlink: string | null;
  /** Character spacing in points (`spc`; negative condenses). */
  readonly charSpacing: Resolved<number>;
  /** Kerning threshold in points (`kern`; 0: off). */
  readonly kern: Resolved<number>;
  /** Outline and effects on the text (`a:ln`, `a:effectLst`, `a:effectDag`, serialised), or null. */
  readonly textEffects: Resolved<string | null>;
}

export type Spacing = { unit: 'pct' | 'pt'; value: number };

export type Bullet =
  | { type: 'none' }
  | {
      type: 'char';
      char: string;
      font: string | null;
      colour: ResolvedColour | null;
      sizePct: number | null;
    }
  | { type: 'autoNumber'; scheme: string; startAt: number }
  | { type: 'picture' };

export interface ResolvedParagraph {
  readonly id: string;
  readonly level: number;
  readonly alignment: Resolved<string>;
  /** EMU. */
  readonly indent: Resolved<number>;
  /** EMU. */
  readonly marginLeft: Resolved<number>;
  readonly lineSpacing: Resolved<Spacing>;
  readonly spaceBefore: Resolved<Spacing>;
  readonly spaceAfter: Resolved<Spacing>;
  readonly bullet: Resolved<Bullet>;
  readonly rtl: Resolved<boolean>;
}

// Geometry, fill, outline, autofit and background (step 2, task 6)

export interface Bounds {
  x: number;
  y: number;
  cx: number;
  cy: number;
}

export interface LocalXfrm {
  off: [number, number];
  ext: [number, number];
  chOff: [number, number] | null;
  chExt: [number, number] | null;
}

export type Fill =
  | { type: 'none' }
  | { type: 'solid'; colour: ResolvedColour }
  | {
      type: 'gradient';
      stops: readonly { pos: number; colour: ResolvedColour }[];
      angle: number | null;
    }
  | {
      type: 'picture';
      relId: string | null;
      /** `stretch` fills the box (a crop keeps it undistorted), `tile` repeats it. */
      mode: 'stretch' | 'tile' | 'none';
      /** `a:srcRect` in 1/1000 % (zeros when uncropped). */
      crop: { l: number; t: number; r: number; b: number };
    }
  | { type: 'pattern'; preset: string; fg: ResolvedColour | null; bg: ResolvedColour | null }
  | { type: 'group' };

export interface Outline {
  fill: Fill;
  /** EMU. */
  width: number | null;
  dash: string | null;
}

export type Autofit =
  | { type: 'none' }
  | { type: 'normal'; fontScale: number; lineSpacingReduction: number }
  | { type: 'shape' };

/** Text-body layout settings of a shape (`a:bodyPr`), inherited through its placeholder chain. */
export interface TextBodyProps {
  /** Insets in EMU (defaults 0.1 in left/right, 0.05 in top/bottom). */
  insets: { l: number; t: number; r: number; b: number };
  /** Vertical anchor: `t`, `ctr`, `b`, `just` or `dist` (default `t`). */
  anchor: string;
  /** `square` wraps lines at the box width, `none` does not (default `square`). */
  wrap: 'square' | 'none';
  /** Text direction (`horz` unless vertical or stacked text). */
  vert: string;
}

export interface ResolvedShape {
  readonly id: string;
  /** Slide coordinates in EMU, group mapping applied (rotation of ancestors not applied). */
  readonly bounds: Resolved<Bounds>;
  /** The xfrm the bounds came from, before group mapping. */
  readonly localXfrm: LocalXfrm | null;
  /** Degrees, 0 to 360, own plus ancestors. */
  readonly rotation: Resolved<number>;
  readonly flipH: boolean;
  readonly flipV: boolean;
  /** An ancestor group is rotated or flipped, so the bounds exclude that transform. */
  readonly groupTransformed: boolean;
  readonly fill: Resolved<Fill>;
  readonly outline: Resolved<Outline>;
  readonly autofit: Resolved<Autofit>;
}
