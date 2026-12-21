import type { Deck, Fill, Outline, Shape, Slide, TextBodyProps } from '@slidecraft/pptx-core';
import {
  NS,
  elementOf,
  fillEnv,
  mapThroughGroup,
  nsView,
  packageOf,
  partShapesOf,
  readXfrm,
  resolveColour,
  resolveShapeFill,
  resolveShapeOutline,
  xfrmElementOf,
} from '@slidecraft/pptx-core/internal';
import type { FillEnv, ShapeLevel } from '@slidecraft/pptx-core/internal';
import { chartItems } from './chart.js';
import { fontStack } from './fonts.js';
import { adjustValues, arrowHead, customGeometry, presetGeometry, rectPath } from './geometry.js';
import type { Geometry } from './geometry.js';
import { ImageStore, relTarget } from './images.js';
import { boxTransform, multiply, rotate, translate } from './matrix.js';
import { defaultMeasurer } from './metrics.js';
import type { TextMeasurer } from './metrics.js';
import { fillPaint, outlineStroke, paintOf, pt, solid } from './paint.js';
import { modelParagraphs } from './shape-text.js';
import type { TextContext } from './shape-text.js';
import { tableItems } from './table.js';
import { layoutText } from './text.js';
import type { LayoutParagraph, LayoutRun } from './text.js';
import type {
  DrawItem,
  GroupItem,
  ImageItem,
  Matrix,
  Paint,
  RenderNote,
  Scene,
  Stroke,
  TextBlock,
} from './types.js';
import type { NsView, XmlElement } from './xml.js';

export interface SceneOptions {
  /** Text widths; default: canvas metrics where available, else the built-in estimate. */
  measurer?: TextMeasurer;
  /** Draw the shapes of the slide's layout and master (default true, honouring `showMasterSp`). */
  template?: boolean;
}

/** Position of a shape in its parent's frame (pt) and its own rotation and flips. */
interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Own rotation (degrees clockwise), without the ancestors'. */
  rot: number;
  flipH: boolean;
  flipV: boolean;
}

interface PictureRef {
  imagePart: string | null;
  srcRect: { l: number; t: number; r: number; b: number };
  fillRect: { l: number; t: number; r: number; b: number };
  mode: 'stretch' | 'tile' | 'none';
}

interface TextSetup {
  paras: LayoutParagraph[];
  body: TextBodyProps;
  lineReduction: number;
}

/** How shapes of one part (the slide, or a layout or master) are resolved. */
interface Resolver {
  readonly part: string;
  readonly ns: NsView;
  place(shape: Shape): Place | null;
  fill(shape: Shape): Fill | undefined;
  outline(shape: Shape): Outline | undefined;
  picture(shape: Shape): PictureRef | null;
  text(shape: Shape): TextSetup | null;
}

const VERTICAL = new Set(['vert', 'eaVert', 'wordArtVert', 'mongolianVert', 'wordArtVertRtl']);

/** Builds the draw list of one slide (1-based index). Never throws on a shape: see `notes`. */
export function buildScene(deck: Deck, slideIndex: number, options: SceneOptions = {}): Scene {
  const slide = deck.slides[slideIndex - 1];
  if (!slide) throw new RangeError(`No slide ${slideIndex} (the deck has ${deck.slides.length})`);
  const b = new Builder(deck, slide, options.measurer ?? defaultMeasurer());
  const width = pt(deck.slideSize.cx);
  const height = pt(deck.slideSize.cy);
  const { background, backgroundImage } = b.background(width, height);
  const items: DrawItem[] = [];
  if (options.template !== false) items.push(...b.templateItems());
  const slideRes = b.slideResolver();
  for (const s of slide.shapes) items.push(...b.shape(s, slideRes, 0));
  return {
    slideIndex,
    width,
    height,
    background,
    backgroundImage,
    items,
    images: b.store.images,
    notes: b.notes,
    textBlocks: b.blocks,
  };
}

class Builder {
  readonly store: ImageStore;
  readonly notes: RenderNote[] = [];
  readonly blocks: TextBlock[] = [];
  private readonly textCtx: TextContext;

  constructor(
    readonly deck: Deck,
    readonly slide: Slide,
    readonly measurer: TextMeasurer,
  ) {
    this.store = new ImageStore(deck);
    this.textCtx = {
      slideIndex: slide.index,
      hlink: deck.themeColours({ slide: slide.index })?.get('hlink'),
      fontScale: 1,
    };
  }

  note(shapeId: string | null, kind: RenderNote['kind'], reason: string): void {
    this.notes.push({ shapeId, kind, reason });
  }

  background(
    w: number,
    h: number,
  ): { background: Paint | null; backgroundImage: ImageItem | null } {
    try {
      const fill = this.deck.resolveBackground(this.slide.index).value;
      if (fill?.type === 'picture') {
        const src = this.deck.backgroundSource(this.slide.index);
        const part = src ? relTarget(this.deck, src.part, fill.relId) : null;
        if (part && this.store.add(part))
          return {
            background: solid('FFFFFF'),
            backgroundImage: {
              kind: 'image',
              part,
              x: 0,
              y: 0,
              w,
              h,
              crop: frac(fill.crop),
              alpha: 1,
              tile: fill.mode === 'tile',
            },
          };
        this.note(null, 'skipped', 'background picture missing or of an unsupported type');
        return { background: solid('FFFFFF'), backgroundImage: null };
      }
      return {
        background: fillPaint(fill, { x: 0, y: 0, w, h }) ?? solid('FFFFFF'),
        backgroundImage: null,
      };
    } catch {
      this.note(null, 'skipped', 'background could not be resolved');
      return { background: solid('FFFFFF'), backgroundImage: null };
    }
  }

  slideResolver(): Resolver {
    const deck = this.deck;
    const ns = nsView(packageOf(deck).getXml(this.slide.partName));
    const ctx = this.textCtx;
    return {
      part: this.slide.partName,
      ns,
      place(shape) {
        const r = deck.resolveShape(shape.id);
        const bounds = r.bounds.value;
        if (!bounds) return null;
        const parent = shape.parentId ? deck.resolveShape(shape.parentId).rotation.value : 0;
        return {
          x: pt(bounds.x),
          y: pt(bounds.y),
          w: pt(bounds.cx),
          h: pt(bounds.cy),
          rot: (r.rotation.value ?? 0) - (parent ?? 0),
          flipH: r.flipH,
          flipV: r.flipV,
        };
      },
      fill: (shape) => deck.resolveShape(shape.id).fill.value,
      outline: (shape) => deck.resolveShape(shape.id).outline.value,
      picture: (shape) => deck.pictureInfo(shape.id),
      text(shape) {
        if (!shape.paragraphs.some((p) => p.runs.some((r) => r.text.trim()))) return null;
        const af = deck.resolveShape(shape.id).autofit.value;
        const fontScale = af?.type === 'normal' ? af.fontScale : 1;
        return {
          paras: modelParagraphs(deck, shape.paragraphs, { ...ctx, fontScale }),
          body: deck.textBodyProps(shape.id),
          lineReduction: af?.type === 'normal' ? af.lineSpacingReduction : 0,
        };
      },
    };
  }

  /** Non-placeholder shapes of the master and layout, as PowerPoint draws them behind the slide. */
  templateItems(): DrawItem[] {
    const { deck, slide } = this;
    const out: DrawItem[] = [];
    if (!deck.showsMasterShapes(slide.partName)) return out;
    const parts: string[] = [];
    if (slide.masterPart && (!slide.layoutPart || deck.showsMasterShapes(slide.layoutPart)))
      parts.push(slide.masterPart);
    if (slide.layoutPart) parts.push(slide.layoutPart);
    for (const part of parts) {
      let res: Resolver;
      let shapes: readonly Shape[];
      try {
        shapes = partShapesOf(deck, part);
        res = this.templateResolver(part, shapes);
      } catch {
        this.note(null, 'skipped', `shapes of ${part} could not be read`);
        continue;
      }
      for (const s of shapes) if (!s.placeholder) out.push(...this.shape(s, res, 0));
    }
    return out;
  }

  private templateResolver(part: string, shapes: readonly Shape[]): Resolver {
    const deck = this.deck;
    const ns = nsView(packageOf(deck).getXml(part));
    const env: FillEnv = fillEnv(deck, this.slide);
    const byId = new Map<string, Shape>();
    const walk = (list: readonly Shape[]): void => {
      for (const s of list) {
        byId.set(s.id, s);
        walk(s.children);
      }
    };
    walk(shapes);
    const levels = (s: Shape): ShapeLevel[] => {
      const el = elementOf.get(s);
      return el ? [{ source: 'master', part, ns, el }] : [];
    };
    const textCtx = this.textCtx;
    const colours = deck.themeColours({ slide: this.slide.index });
    const map = deck.colourMap(this.slide.index);
    const minor = this.slide.masterPart
      ? deck.themeFonts(this.slide.masterPart)?.minor.latin
      : undefined;
    const tx1 = colours?.get(map.get('tx1') ?? 'dk1') ?? '000000';
    return {
      part,
      ns,
      place(shape) {
        const el = elementOf.get(shape);
        const x = el && xfrmElementOf(ns, el);
        if (!x) return null;
        const own = readXfrm(ns, x);
        let b = {
          x: own.local.off[0],
          y: own.local.off[1],
          cx: own.local.ext[0],
          cy: own.local.ext[1],
        };
        for (let pid = shape.parentId; pid !== null;) {
          const g = byId.get(pid);
          const gel = g && elementOf.get(g);
          const gx = gel && xfrmElementOf(ns, gel);
          if (gx) b = mapThroughGroup(b, readXfrm(ns, gx).local);
          pid = g?.parentId ?? null;
        }
        return {
          x: pt(b.x),
          y: pt(b.y),
          w: pt(b.cx),
          h: pt(b.cy),
          rot: own.rot,
          flipH: own.flipH,
          flipV: own.flipV,
        };
      },
      fill: (shape) => resolveShapeFill(levels(shape), env).value,
      outline: (shape) => resolveShapeOutline(levels(shape), env).value,
      picture(shape) {
        const el = elementOf.get(shape);
        const bf =
          el &&
          (shape.kind === 'picture'
            ? ns.child(el, NS.P, 'blipFill')
            : ns.child(ns.child(el, NS.P, 'spPr') ?? el, NS.A, 'blipFill'));
        if (!el || !bf) return null;
        const blip = ns.child(bf, NS.A, 'blip');
        const rId = blip ? (ns.attr(blip, 'embed', NS.R) ?? null) : null;
        const rect = (e: XmlElement | undefined) => ({
          l: Number((e && ns.attr(e, 'l')) ?? 0) || 0,
          t: Number((e && ns.attr(e, 't')) ?? 0) || 0,
          r: Number((e && ns.attr(e, 'r')) ?? 0) || 0,
          b: Number((e && ns.attr(e, 'b')) ?? 0) || 0,
        });
        const stretch = ns.child(bf, NS.A, 'stretch');
        return {
          imagePart: relTarget(deck, part, rId),
          srcRect: rect(ns.child(bf, NS.A, 'srcRect')),
          fillRect: rect(stretch && ns.child(stretch, NS.A, 'fillRect')),
          mode: stretch ? 'stretch' : ns.child(bf, NS.A, 'tile') ? 'tile' : 'none',
        };
      },
      text(shape) {
        const el = elementOf.get(shape);
        const body = el && ns.child(el, NS.P, 'txBody');
        if (!el || !body) return null;
        const paras = templateParagraphs(ns, body, env, minor, tx1, textCtx.slideIndex);
        if (!paras.some((p) => p.runs.some((r) => r.text.trim()))) return null;
        return { paras, body: bodyProps(ns, body), lineReduction: 0 };
      },
    };
  }

  /** Draw items of one shape (and its children); a failure skips the shape with a note. */
  shape(shape: Shape, res: Resolver, depth: number): DrawItem[] {
    if (shape.hidden) return [];
    try {
      switch (shape.kind) {
        case 'group':
          return this.group(shape, res, depth);
        case 'shape':
        case 'connector':
        case 'picture':
          return this.drawable(shape, res);
        case 'table': {
          const place = res.place(shape);
          if (!place || res.part !== this.slide.partName) return this.box(shape, res, 'Table');
          return [
            ...tableItems(this.deck, shape, place, {
              measurer: this.measurer,
              textCtx: this.textCtx,
              ns: res.ns,
              colour: (el) => this.colourOf(res.ns, el),
              blocks: this.blocks,
            }),
          ];
        }
        case 'chart': {
          const place = res.place(shape);
          if (!place) return [];
          const items = chartItems(this.deck, shape, place, this.slide.index, this.measurer);
          if (!items) return this.box(shape, res, 'Chart');
          this.note(shape.id, 'approximated', 'chart drawn as a simple sketch of its data');
          return items;
        }
        case 'smartart':
          return this.box(shape, res, 'SmartArt');
        case 'ole':
          return this.box(shape, res, 'Embedded object');
        case 'media':
          return this.box(shape, res, 'Video or audio');
        default:
          return this.box(shape, res, 'Object');
      }
    } catch (e) {
      this.note(
        shape.id,
        'skipped',
        `could not draw this ${shape.kind}: ${e instanceof Error ? e.message : String(e)}`,
      );
      return [];
    }
  }

  private group(shape: Shape, res: Resolver, depth: number): DrawItem[] {
    if (depth > 32) {
      this.note(shape.id, 'skipped', 'groups nested too deeply');
      return [];
    }
    const items = shape.children.flatMap((c) => this.shape(c, res, depth + 1));
    const p = res.place(shape);
    const turned = p && (p.rot % 360 !== 0 || p.flipH || p.flipV);
    // a group's children carry slide coordinates: turn them about the group's centre
    const transform: Matrix | null = turned
      ? multiply(boxTransform(p.x, p.y, p.w, p.h, p.rot, p.flipH, p.flipV), translate(-p.x, -p.y))
      : null;
    return [{ kind: 'group', transform, clip: null, shapeId: shape.id, items }];
  }

  private geometry(shape: Shape, res: Resolver, w: number, h: number): Geometry {
    const el = elementOf.get(shape);
    const spPr = el && res.ns.child(el, NS.P, 'spPr');
    const prst = spPr && res.ns.child(spPr, NS.A, 'prstGeom');
    if (prst) {
      const name = res.ns.attr(prst, 'prst') ?? 'rect';
      const g = presetGeometry(name, w, h, adjustValues(res.ns, prst));
      if (g.approximated)
        this.note(shape.id, 'approximated', `preset shape "${name}" drawn simply`);
      return g;
    }
    const cust = spPr && res.ns.child(spPr, NS.A, 'custGeom');
    if (cust) {
      const g = customGeometry(res.ns, cust, w, h);
      if (g) return g;
      this.note(shape.id, 'approximated', 'custom shape with formulas drawn as its box');
    }
    if (shape.kind === 'connector') return presetGeometry('line', w, h);
    return presetGeometry('rect', w, h);
  }

  /** Line ends (`a:headEnd`, `a:tailEnd`) of a shape's own outline. */
  private lineEnds(shape: Shape, res: Resolver): { head: string; tail: string } {
    const el = elementOf.get(shape);
    const spPr = el && res.ns.child(el, NS.P, 'spPr');
    const ln = spPr && res.ns.child(spPr, NS.A, 'ln');
    const type = (local: string): string => {
      const e = ln && res.ns.child(ln, NS.A, local);
      return (e && res.ns.attr(e, 'type')) ?? 'none';
    };
    return { head: type('headEnd'), tail: type('tailEnd') };
  }

  private drawable(shape: Shape, res: Resolver): DrawItem[] {
    const p = res.place(shape);
    if (!p) {
      this.note(shape.id, 'skipped', 'no position');
      return [];
    }
    const box = { x: 0, y: 0, w: p.w, h: p.h };
    const geom = this.geometry(shape, res, p.w, p.h);
    const fill = res.fill(shape);
    const stroke = outlineStroke(res.outline(shape), box);
    const own: DrawItem[] = [];
    const outlineD = geom.paths.map((s) => s.d).join(' ');

    // picture (a picture shape, or a shape with a picture fill)
    if (shape.kind === 'picture' || fill?.type === 'picture') {
      const info = res.picture(shape);
      const img = info?.imagePart && this.store.add(info.imagePart) ? info : null;
      if (img?.imagePart) {
        const fr = frac(img.fillRect);
        const x = fr.l * p.w;
        const y = fr.t * p.h;
        if (img.mode === 'tile')
          this.note(shape.id, 'approximated', 'tiled picture drawn stretched');
        const image: ImageItem = {
          kind: 'image',
          part: img.imagePart,
          x,
          y,
          w: p.w * (1 - fr.l - fr.r),
          h: p.h * (1 - fr.t - fr.b),
          crop: frac(img.srcRect),
          alpha: 1,
          tile: false,
        };
        const plain = geom.paths.length === 1 && geom.paths[0]!.d === rectPath(p.w, p.h);
        own.push(
          plain
            ? image
            : { kind: 'group', transform: null, clip: outlineD, shapeId: null, items: [image] },
        );
      } else {
        own.push(...missingPicture(p.w, p.h));
        this.note(shape.id, 'skipped', 'picture missing, linked or of a type we cannot draw');
      }
    } else {
      const paint = fillPaint(fill, box);
      for (const sp of geom.paths)
        if (paint && sp.fill) own.push({ kind: 'path', d: sp.d, fill: paint, stroke: null });
    }

    if (stroke) {
      const ends = this.lineEnds(shape, res);
      for (const sp of geom.paths) {
        if (!sp.stroke) continue;
        const heads: string[] = [];
        if (sp.open && sp.start && sp.startFrom && ends.head !== 'none')
          heads.push(arrowHead(sp.start, sp.startFrom, stroke.width, ends.head));
        if (sp.open && sp.end && sp.endFrom && ends.tail !== 'none')
          heads.push(arrowHead(sp.end, sp.endFrom, stroke.width, ends.tail));
        own.push({ kind: 'path', d: sp.d, fill: null, stroke, ...(heads.length ? { heads } : {}) });
      }
    }

    const out: DrawItem[] = [];
    if (own.length)
      out.push({
        kind: 'group',
        transform: boxTransform(p.x, p.y, p.w, p.h, p.rot, p.flipH, p.flipV),
        clip: null,
        shapeId: shape.id,
        items: own,
      });
    const text = shape.kind === 'shape' ? res.text(shape) : null;
    if (text) out.push(...this.textItems(shape, p, text));
    return out;
  }

  private textItems(shape: Shape, p: Place, t: TextSetup): DrawItem[] {
    const { insets, anchor, wrap, vert } = t.body;
    const vertical = VERTICAL.has(vert) || vert === 'vert270';
    const W = vertical ? p.h : p.w;
    const H = vertical ? p.w : p.h;
    const l = pt(insets.l);
    const r = pt(insets.r);
    const tp = pt(insets.t);
    const b = pt(insets.b);
    const laid = layoutText(
      t.paras,
      {
        x: l,
        y: tp,
        w: Math.max(1, W - l - r),
        h: Math.max(0, H - tp - b),
        anchor: anchor === 'just' || anchor === 'dist' ? 'ctr' : anchor,
        wrap: wrap === 'square',
        lineReduction: t.lineReduction,
      },
      this.measurer,
    );
    if (vert !== 'horz' && !vertical)
      this.note(shape.id, 'approximated', `text direction "${vert}" drawn horizontally`);
    if (vert === 'eaVert' || vert === 'mongolianVert' || vert === 'wordArtVert')
      this.note(shape.id, 'approximated', 'stacked East Asian text drawn as rotated lines');
    // text is never mirrored: a vertical flip turns it upside down instead
    let m = boxTransform(p.x, p.y, p.w, p.h, p.rot + (p.flipV ? 180 : 0), false, false);
    if (vertical)
      m = multiply(
        m,
        [
          translate(p.w / 2, p.h / 2),
          rotate(vert === 'vert270' ? -90 : 90),
          translate(-W / 2, -H / 2),
        ].reduce(multiply),
      );
    this.blocks.push({
      shapeId: shape.id,
      x: p.x + laid.x,
      y: p.y + laid.y,
      w: laid.w,
      h: laid.h,
      lines: laid.lines,
      text: laid.text,
    });
    const group: GroupItem = {
      kind: 'group',
      transform: m,
      clip: null,
      shapeId: shape.id,
      items: laid.items,
    };
    return [group];
  }

  /** A labelled box for content the renderer does not draw (SmartArt, embedded objects, media). */
  private box(shape: Shape, res: Resolver, label: string): DrawItem[] {
    const p = res.place(shape);
    if (!p) return [];
    this.note(shape.id, 'approximated', `${label} drawn as a labelled box`);
    return [
      {
        kind: 'group',
        transform: boxTransform(p.x, p.y, p.w, p.h, p.rot, false, false),
        clip: null,
        shapeId: shape.id,
        items: labelledBox(p.w, p.h, label, this.measurer),
      },
    ];
  }

  colourOf(ns: NsView, holder: XmlElement | undefined): Paint | null {
    if (!holder) return null;
    const env = fillEnv(this.deck, this.slide);
    const el = ns
      .children(holder)
      .find((c) =>
        ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr'].includes(ns.local(c)),
      );
    const c = el && resolveColour(el, { ns, theme: env.theme, map: env.map }, () => {});
    return c ? paintOf(c) : null;
  }
}

/** srcRect / fillRect in 1/1000 % as fractions. */
const frac = (r: { l: number; t: number; r: number; b: number }) => ({
  l: r.l / 100000,
  t: r.t / 100000,
  r: r.r / 100000,
  b: r.b / 100000,
});

const GREY_FILL = solid('EEEEF2');
const GREY_LINE: Stroke = { paint: solid('9A98A6'), width: 0.75, dash: [3, 2] };

function missingPicture(w: number, h: number): DrawItem[] {
  return [
    { kind: 'path', d: rectPath(w, h), fill: GREY_FILL, stroke: GREY_LINE },
    { kind: 'path', d: `M0 0 L${w} ${h} M${w} 0 L0 ${h}`, fill: null, stroke: GREY_LINE },
  ];
}

/** A light dashed box with a centred label. */
export function labelledBox(w: number, h: number, label: string, m: TextMeasurer): DrawItem[] {
  const size = Math.max(6, Math.min(14, h / 4, w / 8));
  const font = { family: fontStack('Calibri'), size, bold: false, italic: false };
  const tw = m.width(label, font);
  return [
    { kind: 'path', d: rectPath(w, h), fill: GREY_FILL, stroke: GREY_LINE },
    {
      kind: 'text',
      x: (w - tw) / 2,
      y: h / 2 + size * 0.35,
      text: label,
      font,
      paint: solid('5A5866'),
      width: tw,
      rtl: false,
      underline: false,
      strike: false,
      letterSpacing: 0,
    },
  ];
}

/** `a:bodyPr` of a template shape (no inheritance: template shapes rarely have any). */
function bodyProps(ns: NsView, body: XmlElement): TextBodyProps {
  const pr = ns.child(body, NS.A, 'bodyPr');
  const num = (name: string, dflt: number): number => {
    const v = pr && ns.attr(pr, name);
    const n = Number(v);
    return v !== undefined && Number.isFinite(n) && n >= 0 ? n : dflt;
  };
  return {
    insets: {
      l: num('lIns', 91440),
      t: num('tIns', 45720),
      r: num('rIns', 91440),
      b: num('bIns', 45720),
    },
    anchor: (pr && ns.attr(pr, 'anchor')) ?? 't',
    wrap: pr && ns.attr(pr, 'wrap') === 'none' ? 'none' : 'square',
    vert: (pr && ns.attr(pr, 'vert')) ?? 'horz',
  };
}

/**
 * Paragraphs of a template (layout or master) text shape, read from its own XML: size, bold,
 * italic, colour and typeface of each run, alignment. Inherited list styles are not followed
 * (an approximation: such text is rare and usually a short label).
 */
function templateParagraphs(
  ns: NsView,
  body: XmlElement,
  env: FillEnv,
  minorFont: string | undefined,
  tx1: string,
  slideIndex: number,
): LayoutParagraph[] {
  const colourIn = (holder: XmlElement | undefined): Paint | null => {
    const fill = holder && ns.child(holder, NS.A, 'solidFill');
    const el = fill && ns.children(fill)[0];
    const c = el && resolveColour(el, { ns, theme: env.theme, map: env.map }, () => {});
    return c ? paintOf(c) : null;
  };
  return ns.children(body, NS.A, 'p').map((p) => {
    const pPr = ns.child(p, NS.A, 'pPr');
    const runs: LayoutRun[] = [];
    for (const c of ns.children(p, NS.A)) {
      const local = ns.local(c);
      if (local !== 'r' && local !== 'fld' && local !== 'br') continue;
      const rPr = ns.child(c, NS.A, 'rPr');
      const sz = Number(rPr && ns.attr(rPr, 'sz'));
      const latin = rPr && ns.child(rPr, NS.A, 'latin');
      let face = latin && ns.attr(latin, 'typeface');
      if (!face || face.startsWith('+')) face = minorFont ?? 'Calibri';
      const t = ns.child(c, NS.A, 't');
      const raw = local === 'br' ? '\n' : t ? ns.text(t) : '';
      const text = local === 'fld' && ns.attr(c, 'type') === 'slidenum' ? String(slideIndex) : raw;
      runs.push({
        text,
        font: {
          family: fontStack(face),
          size: Number.isFinite(sz) && sz > 0 ? sz / 100 : 18,
          bold: (rPr && ns.attr(rPr, 'b')) === '1',
          italic: (rPr && ns.attr(rPr, 'i')) === '1',
        },
        paint: colourIn(rPr) ?? solid(tx1),
        underline: !!rPr && (ns.attr(rPr, 'u') ?? 'none') !== 'none',
        strike: false,
        letterSpacing: 0,
        baseline: 0,
        highlight: null,
        rtl: false,
      });
    }
    return {
      runs,
      align: (pPr && ns.attr(pPr, 'algn')) ?? 'l',
      marL: pt(Number((pPr && ns.attr(pPr, 'marL')) ?? 0) || 0),
      indent: pt(Number((pPr && ns.attr(pPr, 'indent')) ?? 0) || 0),
      lineSpacing: undefined,
      spaceBefore: undefined,
      spaceAfter: undefined,
      bullet: null,
      rtl: (pPr && ns.attr(pPr, 'rtl')) === '1',
      emptySize: 18,
    };
  });
}
