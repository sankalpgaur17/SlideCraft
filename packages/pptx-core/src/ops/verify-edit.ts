import { ErrorCode, PptxError } from '../errors.js';
import { loadDeck } from '../model/deck.js';
import type { Deck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import { elementOf } from '../model/shapes.js';
import { readXfrm, xfrmElementOf } from '../model/geometry.js';
import type {
  Bounds,
  Fill,
  Paragraph,
  PlaceholderType,
  Resolved,
  ResolvedRun,
  Run,
  Script,
  Shape,
} from '../model/types.js';
import type { XmlElement, XmlNode } from '../xml/tree.js';
import { partKey } from '../opc/names.js';
import { elementAtPath } from '../model/font-origin.js';
import { paragraphRuns } from '../model/part-text.js';
import type { NsView } from '../model/ns.js';
import { serializeElement } from '../xml/serialize.js';
import { crc32 } from '../zip/crc32.js';
import type { ZipEntry } from '../zip/read.js';
import { openPackage } from '../open.js';
import type { PptxPackage } from '../package.js';
import { verifyPackage } from '../verify.js';
import type { FontSlot, SrcRect, TextFit } from './types.js';
import { describeFit, fitOf } from './apply-ai.js';
import { notesBodies } from './apply-notes.js';
import { notesPartOf } from '../model/part-text.js';
import { REL_TYPE } from '../model/presentation.js';
import { relsPartFor } from '../opc/names.js';
import type { Autofit } from '../model/types.js';
import { checkAddedCharts, newChartFrames } from './verify-chart.js';
import type { ChartExpect } from './verify-chart.js';
import { checkAddedShapes } from './verify-draw.js';
import type { DrawExpect } from './verify-draw.js';

/** A slide an edit inserted (`insertSlideCopy`), see `EditExpectations.insertedSlides`. */
export interface InsertedSlide {
  /** 1-based position in the output. */
  at: number;
  /** 1-based index of the original slide it copies. */
  from: number;
  /** Shape ids (of the original slide) the copy keeps; the others are left out. */
  keep: ReadonlySet<string>;
}

/**
 * What an edit was allowed to change. Ids are the original deck's model ids. Everything not
 * declared here must stay identical (structure, text, geometry, fills, images, backgrounds and
 * every resolved paragraph and run property).
 */
export interface EditExpectations {
  /** Parts (by part name, including `.rels` parts) the edit may change. */
  allowedParts: (partName: string) => boolean;
  /** Run id → expected font per slot after the edit; every other run keeps its fonts. */
  expectedFonts?: ReadonlyMap<string, Partial<Record<FontSlot, string>>>;
  /** Run id → font size (pt) after the edit. */
  expectedSizes?: ReadonlyMap<string, number>;
  /** Run id → text colour (RRGGBB) after the edit. */
  expectedRunColours?: ReadonlyMap<string, string>;
  /** Shape id → solid fill colour (RRGGBB) after the edit. */
  expectedFillColours?: ReadonlyMap<string, string>;
  /** Shape id → solid outline colour (RRGGBB) after the edit; width and dash must stay. */
  expectedLineColours?: ReadonlyMap<string, string>;
  /**
   * Shape id → slide bounds (EMU) after the edit; omitted keys keep their value (±2 EMU, more
   * inside scaled groups). Straight connectors attached to these shapes may move and flip.
   */
  expectedBounds?: ReadonlyMap<string, Partial<Bounds>>;
  /**
   * Paragraph id → its whole text after the edit. Its runs may be split, merged or dropped, but
   * each text run must keep the formatting of one of the paragraph's original text runs, and its
   * line breaks and fields must stay in order.
   */
  expectedText?: ReadonlyMap<string, string>;
  /**
   * Notes or chart-title paragraph id (`part#path`, see `Deck.notesParagraphs`) → its text
   * after the edit. Their parts may change, but only in these paragraphs, under the same rules
   * as `expectedText`.
   */
  expectedPartText?: ReadonlyMap<string, string>;
  /** Shape id → alt text (`descr`) after the edit; every other shape keeps its alt text. */
  expectedAltText?: ReadonlyMap<string, string | null>;
  /**
   * Picture id, or id of a shape filled with a picture (its own or inherited), → crop after
   * the edit (`null`: uncropped).
   */
  expectedCrops?: ReadonlyMap<string, SrcRect | null>;
  /** Slide (1-based) → crop of its background picture after the edit (its own or inherited). */
  expectedBackgroundCrops?: ReadonlyMap<number, SrcRect>;
  /** Shapes that must be gone (with their children). */
  deletedShapes?: ReadonlySet<string>;
  /** Slides (1-based) whose slide-number, footer and date placeholders may be added, removed or changed. */
  footerMayChange?: (slideIndex: number) => boolean;
  /**
   * With `footerMayChange`: the only placeholder kinds that may change there (e.g. just
   * `sldNum` when only slide numbers were edited); all three when omitted.
   */
  footerTypes?: ReadonlySet<'sldNum' | 'ftr' | 'dt'>;
  /** Theme colours changed: colours that reference the theme compare by reference, not value. */
  themeColoursChanged?: boolean;
  /** Parts that may be missing from the output (e.g. media only deleted shapes used). */
  partMayGo?: (partName: string) => boolean;
  /** New parts (e.g. the media part of an added picture) the edit may add. */
  partMayBeAdded?: (partName: string) => boolean;
  /** Slide size after the edit (EMU); without it the size must stay. */
  expectedSlideSize?: { cx: number; cy: number };
  /** Run id → bold, italic or language after the edit. */
  expectedRunProps?: ReadonlyMap<string, RunPropsExpect>;
  /**
   * Kept text box id → ids of the boxes merged into it (these must be gone): its
   * paragraphs are its own followed by theirs, each with the same runs, text and formatting.
   */
  expectedMerges?: ReadonlyMap<string, readonly string[]>;
  /** Shape id → placeholder type after the edit; every other shape keeps its placeholder binding. */
  expectedPlaceholders?: ReadonlyMap<string, PlaceholderType>;
  /**
   * Table id → header-row flag after the edit; every other table keeps its flag. The cell fills
   * of these tables must stay.
   */
  expectedTableHeaders?: ReadonlyMap<string, boolean>;
  /**
   * Paragraph id → its whole text after `replaceParagraphText` (`\n` = line break). Line breaks
   * may change; fields and link runs must stay (same text and target, in order); paragraph
   * properties stay; each text run keeps the formatting of one of the paragraph's text runs.
   */
  expectedParagraphTexts?: ReadonlyMap<string, string>;
  /** Shape id → decorative mark after the edit; every other shape keeps its mark. */
  expectedDecorative?: ReadonlyMap<string, boolean>;
  /**
   * Slide (1-based) → its speaker notes text after the edit (paragraphs joined with `\n`).
   * Their notes pages may change (only their notes text) or be created, with a notes master and
   * its theme when the deck had none; everything else stays.
   */
  expectedNotes?: ReadonlyMap<number, string>;
  /**
   * Shape id → its own shrink-on-overflow fit after the edit (`null`: none of its own); the rest
   * of its text body settings stays, and its runs' rendered sizes may change. Every other shape
   * keeps its effective fit.
   */
  expectedFit?: ReadonlyMap<string, TextFit | null>;
  /** Slide paragraph id → its reading direction (`rtl`) after the edit; every other paragraph keeps it. */
  expectedRtl?: ReadonlyMap<string, boolean>;
  /**
   * Slide paragraph id → layout properties it has after the edit (`setParagraphProps`), as the
   * resolver reports them (`alignment`, `marginLeft`, `indent`, `spaceBefore`, `spaceAfter`);
   * its other properties stay.
   */
  expectedParagraphProps?: ReadonlyMap<string, Partial<Record<ParagraphPropKey, unknown>>>;
  /**
   * Slide (1-based) → charts added on top of it (`createChart`), in order. Their frames, chart
   * parts and workbooks are checked against the data exactly; the slide part and its
   * relationships may change; everything else on the slide stays.
   */
  expectedCharts?: ReadonlyMap<number, readonly ChartExpect[]>;
  /**
   * Output slide (1-based) → shapes drawn on it (`addShapes`), in order. They are checked
   * (group, presets, places, fills, exact text and sizes) and left out of the slide comparison.
   */
  expectedAddedShapes?: ReadonlyMap<number, readonly DrawExpect[]>;
  /**
   * Slides inserted into the output. Every original slide is compared with its counterpart one
   * to one (positions shift); an inserted slide is compared with its source less the shapes it
   * does not keep, and its notes must equal the source's. The new slide and notes parts, the
   * presentation part and its relationships may change.
   */
  insertedSlides?: readonly InsertedSlide[];
}

/** Run properties `expectedRunProps` may set. */
export interface RunPropsExpect {
  bold?: boolean;
  italic?: boolean;
  lang?: string;
}

export interface EditDifference {
  kind:
    | 'integrity'
    | 'slideCount'
    | 'shapes'
    | 'paragraphs'
    | 'runs'
    | 'text'
    | 'part'
    | 'font'
    | 'property'
    | 'notes'
    | 'hidden'
    | 'kind'
    | 'geometry'
    | 'background';
  /** Part name or model id. */
  where: string;
  detail: string;
}

export interface EditReport {
  ok: boolean;
  differences: EditDifference[];
  /** Parts whose bytes differ (or that exist in only one of the two packages). */
  changedParts: string[];
  /** Counts in the original deck. */
  counts: { slides: number; shapes: number; runs: number };
}

const SCRIPT_SLOT: Record<Script, FontSlot> = {
  Latn: 'latin',
  other: 'latin',
  Hans: 'eastAsian',
  Hant: 'eastAsian',
  Jpan: 'eastAsian',
  Hang: 'eastAsian',
  Deva: 'complexScript',
  Arab: 'complexScript',
  Hebr: 'complexScript',
  Thai: 'complexScript',
};
const SLOTS: FontSlot[] = ['latin', 'eastAsian', 'complexScript'];

/**
 * Fonts of a run as the reader sees them: each slot's resolved typeface, with the run's own
 * script slot replaced by the effective font (which follows theme script entries).
 */
export function fontView(r: ResolvedRun): Record<FontSlot, string | undefined> {
  const view: Record<FontSlot, string | undefined> = {
    latin: r.fonts.latin.value,
    eastAsian: r.fonts.eastAsian.value,
    complexScript: r.fonts.complexScript.value,
  };
  view[SCRIPT_SLOT[r.script]] = r.effectiveFont.value;
  return view;
}

interface Flat {
  shapes: Shape[];
  paragraphs: Map<string, Paragraph[]>;
}

function flatten(deck: Deck, slideIndex: number): Flat {
  const shapes: Shape[] = [];
  const paragraphs = new Map<string, Paragraph[]>();
  const walk = (list: readonly Shape[]): void => {
    for (const s of list) {
      shapes.push(s);
      const paras = [...s.paragraphs];
      for (const c of s.table?.cells ?? []) paras.push(...c.paragraphs);
      paragraphs.set(s.id, paras);
      walk(s.children);
    }
  };
  walk(deck.slides[slideIndex - 1]!.shapes);
  return { shapes, paragraphs };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const show = (v: unknown): string => (v === undefined ? 'unknown' : JSON.stringify(v));

const RUN_PROPS = [
  'size',
  'bold',
  'italic',
  'underline',
  'strike',
  'caps',
  'baseline',
  'colour',
  'highlight',
  'lang',
] as const;
const PARA_PROPS = [
  'alignment',
  'indent',
  'marginLeft',
  'lineSpacing',
  'spaceBefore',
  'spaceAfter',
  'bullet',
  'rtl',
] as const;
export type ParagraphPropKey = (typeof PARA_PROPS)[number];

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The part's archive entry while its bytes are still the original ones (not edited or added). */
function cleanEntry(pkg: PptxPackage, name: string): ZipEntry | undefined {
  const key = partKey(name);
  return pkg.dirty.has(key) ? undefined : pkg.index.get(key)?.entry;
}

/** Same bytes: told from CRC and size where they differ or the stored data is identical. */
function sameContent(a: PptxPackage, b: PptxPackage, name: string): boolean {
  const ea = cleanEntry(a, name);
  const eb = cleanEntry(b, name);
  if (ea && eb) {
    if (ea.crc32 !== eb.crc32 || ea.uncompressedSize !== eb.uncompressedSize) return false;
    if (ea.method === eb.method && equalBytes(ea.raw, eb.raw)) return true;
  }
  return equalBytes(a.getBytes(name), b.getBytes(name));
}

export function compareParts(a: PptxPackage, b: PptxPackage): string[] {
  const names = new Map<string, string>();
  for (const p of [...a.listParts(), ...b.listParts()]) names.set(p.toLowerCase(), p);
  const changed: string[] = [];
  for (const [, name] of names) {
    if (!a.hasPart(name) || !b.hasPart(name)) changed.push(name);
    else if (!sameContent(a, b, name)) changed.push(name);
  }
  return changed;
}

/** How one slide of the original is compared with its counterpart in the output. */
export interface SlideCompareOptions {
  expectedFonts?: ReadonlyMap<string, Partial<Record<FontSlot, string>>>;
  /** Original run ids whose `hyperlink` and `colour` may differ (their link was removed). */
  linkMayChange?: (runId: string) => boolean;
  /**
   * Original image parts whose bytes may differ in the output (re-encoded by Compress); a
   * picture showing one only has to still show an image.
   */
  imageMayChange?: (partName: string) => boolean;
  /**
   * The deck's presentation-wide default text style changed (Merge): a paragraph or run property
   * whose original value came from those defaults (`presentationDefault`) may differ; each such
   * difference is counted here instead of reported.
   */
  defaultsMayChange?: { count: number };
  /** Original shapes that may be missing from the output (with their children), e.g. zooms to removed slides. */
  shapeMayGo?: (shape: Shape) => boolean;
  expectedSizes?: ReadonlyMap<string, number>;
  expectedRunColours?: ReadonlyMap<string, string>;
  expectedFillColours?: ReadonlyMap<string, string>;
  expectedLineColours?: ReadonlyMap<string, string>;
  expectedBounds?: ReadonlyMap<string, Partial<Bounds>>;
  expectedCrops?: ReadonlyMap<string, SrcRect | null>;
  /** Crop of this slide's background picture after the edit (when it is a picture). */
  expectedBackgroundCrop?: SrcRect;
  /** Shapes whose bounds and flips may change (connectors following moved shapes). */
  boundsMayChange?: (shapeId: string) => boolean;
  expectedText?: ReadonlyMap<string, string>;
  expectedAltText?: ReadonlyMap<string, string | null>;
  /** Slide-number, footer and date placeholders of this slide are not compared. */
  footerMayChange?: boolean;
  footerTypes?: ReadonlySet<string>;
  themeColoursChanged?: boolean;
  expectedRunProps?: ReadonlyMap<string, RunPropsExpect>;
  expectedMerges?: ReadonlyMap<string, readonly string[]>;
  /** Compare placeholder bindings (type and idx) and table header flags. */
  compareBindings?: boolean;
  expectedPlaceholders?: ReadonlyMap<string, PlaceholderType>;
  expectedTableHeaders?: ReadonlyMap<string, boolean>;
  expectedParagraphTexts?: ReadonlyMap<string, string>;
  expectedDecorative?: ReadonlyMap<string, boolean>;
  expectedFit?: ReadonlyMap<string, TextFit | null>;
  expectedRtl?: ReadonlyMap<string, boolean>;
  expectedParagraphProps?: ReadonlyMap<string, Partial<Record<ParagraphPropKey, unknown>>>;
  /** Charts were added to this slide: new chart frames of the output are left out of the comparison. */
  addedCharts?: boolean;
  /** Ids (in the output) of shapes an edit drew, left out of the comparison. */
  addedShapeIds?: ReadonlySet<string>;
}

/** Header-row flag of a table shape; null for other shapes. */
function headerFlag(deck: Deck, s: Shape): boolean | null {
  if (s.kind !== 'table') return null;
  const el = elementOf.get(s);
  if (!el) return null;
  const v = nsView(deck.pkg.getXml(deck.slides[s.slideIndex - 1]!.partName));
  const graphic = v.child(el, NS.A, 'graphic');
  const data = graphic && v.child(graphic, NS.A, 'graphicData');
  const tbl = data && v.child(data, NS.A, 'tbl');
  const pr = tbl && v.child(tbl, NS.A, 'tblPr');
  const f = pr && v.attr(pr, 'firstRow');
  return f === '1' || f === 'true';
}

/** Placeholder binding, table header flag and (for expected tables) cell fills of a shape. */
function compareBindings(
  diffs: EditDifference[],
  a: Deck,
  b: Deck,
  s: Shape,
  t: Shape,
  opts: SlideCompareOptions,
): void {
  const wantType = opts.expectedPlaceholders?.get(s.id);
  if (wantType !== undefined) {
    if (t.placeholder?.type !== wantType)
      diffs.push({
        kind: 'property',
        where: s.id,
        detail: `placeholder ${show(t.placeholder?.type)} (expected ${wantType})`,
      });
  } else {
    const key = (x: Shape) => (x.placeholder ? `${x.placeholder.type}:${x.placeholder.idx}` : null);
    if (key(s) !== key(t))
      diffs.push({
        kind: 'property',
        where: s.id,
        detail: `placeholder ${show(key(s))} → ${show(key(t))}`,
      });
  }
  const fa = headerFlag(a, s);
  const fb = headerFlag(b, t);
  const wantFlag = opts.expectedTableHeaders?.get(s.id) ?? fa;
  if (fb !== wantFlag)
    diffs.push({
      kind: 'property',
      where: s.id,
      detail: `table header row ${show(fa)} → ${show(fb)}${opts.expectedTableHeaders?.has(s.id) ? ` (expected ${show(wantFlag)})` : ''}`,
    });
  if (opts.expectedTableHeaders?.has(s.id) && s.table && t.table)
    s.table.cells.forEach((c, i) => {
      const d = t.table!.cells[i];
      const ka = JSON.stringify(a.resolveCellFill(c.id).value);
      const kb = d ? JSON.stringify(b.resolveCellFill(d.id).value) : 'missing';
      if (ka !== kb)
        diffs.push({ kind: 'geometry', where: c.id, detail: `cell fill ${ka} → ${kb}` });
    });
}

const FOOTER_TYPES = new Set<PlaceholderType | undefined>(['sldNum', 'ftr', 'dt']);

/** Colours that reference the theme as their reference and transforms only (theme swap mode). */
function schemeOnly(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(schemeOnly);
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (
      'rgb' in o &&
      'ref' in o &&
      'transforms' in o &&
      (o.ref as { kind: string }).kind === 'scheme'
    )
      return { ref: o.ref, transforms: o.transforms, alpha: o.alpha };
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, schemeOnly(x)]));
  }
  return v;
}

const hexOf = (f: unknown): string | undefined => {
  const fill = f as Fill | undefined;
  return fill?.type === 'solid' ? fill.colour.rgb : undefined;
};

/** Pushes `d` unless the original value came from presentation defaults that may change. */
function report(
  diffs: EditDifference[],
  d: EditDifference,
  from: Resolved<unknown> | undefined,
  drift: { count: number } | undefined,
): void {
  if (drift && from?.source === 'presentationDefault') drift.count++;
  else diffs.push(d);
}

const MAY_CHANGE = 'image (may change)';

/** Deep equality where `MAY_CHANGE` on the original's side matches any image on the output's. */
function matches(x: unknown, y: unknown): boolean {
  if (x === MAY_CHANGE) return typeof y === 'string' && y.startsWith('image ');
  if (Array.isArray(x))
    return Array.isArray(y) && x.length === y.length && x.every((v, i) => matches(v, y[i]));
  if (x !== null && typeof x === 'object') {
    if (y === null || typeof y !== 'object' || Array.isArray(y)) return false;
    const kx = Object.keys(x);
    const xo = x as Record<string, unknown>;
    const yo = y as Record<string, unknown>;
    return (
      kx.length === Object.keys(yo).length &&
      kx.every((k) => Object.hasOwn(yo, k) && matches(xo[k], yo[k]))
    );
  }
  return x === y;
}

const imageHashes = new WeakMap<PptxPackage, Map<string, string>>();

/** Content identity of the image a relationship of `part` points at. */
function imageKey(
  pkg: PptxPackage,
  part: string | undefined,
  relId: string | null,
  mayChange: ((partName: string) => boolean) | undefined,
): string {
  if (relId === null || part === undefined) return 'none';
  const rel = pkg.relationships(part).find((r) => r.id === relId);
  if (!rel) return `missing ${relId}`;
  if (rel.targetMode === 'External') return `external ${rel.target}`;
  const target = pkg.resolve(part, rel);
  if (target === null || !pkg.hasPart(target)) return 'missing';
  if (mayChange?.(target)) return MAY_CHANGE;
  let cache = imageHashes.get(pkg);
  if (!cache) imageHashes.set(pkg, (cache = new Map()));
  const k = target.toLowerCase();
  let hash = cache.get(k);
  if (hash === undefined) {
    // the archive's CRC and size identify the content without inflating it
    const e = cleanEntry(pkg, target);
    const bytes = e ? null : pkg.getBytes(target);
    hash = e
      ? `image ${e.uncompressedSize}:${e.crc32.toString(16)}`
      : `image ${bytes!.length}:${crc32(bytes!).toString(16)}`;
    cache.set(k, hash);
  }
  return hash;
}

/** A fill as comparable data: a picture fill's relationship id becomes its image's identity. */
function fillKey(
  pkg: PptxPackage,
  r: Resolved<Fill>,
  mayChange: ((partName: string) => boolean) | undefined,
): unknown {
  const f = r.value;
  if (f?.type !== 'picture') return f;
  return {
    type: 'picture',
    image: imageKey(pkg, r.part, f.relId, mayChange),
    mode: f.mode,
    crop: f.crop,
  };
}

/** A picture fill's key without its crop (compared on its own, see `expectedCrops`). */
function withoutCrop(key: unknown): unknown {
  const k = key as { type?: string; crop?: unknown } | undefined;
  if (k?.type !== 'picture') return key;
  const rest: Record<string, unknown> = { ...k };
  delete rest.crop;
  return rest;
}

/** Images of every `r:embed` / `r:link` inside a picture's `p:blipFill` (e.g. SVG blips). */
function blipKeys(
  deck: Deck,
  s: Shape,
  part: string,
  mayChange: ((partName: string) => boolean) | undefined,
): Array<[string, string]> {
  const el = elementOf.get(s);
  if (!el || s.kind !== 'picture') return [];
  const v = nsView(deck.pkg.getXml(part));
  const bf = v.child(el, NS.P, 'blipFill');
  const out: Array<[string, string]> = [];
  const walk = (e: XmlElement): void => {
    for (const name of ['embed', 'link']) {
      const id = v.attr(e, name, NS.R);
      if (id) out.push([name, imageKey(deck.pkg, part, id, mayChange)]);
    }
    for (const c of v.children(e)) walk(c);
  };
  if (bf) walk(bf);
  return out;
}

/** What a shape looks like apart from its text: geometry, fill, outline and picture images. */
function visualKey(
  deck: Deck,
  s: Shape,
  mayChange: ((partName: string) => boolean) | undefined,
): Record<string, unknown> {
  const r = deck.resolveShape(s.id);
  const part = deck.slides[s.slideIndex - 1]!.partName;
  const fill = r.fill.value;
  return {
    bounds: r.bounds.value,
    rotation: r.rotation.value,
    flip: [r.flipH, r.flipV],
    fill: withoutCrop(fillKey(deck.pkg, r.fill, mayChange)),
    outline: r.outline.value,
    images: blipKeys(deck, s, part, mayChange),
    // a picture's crop, or the crop of a shape's (own or inherited) picture fill
    crop:
      s.kind === 'picture' ? cropOf(deck, s, part) : fill?.type === 'picture' ? fill.crop : null,
  };
}

/** A picture's crop (`a:srcRect`, zeros when uncropped); null for other shapes. */
function cropOf(deck: Deck, s: Shape, part: string): SrcRect | null {
  const el = elementOf.get(s);
  if (!el || s.kind !== 'picture') return null;
  const v = nsView(deck.pkg.getXml(part));
  const bf = v.child(el, NS.P, 'blipFill');
  const rect = bf && v.child(bf, NS.A, 'srcRect');
  const n = (k: string): number => {
    const x = Number(rect && v.attr(rect, k));
    return Number.isFinite(x) ? x : 0;
  };
  return { l: n('l'), t: n('t'), r: n('r'), b: n('b') };
}

interface RunExpect {
  fonts: Partial<Record<FontSlot, string>> | undefined;
  props?: RunPropsExpect | undefined;
  size: number | undefined;
  colour: string | undefined;
  linkMayChange: boolean;
  /** The shape's fit may change, and with it the rendered size. */
  fitMayChange?: boolean;
  norm: (v: unknown) => unknown;
}

function compareRun(
  diffs: EditDifference[],
  r0: Run,
  idB: string,
  a: Deck,
  b: Deck,
  want: RunExpect,
  drift: { count: number } | undefined,
): void {
  const expected = want.fonts;
  const linkMayChange = want.linkMayChange;
  const x = a.resolveRun(r0.id);
  const y = b.resolveRun(idB);
  if (r0.kind !== 'break') {
    const before = fontView(x);
    const after = fontView(y);
    for (const slot of SLOTS) {
      const want = expected && slot in expected ? expected[slot] : before[slot];
      if (after[slot] !== want)
        report(
          diffs,
          {
            kind: 'font',
            where: r0.id,
            detail: `${slot} font ${show(before[slot])} → ${show(after[slot])}${expected && slot in expected ? ` (expected ${show(want)})` : ''}`,
          },
          SCRIPT_SLOT[x.script] === slot ? x.effectiveFont : x.fonts[slot],
          drift,
        );
    }
    if (x.fonts.symbol.value !== y.fonts.symbol.value)
      report(
        diffs,
        {
          kind: 'font',
          where: r0.id,
          detail: `symbol font ${show(x.fonts.symbol.value)} → ${show(y.fonts.symbol.value)}`,
        },
        x.fonts.symbol,
        drift,
      );
  }
  for (const k of RUN_PROPS) {
    if (k === 'colour' && linkMayChange) continue;
    if ((k === 'bold' || k === 'italic' || k === 'lang') && want.props?.[k] !== undefined) {
      if (y[k].value !== want.props[k])
        diffs.push({
          kind: 'property',
          where: r0.id,
          detail: `${k} ${show(x[k].value)} → ${show(y[k].value)} (expected ${show(want.props[k])})`,
        });
      continue;
    }
    if (k === 'size' && want.size !== undefined) {
      if (y.size.value === undefined || Math.abs(y.size.value - want.size) > 0.005)
        diffs.push({
          kind: 'property',
          where: r0.id,
          detail: `size ${show(x.size.value)} → ${show(y.size.value)} (expected ${want.size})`,
        });
      continue;
    }
    if (k === 'colour' && want.colour !== undefined) {
      if (y.colour.value?.rgb !== want.colour.toUpperCase())
        diffs.push({
          kind: 'property',
          where: r0.id,
          detail: `colour #${x.colour.value?.rgb ?? '?'} → #${y.colour.value?.rgb ?? '?'} (expected #${want.colour.toUpperCase()})`,
        });
      continue;
    }
    if (!same(want.norm(x[k].value), want.norm(y[k].value)))
      report(
        diffs,
        {
          kind: 'property',
          where: r0.id,
          detail: `${k} ${show(x[k].value)} → ${show(y[k].value)}`,
        },
        x[k],
        drift,
      );
  }
  if (x.renderedSize !== y.renderedSize && want.size === undefined && !want.fitMayChange)
    report(
      diffs,
      {
        kind: 'property',
        where: r0.id,
        detail: `renderedSize ${show(x.renderedSize)} → ${show(y.renderedSize)}`,
      },
      x.size,
      drift,
    );
  if (x.hyperlink !== y.hyperlink && !linkMayChange)
    diffs.push({
      kind: 'property',
      where: r0.id,
      detail: `hyperlink ${show(x.hyperlink)} → ${show(y.hyperlink)}`,
    });
}

/** Bounds within 2 EMU (scaled by the group mapping of the output shape). */
function boundsClose(
  got: Bounds | undefined,
  want: Bounds,
  r: { localXfrm: { ext: [number, number] } | null },
): boolean {
  if (!got) return false;
  const ext = r.localXfrm?.ext;
  const sx = ext && ext[0] > 0 ? got.cx / ext[0] : 1;
  const sy = ext && ext[1] > 0 ? got.cy / ext[1] : 1;
  const tol = 2 * Math.max(1, sx, sy);
  return (['x', 'y', 'cx', 'cy'] as const).every((k) => Math.abs(got[k] - want[k]) <= tol);
}

/** Everything about a run's formatting that a reader sees (for text-changing paragraphs). */
function formatKey(
  deck: Deck,
  id: string,
  norm: (v: unknown) => unknown,
  fitMayChange = false,
  scriptNeutral = false,
  noFontOrSize = false,
): string {
  const r = deck.resolveRun(id);
  if (noFontOrSize)
    return JSON.stringify(
      norm({
        symbol: r.fonts.symbol.value,
        props: RUN_PROPS.map((k) => (k === 'lang' || k === 'size' ? null : r[k].value)),
        link: r.hyperlink,
      }),
    );
  return JSON.stringify(
    norm({
      // a rewritten (e.g. translated) run may change script: compare the fonts it declares
      // or inherits per slot, not the one its script picks
      fonts: scriptNeutral
        ? {
            latin: r.fonts.latin.value,
            eastAsian: r.fonts.eastAsian.value,
            complexScript: r.fonts.complexScript.value,
          }
        : fontView(r),
      symbol: r.fonts.symbol.value,
      props: RUN_PROPS.map((k) => (k === 'lang' ? null : r[k].value)),
      rendered: fitMayChange ? null : r.renderedSize,
      link: r.hyperlink,
    }),
  );
}

/** A paragraph whose reading direction was set: it must now be `want`. */
function rtlDiff(
  diffs: EditDifference[],
  where: string,
  was: boolean | undefined,
  now: boolean | undefined,
  want: boolean,
): void {
  if ((now ?? false) !== want)
    diffs.push({
      kind: 'property',
      where,
      detail: `rtl ${show(was)} → ${show(now)} (expected ${String(want)})`,
    });
}

/**
 * A paragraph rewritten by `replaceParagraphText`: its text must be `want`, its properties stay,
 * its fields and links stay in order, and each text run keeps one of its text runs' formatting.
 */
function compareRewrittenParagraph(
  diffs: EditDifference[],
  a: Deck,
  b: Deck,
  p: Paragraph,
  q: Paragraph,
  want: string,
  norm: (v: unknown) => unknown,
  fitMayChange: boolean,
  rtl: boolean | undefined,
): void {
  const text = q.runs.map((r) => r.text).join('');
  if (text !== want)
    diffs.push({
      kind: 'text',
      where: p.id,
      detail: `text ${JSON.stringify(text)} (expected ${JSON.stringify(want)})`,
    });
  const xa = a.resolveParagraph(p.id);
  const xb = b.resolveParagraph(q.id);
  for (const k of PARA_PROPS)
    if (k === 'rtl' && rtl !== undefined) rtlDiff(diffs, p.id, xa.rtl.value, xb.rtl.value, rtl);
    else if (!same(norm(xa[k].value), norm(xb[k].value)))
      diffs.push({
        kind: 'property',
        where: p.id,
        detail: `${k} ${show(xa[k].value)} → ${show(xb[k].value)}`,
      });
  const fields = (x: Paragraph) =>
    x.runs.filter((r) => r.kind === 'field').map((r) => `${r.fieldType ?? ''}:${r.text}`);
  if (!same(fields(p), fields(q)))
    diffs.push({
      kind: 'runs',
      where: p.id,
      detail: `fields ${JSON.stringify(fields(p))} → ${JSON.stringify(fields(q))}`,
    });
  const links = (d: Deck, x: Paragraph) =>
    x.runs
      .filter((r) => r.kind === 'text' && r.text !== '' && d.resolveRun(r.id).hyperlink !== null)
      .map((r) => ({ text: r.text, link: d.resolveRun(r.id).hyperlink }));
  const la = links(a, p);
  const lb = links(b, q);
  if (!same(la, lb))
    diffs.push({
      kind: 'runs',
      where: p.id,
      detail: `links ${JSON.stringify(la.map((l) => l.text))} → ${JSON.stringify(lb.map((l) => l.text))}`,
    });
  const allowed = new Set(
    p.runs
      .filter((r) => r.kind === 'text')
      .map((r) => formatKey(a, r.id, norm, fitMayChange, true)),
  );
  for (const r of q.runs)
    if (r.kind === 'text' && !allowed.has(formatKey(b, r.id, norm, fitMayChange, true)))
      diffs.push({
        kind: 'runs',
        where: r.id,
        detail: 'formatting of the text run is not one the paragraph had',
      });
}

const AUTOFIT_LOCALS = new Set(['noAutofit', 'normAutofit', 'spAutoFit']);

/** A shape's own `a:bodyPr` (null when it has none). */
function ownBodyPr(deck: Deck, s: Shape): { v: NsView; bodyPr: XmlElement } | null {
  const el = elementOf.get(s);
  if (!el) return null;
  const v = nsView(deck.pkg.getXml(deck.slides[s.slideIndex - 1]!.partName));
  const tx = v.child(el, NS.P, 'txBody');
  const bodyPr = tx && v.child(tx, NS.A, 'bodyPr');
  return bodyPr ? { v, bodyPr } : null;
}

/** The shape's own `a:normAutofit` as a fit; null without one. */
function ownShrinkFit(deck: Deck, s: Shape): Autofit | null {
  const own = ownBodyPr(deck, s);
  const n = own && own.v.child(own.bodyPr, NS.A, 'normAutofit');
  if (!own || !n) return null;
  const frac = (name: string, dflt: number): number => {
    const raw = own.v.attr(n, name);
    const x = Number(raw);
    return raw !== undefined && Number.isFinite(x) ? x / 100000 : dflt;
  };
  return {
    type: 'normal',
    fontScale: frac('fontScale', 1),
    lineSpacingReduction: frac('lnSpcReduction', 0),
  };
}

/** The shape's own `a:bodyPr` serialised without its autofit choice. */
function bodyPrRest(deck: Deck, s: Shape): string {
  const own = ownBodyPr(deck, s);
  if (!own) return '';
  return serializeElement({
    ...own.bodyPr,
    children: own.bodyPr.children.filter(
      (c) => !(c.type === 'element' && own.v.uri(c) === NS.A && AUTOFIT_LOCALS.has(own.v.local(c))),
    ),
    selfClosing: false,
  });
}

/** Effective fit of every shape stays, except shapes with an expected fit of their own. */
function compareFit(
  diffs: EditDifference[],
  a: Deck,
  b: Deck,
  s: Shape,
  t: Shape,
  opts: SlideCompareOptions,
): void {
  if (opts.expectedFit?.has(s.id)) {
    const want = opts.expectedFit.get(s.id)!;
    const got = ownShrinkFit(b, t);
    const wantFit = want === null ? null : fitOf(want);
    if (!same(got, wantFit))
      diffs.push({
        kind: 'property',
        where: s.id,
        detail: `text fit ${describeFit(got)} (expected ${want === null ? 'no own shrink fit' : describeFit(wantFit)})`,
      });
    if (bodyPrRest(a, s) !== bodyPrRest(b, t) && ownBodyPr(a, s) !== null)
      diffs.push({
        kind: 'property',
        where: s.id,
        detail: 'text body settings changed besides the fit',
      });
    return;
  }
  const fa = a.resolveShape(s.id).autofit.value;
  const fb = b.resolveShape(t.id).autofit.value;
  if (!same(fa, fb))
    diffs.push({
      kind: 'property',
      where: s.id,
      detail: `text fit ${describeFit(fa)} → ${describeFit(fb)}`,
    });
}

/**
 * A paragraph whose text may change: its text must be `want`, its paragraph properties stay,
 * its line breaks and fields stay in order, and each text run keeps an original run's formatting.
 */
function compareTextParagraph(
  diffs: EditDifference[],
  a: Deck,
  b: Deck,
  p: Paragraph,
  q: Paragraph,
  want: string,
  norm: (v: unknown) => unknown,
  fitMayChange = false,
  expectedFonts?: ReadonlyMap<string, Partial<Record<FontSlot, string>>>,
  expectedSizes?: ReadonlyMap<string, number>,
  props?: Partial<Record<ParagraphPropKey, unknown>>,
): void {
  const text = q.runs.map((r) => r.text).join('');
  if (text !== want)
    diffs.push({
      kind: 'text',
      where: p.id,
      detail: `text ${JSON.stringify(text)} (expected ${JSON.stringify(want)})`,
    });
  const xa = a.resolveParagraph(p.id);
  const xb = b.resolveParagraph(q.id);
  for (const k of PARA_PROPS)
    if (props && k in props) {
      if (!same(norm(props[k]), norm(xb[k].value)))
        diffs.push({
          kind: 'property',
          where: p.id,
          detail: `${k} ${show(xb[k].value)} (expected ${show(props[k])})`,
        });
    } else if (!same(norm(xa[k].value), norm(xb[k].value)))
      diffs.push({
        kind: 'property',
        where: p.id,
        detail: `${k} ${show(xa[k].value)} → ${show(xb[k].value)}`,
      });
  const fixed = (x: Paragraph) =>
    x.runs
      .filter((r) => r.kind !== 'text')
      .map((r) => (r.kind === 'field' ? `field ${r.fieldType ?? ''}` : 'break'));
  if (!same(fixed(p), fixed(q)))
    diffs.push({
      kind: 'runs',
      where: p.id,
      detail: `line breaks and fields [${fixed(p).join(', ')}] → [${fixed(q).join(', ')}]`,
    });
  const texts = p.runs.filter((r) => r.kind === 'text');
  const allowed = new Set(texts.map((r) => formatKey(a, r.id, norm, fitMayChange)));
  // in a pipeline another step may also set the paragraph's fonts or sizes: a run then keeps an
  // original run's other formatting, with an original or an expected size and font
  const loose = new Set(texts.map((r) => formatKey(a, r.id, norm, true, false, true)));
  const sizes = new Set(texts.map((r) => a.resolveRun(r.id).size.value));
  const fonts = new Set(texts.map((r) => JSON.stringify(norm(fontView(a.resolveRun(r.id))))));
  for (const r of q.runs) {
    if (r.kind !== 'text' || allowed.has(formatKey(b, r.id, norm, fitMayChange))) continue;
    const x = b.resolveRun(r.id);
    const sizeOk = sizes.has(x.size.value) || expectedSizes?.get(r.id) === x.size.value;
    const want = expectedFonts?.get(r.id);
    const view = fontView(x);
    const fontOk =
      fonts.has(JSON.stringify(norm(view))) ||
      (want !== undefined &&
        Object.entries(want).every(([slot, f]) => view[slot as FontSlot] === f));
    if (!(loose.has(formatKey(b, r.id, norm, true, false, true)) && sizeOk && fontOk))
      diffs.push({
        kind: 'runs',
        where: r.id,
        detail: 'formatting of the text run is not one the paragraph had',
      });
  }
}

/** Model id `s{ia}-…` of the original as it reads on output slide `ib`. */
const moveId = (id: string, ib: number): string => id.replace(/^s\d+-/, `s${ib}-`);
const localId = (id: string): string => id.replace(/^s\d+-/, '');

/**
 * Compares original slide `ia` with output slide `ib`: shapes, paragraphs, runs, text and every
 * resolved paragraph and run property. Counts shapes and runs of the original into `counts`.
 */
export function compareSlidePair(
  diffs: EditDifference[],
  a: Deck,
  b: Deck,
  ia: number,
  ib: number,
  opts: SlideCompareOptions,
  counts: EditReport['counts'],
): void {
  const fb = flatten(b, ib);
  const fa = flatten(a, ia);
  if (opts.addedCharts) {
    const added = new Set(newChartFrames(a, b, ia).map((s) => s.id));
    fb.shapes = fb.shapes.filter((s) => !added.has(s.id));
  }
  if (opts.addedShapeIds) fb.shapes = fb.shapes.filter((s) => !opts.addedShapeIds!.has(s.id));
  const norm = opts.themeColoursChanged ? schemeOnly : (v: unknown): unknown => v;
  if (opts.footerMayChange)
    for (const f of [fa, fb])
      f.shapes = f.shapes.filter(
        (s) =>
          !(
            s.parentId === null &&
            FOOTER_TYPES.has(s.placeholder?.type) &&
            (!opts.footerTypes || opts.footerTypes.has(s.placeholder!.type))
          ),
      );
  if (opts.shapeMayGo) {
    const inB = new Set(fb.shapes.map((s) => localId(s.id)));
    const gone = new Set<string>();
    for (const s of fa.shapes)
      if (
        (s.parentId !== null && gone.has(s.parentId)) ||
        (!inB.has(localId(s.id)) && opts.shapeMayGo(s))
      )
        gone.add(s.id);
    fa.shapes = fa.shapes.filter((s) => !gone.has(s.id));
  }
  const where = `slide ${ia}`;
  counts.shapes += fa.shapes.length;
  const shapeSig = (f: Flat) => f.shapes.map((s) => `${localId(s.id)}:${s.kind}`).join(',');
  if (shapeSig(fa) !== shapeSig(fb)) {
    diffs.push({
      kind: 'shapes',
      where,
      detail: `shapes [${shapeSig(fa)}] → [${shapeSig(fb)}]`,
    });
    return;
  }
  let bgA = fillKey(a.pkg, a.resolveBackground(ia), opts.imageMayChange);
  const bgB = fillKey(b.pkg, b.resolveBackground(ib), undefined);
  const wantCrop = opts.expectedBackgroundCrop;
  if (wantCrop && (bgA as { type?: string } | undefined)?.type === 'picture')
    bgA = { ...(bgA as object), crop: wantCrop };
  if (!matches(norm(bgA), norm(bgB)))
    diffs.push({ kind: 'background', where, detail: `background ${show(bgA)} → ${show(bgB)}` });
  for (const s of fa.shapes) {
    const va = visualKey(a, s, opts.imageMayChange);
    const sb = b.getShape(moveId(s.id, ib));
    const vb = visualKey(b, sb, undefined);
    const geo = (k: string, extra = ''): void => {
      diffs.push({
        kind: 'geometry',
        where: s.id,
        detail: `${k} ${show(va[k])} → ${show(vb[k])}${extra}`,
      });
    };
    const wantAlt = opts.expectedAltText?.has(s.id) ? opts.expectedAltText.get(s.id)! : s.altText;
    if (sb.altText !== wantAlt)
      diffs.push({
        kind: 'text',
        where: s.id,
        detail: `alt text ${show(s.altText)} → ${show(sb.altText)}${opts.expectedAltText?.has(s.id) ? ` (expected ${show(wantAlt)})` : ''}`,
      });
    const hasDec = opts.expectedDecorative?.has(s.id) ?? false;
    const wantDec = hasDec ? opts.expectedDecorative!.get(s.id)! : s.decorative;
    if (sb.decorative !== wantDec)
      diffs.push({
        kind: 'text',
        where: s.id,
        detail: `decorative ${s.decorative} → ${sb.decorative}${hasDec ? ` (expected ${wantDec})` : ''}`,
      });
    if (sb.altTitle !== s.altTitle)
      diffs.push({
        kind: 'text',
        where: s.id,
        detail: `alt title ${show(s.altTitle)} → ${show(sb.altTitle)}`,
      });
    compareFit(diffs, a, b, s, sb, opts);
    const fitMayChange = opts.expectedFit?.has(s.id) ?? false;
    const moves = opts.boundsMayChange?.(s.id) ?? false;
    for (const k of Object.keys(va)) {
      if (k === 'bounds' && opts.expectedBounds?.has(s.id)) {
        const want = { ...(va.bounds as Bounds), ...opts.expectedBounds.get(s.id) };
        if (!boundsClose(vb.bounds as Bounds | undefined, want, b.resolveShape(sb.id)))
          geo(k, ` (expected ${show(want)})`);
        continue;
      }
      if ((k === 'bounds' || k === 'flip') && moves) continue;
      if (k === 'crop' && opts.expectedCrops?.has(s.id)) {
        const want = opts.expectedCrops.get(s.id) ?? { l: 0, t: 0, r: 0, b: 0 };
        if (!same(vb.crop, want)) geo(k, ` (expected ${show(want)})`);
        continue;
      }
      if (k === 'fill' && opts.expectedFillColours?.has(s.id)) {
        const want = opts.expectedFillColours.get(s.id)!.toUpperCase();
        if (hexOf(vb.fill) !== want) geo(k, ` (expected solid #${want})`);
        continue;
      }
      if (k === 'outline' && opts.expectedLineColours?.has(s.id)) {
        const want = opts.expectedLineColours.get(s.id)!.toUpperCase();
        const oa = va.outline as { width: unknown; dash: unknown } | undefined;
        const ob = vb.outline as { fill: unknown; width: unknown; dash: unknown } | undefined;
        if (hexOf(ob?.fill) !== want || ob?.width !== oa?.width || ob?.dash !== oa?.dash)
          geo(k, ` (expected solid #${want})`);
        continue;
      }
      if (!matches(norm(va[k]), norm(vb[k]))) geo(k);
    }
    if (opts.compareBindings) compareBindings(diffs, a, b, s, sb, opts);
    const merged = opts.expectedMerges?.get(s.id);
    // a merged box must have been drawn like the kept one: its fill or outline would otherwise
    // vanish, or the kept box's would spread over its lines
    for (const id of merged ?? [])
      if (a.shapeStyleKey(id) !== a.shapeStyleKey(s.id))
        diffs.push({
          kind: 'geometry',
          where: id,
          detail: `merged into ${s.id} but drawn differently (fill, outline, effects or style)`,
        });
    const pa = [
      ...fa.paragraphs.get(s.id)!,
      ...(merged ?? []).flatMap((id) => fa.paragraphs.get(id) ?? []),
    ];
    const pb = fb.paragraphs.get(moveId(s.id, ib))!;
    counts.runs += pa.reduce((n, p) => n + p.runs.length, 0);
    if (
      merged
        ? pa.length !== pb.length
        : !same(
            pa.map((p) => localId(p.id)),
            pb.map((p) => localId(p.id)),
          )
    ) {
      diffs.push({
        kind: 'paragraphs',
        where: s.id,
        detail: `${pa.length} paragraphs → ${pb.length}`,
      });
      continue;
    }
    pa.forEach((p, i) => {
      const q = pb[i]!;
      const rewritten = opts.expectedParagraphTexts?.get(p.id);
      if (rewritten !== undefined) {
        compareRewrittenParagraph(
          diffs,
          a,
          b,
          p,
          q,
          rewritten,
          norm,
          fitMayChange,
          opts.expectedRtl?.get(p.id),
        );
        return;
      }
      const wantText = opts.expectedText?.get(p.id);
      if (wantText !== undefined) {
        compareTextParagraph(
          diffs,
          a,
          b,
          p,
          q,
          wantText,
          norm,
          fitMayChange,
          opts.expectedFonts,
          opts.expectedSizes,
          opts.expectedParagraphProps?.get(p.id),
        );
        return;
      }
      const sig = (x: Paragraph) =>
        x.runs.map((r) => (merged ? r.kind : `${localId(r.id)}:${r.kind}`)).join(',');
      if (sig(p) !== sig(q)) {
        diffs.push({ kind: 'runs', where: p.id, detail: `runs [${sig(p)}] → [${sig(q)}]` });
        return;
      }
      const xa = a.resolveParagraph(p.id);
      const xb = b.resolveParagraph(q.id);
      const rtl = opts.expectedRtl?.get(p.id);
      const props = opts.expectedParagraphProps?.get(p.id);
      for (const k of PARA_PROPS)
        if (k === 'rtl' && rtl !== undefined) rtlDiff(diffs, p.id, xa.rtl.value, xb.rtl.value, rtl);
        else if (props && k in props) {
          if (!same(norm(props[k]), norm(xb[k].value)))
            diffs.push({
              kind: 'property',
              where: p.id,
              detail: `${k} ${show(xb[k].value)} (expected ${show(props[k])})`,
            });
        } else if (!same(norm(xa[k].value), norm(xb[k].value)))
          report(
            diffs,
            {
              kind: 'property',
              where: p.id,
              detail: `${k} ${show(xa[k].value)} → ${show(xb[k].value)}`,
            },
            xa[k],
            opts.defaultsMayChange,
          );
      p.runs.forEach((r, j) => {
        const t = q.runs[j]!;
        if (r.text !== t.text) {
          diffs.push({ kind: 'text', where: r.id, detail: `text changed` });
          return;
        }
        compareRun(
          diffs,
          r,
          t.id,
          a,
          b,
          {
            fonts: opts.expectedFonts?.get(r.id),
            props: opts.expectedRunProps?.get(r.id),
            size: opts.expectedSizes?.get(r.id),
            colour: opts.expectedRunColours?.get(r.id),
            linkMayChange: opts.linkMayChange?.(r.id) ?? false,
            fitMayChange,
            norm,
          },
          opts.defaultsMayChange,
        );
      });
    });
  }
}

/**
 * Compares an edited package with the original it came from (both re-opened from bytes):
 * integrity, structure, text, changed parts and every run's resolved fonts and properties.
 * Any difference not allowed by `expectations` is reported; `ok` is true only without any.
 */
export function verifyEdit(
  original: Uint8Array,
  output: Uint8Array,
  expectations: EditExpectations,
): EditReport {
  const diffs: EditDifference[] = [];
  const counts = { slides: 0, shapes: 0, runs: 0 };
  const done = (changedParts: string[] = []): EditReport => ({
    ok: diffs.length === 0,
    differences: diffs,
    changedParts,
    counts,
  });
  const pa = openPackage(original);
  const a = loadDeck(pa);
  counts.slides = a.slides.length;
  let pb: PptxPackage;
  try {
    pb = openPackage(output);
    const baseline = verifyPackage(original);
    const known = new Set(baseline.problems.map((p) => `${p.code}|${p.part}|${p.detail}`));
    const integrity = verifyPackage(output, baseline);
    // problems the original already had are not caused by the edit
    // with parts allowed to go, fewer parts and relationships are checked part by part below
    const counted = (x: { code: string; detail: string }): boolean =>
      (!!expectations.partMayGo ||
        !!expectations.partMayBeAdded ||
        (expectations.expectedNotes?.size ?? 0) > 0 ||
        (expectations.expectedCharts?.size ?? 0) > 0 ||
        (expectations.insertedSlides?.length ?? 0) > 0) &&
      x.code === 'COUNT_CHANGED' &&
      (/^(partCount|relationshipCount) /.test(x.detail) ||
        ((expectations.insertedSlides?.length ?? 0) > 0 && /^slideCount /.test(x.detail)));
    for (const p of integrity.problems.filter(
      (x) => !known.has(`${x.code}|${x.part}|${x.detail}`) && !counted(x),
    ))
      diffs.push({ kind: 'integrity', where: p.part ?? '', detail: `${p.code}: ${p.detail}` });
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    diffs.push({ kind: 'integrity', where: '', detail: `output cannot be opened: ${e.code}` });
    return done();
  }
  const changedParts = compareParts(pa, pb);
  const textParts = partTextByPart(expectations.expectedPartText);
  const b = loadDeck(pb);
  const notesPart = expectations.expectedNotes?.size
    ? notesChanges(diffs, a, b, expectations.expectedNotes)
    : () => false;
  const chartParts = new Set<string>();
  for (const [slide, list] of expectations.expectedCharts ?? []) {
    for (const x of checkAddedCharts(diffs, a, b, slide, list)) chartParts.add(x);
    const sp = a.slides[slide - 1]?.partName;
    if (sp) chartParts.add(sp.toLowerCase()).add(relsPartFor(sp).toLowerCase());
  }
  const inserted = expectations.insertedSlides ?? [];
  const insertedParts = new Set<string>();
  if (inserted.length) {
    const main = pb.mainPart;
    for (const p of [main, relsPartFor(main)]) insertedParts.add(p.toLowerCase());
    for (const x of inserted) {
      const sp = b.slides[x.at - 1]?.partName;
      if (!sp || pa.hasPart(sp)) continue;
      insertedParts.add(sp.toLowerCase()).add(relsPartFor(sp).toLowerCase());
      const notes = notesPartOf(b, x.at);
      if (notes && !pa.hasPart(notes))
        insertedParts.add(notes.toLowerCase()).add(relsPartFor(notes).toLowerCase());
    }
  }
  for (const part of changedParts)
    if (insertedParts.has(part.toLowerCase())) continue;
    else if (!pb.hasPart(part) && pa.hasPart(part) && expectations.partMayGo?.(part)) continue;
    else if (chartParts.has(part.toLowerCase()) && pb.hasPart(part)) continue;
    else if (!pa.hasPart(part) && pb.hasPart(part) && expectations.partMayBeAdded?.(part)) continue;
    else if (notesPart(part)) continue;
    else if (pa.hasPart(part) && pb.hasPart(part) && textParts.has(part.toLowerCase()))
      comparePartText(diffs, pa, pb, part, textParts.get(part.toLowerCase())!);
    else if (!pa.hasPart(part) || !pb.hasPart(part))
      diffs.push({
        kind: 'part',
        where: part,
        detail: pa.hasPart(part) ? 'part removed' : 'part added',
      });
    else if (!expectations.allowedParts(part))
      diffs.push({ kind: 'part', where: part, detail: 'part changed but is not allowed to' });

  const wantSize = expectations.expectedSlideSize ?? a.slideSize;
  if (b.slideSize.cx !== wantSize.cx || b.slideSize.cy !== wantSize.cy)
    diffs.push({
      kind: 'geometry',
      where: '',
      detail: `slide size ${a.slideSize.cx}×${a.slideSize.cy} → ${b.slideSize.cx}×${b.slideSize.cy}${expectations.expectedSlideSize ? ` (expected ${wantSize.cx}×${wantSize.cy})` : ''}`,
    });
  if (expectations.expectedSlideSize) checkDesignEdges(diffs, a, b);
  if (a.slides.length + inserted.length !== b.slides.length) {
    diffs.push({
      kind: 'slideCount',
      where: '',
      detail: `${a.slides.length} slides → ${b.slides.length}${inserted.length ? ` (expected ${a.slides.length + inserted.length})` : ''}`,
    });
    return done(changedParts);
  }
  // original slide → its position in the output
  const newAt = new Set(inserted.map((x) => x.at));
  const outIndex = new Map<number, number>();
  for (let ib = 1, ia = 1; ib <= b.slides.length; ib++) if (!newAt.has(ib)) outIndex.set(ia++, ib);
  const drawn = (ia: number, ib: number, keep?: ReadonlySet<string>): Set<string> | undefined => {
    const want = expectations.expectedAddedShapes?.get(ib);
    return want ? checkAddedShapes(diffs, a, b, ia, ib, want, keep) : undefined;
  };
  const e = expectations;
  const followers = attachedConnectors(a, e.expectedBounds);
  const merged = [...(e.expectedMerges?.values() ?? [])].flat();
  const deleted =
    e.deletedShapes || merged.length ? new Set([...(e.deletedShapes ?? []), ...merged]) : undefined;
  /** Shapes of `a`'s slide `ia` that are not deleted: a drawn shape may take a deleted one's id. */
  const keptOf = (ia: number): Set<string> | undefined => {
    if (!deleted) return undefined;
    const out = new Set<string>();
    const walk = (list: readonly Shape[]): void => {
      for (const s of list)
        if (!deleted.has(s.id)) {
          out.add(s.id);
          walk(s.children);
        }
    };
    walk(a.slides[ia - 1]?.shapes ?? []);
    return out;
  };
  const drawnIds = new Set<string>();
  for (const slide of a.slides) {
    const ib = outIndex.get(slide.index)!;
    const addedShapeIds = drawn(slide.index, ib, keptOf(slide.index));
    for (const id of addedShapeIds ?? []) drawnIds.add(id);
    compareSlidePair(
      diffs,
      a,
      b,
      slide.index,
      ib,
      {
        ...(addedShapeIds ? { addedShapeIds } : {}),
        ...(e.expectedFonts ? { expectedFonts: e.expectedFonts } : {}),
        ...(e.expectedSizes ? { expectedSizes: e.expectedSizes } : {}),
        ...(e.expectedRunColours ? { expectedRunColours: e.expectedRunColours } : {}),
        ...(e.expectedFillColours ? { expectedFillColours: e.expectedFillColours } : {}),
        ...(e.expectedLineColours ? { expectedLineColours: e.expectedLineColours } : {}),
        ...(e.expectedBounds ? { expectedBounds: e.expectedBounds } : {}),
        ...(e.expectedCrops ? { expectedCrops: e.expectedCrops } : {}),
        ...(e.expectedBackgroundCrops?.has(slide.index)
          ? { expectedBackgroundCrop: e.expectedBackgroundCrops.get(slide.index)! }
          : {}),
        ...(e.expectedText ? { expectedText: e.expectedText } : {}),
        ...(e.expectedAltText ? { expectedAltText: e.expectedAltText } : {}),
        ...(deleted ? { shapeMayGo: (s: Shape) => deleted.has(s.id) } : {}),
        boundsMayChange: (id) => followers.has(id),
        footerMayChange: e.footerMayChange?.(slide.index) ?? false,
        ...(e.expectedRunProps ? { expectedRunProps: e.expectedRunProps } : {}),
        ...(e.expectedMerges ? { expectedMerges: e.expectedMerges } : {}),
        ...(e.expectedPlaceholders ? { expectedPlaceholders: e.expectedPlaceholders } : {}),
        ...(e.expectedTableHeaders ? { expectedTableHeaders: e.expectedTableHeaders } : {}),
        ...(e.expectedParagraphTexts ? { expectedParagraphTexts: e.expectedParagraphTexts } : {}),
        ...(e.expectedDecorative ? { expectedDecorative: e.expectedDecorative } : {}),
        ...(e.expectedFit ? { expectedFit: e.expectedFit } : {}),
        ...(e.expectedRtl ? { expectedRtl: e.expectedRtl } : {}),
        ...(e.expectedParagraphProps ? { expectedParagraphProps: e.expectedParagraphProps } : {}),
        ...(e.expectedCharts?.has(slide.index) ? { addedCharts: true } : {}),
        compareBindings: true,
        ...(e.footerTypes ? { footerTypes: e.footerTypes } : {}),
        themeColoursChanged: e.themeColoursChanged ?? false,
      },
      counts,
    );
  }
  for (const x of inserted) {
    if (!a.slides[x.from - 1] || !b.slides[x.at - 1]) {
      diffs.push({
        kind: 'slideCount',
        where: `slide ${x.at}`,
        detail: 'inserted slide not found',
      });
      continue;
    }
    const addedShapeIds = drawn(x.from, x.at, x.keep);
    compareSlidePair(
      diffs,
      a,
      b,
      x.from,
      x.at,
      {
        ...(addedShapeIds ? { addedShapeIds } : {}),
        shapeMayGo: (s) => !x.keep.has(s.id),
        compareBindings: true,
        themeColoursChanged: e.themeColoursChanged ?? false,
      },
      { slides: 0, shapes: 0, runs: 0 },
    );
    const notesA = a.notesParagraphs(x.from).map((p) => p.text);
    const notesB = b.notesParagraphs(x.at).map((p) => p.text);
    if (JSON.stringify(notesA) !== JSON.stringify(notesB))
      diffs.push({
        kind: 'notes',
        where: `slide ${x.at}`,
        detail: `notes ${JSON.stringify(notesB.join('\n'))} (expected ${JSON.stringify(notesA.join('\n'))})`,
      });
  }
  for (const [slide, want] of e.expectedNotes ?? []) {
    const got = b.notesParagraphs(slide).map((p) => p.text);
    if (got.join('\n') !== want || (got.length === 0 && want !== ''))
      diffs.push({
        kind: 'notes',
        where: `slide ${slide}`,
        detail: `notes ${JSON.stringify(got.join('\n'))} (expected ${JSON.stringify(want)})`,
      });
  }
  for (const id of deleted ?? []) {
    if (drawnIds.has(id)) continue; // a drawn shape took the deleted one's id
    let still = false;
    try {
      b.getShape(id);
      still = true;
    } catch (err) {
      if (!(err instanceof PptxError)) throw err;
    }
    if (still)
      diffs.push({ kind: 'shapes', where: id, detail: 'shape was expected to be deleted' });
  }
  return done(changedParts);
}

/** Relationships of a part as comparable strings, leaving out the given types. */
function relKeys(pkg: PptxPackage, part: string, skip: string): string[] {
  return pkg
    .relationships(part)
    .filter((r) => r.type !== skip)
    .map((r) => `${r.id}|${r.type}|${r.targetMode ?? ''}|${pkg.resolve(part, r) ?? r.target}`)
    .sort();
}

/** The notes master a package links its presentation to, or null. */
function notesMasterOf(pkg: PptxPackage): string | null {
  const rel = pkg.relationships(pkg.mainPart).find((r) => r.type === REL_TYPE.notesMaster);
  const t = rel ? pkg.resolve(pkg.mainPart, rel) : null;
  return t !== null && pkg.hasPart(t) ? t : null;
}

/** Normalised run or paragraph properties of notes text (language and edit flags left out). */
function notesProps(el: XmlElement | undefined): string {
  if (!el) return '';
  return serializeElement({
    ...el,
    attrs: el.attrs.filter(([k]) => !['lang', 'err', 'dirty'].includes(k)),
  });
}

/**
 * A notes page serialised without its notes text (the paragraphs of its body placeholder), and
 * with the body placeholder (or its text body) left out when `drop` says so.
 */
function notesSkeleton(doc: { root: XmlElement }, drop: 'none' | 'body' | 'txBody'): string {
  const v = nsView(doc as Parameters<typeof nsView>[0]);
  const bodies = new Set(notesBodies(v, doc.root));
  const copy = (e: XmlElement): XmlElement | null => {
    if (bodies.has(e) && drop === 'body') return null;
    const children = e.children
      .map((c) => {
        if (c.type !== 'element') return c;
        if (bodies.has(e) && v.is(c, NS.P, 'txBody')) {
          if (drop === 'txBody') return null;
          return {
            ...c,
            children: c.children.filter((x) => !(x.type === 'element' && v.is(x, NS.A, 'p'))),
          };
        }
        return copy(c);
      })
      .filter((c): c is XmlNode => c !== null);
    return { ...e, children };
  };
  return serializeElement(copy(doc.root) ?? doc.root);
}

/**
 * Checks the parts an `expectedNotes` edit changed (returns true for a part it handled): notes
 * pages of those slides (text only, or newly created and linked), the slides' relationships
 * (only the notes link may change), and a notes master, its theme and the presentation's link
 * to it when the original had no notes master. Also checks the formatting of replaced notes.
 */
function notesChanges(
  diffs: EditDifference[],
  a: Deck,
  b: Deck,
  expected: ReadonlyMap<number, string>,
): (part: string) => boolean {
  const pa = a.pkg;
  const pb = b.pkg;
  const key = (p: string) => p.toLowerCase();
  const masterA = notesMasterOf(pa);
  const masterB = notesMasterOf(pb);
  const newMaster = !masterA && masterB ? masterB : null;
  const newThemes = new Set<string>();
  if (newMaster)
    for (const r of pb.relationships(newMaster)) {
      const t = pb.resolve(newMaster, r);
      if (r.type === REL_TYPE.theme && t && !pa.hasPart(t)) newThemes.add(key(t));
    }
  const handlers = new Map<string, () => void>();
  const ok = () => {};
  for (const slide of expected.keys()) {
    const s = a.slides[slide - 1];
    if (!s) continue;
    const na = notesPartOf(a, slide);
    const nb = notesPartOf(b, slide);
    handlers.set(key(relsPartFor(s.partName)), () => {
      const linked = pb
        .relationships(s.partName)
        .filter((r) => r.type === REL_TYPE.notesSlide)
        .map((r) => pb.resolve(s.partName, r));
      if (
        !same(
          relKeys(pa, s.partName, REL_TYPE.notesSlide),
          relKeys(pb, s.partName, REL_TYPE.notesSlide),
        ) ||
        linked.length > 1 ||
        (nb !== null && linked[0] !== nb)
      )
        diffs.push({
          kind: 'notes',
          where: s.partName,
          detail: 'slide relationships changed besides its notes page',
        });
    });
    if (!nb) continue;
    if (na && key(na) === key(nb)) {
      handlers.set(key(nb), () => {
        const da = pa.getXml(na);
        const db = pb.getXml(nb);
        const va = nsView(da);
        const bodiesA = notesBodies(va, da.root);
        const drop =
          bodiesA.length === 0
            ? 'body'
            : bodiesA.some((x) => !va.child(x, NS.P, 'txBody'))
              ? 'txBody'
              : 'none';
        if (notesSkeleton(da, drop) !== notesSkeleton(db, drop)) {
          diffs.push({
            kind: 'notes',
            where: nb,
            detail: 'notes page changed besides its notes text',
          });
          return;
        }
        const vb = nsView(db);
        const paras = (v: NsView, root: XmlElement) =>
          notesBodies(v, root).flatMap((sp) => {
            const tx = v.child(sp, NS.P, 'txBody');
            return tx ? v.children(tx, NS.A, 'p') : [];
          });
        const pA = paras(va, da.root);
        const runsA = pA.flatMap((p) => va.children(p, NS.A, 'r'));
        if (runsA.length === 0) return;
        const okRuns = new Set(runsA.map((r) => notesProps(va.child(r, NS.A, 'rPr'))));
        const okParas = new Set(pA.map((p) => notesProps(va.child(p, NS.A, 'pPr'))));
        for (const p of paras(vb, db.root)) {
          if (!okParas.has(notesProps(vb.child(p, NS.A, 'pPr'))))
            diffs.push({
              kind: 'notes',
              where: nb,
              detail: 'paragraph properties of the notes are not ones the notes had',
            });
          for (const r of vb.children(p, NS.A, 'r'))
            if (!okRuns.has(notesProps(vb.child(r, NS.A, 'rPr'))))
              diffs.push({
                kind: 'notes',
                where: nb,
                detail: 'formatting of a notes run is not one the notes had',
              });
        }
      });
    } else if (!pa.hasPart(nb)) {
      handlers.set(key(relsPartFor(nb)), ok);
      handlers.set(key(nb), () => {
        const rels = pb.relationships(nb);
        const to = (type: string) =>
          rels.filter((r) => r.type === type).map((r) => pb.resolve(nb, r));
        if (
          pb.contentType(nb) !== NOTES_SLIDE_CONTENT_TYPE ||
          !same(to(REL_TYPE.slide), [s.partName]) ||
          !same(to(REL_TYPE.notesMaster), [masterB])
        )
          diffs.push({
            kind: 'notes',
            where: nb,
            detail: 'new notes page is not linked to its slide and the notes master',
          });
      });
    }
  }
  if (newMaster) {
    handlers.set(key(newMaster), ok);
    handlers.set(key(relsPartFor(newMaster)), ok);
    for (const t of newThemes) handlers.set(t, ok);
    const main = pa.mainPart;
    handlers.set(key(main), () => {
      const db = pb.getXml(main);
      const vb = nsView(db);
      const root = {
        ...db.root,
        children: db.root.children.filter(
          (c) => !(c.type === 'element' && vb.is(c, NS.P, 'notesMasterIdLst')),
        ),
      };
      if (serializeElement(pa.getXml(main).root) !== serializeElement(root))
        diffs.push({
          kind: 'notes',
          where: main,
          detail: 'presentation changed besides its notes master list',
        });
    });
    handlers.set(key(relsPartFor(main)), () => {
      if (!same(relKeys(pa, main, REL_TYPE.notesMaster), relKeys(pb, main, REL_TYPE.notesMaster)))
        diffs.push({
          kind: 'notes',
          where: main,
          detail: 'presentation relationships changed besides its notes master',
        });
    });
  }
  return (part) => {
    const h = handlers.get(key(part));
    if (!h) return false;
    h();
    return true;
  };
}

const NOTES_SLIDE_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml';

/** `expectedPartText` grouped by part (lower-cased name) → path key → text. */
function partTextByPart(
  m: ReadonlyMap<string, string> | undefined,
): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const [id, text] of m ?? []) {
    const hash = id.lastIndexOf('#');
    if (hash < 0) continue;
    const part = id.slice(0, hash).toLowerCase();
    const paths = out.get(part) ?? new Map<string, string>();
    paths.set(id.slice(hash + 1), text);
    out.set(part, paths);
  }
  return out;
}

/** A shallow copy of `el` whose descendants at the given paths have no children. */
function withoutParagraphs(el: XmlElement, paths: readonly number[][]): XmlElement {
  const copy: XmlElement = { ...el, children: [...el.children] };
  const here = paths.filter((p) => p.length > 0);
  if (paths.some((p) => p.length === 0)) copy.children = [];
  const byIndex = new Map<number, number[][]>();
  for (const p of here) byIndex.set(p[0]!, [...(byIndex.get(p[0]!) ?? []), p.slice(1)]);
  for (const [i, sub] of byIndex) {
    const c = copy.children[i];
    if (c?.type === 'element') copy.children[i] = withoutParagraphs(c, sub);
  }
  return copy;
}

/**
 * A notes or chart part whose listed paragraphs may change text: the rest of the part stays
 * identical, and each listed paragraph has its expected text, its properties, its breaks and
 * fields in order, and only text runs formatted like one of its original text runs.
 */
function comparePartText(
  diffs: EditDifference[],
  pa: PptxPackage,
  pb: PptxPackage,
  part: string,
  want: ReadonlyMap<string, string>,
): void {
  const da = pa.getXml(part);
  const db = pb.getXml(part);
  const paths = [...want.keys()].map((k) => k.split('.').map(Number));
  if (
    serializeElement(withoutParagraphs(da.root, paths)) !==
    serializeElement(withoutParagraphs(db.root, paths))
  ) {
    diffs.push({
      kind: 'part',
      where: part,
      detail: 'part changed outside the expected paragraphs',
    });
    return;
  }
  const va = nsView(da);
  const vb = nsView(db);
  for (const [key, text] of want) {
    const path = key.split('.').map(Number);
    const where = `${part}#${key}`;
    const p = elementAtPath(da, path);
    const q = elementAtPath(db, path);
    if (!p || !q || !va.is(p, NS.A, 'p') || !vb.is(q, NS.A, 'p')) {
      diffs.push({ kind: 'paragraphs', where, detail: 'expected paragraph not found' });
      continue;
    }
    const ra = paragraphRuns(va, p);
    const rb = paragraphRuns(vb, q);
    const got = rb.map((r) => r.text).join('');
    if (got !== text)
      diffs.push({
        kind: 'text',
        where,
        detail: `text ${JSON.stringify(got)} (expected ${JSON.stringify(text)})`,
      });
    const other = (v: NsView, x: XmlElement): string =>
      v
        .children(x)
        .filter((c) => !(v.uri(c) === NS.A && ['r', 'fld', 'br'].includes(v.local(c))))
        .map(serializeElement)
        .join('');
    if (other(va, p) !== other(vb, q))
      diffs.push({ kind: 'property', where, detail: 'paragraph properties changed' });
    const fixed = (rs: typeof ra): string =>
      rs
        .filter((r) => r.kind !== 'text')
        .map((r) => (r.kind === 'break' ? 'break' : serializeElement(r.el)))
        .join('|');
    if (fixed(ra) !== fixed(rb))
      diffs.push({ kind: 'runs', where, detail: 'line breaks or fields changed' });
    const fmt = (v: NsView, r: XmlElement): string => {
      const rPr = v.child(r, NS.A, 'rPr');
      return rPr ? serializeElement(rPr) : '';
    };
    const allowed = new Set(ra.filter((r) => r.kind === 'text').map((r) => fmt(va, r.el)));
    if (rb.some((r) => r.kind === 'text' && !allowed.has(fmt(vb, r.el))))
      diffs.push({
        kind: 'runs',
        where,
        detail: 'formatting of a text run is not one the paragraph had',
      });
  }
}

/** Connectors linked (`stCxn`/`endCxn`) to a shape with expected bounds or to its descendants. */
function attachedConnectors(
  deck: Deck,
  moved: ReadonlyMap<string, Partial<Bounds>> | undefined,
): Set<string> {
  const out = new Set<string>();
  if (!moved) return out;
  const walk = function* (list: readonly Shape[]): Generator<Shape> {
    for (const s of list) {
      yield s;
      yield* walk(s.children);
    }
  };
  for (const id of moved.keys()) {
    let shape: Shape;
    try {
      shape = deck.getShape(id);
    } catch (err) {
      if (!(err instanceof PptxError)) throw err;
      continue;
    }
    const nv = new Set([...walk([shape])].map((s) => String(s.nvId)));
    const slide = deck.slides[shape.slideIndex - 1]!;
    const v = nsView(deck.pkg.getXml(slide.partName));
    for (const c of walk(slide.shapes)) {
      if (c.kind !== 'connector') continue;
      const nvc = v.child(elementOf.get(c)!, NS.P, 'nvCxnSpPr');
      const cnv = nvc && v.child(nvc, NS.P, 'cNvCxnSpPr');
      const links = cnv
        ? v.children(cnv, NS.A).filter((l) => ['stCxn', 'endCxn'].includes(v.local(l)))
        : [];
      const spPr = v.child(elementOf.get(c)!, NS.P, 'spPr');
      const geom = spPr && v.child(spPr, NS.A, 'prstGeom');
      const straight = ['line', 'straightConnector1'].includes(
        (geom && v.attr(geom, 'prst')) ?? '',
      );
      if (straight && links.some((l) => nv.has(v.attr(l, 'id') ?? ''))) out.add(c.id);
    }
  }
  return out;
}

/** Throws `EDIT_VERIFY_FAILED` (with `detail.differences`) unless the report is ok. */
export function assertEditOk(report: EditReport): void {
  if (report.ok) return;
  const first = report.differences[0]!;
  throw new PptxError(
    ErrorCode.EDIT_VERIFY_FAILED,
    `The edited file failed verification (${report.differences.length} difference(s); first: ${first.kind} at ${first.where}: ${first.detail})`,
    { differences: report.differences },
  );
}

/**
 * After a slide size change, no picture or shape of a master or layout (they draw on every
 * slide) may reach past the new slide's edges unless it already did past the old one's. Groups
 * (which keep their frame) and placeholders (stretched with the slide) are not checked.
 */
function checkDesignEdges(diffs: EditDifference[], a: Deck, b: Deck): void {
  const box = (deck: Deck, part: string, i: number) => {
    const s = deck.partShapes(part)[i];
    const e = s && elementOf.get(s);
    const doc = deck.softXml(part);
    const x = e && doc && xfrmElementOf(nsView(doc), e);
    if (!s || !x || !doc) return null;
    const info = readXfrm(nsView(doc), x);
    return {
      s,
      b: {
        x: info.local.off[0],
        y: info.local.off[1],
        cx: info.local.ext[0],
        cy: info.local.ext[1],
      },
    };
  };
  const out = (
    r: { x: number; y: number; cx: number; cy: number },
    s: { cx: number; cy: number },
  ) => r.x < -1 || r.y < -1 || r.x + r.cx > s.cx + 1 || r.y + r.cy > s.cy + 1;
  for (const part of [...b.masterParts, ...b.layoutParts]) {
    if (!a.softXml(part) || !b.softXml(part)) continue;
    const n = Math.min(a.partShapes(part).length, b.partShapes(part).length);
    for (let i = 0; i < n; i++) {
      const before = box(a, part, i);
      const after = box(b, part, i);
      if (!before || !after || after.s.placeholder || after.s.kind === 'group') continue;
      if (!out(before.b, a.slideSize) && out(after.b, b.slideSize))
        diffs.push({
          kind: 'geometry',
          where: part,
          detail: `${after.s.name || after.s.kind} now reaches past the edge of the new slide`,
        });
    }
  }
}
