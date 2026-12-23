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
  'chevrons',
  'staircase',
  'zigzag',
  'vtimeline',
  'numberedCards',
  'featureGrid',
  'matrix',
  'swot',
  'venn',
  'prosCons',
  'beforeAfter',
  'org',
  'pillars',
  'target',
  'stack',
  'bars',
  'progress',
  'bigNumber',
  'numberRow',
  'checklist',
  'agenda',
  'takeaways',
  'quote',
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
  /** The purpose the gallery groups the style under. */
  group: LayoutGroup;
}

/** Gallery groups, in order. */
export const LAYOUT_GROUPS = [
  { id: 'process', name: 'Process' },
  { id: 'compare', name: 'Compare' },
  { id: 'numbers', name: 'Numbers' },
  { id: 'hierarchy', name: 'Hierarchy' },
  { id: 'time', name: 'Time' },
  { id: 'lists', name: 'Lists' },
] as const;
export type LayoutGroup = (typeof LAYOUT_GROUPS)[number]['id'];

export const LAYOUTS: Readonly<Record<LayoutId, LayoutDef>> = {
  process: {
    id: 'process',
    name: 'Process steps',
    blurb: 'Numbered steps in order',
    min: 3,
    max: 6,
    uses: {},
    group: 'process',
  },
  timeline: {
    id: 'timeline',
    name: 'Timeline',
    blurb: 'Dated points on a line',
    min: 3,
    max: 6,
    uses: { value: 'date' },
    group: 'time',
  },
  comparison: {
    id: 'comparison',
    name: 'Comparison',
    blurb: 'Two columns side by side',
    min: 2,
    max: 10,
    uses: { groups: true },
    group: 'compare',
  },
  kpi: {
    id: 'kpi',
    name: 'KPI cards',
    blurb: 'Big numbers with a label',
    min: 2,
    max: 4,
    uses: { value: 'number' },
    group: 'numbers',
  },
  cycle: {
    id: 'cycle',
    name: 'Cycle',
    blurb: 'Steps that repeat in a loop',
    min: 3,
    max: 6,
    uses: {},
    group: 'process',
  },
  funnel: {
    id: 'funnel',
    name: 'Funnel',
    blurb: 'Stages that narrow down',
    min: 3,
    max: 5,
    uses: {},
    group: 'hierarchy',
  },
  pyramid: {
    id: 'pyramid',
    name: 'Pyramid',
    blurb: 'Levels that build on each other',
    min: 3,
    max: 5,
    uses: {},
    group: 'hierarchy',
  },
  hub: {
    id: 'hub',
    name: 'Hub and spoke',
    blurb: 'One idea with its parts around it',
    min: 3,
    max: 6,
    uses: { centre: true },
    group: 'hierarchy',
  },
  roadmap: {
    id: 'roadmap',
    name: 'Roadmap',
    blurb: 'Phases ahead, with dates',
    min: 3,
    max: 5,
    uses: { value: 'date' },
    group: 'time',
  },
  list: {
    id: 'list',
    name: 'Numbered list',
    blurb: 'Clean numbered points',
    min: 2,
    max: 8,
    uses: {},
    group: 'lists',
  },
  chevrons: {
    id: 'chevrons',
    name: 'Chevron steps',
    blurb: 'Steps as arrows in a row',
    min: 3,
    max: 6,
    uses: {},
    group: 'process',
  },
  staircase: {
    id: 'staircase',
    name: 'Staircase',
    blurb: 'Steps that climb',
    min: 3,
    max: 6,
    uses: {},
    group: 'process',
  },
  zigzag: {
    id: 'zigzag',
    name: 'Zigzag path',
    blurb: 'Points alternating above and below a line',
    min: 3,
    max: 6,
    uses: {},
    group: 'time',
  },
  vtimeline: {
    id: 'vtimeline',
    name: 'Vertical timeline',
    blurb: 'Points on a line, left and right',
    min: 3,
    max: 6,
    uses: {},
    group: 'time',
  },
  numberedCards: {
    id: 'numberedCards',
    name: 'Numbered cards',
    blurb: 'Cards with a number each',
    min: 3,
    max: 6,
    uses: {},
    group: 'lists',
  },
  featureGrid: {
    id: 'featureGrid',
    name: 'Feature grid',
    blurb: 'A grid of short cards',
    min: 3,
    max: 6,
    uses: {},
    group: 'lists',
  },
  matrix: {
    id: 'matrix',
    name: '2 x 2 matrix',
    blurb: 'Four quadrants',
    min: 4,
    max: 4,
    uses: {},
    group: 'compare',
  },
  swot: {
    id: 'swot',
    name: 'SWOT',
    blurb: 'Strengths, weaknesses, opportunities, threats',
    min: 4,
    max: 4,
    uses: {},
    group: 'compare',
  },
  venn: {
    id: 'venn',
    name: 'Venn diagram',
    blurb: 'Overlapping circles',
    min: 2,
    max: 3,
    uses: {},
    group: 'compare',
  },
  prosCons: {
    id: 'prosCons',
    name: 'Pros and cons',
    blurb: 'Two columns with ticks and crosses',
    min: 2,
    max: 10,
    uses: { groups: true },
    group: 'compare',
  },
  beforeAfter: {
    id: 'beforeAfter',
    name: 'Before and after',
    blurb: 'Two panels with an arrow between',
    min: 2,
    max: 10,
    uses: { groups: true },
    group: 'compare',
  },
  org: {
    id: 'org',
    name: 'Org chart',
    blurb: 'One at the top, the rest below',
    min: 2,
    max: 6,
    uses: { centre: true },
    group: 'hierarchy',
  },
  pillars: {
    id: 'pillars',
    name: 'Pillars',
    blurb: 'Columns that hold one idea up',
    min: 3,
    max: 5,
    uses: { centre: true },
    group: 'hierarchy',
  },
  target: {
    id: 'target',
    name: 'Target',
    blurb: 'Circles inside circles',
    min: 3,
    max: 5,
    uses: {},
    group: 'hierarchy',
  },
  stack: {
    id: 'stack',
    name: 'Layer stack',
    blurb: 'Layers on top of each other',
    min: 3,
    max: 5,
    uses: {},
    group: 'hierarchy',
  },
  bars: {
    id: 'bars',
    name: 'Bar stats',
    blurb: 'Bars as long as their numbers',
    min: 2,
    max: 6,
    uses: { value: 'number' },
    group: 'numbers',
  },
  progress: {
    id: 'progress',
    name: 'Progress bars',
    blurb: 'Percentages filled in',
    min: 2,
    max: 6,
    uses: { value: 'number' },
    group: 'numbers',
  },
  bigNumber: {
    id: 'bigNumber',
    name: 'Big number',
    blurb: 'One number that says it all',
    min: 1,
    max: 3,
    uses: { value: 'number' },
    group: 'numbers',
  },
  numberRow: {
    id: 'numberRow',
    name: 'Number row',
    blurb: 'Big numbers in a row',
    min: 2,
    max: 5,
    uses: { value: 'number' },
    group: 'numbers',
  },
  checklist: {
    id: 'checklist',
    name: 'Checklist',
    blurb: 'Ticked points',
    min: 2,
    max: 8,
    uses: {},
    group: 'lists',
  },
  agenda: {
    id: 'agenda',
    name: 'Agenda',
    blurb: 'Numbered topics with lines between',
    min: 3,
    max: 8,
    uses: {},
    group: 'lists',
  },
  takeaways: {
    id: 'takeaways',
    name: 'Key takeaways',
    blurb: 'Callouts with an accent bar',
    min: 2,
    max: 5,
    uses: {},
    group: 'lists',
  },
  quote: {
    id: 'quote',
    name: 'Quote',
    blurb: 'One statement, large',
    min: 1,
    max: 1,
    uses: {},
    group: 'lists',
  },
};
