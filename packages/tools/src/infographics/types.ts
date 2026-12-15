/** The infographic styles, in gallery order. */
export const LAYOUT_IDS = [
  'process',
  'timeline',
  'comparison',
  'kpi',
  'cycle',
  'funnel',
  'pyramid',
  'hub',
  'roadmap',
  'list',
] as const;
export type LayoutId = (typeof LAYOUT_IDS)[number];

/** One point of the infographic, mapped from the slide's own text. */
export interface InfoItem {
  /** Short heading (the slide's words, or a short label the AI wrote). */
  label: string;
  /** The slide's text for this point (verbatim). */
  detail: string;
  /** A number or date from the slide's text (KPI value, timeline date); '' for none. */
  value: string;
  /** Comparison: left (0) or right (1) column. */
  group: 0 | 1;
  /** Paragraph ids of the slide the item comes from. */
  source: string[];
  /** The user changed the text by hand in the review. */
  edited?: boolean;
}

/** What gets built: the slide, the style and the mapped items. */
export interface InfoPlan {
  slide: number;
  layout: LayoutId;
  items: InfoItem[];
  /** Comparison column headings. */
  groupTitles: [string, string];
  /** Hub centre text. */
  centre: string;
}

/** A rectangle in EMU. */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How the shapes are coloured and written. */
export interface InfoStyle {
  /** `shades`: one accent in shades (default); `accents`: the theme's accents in turn. */
  palette: 'shades' | 'accents';
  /** Mirror the layout and write right to left (Arabic, Hebrew). */
  rtl: boolean;
  /** Theme font names used to measure text (headings, body). */
  fonts: { major?: string | undefined; minor?: string | undefined };
  /** Theme colours (name → RRGGBB) used to pick readable text on fills; null: assume Office. */
  colours: ReadonlyMap<string, string> | null;
  /** Language tag of the text. */
  lang: string;
}

/** A style of the gallery. */
export interface LayoutDef {
  id: LayoutId;
  name: string;
  /** One line for the gallery. */
  blurb: string;
  min: number;
  max: number;
  /** What the items carry: a number or date value, two groups, a centre text. */
  uses: { value?: 'number' | 'date'; groups?: true; centre?: true };
}

export const LAYOUTS: Readonly<Record<LayoutId, LayoutDef>> = {
  process: {
    id: 'process',
    name: 'Process steps',
    blurb: 'Numbered steps in order',
    min: 3,
    max: 6,
    uses: {},
  },
  timeline: {
    id: 'timeline',
    name: 'Timeline',
    blurb: 'Dated points on a line',
    min: 3,
    max: 6,
    uses: { value: 'date' },
  },
  comparison: {
    id: 'comparison',
    name: 'Comparison',
    blurb: 'Two columns side by side',
    min: 2,
    max: 10,
    uses: { groups: true },
  },
  kpi: {
    id: 'kpi',
    name: 'KPI cards',
    blurb: 'Big numbers with a label',
    min: 2,
    max: 4,
    uses: { value: 'number' },
  },
  cycle: {
    id: 'cycle',
    name: 'Cycle',
    blurb: 'Steps that repeat in a loop',
    min: 3,
    max: 6,
    uses: {},
  },
  funnel: {
    id: 'funnel',
    name: 'Funnel',
    blurb: 'Stages that narrow down',
    min: 3,
    max: 5,
    uses: {},
  },
  pyramid: {
    id: 'pyramid',
    name: 'Pyramid',
    blurb: 'Levels that build on each other',
    min: 3,
    max: 5,
    uses: {},
  },
  hub: {
    id: 'hub',
    name: 'Hub and spoke',
    blurb: 'One idea with its parts around it',
    min: 3,
    max: 6,
    uses: { centre: true },
  },
  roadmap: {
    id: 'roadmap',
    name: 'Roadmap',
    blurb: 'Phases ahead, with dates',
    min: 3,
    max: 5,
    uses: { value: 'date' },
  },
  list: {
    id: 'list',
    name: 'Numbered list',
    blurb: 'Clean numbered points',
    min: 2,
    max: 8,
    uses: {},
  },
};
