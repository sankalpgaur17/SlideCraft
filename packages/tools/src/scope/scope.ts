import type { DeckChange, DeckDiff } from './diff.js';

/**
 * Property classes. A single-purpose tool declares exactly the classes it may touch; only
 * Make it professional combines several (the union of its steps, each one verified and fit-gated).
 * Patterns are facet names from `diffDecks`; `*` matches anything (also dots).
 */
export const CLASS = {
  /** Typeface names (latin, east asian, complex script, symbol) and the theme font scheme. */
  typeface: ['*.run.font', 'theme.fonts'],
  /** Font sizes and text autofit settings. */
  size: ['*.run.size', '*.body.autofit'],
  /** Colours: text, fills, lines, table cell fills, backgrounds, theme colours. */
  colour: [
    '*.run.colour',
    '*.shape.fill',
    '*.shape.line',
    '*.table.cell',
    '*.background',
    '*.colourMap',
    'theme.colours',
  ],
  /** Position, size and rotation of shapes. */
  geometry: ['*.shape.move', '*.shape.resize', '*.shape.rotate'],
  /** Paragraph spacing, alignment, indents, bullets, direction. */
  paragraph: ['*.para.*'],
  /** Paragraph spacing only. */
  spacing: ['*.para.spacing'],
  /** The words of paragraphs and table cells. */
  text: ['*.text.content'],
  /** Bold, italic, underline, spacing of letters, language tags, links of runs. */
  runStyle: ['*.run.style', '*.run.lang', '*.run.link'],
  /** Shapes added to or removed from slides, layouts or masters. */
  shapes: ['*.shape.added', '*.shape.removed'],
  /** Which placeholder a shape is bound to. */
  placeholder: ['*.shape.placeholder'],
  /** Picture cropping and fitting. */
  pictureFit: ['*.picture.crop', '*.picture.fit'],
  /** Picture files and their references. */
  media: [
    'part.changed.media',
    'part.added.media',
    'part.removed.media',
    '*.picture.image',
    '*.picture.other',
  ],
  /** Speaker notes. */
  notes: ['notes.*', 'notesMaster.*', 'part.*.notes', 'part.*.notesMaster', '*.relation'],
  /** Alternative text. */
  alt: ['*.shape.alt'],
  /** Slide size and the geometry that follows it. */
  slideSize: ['presentation.slideSize'],
} as const;

type Pattern = string;

export interface ToolScope {
  /** Tool key (`fixFonts`), or `tool:variant` for option-dependent scopes. */
  id: string;
  /** What the tool is meant to change, in one plain line. */
  summary: string;
  /** Facet patterns the tool may produce. Anything else is a violation. */
  allow: readonly Pattern[];
  /**
   * Facets that may only touch certain shapes (`ph:ftr` footer placeholders, `ph:sldNum`, …): a
   * change matching `facets` on any other shape is a violation.
   */
  restrict?: ReadonlyArray<{ facets: readonly Pattern[]; shapes: readonly string[] }>;
  /** Why the scope is wider than the one-line summary, where it is. */
  note?: string;
}

const flat = (...groups: ReadonlyArray<readonly string[]>): string[] =>
  groups.flatMap((g) => [...g]);

const FOOTER_SHAPES = ['ph:ftr', 'ph:sldNum', 'ph:dt'];

/** A fixer's output text and every other change must stay inside its own classes. */
export const SCOPES: Record<string, ToolScope> = {
  fixFonts: {
    id: 'fixFonts',
    summary: 'Typeface names only (run fonts and the theme font scheme); never sizes.',
    allow: flat(CLASS.typeface),
  },
  fixFontSizes: {
    id: 'fixFontSizes',
    summary: 'Font sizes only (and text autofit); never typefaces.',
    allow: flat(CLASS.size),
  },
  fixColours: {
    id: 'fixColours',
    summary: 'Colours and theme colours as planned; nothing else.',
    allow: flat(CLASS.colour),
  },
  fixAlignment: {
    id: 'fixAlignment',
    summary: 'Shape offsets and extents, and paragraph spacing.',
    allow: flat(CLASS.geometry, CLASS.spacing),
  },
  fixStretchedImages: {
    id: 'fixStretchedImages',
    summary: 'Picture crops and fit (and the picture shape extent that goes with them).',
    allow: flat(CLASS.pictureFit, CLASS.geometry),
  },
  fixFooter: {
    id: 'fixFooter',
    summary: 'Footer, slide number and date placeholders only.',
    allow: flat(CLASS.shapes, CLASS.geometry, CLASS.text, CLASS.placeholder, CLASS.paragraph, [
      '*.run.*',
      '*.shape.name',
      '*.shape.other',
      '*.shape.style',
      '*.headerFooter',
      '*.body.*',
    ]),
    restrict: [
      {
        facets: flat(CLASS.shapes, CLASS.geometry, CLASS.text, CLASS.placeholder, CLASS.paragraph, [
          '*.run.*',
          '*.shape.name',
          '*.shape.other',
          '*.shape.style',
          '*.body.*',
        ]),
        shapes: FOOTER_SHAPES,
      },
    ],
  },
  convertSlideSize: {
    id: 'convertSlideSize',
    summary: 'Slide size, and the geometry, picture crops and text size that follow from it.',
    allow: flat(CLASS.slideSize, CLASS.geometry, CLASS.pictureFit, CLASS.size, CLASS.spacing, [
      '*.background',
      '*.body.insets',
      '*.shape.line',
      '*.shape.effects',
    ]),
    note: 'Text, line widths and insets are scaled with the slide; backgrounds are cropped.',
  },
  fixCanvaExport: {
    id: 'fixCanvaExport',
    summary: 'The listed Canva/Google fixes: font names, merged line boxes, promoted titles.',
    allow: flat(
      CLASS.typeface,
      CLASS.text,
      CLASS.shapes,
      CLASS.geometry,
      CLASS.placeholder,
      CLASS.paragraph,
      CLASS.size,
      CLASS.runStyle,
      [
        '*.shape.name',
        '*.shape.style',
        '*.shape.other',
        '*.shape.fill',
        '*.shape.line',
        '*.run.colour',
        '*.body.*',
      ],
    ),
    note: 'Merging boxes and promoting titles pins the look the text had (size, colour, spacing).',
  },
  makeProfessional: {
    id: 'makeProfessional',
    summary:
      'The union of its steps (fonts, sizes, colours, alignment, images, footer, spelling, consistency).',
    allow: flat(
      CLASS.typeface,
      CLASS.size,
      CLASS.colour,
      CLASS.geometry,
      CLASS.paragraph,
      CLASS.text,
      CLASS.shapes,
      CLASS.placeholder,
      CLASS.pictureFit,
      CLASS.runStyle,
      [
        '*.shape.name',
        '*.shape.style',
        '*.shape.other',
        '*.body.*',
        '*.headerFooter',
        '*.shape.order',
      ],
    ),
    note: 'Only tool allowed to combine classes; never theme format, media, notes, animations or slide size.',
  },
  tightenText: {
    id: 'tightenText',
    summary: 'Words of the targeted paragraphs only.',
    allow: flat(CLASS.text),
  },
  changeTone: {
    id: 'changeTone',
    summary: 'Words of the targeted paragraphs only.',
    allow: flat(CLASS.text),
  },
  betterTitles: {
    id: 'betterTitles',
    summary: 'Words of title paragraphs only.',
    allow: flat(CLASS.text),
  },
  translateDeck: {
    id: 'translateDeck',
    summary: 'Words (and notes) and the direction of translated paragraphs.',
    allow: flat(
      CLASS.text,
      ['*.para.rtl', '*.para.align', '*.run.lang', '*.body.autofit', '*.shape.alt'],
      ['notes.*'],
    ),
    note: 'Right-to-left languages flip paragraph direction and alignment; translated text that grows gets shrink-on-overflow on its own box; picture alt text is translated with the rest.',
  },
  generateAltText: {
    id: 'generateAltText',
    summary: 'Alternative text of pictures only.',
    allow: flat(CLASS.alt),
  },
  generateSpeakerNotes: {
    id: 'generateSpeakerNotes',
    summary: 'Speaker notes only (a notes page is added when a slide had none).',
    allow: flat(CLASS.notes, ['presentation.masters', 'part.added.theme']),
  },
  dataToChart: {
    id: 'dataToChart',
    summary: 'Adds charts on the targeted slides; existing content stays.',
    allow: flat(CLASS.shapes, [
      'part.added.chart',
      'part.added.embedding',
      '*.relation',
      'part.changed.docprops',
    ]),
    note: 'When a chart replaces its source table or list, that shape is removed.',
  },
  infographics: {
    id: 'infographics',
    summary: 'Adds (or replaces) one slide with drawn shapes; other slides stay.',
    allow: flat(CLASS.shapes, [
      'presentation.slides',
      'part.added.slide',
      'part.removed.slide',
      '*.relation',
      'part.changed.docprops',
    ]),
  },
  addMark: {
    id: 'addMark',
    summary: 'Adds a logo or text mark on the chosen slides (or master).',
    allow: flat(CLASS.shapes, ['part.added.media', '*.relation', '*.shape.move']),
    note: 'A shape that would sit under the mark (page numbers in a corner) may move out of its way; the report lists each move.',
  },
  checkAccessibility: {
    id: 'checkAccessibility',
    summary: 'Safe fixes only: contrast colours, language tags, table header flag.',
    allow: flat(CLASS.colour, ['*.run.lang', '*.table.style', '*.shape.alt']),
  },
  compressDeck: {
    id: 'compressDeck',
    summary: 'Picture bytes only; no structural change.',
    allow: flat(CLASS.media, [
      'part.changed.docprops',
      'part.removed.docprops',
      'part.removed.orphan',
    ]),
    note: 'Re-encoded pictures can change file type, so part names and picture references change; a thumbnail identical to a picture is stored once with it.',
  },
  'compressDeck:removeUnused': {
    id: 'compressDeck:removeUnused',
    summary: 'Picture bytes, and (only when asked) unused layouts and pictures.',
    allow: flat(CLASS.media, [
      'part.removed.orphan',
      'part.changed.docprops',
      'part.removed.*',
      'master.layouts',
      'master.relation',
      'presentation.masters',
    ]),
  },
  cleanFile: {
    id: 'cleanFile',
    summary:
      'Removes only the categories chosen (notes, comments, metadata, macros, hidden slides, links, unused layouts).',
    allow: flat(
      ['part.removed.*', 'part.changed.docprops', 'part.changed.comments', '*.relation'],
      [
        'slide.run.link',
        'slide.shape.link',
        'slide.hidden',
        'slide.animation',
        'slide.other',
        'presentation.slides',
        'presentation.masters',
        'presentation.sections',
        'presentation.other',
        'master.layouts',
        'part.changed.other',
      ],
    ),
    note: 'Controls (ActiveX) are removed by default; slide jump links to removed slides go with them (also in Split).',
  },
  splitDeck: {
    id: 'splitDeck',
    summary: 'Keeps the chosen slides exactly as they were.',
    allow: [
      'part.removed.*',
      '*.run.link',
      '*.shape.link',
      'part.changed.docprops',
      'presentation.slides',
      'presentation.sections',
      'presentation.masters',
      'presentation.other',
      'master.layouts',
      '*.relation',
    ],
  },
  mergeDecks: {
    id: 'mergeDecks',
    summary: 'The first deck stays as it was; the others are appended.',
    allow: [
      '*.picture.image',
      'part.removed.media',
      'part.removed.other',
      'part.changed.comments',
      'slide.other',
      'part.added.*',
      'part.changed.docprops',
      'presentation.slides',
      'presentation.sections',
      'presentation.masters',
      'presentation.other',
      'master.layouts',
      '*.relation',
    ],
    note: 'Identical pictures of the first deck are stored once with the appended decks; macros and controls cannot be carried into a merged .pptx.',
  },
};

export const scopeOf = (tool: string, variant?: string): ToolScope | undefined =>
  (variant ? SCOPES[`${tool}:${variant}`] : undefined) ?? SCOPES[tool];

const re = (p: string): RegExp =>
  new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);

const compiled = new WeakMap<readonly string[], RegExp[]>();
const matchers = (ps: readonly string[]): RegExp[] => {
  let c = compiled.get(ps);
  if (!c) {
    c = ps.map(re);
    compiled.set(ps, c);
  }
  return c;
};

export const matches = (facet: string, patterns: readonly string[]): boolean =>
  matchers(patterns).some((r) => r.test(facet));

export interface ScopeViolation {
  change: DeckChange;
  reason: 'facet' | 'shape' | 'slide';
}

export interface ScopeCheck {
  ok: boolean;
  /** At most 50 examples. */
  violations: ScopeViolation[];
  /** Violating changes per facet. */
  counts: Record<string, number>;
  /** One plain sentence for the user when not ok. */
  message: string;
}

export interface ScopeOptions {
  /** 1-based slides the tool was asked to work on; changes on other slides are violations. */
  slides?: readonly number[];
}

/** Returns the changes of `diff` that fall outside `scope`. */
export function checkScope(
  diff: DeckDiff,
  scope: ToolScope,
  options: ScopeOptions = {},
): ScopeCheck {
  const violations: ScopeViolation[] = [];
  const counts: Record<string, number> = {};
  const slides = options.slides ? new Set(options.slides) : undefined;
  const bump = (v: ScopeViolation): void => {
    counts[v.change.facet] = (counts[v.change.facet] ?? 0) + 1;
    if (violations.length < 50) violations.push(v);
  };
  const listedFacets = new Map<string, number>();
  for (const c of diff.changes) {
    listedFacets.set(c.facet, (listedFacets.get(c.facet) ?? 0) + 1);
    if (!matches(c.facet, scope.allow)) {
      bump({ change: c, reason: 'facet' });
      continue;
    }
    const r = scope.restrict?.find((x) => matches(c.facet, x.facets));
    if (r && c.shapeKind !== undefined && !r.shapes.includes(c.shapeKind)) {
      bump({ change: c, reason: 'shape' });
      continue;
    }
    if (slides && c.slide !== undefined && !slides.has(c.slide))
      bump({ change: c, reason: 'slide' });
  }
  // changes beyond the listed cap are counted by facet only
  for (const [facet, n] of Object.entries(diff.byFacet)) {
    const extra = n - (listedFacets.get(facet) ?? 0);
    if (extra > 0 && !matches(facet, scope.allow)) counts[facet] = (counts[facet] ?? 0) + extra;
  }
  const ok = Object.keys(counts).length === 0;
  return {
    ok,
    violations,
    counts,
    message: ok
      ? ''
      : `This change would have touched more than ${scope.summary.replace(/\.$/, '').toLowerCase()}, so your file was left as it was.`,
  };
}
