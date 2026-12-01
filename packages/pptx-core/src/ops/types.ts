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
    };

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
  /** Run ids whose font the change affects (computed before the `apply` call). */
  targets: string[];
}
