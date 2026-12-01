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
