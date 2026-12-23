/** Font slot of a run: `a:latin`, `a:ea` or `a:cs`. */
export type FontSlot = 'latin' | 'eastAsian' | 'complexScript';

/** Where a font is defined: a run itself, or a style level that runs inherit from. */
export type FontTarget =
  | { kind: 'run'; id: string }
  | {
      kind: 'level';
      part: string;
      /** Child-index path (among all `children`) from the part's root to the holder element. */
      path: number[];
      owner:
        | 'shapeListStyle'
        | 'layout'
        | 'master'
        | 'masterTextStyle'
        | 'presentationDefault'
        | 'shapeStyle'
        | 'tableStyle';
      /** List level 0-8 when the holder sits inside `a:lvlNpPr`; otherwise null. */
      level: number | null;
    };

/** Theme font collection: `a:majorFont` (headings) or `a:minorFont` (body). */
export type FontCollection = 'major' | 'minor';

/** Theme colour slots of `a:clrScheme`. */
export type ThemeColourName =
  | 'dk1'
  | 'lt1'
  | 'dk2'
  | 'lt2'
  | 'accent1'
  | 'accent2'
  | 'accent3'
  | 'accent4'
  | 'accent5'
  | 'accent6'
  | 'hlink'
  | 'folHlink';

/** A colour to write: a theme colour (`dk1`…, or a mapped name `tx1`, `bg1`, `tx2`, `bg2`) or sRGB. */
export type ColourSpec = { scheme: string } | { srgb: string };

/** What `setColour` recolours: a run's text, a shape's fill or a shape's outline. */
export type ColourTarget =
  | { kind: 'runText'; id: string }
  | { kind: 'shapeFill'; id: string }
  | { kind: 'shapeLine'; id: string };

/** Picture crop in 1/1000 % of the image (OOXML `a:srcRect`; 100000 = 100 %). */
export interface SrcRect {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** A schema-validated change proposed by a tool or the AI; applied by an edit session. */
export type Operation =
  | {
      op: 'setFontRef';
      target: FontTarget;
      slot: FontSlot;
      /** A font name or a theme reference (`+mj-lt`, `+mn-ea` …). */
      typeface: string;
    }
  | {
      op: 'setThemeFont';
      /** Theme part name, e.g. `/ppt/theme/theme1.xml`. */
      theme: string;
      collection: FontCollection;
      slot: FontSlot;
      typeface: string;
    }
  | {
      op: 'setThemeScriptFont';
      theme: string;
      collection: FontCollection;
      /** ISO 15924 script code of the `a:font` entry, e.g. `Deva`. */
      script: string;
      typeface: string;
    }
  | {
      op: 'setFontSize';
      /** A run, or a style level (`a:rPr`/`a:defRPr` holder) that runs inherit from. */
      target: FontTarget;
      /** Points, 1-400 (written in hundredths). */
      size: number;
    }
  | {
      op: 'setColour';
      target: ColourTarget;
      colour: ColourSpec;
      /** Keep the old colour's transforms (`lumMod`, `alpha` …); default false. */
      keepTransforms?: boolean;
    }
  | {
      op: 'setThemeColours';
      theme: string;
      colours: Partial<Record<ThemeColourName, string>>;
    }
  | {
      op: 'setShapeBounds';
      id: string;
      /** Slide coordinates in EMU; omitted values stay. */
      x?: number;
      y?: number;
      cx?: number;
      cy?: number;
    }
  | {
      /** Moves a picture, or a shape filled with a picture of its own, and sets its crop. */
      op: 'setPictureFit';
      id: string;
      /** Slide coordinates in EMU. */
      bounds: { x: number; y: number; cx: number; cy: number };
      /** New crop; `null` removes the crop; omitted keeps it. */
      srcRect?: SrcRect | null;
    }
  | {
      op: 'replaceText';
      runId: string;
      /** UTF-16 offsets into the run's text, `from` <= `to`. */
      from: number;
      to: number;
      text: string;
    }
  | {
      op: 'replaceInParagraph';
      paragraphId: string;
      /** UTF-16 offsets into the paragraph's text (runs joined; a line break counts as one character). */
      start: number;
      end: number;
      text: string;
    }
  | {
      /** Replace text in a notes-slide or chart-title paragraph (see `Deck.notesParagraphs`). */
      op: 'replaceInPartParagraph';
      part: string;
      /** Child-index path from the part root to the `a:p` element. */
      path: number[];
      start: number;
      end: number;
      text: string;
    }
  | {
      /**
       * Sets (or with null removes) a shape's alt text (`descr`); its title stays. `decorative`
       * true marks it decorative (the `adec:decorative` extension; `text` must then be null),
       * false clears the mark, omitted leaves it.
       */
      op: 'setAltText';
      id: string;
      text: string | null;
      decorative?: boolean;
    }
  | {
      /**
       * Creates or replaces a slide's speaker notes. Lines (`\n`) become paragraphs formatted
       * like the notes' first text; a notes page (and a notes master, when the deck has none) is
       * created when the slide has none. Empty text clears the notes.
       */
      op: 'setNotes';
      /** 1-based slide index. */
      slide: number;
      text: string;
      /** Language of new runs when there is no existing notes text to copy formatting from. */
      lang?: string;
    }
  | {
      /**
       * Replaces the whole text of one slide paragraph. New text takes the formatting of the
       * paragraph's first plain text run; link runs and fields are kept where their text is still
       * found verbatim, in order (else the operation is refused); `\n` becomes a line break.
       */
      op: 'replaceParagraphText';
      paragraphId: string;
      text: string;
    }
  | {
      /** Sets the shape's shrink-on-overflow fit (`a:normAutofit`), or with null removes it. */
      op: 'setTextFit';
      id: string;
      fit: TextFit | null;
    }
  | {
      /**
       * Sets a slide paragraph's reading direction (`a:pPr@rtl`; right-to-left for Arabic or
       * Hebrew text). Its alignment and other properties stay.
       */
      op: 'setParagraphRtl';
      paragraphId: string;
      rtl: boolean;
    }
  | {
      /**
       * Sets layout properties of one slide paragraph on its own `a:pPr`: alignment, left
       * margin and first-line indent (EMU), space before and after (points). Others stay.
       */
      op: 'setParagraphProps';
      paragraphId: string;
      alignment?: 'l' | 'ctr' | 'r' | 'just';
      marginLeft?: number;
      indent?: number;
      spaceBeforePt?: number;
      spaceAfterPt?: number;
    }
  | {
      /**
       * Sets a slide paragraph's own alignment, left margin, first-line indent, line spacing
       * and space before/after (`a:pPr`); omitted values stay. At least one must be set.
       */
      op: 'setParagraphFormat';
      paragraphId: string;
      alignment?: 'l' | 'ctr' | 'r' | 'just';
      /** EMU, 0 to 51206400 (56 in). */
      marginLeft?: number;
      /** First-line indent in EMU, -51206400 to 51206400 (negative: a hanging indent). */
      indent?: number;
      /** Percent of single spacing, 50 to 300. */
      lineSpacing?: number;
      /** Points, 0 to 200. */
      spaceBefore?: number;
      spaceAfter?: number;
    }
  | { op: 'deleteShape'; id: string }
  | {
      op: 'setFooterElements';
      /** 1-based slide indexes. */
      slides: number[];
      /** true adds a slide-number placeholder where missing; false removes it; omitted leaves it. */
      slideNumber?: boolean;
      /** A string sets (adds) the footer text; null removes the footer; omitted leaves it. */
      footerText?: string | null;
      /** true adds a date placeholder where missing; false removes it; omitted leaves it. */
      date?: boolean;
      /** Do not add elements to title slides (removals still apply). Default false. */
      skipTitleSlides?: boolean;
    }
  | {
      /**
       * Changes the slide size (`p:sldSz`) and rescales every slide layout and master to it:
       * placeholders stretch to the new proportions, full-width (or full-height) bars stretch
       * along that axis, everything else keeps its size and is re-centred (see `resizedBounds`).
       * Stretched picture fills of layout and master shapes, and background pictures of slides,
       * layouts and masters, are cropped evenly so they keep their proportions (`cropForAspect`;
       * tiled fills and theme backgrounds are left as they are).
       * Shapes on slides are not moved; tools move them with `setShapeBounds`/`setPictureFit`.
       */
      op: 'setSlideSize';
      /** EMU, 1 in to 56 in. */
      cx: number;
      cy: number;
    }
  | {
      /**
       * Turns a text box (non-placeholder `p:sp` on a slide) into a placeholder of its slide's
       * layout, keeping its own position and its text-box insets, anchoring and autofit.
       */
      op: 'setPlaceholder';
      id: string;
      type: PlaceholderBinding;
    }
  | {
      /**
       * Appends the paragraphs of the other text boxes to the first, in order, removes the
       * others and gives the first box the union of their bounds.
       */
      op: 'mergeTextBoxes';
      /** Shape ids on one slide; the first one is kept. */
      ids: string[];
    }
  | { op: 'setLang'; runId: string; /** BCP 47 tag, e.g. `en-US`. */ lang: string }
  | {
      op: 'setRunStyle';
      runId: string;
      /** Omitted values stay. */
      bold?: boolean;
      italic?: boolean;
    }
  | {
      /** Sets or clears the table's header-row flag (`a:tblPr@firstRow`). */
      op: 'setTableHeader';
      id: string;
      firstRow: boolean;
    }
  | {
      /**
       * Draws native, editable shapes on top of a slide (after every existing shape): preset
       * shapes, lines and text boxes with theme colours and theme fonts, optionally in one group
       * (identity child transform). New `cNvPr` ids follow the slide's largest.
       */
      op: 'addShapes';
      /** 1-based slide index. */
      slide: number;
      /** Wrap the shapes in one group with this name and alt text; null: loose shapes. */
      group: { name: string; altText?: string } | null;
      shapes: DrawShape[];
      /** 1-based slide master (`Deck.masterParts`): draw there instead of on the slide. */
      master?: number;
    }
  | {
      /**
       * Adds a picture (a PNG or JPEG kept as it is) as a native picture shape on top of a
       * slide, or on a slide master. New `cNvPr` ids follow the largest of the shape tree.
       */
      op: 'addPicture';
      /** 1-based slide index (ignored when `master` is set; pass 1). */
      slide: number;
      /** 1-based slide master (`Deck.masterParts`): add there instead of on the slide. */
      master?: number;
      name: string;
      altText: string;
      /** Slide coordinates in EMU. */
      bounds: { x: number; y: number; cx: number; cy: number };
      image: { bytes: Uint8Array; contentType: 'image/png' | 'image/jpeg' };
      /** Opacity percent 1-100 (`a:alphaModFix`); omitted: opaque. */
      opacity?: number;
    }
  | ({
      /**
       * Adds a native, editable chart (`p:graphicFrame` + chart part + embedded workbook, so
       * "Edit data" works) on top of a slide at the given bounds. Series colours follow the
       * theme accents; text uses the theme body font at 12 pt or more.
       */
      op: 'createChart';
      /** 1-based slide index. */
      slide: number;
      /** Slide coordinates in EMU. */
      bounds: { x: number; y: number; cx: number; cy: number };
    } & ChartSpec);

/** Preset geometries `addShapes` draws (`textBox`: a plain text box; `line`: a straight line). */
export const DRAW_GEOMETRIES = [
  'rect',
  'roundRect',
  'ellipse',
  'triangle',
  'trapezoid',
  'chevron',
  'homePlate',
  'line',
  'textBox',
] as const;
export type DrawGeometry = (typeof DRAW_GEOMETRIES)[number];

/** A theme colour (`accent1`, `tx1`, `lt1` ...) with optional luminance and alpha changes (percent). */
export interface DrawColour {
  scheme: string;
  /** Luminance multiplied by this percent (`a:lumMod`), 0-100. */
  lumMod?: number;
  /** Luminance raised by this percent (`a:lumOff`), 0-100. */
  lumOff?: number;
  /** Opacity percent (`a:alpha`), 0-100. */
  alpha?: number;
}

export interface DrawLine {
  colour: DrawColour;
  /** EMU (12700 = 1 pt). */
  width: number;
  dash?: 'solid' | 'dash' | 'sysDot';
  /** Arrow head at the end of a line. */
  tailEnd?: 'none' | 'triangle' | 'oval';
}

export interface DrawParagraph {
  /** Plain text; `\n` becomes a line break. */
  text: string;
  /** Points. */
  size: number;
  bold?: boolean;
  colour: DrawColour;
  align?: 'l' | 'ctr' | 'r';
  /** Theme font collection: headings (`major`) or body (`minor`, default). */
  font?: 'major' | 'minor';
  /** Right-to-left reading direction (Arabic, Hebrew). */
  rtl?: boolean;
  /** Space after the paragraph in points (default 0). */
  spaceAfter?: number;
}

export interface DrawText {
  paragraphs: DrawParagraph[];
  /** Vertical anchor (default `t`). */
  anchor?: 't' | 'ctr' | 'b';
  /** Insets in EMU (default 0.05 in left/right, 0.025 in top/bottom like PowerPoint). */
  insets?: { l: number; t: number; r: number; b: number };
  /** Language tag of the runs (default `en-US`). */
  lang?: string;
}

/** One shape `addShapes` draws. */
export interface DrawShape {
  name: string;
  geometry: DrawGeometry;
  /** Slide coordinates in EMU; a line runs from the top-left to the bottom-right corner (flips turn it). */
  bounds: { x: number; y: number; cx: number; cy: number };
  /** Degrees clockwise. */
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
  /** Preset adjust values (`a:gd` `val`), e.g. `{ adj: 50000 }`. */
  adjust?: Record<string, number>;
  /** Solid theme fill; null or omitted: no fill. */
  fill?: DrawColour | null;
  /** Outline; null or omitted: no line (lines need one). */
  line?: DrawLine | null;
  text?: DrawText;
}

/** Chart types `createChart` writes. */
export type ChartType = 'bar' | 'column' | 'line' | 'pie';

/** What a chart shows: the data exactly as given (numbers are written unchanged). */
export interface ChartSpec {
  chartType: ChartType;
  /** Bar and column charts: side by side (default) or stacked. */
  grouping?: 'clustered' | 'stacked';
  /** Chart title; omitted or null: no title. */
  title?: string | null;
  categories: string[];
  /** Each series has one value per category. A pie chart has exactly one series. */
  series: Array<{ name: string; values: number[] }>;
  /** Excel number format of the values (axis, labels and workbook cells); default `General`. */
  numberFormat?: string;
  /** Alt text (`descr`) of the chart frame. */
  altText?: string;
}

/** Shrink-on-overflow fit: percentages (`fontScale` 1-100, `lnSpcReduction` 0-50). */
export interface TextFit {
  fontScale: number;
  lnSpcReduction?: number;
}

/** Placeholder types `setPlaceholder` can bind a text box to. */
export type PlaceholderBinding = 'title' | 'ctrTitle' | 'subTitle' | 'body';

/** One applied operation, as returned by `EditSession.apply`. */
export interface ChangeRecord {
  /** `c1`, `c2` … in application order, unique within the session. */
  id: string;
  /** Index of the operation in its `apply` call. */
  opIndex: number;
  op: Operation;
  part: string;
  /** Child-index path from the part root to the edited element. */
  path: number[];
  /** Serialised XML of the edited element before and after the change. */
  before: string;
  after: string;
  /** Human-readable description of the change. */
  summary: string;
  /**
   * Model ids the change affects, computed before the `apply` call: run ids for font, size,
   * text and run colour changes; shape ids for shape changes; empty for theme colours.
   */
  targets: string[];
  /** What the change could not do or did on the side (e.g. a connector left in place). */
  notes: string[];
}
