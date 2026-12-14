import { ErrorCode, PptxError } from '../errors.js';
import type { XmlDocument, XmlElement } from '../xml/tree.js';
import type { PptxPackage } from '../package.js';
import { parseId } from './ids.js';
import { parseSlideModel, reparseRuns } from './shapes.js';
import type { SlideModel } from './shapes.js';
import { buildSections, readPresentation, REL_TYPE } from './presentation.js';
import { forgetNsView, NS, nsView, refreshNsView } from './ns.js';
import { elementOf } from './shapes.js';
import { serializeElement } from '../xml/serialize.js';
import { DeckCache, freezeTheme, frozenMap } from './cache.js';
import { buildColourMap, colourMapKey } from './colour-map.js';
import type { ColourMapTarget } from './colour-map.js';
import { SlideImpl } from './slide.js';
import { parseTheme } from './theme.js';
import { findPlaceholderChain } from './placeholders.js';
import type { PlaceholderChain } from './placeholders.js';
import { paragraphContext, runInput } from './text-chain.js';
import type { ParagraphContext } from './text-chain.js';
import {
  resolveShapeModel,
  resolveSlideBackground,
  resolveTextBodyProps,
} from './shape-resolve.js';
import { headerStyleBordersOf, resolveCellFillOf, tableHeaderRowOf } from './tables.js';
import { fontInheritorsOf, fontOriginOf } from './font-origin.js';
import { sizeInheritorsOf, sizeOriginOf } from './size-origin.js';
import { chartTitleParagraphsOf, notesParagraphsOf } from './part-text.js';
import type { PartParagraph } from './part-text.js';
import { pictureInfoOf } from './picture-info.js';
import { readXfrm, xfrmElementOf } from './geometry.js';
import type { PictureInfo } from './picture-info.js';
import { masterBodySizeOf, styledTextOf, themeFontsOf } from './text-info.js';
import type { StyledTextReason, ThemeFontScheme } from './text-info.js';
import type { FontSlot, FontTarget } from '../ops/types.js';
import { chainSize, resolveParagraphProps, resolveRunProps } from './text.js';
import type {
  Bounds,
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
  TextBodyProps,
  Theme,
} from './types.js';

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
  /** @internal All derived values; cleared by `invalidate`. */
  readonly cache = new DeckCache();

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
    const hit = this.cache.runs.get(id);
    if (hit) return hit;
    const run = this.getRun(id);
    const ctx = this.paragraphCtx(this.getParagraph(id.slice(0, id.lastIndexOf('/'))));
    const resolved = resolveRunProps(runInput(this, ctx, run), ctx.env);
    this.cache.runs.set(id, resolved);
    return resolved;
  }

  /**
   * Size (pt) of a paragraph's end mark (`a:endParaRPr`, else its style chain): the height of
   * an empty paragraph.
   */
  endParagraphSize(paragraphId: string): Resolved<number> {
    const para = this.getParagraph(paragraphId);
    const ctx = this.paragraphCtx(para);
    const end = ctx.ns.child(elementOf.get(para)!, NS.A, 'endParaRPr');
    return chainSize([
      { source: 'run', part: ctx.slide.partName, ns: ctx.ns, rPr: end },
      ...ctx.levels.slice(1),
    ]);
  }

  /**
   * The style level (or run) that defines the typeface of a run slot, or null when the font
   * comes only from the theme (or is unknown behind a missing table style).
   */
  fontOrigin(runId: string, slot: FontSlot): FontTarget | null {
    return fontOriginOf(this, runId, slot);
  }

  /** Run ids (all slides, document order) whose font origin for `slot` is `target` (cached). */
  fontInheritors(target: FontTarget, slot: FontSlot): string[] {
    const key = `${slot}|${JSON.stringify(target)}`;
    let hit = this.cache.fontInheritors.get(key);
    if (!hit) {
      hit = fontInheritorsOf(this, target, slot);
      this.cache.fontInheritors.set(key, hit);
    }
    return [...hit];
  }

  /**
   * The style level (or run) that sets a run's font size (`sz`), or null when the size is the
   * built-in default (18 pt) or comes from a level that cannot be edited.
   */
  sizeOrigin(runId: string): FontTarget | null {
    return sizeOriginOf(this, runId);
  }

  /** Run ids (all slides, document order) whose size origin is `target` (cached). */
  sizeInheritors(target: FontTarget): string[] {
    const key = `size|${JSON.stringify(target)}`;
    let hit = this.cache.fontInheritors.get(key);
    if (!hit) {
      hit = sizeInheritorsOf(this, target);
      this.cache.fontInheritors.set(key, hit);
    }
    return [...hit];
  }

  /**
   * Theme colours (`dk1` … `folHlink` → `RRGGBB`) of the theme a slide (1-based) or slide master
   * uses; null without a usable theme.
   */
  themeColours(target: { slide: number } | { master: string }): ReadonlyMap<string, string> | null {
    const master = 'master' in target ? target.master : this.slides[target.slide - 1]?.masterPart;
    return master ? (this.themeFor(master)?.colours ?? null) : null;
  }

  /** Theme part a slide master uses, or null. */
  themePartOf(masterPart: string): string | null {
    return this.themeFor(masterPart)?.part ?? null;
  }

  /** Colour map in effect on a slide (1-based): `tx1` → `dk1`, `bg1` → `lt1` … */
  colourMap(slideIndex: number): ReadonlyMap<string, string> {
    return this.colourMapFor({ slide: slideIndex });
  }

  /** Bytes of a part of the deck's package (e.g. an image from `pictureInfo`). */
  partBytes(part: string): Uint8Array {
    return this.pkg.getBytes(part);
  }

  /**
   * A title slide: it has a centred-title placeholder or its layout is of type `title`
   * (1-based index; false for unknown slides).
   */
  isTitleSlide(slideIndex: number): boolean {
    const slide = this.slides[slideIndex - 1];
    if (!slide) return false;
    if (slide.shapes.some((s) => s.placeholder?.type === 'ctrTitle')) return true;
    const doc = slide.layoutPart ? this.softXml(slide.layoutPart) : null;
    return !!doc && nsView(doc).attr(doc.root, 'type') === 'title';
  }

  /** Placeholder types of a slide's layout (1-based index); empty without a layout. */
  layoutPlaceholderTypes(slideIndex: number): string[] {
    const slide = this.slides[slideIndex - 1];
    if (!slide?.layoutPart || !this.softXml(slide.layoutPart)) return [];
    return this.partShapes(slide.layoutPart).flatMap((s) =>
      s.placeholder ? [s.placeholder.type] : [],
    );
  }

  /**
   * Layout and master parts that draw text of their own on the slides using them: shapes that
   * are not placeholders (a "Confidential" text box, a table) with visible text. Edits to shared
   * style levels (master text styles, presentation defaults) would restyle that text, which the
   * edit verifier does not compare.
   */
  drawnTemplateText(): string[] {
    const hasText = (s: Shape): boolean =>
      [...s.paragraphs, ...(s.table?.cells.flatMap((c) => c.paragraphs) ?? [])].some((p) =>
        p.runs.some((r) => r.kind !== 'break' && r.text.trim() !== ''),
      ) || s.children.some(hasText);
    return [...this.layoutParts, ...this.masterParts].filter(
      (part) =>
        !!this.softXml(part) && this.partShapes(part).some((s) => !s.placeholder && hasText(s)),
    );
  }

  /**
   * Boxes (slide EMU) of the shapes a slide shows from its layout and master that are not
   * placeholders (logos, bars, lines, pictures), top-level shapes only, hidden ones left out;
   * empty when the slide (or its layout) hides master shapes.
   */
  templateShapeBounds(slideIndex: number): Bounds[] {
    const s = this.slides[slideIndex - 1];
    if (!s?.layoutPart || !this.showsMasterShapes(s.partName)) return [];
    const parts = [s.layoutPart];
    if (s.masterPart && this.showsMasterShapes(s.layoutPart)) parts.push(s.masterPart);
    const out: Bounds[] = [];
    for (const part of parts) {
      const doc = this.softXml(part);
      if (!doc) continue;
      const v = nsView(doc);
      for (const shape of this.partShapes(part)) {
        if (shape.placeholder || shape.hidden) continue;
        const el = elementOf.get(shape);
        const x = el && xfrmElementOf(v, el);
        if (!x) continue;
        const { off, ext } = readXfrm(v, x).local;
        if (ext[0] > 0 || ext[1] > 0) out.push({ x: off[0], y: off[1], cx: ext[0], cy: ext[1] });
      }
    }
    return out;
  }

  /**
   * Image part, crop and fill mode of a picture, or of a shape filled with a picture of its own
   * (`p:spPr/a:blipFill`); null for other shapes or without a blip fill.
   */
  pictureInfo(id: string): PictureInfo | null {
    return pictureInfoOf(this, id);
  }

  /**
   * Whether a table's style draws borders on its header row (`none`, `visible`, or `unknown`
   * for a style the deck does not define); null for other shapes.
   */
  tableHeaderBorders(shapeId: string): 'none' | 'visible' | 'unknown' | null {
    return headerStyleBordersOf(this, this.getShape(shapeId));
  }

  /** Header-row flag of a table (`a:tblPr@firstRow`); null for shapes that are not tables. */
  tableHeaderRow(id: string): boolean | null {
    return tableHeaderRowOf(this, this.getShape(id));
  }

  /** Paragraphs of a slide's (1-based) notes body, read from the current XML (not cached). */
  notesParagraphs(slideIndex: number): PartParagraph[] {
    return notesParagraphsOf(this, slideIndex);
  }

  /** Paragraphs of a chart part's rich-text titles (chart and axis titles; not cached). */
  chartTitleParagraphs(chartPart: string): PartParagraph[] {
    return chartTitleParagraphsOf(this, chartPart);
  }

  /** Fonts of the theme used by a slide master (frozen), or null when it has no usable theme. */
  themeFonts(masterPart: string): ThemeFontScheme | null {
    return themeFontsOf(this, masterPart);
  }

  /**
   * Where a slide's background comes from: the part (slide, layout or master) whose `p:bg`
   * applies, and whether it is a fill of its own (`p:bgPr`) or a theme reference (`p:bgRef`).
   */
  backgroundSource(slideIndex: number): { part: string; kind: 'fill' | 'reference' } | null {
    const slide = this.slides[slideIndex - 1];
    if (!slide) return null;
    for (const part of [slide.partName, slide.layoutPart, slide.masterPart]) {
      const doc = part ? this.softXml(part) : null;
      if (!part || !doc) continue;
      const v = nsView(doc);
      const cSld = v.child(doc.root, NS.P, 'cSld');
      const bg = cSld && v.child(cSld, NS.P, 'bg');
      if (!bg) continue;
      if (v.child(bg, NS.P, 'bgPr')) return { part, kind: 'fill' };
      if (v.child(bg, NS.P, 'bgRef')) return { part, kind: 'reference' };
    }
    return null;
  }

  /**
   * Whether a slide or layout part shows the shapes of its layout and master (`showMasterSp`,
   * default true).
   */
  showsMasterShapes(part: string): boolean {
    const doc = this.softXml(part);
    if (!doc) return true;
    const v = nsView(doc);
    const raw = v.attr(doc.root, 'showMasterSp');
    return !(raw === '0' || raw === 'false' || raw === 'off');
  }

  /** Typefaces of the fonts embedded in the file (`p:embeddedFontLst`), in file order. */
  embeddedFonts(): string[] {
    const doc = this.pkg.getXml(this.pkg.mainPart);
    const v = nsView(doc);
    const lst = v.child(doc.root, NS.P, 'embeddedFontLst');
    const out: string[] = [];
    for (const e of lst ? v.children(lst, NS.P, 'embeddedFont') : []) {
      const f = v.child(e, NS.P, 'font');
      const face = f && v.attr(f, 'typeface');
      if (face) out.push(face);
    }
    return out;
  }

  /** Points of the master's body text level 1 (`p:txStyles/p:bodyStyle`), when defined. */
  masterBodySize(masterPart: string): number | undefined {
    return masterBodySizeOf(this, masterPart);
  }

  /**
   * Why a run's text is styled like WordArt (body warp or 3-D, run outline or picture, gradient
   * or pattern fill), or null for plain text.
   */
  styledText(runId: string): StyledTextReason | null {
    return styledTextOf(this, runId);
  }

  /**
   * The text-body settings of a slide shape (its `a:bodyPr` and `a:lstStyle`, serialised), or
   * null without a text body: two text boxes with the same key lay their text out alike.
   */
  textBodyKey(shapeId: string): string | null {
    const shape = this.getShape(shapeId);
    const el = elementOf.get(shape);
    const slide = this.slides[shape.slideIndex - 1]!;
    const v = nsView(this.pkg.getXml(slide.partName));
    const body = el && v.child(el, NS.P, 'txBody');
    if (!body) return null;
    return ['bodyPr', 'lstStyle']
      .map((local) => {
        const c = v.child(body, NS.A, local);
        return c ? serializeElement(c) : '';
      })
      .join('');
  }

  /**
   * How a slide shape itself is drawn apart from its position and text: its resolved fill and
   * outline, its geometry when either is visible, and its effects (`a:effectLst`, 3-D, the
   * style's effect reference). Two shapes with the same key look alike at the same size; a
   * shape without fill, outline or effects has the same key whatever its geometry.
   */
  shapeStyleKey(shapeId: string): string {
    const shape = this.getShape(shapeId);
    const el = elementOf.get(shape);
    const slide = this.slides[shape.slideIndex - 1]!;
    const v = nsView(this.pkg.getXml(slide.partName));
    const r = this.resolveShape(shapeId);
    const fill = r.fill.value;
    const line = r.outline.value;
    const visible = fill?.type !== 'none' || (line !== undefined && line.fill.type !== 'none');
    const spPr = el && v.child(el, NS.P, 'spPr');
    const kids = spPr ? v.children(spPr) : [];
    const geometry = visible
      ? kids
          .filter((c) => v.is(c, NS.A, 'prstGeom') || v.is(c, NS.A, 'custGeom'))
          .map((c) => serializeElement(c))
      : [];
    const effects = kids
      .filter(
        (c) =>
          (v.is(c, NS.A, 'effectLst') && v.children(c).length > 0) ||
          v.is(c, NS.A, 'effectDag') ||
          v.is(c, NS.A, 'scene3d') ||
          v.is(c, NS.A, 'sp3d'),
      )
      .map((c) => serializeElement(c));
    const style = el && v.child(el, NS.P, 'style');
    const effectRef = style && v.child(style, NS.A, 'effectRef');
    const ref = effectRef ? (v.attr(effectRef, 'idx') ?? '0') : '0';
    return JSON.stringify([
      fill ?? null,
      line ?? null,
      geometry,
      effects,
      ref === '0' ? null : ref,
    ]);
  }

  /** Resolved paragraph properties (cached, frozen). */
  resolveParagraph(id: string): ResolvedParagraph {
    const hit = this.cache.paragraphs.get(id);
    if (hit) return hit;
    const para = this.getParagraph(id);
    const ctx = this.paragraphCtx(para);
    const resolved = resolveParagraphProps(id, para.level, ctx.levels, ctx.env);
    this.cache.paragraphs.set(id, resolved);
    return resolved;
  }

  /** Text-body insets, anchor, wrap and direction of a slide shape (through its placeholder chain). */
  textBodyProps(shapeId: string): TextBodyProps {
    return resolveTextBodyProps(this, this.getShape(shapeId));
  }

  /** Resolved geometry, fill, outline and autofit of a shape (cached, frozen). */
  resolveShape(id: string): ResolvedShape {
    let hit = this.cache.shapes.get(id);
    if (!hit) {
      hit = resolveShapeModel(this, this.getShape(id));
      this.cache.shapes.set(id, hit);
    }
    return hit;
  }

  /** Resolved background of a slide (1-based index; cached, frozen). */
  resolveBackground(slideIndex: number): Resolved<Fill> {
    let hit = this.cache.backgrounds.get(slideIndex);
    if (!hit) {
      const slide = this.slides[slideIndex - 1];
      if (!slide)
        throw new PptxError(ErrorCode.MODEL_ID_NOT_FOUND, `No slide with index ${slideIndex}`, {
          id: String(slideIndex),
        });
      hit = resolveSlideBackground(this, slide);
      this.cache.backgrounds.set(slideIndex, hit);
    }
    return hit;
  }

  /** Resolved fill of a table cell (`s1-4/c0,1`; cached, frozen). */
  resolveCellFill(cellId: string): Resolved<Fill> {
    let hit = this.cache.cellFills.get(cellId);
    if (!hit) {
      hit = resolveCellFillOf(this, cellId);
      this.cache.cellFills.set(cellId, hit);
    }
    return hit;
  }

  /** @internal */
  paragraphCtx(para: Paragraph): ParagraphContext {
    let ctx = this.cache.paraContexts.get(para.id);
    if (!ctx) {
      ctx = paragraphContext(this, para);
      this.cache.paraContexts.set(para.id, ctx);
    }
    return ctx;
  }

  /** @internal Shape tree of a layout or master part (parsed once, cached). */
  partShapes(part: string): readonly Shape[] {
    let m = this.cache.partModels.get(part);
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
      this.cache.partModels.set(part, m);
    }
    return m.shapes;
  }

  /** @internal Layout and master placeholders a slide placeholder inherits from (cached). */
  placeholderChain(shape: Shape): PlaceholderChain {
    let chain = this.cache.phChains.get(shape);
    if (!chain) {
      chain = findPlaceholderChain(
        shape,
        this.slides[shape.slideIndex - 1]!,
        (p) => this.partShapes(p),
        (w) => this.warn(w),
      );
      this.cache.phChains.set(shape, chain);
    }
    return chain;
  }

  /**
   * @internal Theme of a slide master (cached), or null when the master has no usable theme.
   * A missing theme part yields only the load-time MISSING_THEME warning, never a second one here.
   */
  themeFor(masterPart: string): Theme | null {
    const hit = this.cache.themes.get(masterPart);
    if (hit !== undefined) return hit;
    const pkg = this.pkg;
    const rel = pkg.relationships(masterPart).find((r) => r.type === REL_TYPE.theme);
    const tp = rel ? pkg.resolve(masterPart, rel) : null;
    const theme =
      tp !== null && pkg.hasPart(tp) && this.softXml(tp) ? freezeTheme(parseTheme(pkg, tp)) : null;
    this.cache.themes.set(masterPart, theme);
    return theme;
  }

  /**
   * @internal Colour map (e.g. tx1 to dk1) in effect for a slide (1-based index), a layout or a master:
   * the master's p:clrMap, replaced by the layout's, then the slide's overrideClrMapping when present.
   */
  colourMapFor(target: ColourMapTarget): ColourMap {
    const key = colourMapKey(target);
    let cached = this.cache.colourMaps.get(key);
    if (!cached) {
      cached = frozenMap(buildColourMap(this, target));
      this.cache.colourMaps.set(key, cached);
    }
    return cached;
  }

  /**
   * @internal Drops every cached value derived from the given parts (all parts when omitted):
   * resolved values, shape trees, placeholder chains, themes and colour maps, plus the namespace
   * view of each part's current XML tree. Call after editing a part in place or replacing its tree
   * with `setPartXml`; ids stay stable, but model objects are re-parsed on next access.
   */
  invalidate(parts?: readonly string[]): void {
    for (const part of parts ?? this.pkg.listParts()) {
      if (!this.pkg.hasPart(part)) continue;
      try {
        forgetNsView(this.pkg.getXml(part));
      } catch (e) {
        if (!(e instanceof PptxError)) throw e; // not XML or corrupt: nothing to forget
      }
    }
    this.cache.reset();
  }

  /**
   * @internal After an edit confined to properties inside `el` of `part` (no shape, paragraph
   * or run added, removed or reordered): keeps the shape trees, drops the resolved values.
   */
  invalidateWithin(part: string, doc: XmlDocument, el: XmlElement, runsOf?: string): void {
    if (!refreshNsView(doc, el)) {
      this.invalidate([part]);
      return;
    }
    if (runsOf !== undefined) {
      // the paragraph's runs were replaced: re-read them in the cached slide model, if any
      const slide = parseId(runsOf)?.slideIndex;
      const model = slide === undefined ? undefined : this.cache.slideModels.get(slide);
      const para = model?.paragraphById.get(runsOf);
      if (model && (!para || !reparseRuns(model, nsView(doc), para))) {
        this.invalidate([part]);
        return;
      }
    }
    this.cache.resetResolved();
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

export function loadDeck(pkg: PptxPackage): Deck {
  return new Deck(pkg);
}
