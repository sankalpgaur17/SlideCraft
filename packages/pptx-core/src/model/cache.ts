import type { SlideModel } from './shapes.js';
import type { PlaceholderChain } from './placeholders.js';
import type { ParagraphContext } from './text-chain.js';
import type { StyleList, TableInfo } from './tables.js';
import type {
  ColourMap,
  Fill,
  Resolved,
  ResolvedParagraph,
  ResolvedRun,
  ResolvedShape,
  Shape,
  Theme,
} from './types.js';

const readOnly = (): never => {
  throw new TypeError('This map is read-only');
};

/** A Map that throws on any mutation and is frozen, so callers cannot corrupt cached values. */
export function frozenMap<K, V>(source: Iterable<readonly [K, V]>): ReadonlyMap<K, V> {
  const m = new Map<K, V>(source);
  m.set = readOnly;
  m.delete = readOnly;
  m.clear = readOnly;
  return Object.freeze(m);
}

/** Deep-ish freeze of a parsed theme (its maps and lists; XML elements stay live). */
export function freezeTheme(t: Theme): Theme {
  const fonts = (f: Theme['major']): Theme['major'] =>
    Object.freeze({ ...f, scripts: frozenMap(f.scripts) });
  return Object.freeze({
    ...t,
    colours: frozenMap(t.colours),
    major: fonts(t.major),
    minor: fonts(t.minor),
    fillStyles: Object.freeze([...t.fillStyles]),
    lineStyles: Object.freeze([...t.lineStyles]),
    bgFillStyles: Object.freeze([...t.bgFillStyles]),
  });
}

/**
 * Every per-deck cache in one place. `reset()` drops all derived values at once: any edit
 * invalidates the resolved values, and part-scoped work is limited to the XML-derived views.
 */
export class DeckCache {
  themes = new Map<string, Theme | null>();
  colourMaps = new Map<string, ColourMap>();
  /** Shape trees of layouts and masters, by part name. */
  partModels = new Map<string, SlideModel>();
  /** Shape trees of slides, by 1-based index. */
  slideModels = new Map<number, SlideModel>();
  notes = new Map<number, string | null>();
  phChains = new WeakMap<Shape, PlaceholderChain>();
  paraContexts = new Map<string, ParagraphContext>();
  runs = new Map<string, ResolvedRun>();
  paragraphs = new Map<string, ResolvedParagraph>();
  shapes = new Map<string, ResolvedShape>();
  cellFills = new Map<string, Resolved<Fill>>();
  fontInheritors = new Map<string, string[]>();
  backgrounds = new Map<number, Resolved<Fill>>();
  tables = new WeakMap<Shape, TableInfo | null>();
  /** `undefined`: not loaded yet; `null`: the deck has no usable table styles part. */
  styleList: StyleList | null | undefined = undefined;

  /** Drops the resolved values only; shape trees, themes and colour maps stay. */
  resetResolved(): void {
    this.paraContexts = new Map();
    this.runs = new Map();
    this.paragraphs = new Map();
    this.shapes = new Map();
    this.cellFills = new Map();
    this.fontInheritors = new Map();
    this.backgrounds = new Map();
  }

  reset(): void {
    this.themes = new Map();
    this.colourMaps = new Map();
    this.partModels = new Map();
    this.slideModels = new Map();
    this.notes = new Map();
    this.phChains = new WeakMap();
    this.paraContexts = new Map();
    this.runs = new Map();
    this.paragraphs = new Map();
    this.shapes = new Map();
    this.cellFills = new Map();
    this.fontInheritors = new Map();
    this.backgrounds = new Map();
    this.tables = new WeakMap();
    this.styleList = undefined;
  }
}
