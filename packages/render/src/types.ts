/**
 * The draw list: what a slide looks like as plain drawing commands, in slide points (1 pt =
 * 12 700 EMU, origin top left). The scene builder makes it from the deck model; the SVG and
 * Canvas back ends turn the same list into pixels, so both draw alike.
 */

/** 2-D affine matrix `[a, b, c, d, e, f]` (x' = a x + c y + e, y' = b x + d y + f). */
export type Matrix = readonly [number, number, number, number, number, number];

export interface GradientStop {
  /** 0 to 1. */
  offset: number;
  rgb: string;
  alpha: number;
}

export type Paint =
  | { type: 'solid'; rgb: string; alpha: number }
  /**
   * Linear gradient across the item's own box (`box` in pt), at `angle` degrees clockwise from
   * left-to-right; `path` gradients are drawn as linear ones (an approximation).
   */
  | {
      type: 'linear';
      angle: number;
      stops: readonly GradientStop[];
      box: { x: number; y: number; w: number; h: number };
    };

export interface Stroke {
  paint: Paint;
  /** Points. */
  width: number;
  /** Dash pattern in points, or empty for a solid line. */
  dash: readonly number[];
}

/** A filled and/or stroked outline. `d` is an SVG path string in slide points. */
export interface PathItem {
  kind: 'path';
  d: string;
  fill: Paint | null;
  stroke: Stroke | null;
  /** Arrow heads at the start and end of open paths, drawn filled in the stroke paint. */
  heads?: readonly string[];
}

export interface FontSpec {
  /** CSS font-family list, most wanted first. */
  family: string;
  /** Points. */
  size: number;
  bold: boolean;
  italic: boolean;
}

/** One piece of text on one line, already placed: `x` is the left of the piece, `y` its baseline. */
export interface TextItem {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  font: FontSpec;
  paint: Paint;
  /** Width the layout measured (pt); back ends draw at the natural width. */
  width: number;
  rtl: boolean;
  underline: boolean;
  strike: boolean;
  /** Extra space between letters (pt). */
  letterSpacing: number;
}

export interface ImageItem {
  kind: 'image';
  /** Package part of the image (key of `Scene.images`). */
  part: string;
  /** Where the visible part of the image is drawn (pt). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Visible share of the source image, each 0 to 1 from that edge (a crop). */
  crop: { l: number; t: number; r: number; b: number };
  alpha: number;
  /** `tile`: repeat at the image's own size inside the box. */
  tile: boolean;
}

/** A group of items with a transform and an optional clip outline (its own coordinates). */
export interface GroupItem {
  kind: 'group';
  transform: Matrix | null;
  /** SVG path the items are clipped to, or null. */
  clip: string | null;
  /** Shape id the items came from (for hit tests and debugging); null for structure. */
  shapeId: string | null;
  items: DrawItem[];
}

export type DrawItem = PathItem | TextItem | ImageItem | GroupItem;

export interface SceneImage {
  part: string;
  mime: string;
  bytes: Uint8Array;
}

/** What the renderer could not draw faithfully, and why. Never an error: the slide still draws. */
export interface RenderNote {
  shapeId: string | null;
  kind: 'skipped' | 'approximated';
  reason: string;
}

/** A text block as laid out (for comparisons and the AI's structure list). */
export interface TextBlock {
  shapeId: string;
  /** Box of the drawn lines (pt, before the shape's rotation). */
  x: number;
  y: number;
  w: number;
  h: number;
  lines: number;
  text: string;
}

export interface Scene {
  slideIndex: number;
  /** Slide size in points. */
  width: number;
  height: number;
  background: Paint | null;
  /** Background picture, drawn over `background` when present. */
  backgroundImage: ImageItem | null;
  items: DrawItem[];
  /** Image bytes the items refer to, by part. */
  images: ReadonlyMap<string, SceneImage>;
  notes: RenderNote[];
  textBlocks: TextBlock[];
}
