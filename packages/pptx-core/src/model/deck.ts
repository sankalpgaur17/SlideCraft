import { ErrorCode, PptxError } from '../errors.js';
import type { XmlDocument } from '../xml/tree.js';
import type { PptxPackage } from '../package.js';
import { parseId } from './ids.js';
import { parseSlideModel } from './shapes.js';
import type { SlideModel } from './shapes.js';
import { notesBodyText, buildSections, readPresentation, REL_TYPE } from './presentation.js';
import { NS, nsView } from './ns.js';
import { parseTheme } from './theme.js';
import { findPlaceholderChain } from './placeholders.js';
import type { PlaceholderChain } from './placeholders.js';
import { paragraphContext, runInput } from './text-chain.js';
import type { ParagraphContext } from './text-chain.js';
import { resolveShapeModel, resolveSlideBackground } from './shape-resolve.js';
import { resolveCellFillOf } from './tables.js';
import { resolveParagraphProps, resolveRunProps } from './text.js';
import type {
  ColourMap,
  DeckWarning,
  Paragraph,
  ResolvedParagraph,
  Fill,
  Resolved,
  ResolvedRun,
  ResolvedShape,
  Run,
  Section,
  Shape,
  SkippedItem,
  Slide,
  SlideSize,
  Theme,
} from './types.js';

const DEFAULT_COLOUR_MAP: ReadonlyArray<[string, string]> = [
  ['bg1', 'lt1'],
  ['tx1', 'dk1'],
  ['bg2', 'lt2'],
  ['tx2', 'dk2'],
  ['accent1', 'accent1'],
  ['accent2', 'accent2'],
  ['accent3', 'accent3'],
  ['accent4', 'accent4'],
  ['accent5', 'accent5'],
  ['accent6', 'accent6'],
  ['hlink', 'hlink'],
  ['folHlink', 'folHlink'],
];

export class Deck {
  readonly slideSize: SlideSize;
  readonly slides: readonly Slide[];
  readonly sections: readonly Section[];
  readonly masterParts: readonly string[];
  readonly layoutParts: readonly string[];
  readonly themeParts: readonly string[];

  /** @internal */
  readonly pkg: PptxPackage;
  private readonly _warnings: DeckWarning[] = [];
  private readonly warnKeys = new Set<string>();
  private readonly themes = new Map<string, Theme | null>();
  private readonly colourMaps = new Map<string, ColourMap>();
  private readonly partModels = new Map<string, SlideModel>();
  private readonly phChains = new WeakMap<Shape, PlaceholderChain>();
  private readonly paraContexts = new Map<string, ParagraphContext>();
  private readonly runCache = new Map<string, ResolvedRun>();
  private readonly paraCache = new Map<string, ResolvedParagraph>();
  private readonly shapeCache = new Map<string, ResolvedShape>();
  private readonly cellFillCache = new Map<string, Resolved<Fill>>();
  private readonly bgCache = new Map<number, Resolved<Fill>>();

  /** @internal use loadDeck */
  constructor(pkg: PptxPackage) {
    this.pkg = pkg;
    const info = readPresentation(pkg);
    this.slideSize = info.slideSize;
    const main = pkg.mainPart;
    const mainRels = pkg.relationships(main);
    const target = (from: string, rId: string, type: string): string | null => {
      const rel = this.relsOf(from).find((r) => r.id === rId && r.type === type);
      return rel ? pkg.resolve(from, rel) : null;
    };

    // masters, layouts, themes
    const masters: string[] = [];
    const layouts: string[] = [];
    const themes: string[] = [];
    const push = (list: string[], p: string): void => {
      if (!list.includes(p)) list.push(p);
    };
    const masterRels = info.masterRIds.length
      ? info.masterRIds.map((id) =>
          mainRels.find((r) => r.id === id && r.type === REL_TYPE.slideMaster),
        )
      : mainRels.filter((r) => r.type === REL_TYPE.slideMaster);
    for (const rel of masterRels) {
      const mp = rel ? pkg.resolve(main, rel) : null;
      if (mp === null || !pkg.hasPart(mp)) {
        this.warn({
          code: 'BAD_REFERENCE',
          part: main,
          detail: 'Slide master reference does not point to an existing part',
        });
        continue;
      }
      push(masters, mp);
      for (const lr of pkg.relationships(mp)) {
        if (lr.type !== REL_TYPE.slideLayout) continue;
        const lp = pkg.resolve(mp, lr);
        if (lp !== null && pkg.hasPart(lp)) push(layouts, lp);
        else
          this.warn({
            code: 'MISSING_LAYOUT',
            part: mp,
            detail: `Layout ${lr.target} listed by the master is missing`,
          });
      }
      const tr = pkg.relationships(mp).find((r) => r.type === REL_TYPE.theme);
      const tp = tr ? pkg.resolve(mp, tr) : null;
      if (tp !== null && pkg.hasPart(tp)) push(themes, tp);
      else
        this.warn({
          code: 'MISSING_THEME',
          part: mp,
          detail: 'Slide master has no usable theme part',
        });
    }
    this.masterParts = masters;
    this.layoutParts = layouts;
    this.themeParts = themes;

    // slides
    const slides: Slide[] = [];
    const indexBySldId = new Map<number, number>();
    for (const entry of info.sldIds) {
      const sp = target(main, entry.rId, REL_TYPE.slide);
      if (sp === null || !pkg.hasPart(sp)) {
        this.warn({
          code: 'BAD_REFERENCE',
          part: main,
          detail: `Slide ${entry.sldId} (${entry.rId}) points to a missing slide part`,
        });
        continue;
      }
      const index = slides.length + 1;
      indexBySldId.set(entry.sldId, index);
      const { layoutPart, masterPart } = this.chain(sp);
      slides.push(new SlideImpl(this, index, entry.sldId, sp, layoutPart, masterPart));
    }
    this.slides = slides;
    this.sections = buildSections(info.sectionDefs, indexBySldId);
  }

  private relsOf(from: string): ReturnType<PptxPackage['relationships']> {
    return this.pkg.relationships(from);
  }

  /** Follows slide to layout to master, tracking visited parts to stop loops. */
  private chain(slidePart: string): { layoutPart: string | null; masterPart: string | null } {
    const pkg = this.pkg;
    const lrel = pkg.relationships(slidePart).find((r) => r.type === REL_TYPE.slideLayout);
    const lp = lrel ? pkg.resolve(slidePart, lrel) : null;
    if (lp === null || !pkg.hasPart(lp)) {
      this.warn({
        code: 'MISSING_LAYOUT',
        part: slidePart,
        detail: 'Slide has no usable layout part',
      });
      return { layoutPart: null, masterPart: null };
    }
    const visited = new Set<string>([slidePart, lp]);
    let current = lp;
    for (;;) {
      const mrel = pkg.relationships(current).find((r) => r.type === REL_TYPE.slideMaster);
      if (!mrel) {
        if (current === lp) {
          this.warn({
            code: 'MISSING_MASTER',
            part: lp,
            detail: 'Layout has no slide master relationship',
          });
          return { layoutPart: lp, masterPart: null };
        }
        return { layoutPart: lp, masterPart: current };
      }
      const next = pkg.resolve(current, mrel);
      if (next === null || !pkg.hasPart(next)) {
        this.warn({
          code: 'MISSING_MASTER',
          part: current,
          detail: 'Slide master part is missing',
        });
        return { layoutPart: lp, masterPart: null };
      }
      if (visited.has(next)) {
        this.warn({
          code: 'REFERENCE_LOOP',
          part: current,
          detail: `Layout/master relationships loop back to ${next}`,
        });
        return { layoutPart: lp, masterPart: null };
      }
      visited.add(next);
      current = next;
    }
  }

  get warnings(): readonly DeckWarning[] {
    return this._warnings;
  }

  /** Parses every slide, so every skipped item is known. */
  get skipped(): readonly SkippedItem[] {
    const out: SkippedItem[] = [];
    for (const s of this.slides) out.push(...(s as SlideImpl).model().skipped);
    return out;
  }

  getShape(id: string): Shape {
    return this.lookup(id, (m) => m.shapeById.get(id));
  }

  getParagraph(id: string): Paragraph {
    return this.lookup(id, (m) => m.paragraphById.get(id));
  }

  getRun(id: string): Run {
    return this.lookup(id, (m) => m.runById.get(id));
  }

  private lookup<T>(id: string, get: (m: SlideModel) => T | undefined): T {
    const parsed = parseId(id);
    const slide = parsed ? this.slides[parsed.slideIndex - 1] : undefined;
    const found = slide ? get((slide as SlideImpl).model()) : undefined;
    if (found === undefined) {
      throw new PptxError(ErrorCode.MODEL_ID_NOT_FOUND, `No model object with id "${id}"`, { id });
    }
    return found;
  }

  /** Resolved text properties of a run (cached, frozen). */
  resolveRun(id: string): ResolvedRun {
    const hit = this.runCache.get(id);
    if (hit) return hit;
    const run = this.getRun(id);
    const ctx = this.paragraphCtx(this.getParagraph(id.slice(0, id.lastIndexOf('/'))));
    const resolved = resolveRunProps(runInput(this, ctx, run), ctx.env);
    this.runCache.set(id, resolved);
    return resolved;
  }

  /** Resolved paragraph properties (cached, frozen). */
  resolveParagraph(id: string): ResolvedParagraph {
    const hit = this.paraCache.get(id);
    if (hit) return hit;
    const para = this.getParagraph(id);
    const ctx = this.paragraphCtx(para);
    const resolved = resolveParagraphProps(id, para.level, ctx.levels, ctx.env);
    this.paraCache.set(id, resolved);
    return resolved;
  }

  /** Resolved geometry, fill, outline and autofit of a shape (cached, frozen). */
  resolveShape(id: string): ResolvedShape {
    let hit = this.shapeCache.get(id);
    if (!hit) {
      hit = resolveShapeModel(this, this.getShape(id));
      this.shapeCache.set(id, hit);
    }
    return hit;
  }

  /** Resolved background of a slide (1-based index; cached, frozen). */
  resolveBackground(slideIndex: number): Resolved<Fill> {
    let hit = this.bgCache.get(slideIndex);
    if (!hit) {
      const slide = this.slides[slideIndex - 1];
      if (!slide)
        throw new PptxError(ErrorCode.MODEL_ID_NOT_FOUND, `No slide with index ${slideIndex}`, {
          id: String(slideIndex),
        });
      hit = resolveSlideBackground(this, slide);
      this.bgCache.set(slideIndex, hit);
    }
    return hit;
  }

  /** Resolved fill of a table cell (`s1-4/c0,1`; cached, frozen). */
  resolveCellFill(cellId: string): Resolved<Fill> {
    let hit = this.cellFillCache.get(cellId);
    if (!hit) {
      hit = resolveCellFillOf(this, cellId);
      this.cellFillCache.set(cellId, hit);
    }
    return hit;
  }

  private paragraphCtx(para: Paragraph): ParagraphContext {
    let ctx = this.paraContexts.get(para.id);
    if (!ctx) {
      ctx = paragraphContext(this, para);
      this.paraContexts.set(para.id, ctx);
    }
    return ctx;
  }

  /** @internal Shape tree of a layout or master part (parsed once, cached). */
  partShapes(part: string): readonly Shape[] {
    let m = this.partModels.get(part);
    if (!m) {
      m = this.softXml(part)
        ? parseSlideModel(this.pkg, 0, part, (w) => this.warn(w))
        : {
            shapes: [],
            skipped: [],
            shapeById: new Map(),
            paragraphById: new Map(),
            runById: new Map(),
          };
      this.partModels.set(part, m);
    }
    return m.shapes;
  }

  /** @internal Layout and master placeholders a slide placeholder inherits from (cached). */
  placeholderChain(shape: Shape): PlaceholderChain {
    let chain = this.phChains.get(shape);
    if (!chain) {
      chain = findPlaceholderChain(
        shape,
        this.slides[shape.slideIndex - 1]!,
        (p) => this.partShapes(p),
        (w) => this.warn(w),
      );
      this.phChains.set(shape, chain);
    }
    return chain;
  }

  /**
   * @internal Theme of a slide master (cached), or null when the master has no usable theme.
   * A missing theme part yields only the load-time MISSING_THEME warning, never a second one here.
   */
  themeFor(masterPart: string): Theme | null {
    const hit = this.themes.get(masterPart);
    if (hit !== undefined) return hit;
    const pkg = this.pkg;
    const rel = pkg.relationships(masterPart).find((r) => r.type === REL_TYPE.theme);
    const tp = rel ? pkg.resolve(masterPart, rel) : null;
    const theme = tp !== null && pkg.hasPart(tp) && this.softXml(tp) ? parseTheme(pkg, tp) : null;
    this.themes.set(masterPart, theme);
    return theme;
  }

  /**
   * @internal Colour map (e.g. tx1 to dk1) in effect for a slide (1-based index), a layout or a master:
   * the master's p:clrMap, replaced by the layout's, then the slide's overrideClrMapping when present.
   */
  colourMapFor(target: { slide: number } | { layout: string } | { master: string }): ColourMap {
    const key =
      'slide' in target
        ? `s${target.slide}`
        : 'layout' in target
          ? `l${target.layout}`
          : `m${target.master}`;
    let cached = this.colourMaps.get(key);
    if (!cached) {
      cached = this.buildColourMap(target);
      this.colourMaps.set(key, cached);
    }
    return cached;
  }

  private buildColourMap(
    target: { slide: number } | { layout: string } | { master: string },
  ): ColourMap {
    let master: string | null = null;
    let layout: string | null = null;
    let slidePart: string | null = null;
    if ('slide' in target) {
      const s = this.slides[target.slide - 1];
      if (s) {
        slidePart = s.partName;
        layout = s.layoutPart;
        master = s.masterPart;
      }
    } else if ('layout' in target) {
      layout = target.layout;
      master = this.masterOfLayout(layout);
    } else master = target.master;

    const map = new Map<string, string>(DEFAULT_COLOUR_MAP);
    const masterDoc = master === null ? null : this.softXml(master);
    if (masterDoc) {
      const ns = nsView(masterDoc);
      const el = ns.child(masterDoc.root, NS.P, 'clrMap');
      if (el)
        for (const [k, v] of el.attrs)
          if (k !== 'xmlns' && !k.startsWith('xmlns:') && !k.includes(':')) map.set(k, v);
    }
    for (const part of [layout, slidePart]) {
      if (part === null || !this.pkg.hasPart(part)) continue;
      const doc = part === slidePart ? this.pkg.getXml(part) : this.softXml(part);
      if (!doc) continue;
      const ns = nsView(doc);
      const ovr = ns.child(doc.root, NS.P, 'clrMapOvr');
      const over = ovr ? ns.child(ovr, NS.A, 'overrideClrMapping') : undefined;
      if (over)
        for (const [k, v] of over.attrs)
          if (k !== 'xmlns' && !k.startsWith('xmlns:') && !k.includes(':')) map.set(k, v);
    }
    return map;
  }

  private masterOfLayout(layout: string): string | null {
    const rel = this.pkg.relationships(layout).find((r) => r.type === REL_TYPE.slideMaster);
    const mp = rel ? this.pkg.resolve(layout, rel) : null;
    return mp !== null && this.pkg.hasPart(mp) ? mp : null;
  }

  /**
   * @internal XML of a non-slide part (theme, layout, master, tableStyles): null, with one
   * BAD_REFERENCE warning, when the part is missing or cannot be parsed.
   */
  softXml(part: string): XmlDocument | null {
    try {
      return this.pkg.getXml(part);
    } catch (e) {
      if (!(e instanceof PptxError)) throw e;
      this.warn({
        code: 'BAD_REFERENCE',
        part,
        detail: `Part cannot be read (${e.code}); treated as missing`,
      });
      return null;
    }
  }

  /** @internal Adds a warning unless an identical one exists. */
  warn(w: DeckWarning): void {
    const key = `${w.code}|${w.part ?? ''}|${w.detail}`;
    if (this.warnKeys.has(key)) return;
    this.warnKeys.add(key);
    this._warnings.push(w);
  }
}

class SlideImpl implements Slide {
  private _model: SlideModel | undefined;
  private _notes: string | null | undefined;

  constructor(
    private readonly deck: Deck,
    readonly index: number,
    readonly sldId: number,
    readonly partName: string,
    readonly layoutPart: string | null,
    readonly masterPart: string | null,
  ) {}

  get hidden(): boolean {
    const doc = this.deck.pkg.getXml(this.partName);
    const show = nsView(doc).attr(doc.root, 'show');
    return show === '0' || show === 'false';
  }

  get shapes(): readonly Shape[] {
    return this.model().shapes;
  }

  /** @internal Parses the shape tree on first access. */
  model(): SlideModel {
    this._model ??= parseSlideModel(this.deck.pkg, this.index, this.partName, (w) =>
      this.deck.warn(w),
    );
    return this._model;
  }

  get notesText(): string | null {
    if (this._notes !== undefined) return this._notes;
    const pkg = this.deck.pkg;
    const rel = pkg.relationships(this.partName).find((r) => r.type === REL_TYPE.notesSlide);
    const np = rel ? pkg.resolve(this.partName, rel) : null;
    if (np === null || !pkg.hasPart(np)) {
      if (rel)
        this.deck.warn({
          code: 'BAD_REFERENCE',
          part: this.partName,
          detail: 'Notes slide part is missing',
        });
      this._notes = null;
    } else this._notes = notesBodyText(pkg, np);
    return this._notes;
  }
}

export function loadDeck(pkg: PptxPackage): Deck {
  return new Deck(pkg);
}
