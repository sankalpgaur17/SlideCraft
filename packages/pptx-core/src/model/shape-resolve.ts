import type { XmlElement } from '../xml/tree.js';
import type { Deck } from './deck.js';
import { mapThroughGroup, normaliseDegrees, readXfrm, xfrmElementOf } from './geometry.js';
import type { XfrmInfo } from './geometry.js';
import { resolveBackgroundFill, resolveShapeFill, resolveShapeOutline } from './fill.js';
import type { FillEnv, ShapeLevel } from './fill.js';
import { NS, nsView } from './ns.js';
import { elementOf } from './shapes.js';
import { deepFreeze, ok, unknown } from './text.js';
import type {
  Autofit,
  Bounds,
  Fill,
  Resolved,
  ResolvedShape,
  Shape,
  Slide,
  TextBodyProps,
} from './types.js';

export function fillEnv(deck: Deck, slide: Slide): FillEnv {
  const theme = slide.masterPart ? deck.themeFor(slide.masterPart) : null;
  return {
    theme,
    themeNs: theme ? nsView(deck.pkg.getXml(theme.part)) : null,
    map: deck.colourMapFor({ slide: slide.index }),
    warn: (w) => deck.warn(w),
  };
}

const levelOf = (
  deck: Deck,
  source: ShapeLevel['source'],
  part: string,
  el: XmlElement,
): ShapeLevel => ({ source, part, ns: nsView(deck.pkg.getXml(part)), el });

/** The shape itself, then the layout and master placeholders it inherits from. */
function shapeLevels(deck: Deck, shape: Shape): ShapeLevel[] {
  const slide = deck.slides[shape.slideIndex - 1]!;
  const levels = [levelOf(deck, 'shape', slide.partName, elementOf.get(shape)!)];
  if (shape.placeholder) {
    const { layout, master } = deck.placeholderChain(shape);
    const lel = layout && elementOf.get(layout);
    if (lel && slide.layoutPart) levels.push(levelOf(deck, 'layout', slide.layoutPart, lel));
    const mel = master && elementOf.get(master);
    if (mel && slide.masterPart) levels.push(levelOf(deck, 'master', slide.masterPart, mel));
  }
  return levels;
}

function autofitOf(levels: readonly ShapeLevel[]): Resolved<Autofit> {
  for (const lv of levels) {
    const tx = lv.ns.child(lv.el, NS.P, 'txBody');
    const bodyPr = tx && lv.ns.child(tx, NS.A, 'bodyPr');
    if (!bodyPr) continue;
    for (const c of lv.ns.children(bodyPr, NS.A)) {
      const local = lv.ns.local(c);
      if (local === 'noAutofit') return ok<Autofit>({ type: 'none' }, lv.source, lv.part);
      if (local === 'spAutoFit') return ok<Autofit>({ type: 'shape' }, lv.source, lv.part);
      if (local === 'normAutofit') {
        const frac = (name: string, dflt: number): number => {
          const n = Number(lv.ns.attr(c, name));
          return lv.ns.attr(c, name) !== undefined && Number.isFinite(n) ? n / 100000 : dflt;
        };
        return ok<Autofit>(
          {
            type: 'normal',
            fontScale: frac('fontScale', 1),
            lineSpacingReduction: frac('lnSpcReduction', 0),
          },
          lv.source,
          lv.part,
        );
      }
    }
  }
  return ok<Autofit>({ type: 'none' }, 'builtInDefault');
}

/** Effective autofit of a shape, inherited through its placeholder chain. */
export function resolveAutofit(deck: Deck, shape: Shape): Resolved<Autofit> {
  return autofitOf(shapeLevels(deck, shape));
}

const INSET_DEFAULTS = { l: 91440, t: 45720, r: 91440, b: 45720 } as const;

/** Insets, anchor, wrap and direction of a shape's text body, each from the first level setting it. */
export function resolveTextBodyProps(deck: Deck, shape: Shape): TextBodyProps {
  const bodies = shapeLevels(deck, shape).flatMap((lv) => {
    const tx = lv.ns.child(lv.el, NS.P, 'txBody');
    const bodyPr = tx && lv.ns.child(tx, NS.A, 'bodyPr');
    return bodyPr ? [{ ns: lv.ns, el: bodyPr }] : [];
  });
  const attr = (name: string): string | undefined => {
    for (const b of bodies) {
      const v = b.ns.attr(b.el, name);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  const emu = (name: string, dflt: number): number => {
    const n = Number(attr(name));
    return attr(name) !== undefined && Number.isFinite(n) && n >= 0 ? n : dflt;
  };
  return Object.freeze({
    insets: Object.freeze({
      l: emu('lIns', INSET_DEFAULTS.l),
      t: emu('tIns', INSET_DEFAULTS.t),
      r: emu('rIns', INSET_DEFAULTS.r),
      b: emu('bIns', INSET_DEFAULTS.b),
    }),
    anchor: attr('anchor') ?? 't',
    wrap: attr('wrap') === 'none' ? 'none' : 'square',
    vert: attr('vert') ?? 'horz',
  });
}

/** Spec §4.9: geometry, fill, outline and autofit of one shape. */
export function resolveShapeModel(deck: Deck, shape: Shape): ResolvedShape {
  const slide = deck.slides[shape.slideIndex - 1]!;
  const levels = shapeLevels(deck, shape);
  const env = fillEnv(deck, slide);

  let own: XfrmInfo | undefined;
  let level: ShapeLevel | undefined;
  for (const lv of levels) {
    const x = xfrmElementOf(lv.ns, lv.el);
    if (x) {
      own = readXfrm(lv.ns, x);
      level = lv;
      break;
    }
  }

  let bounds: Resolved<Bounds>;
  let rotation: Resolved<number>;
  let groupTransformed = false;
  if (!own || !level) {
    const reason = 'no xfrm on the shape or its placeholder chain';
    bounds = unknown(reason);
    rotation = unknown(reason);
  } else {
    const { off, ext } = own.local;
    let b: Bounds = { x: off[0], y: off[1], cx: ext[0], cy: ext[1] };
    let rot = own.rot;
    const sns = nsView(deck.pkg.getXml(slide.partName));
    for (let pid = shape.parentId; pid !== null;) {
      const group = deck.getShape(pid);
      const gx = xfrmElementOf(sns, elementOf.get(group)!);
      if (gx) {
        const g = readXfrm(sns, gx);
        b = mapThroughGroup(b, g.local);
        rot += g.rot;
        if (normaliseDegrees(g.rot) !== 0 || g.flipH || g.flipV) groupTransformed = true;
      }
      pid = group.parentId;
    }
    bounds = ok(b, level.source, level.part);
    rotation = ok(normaliseDegrees(rot), level.source, level.part);
  }

  return deepFreeze({
    id: shape.id,
    bounds,
    localXfrm: own?.local ?? null,
    rotation,
    flipH: own?.flipH ?? false,
    flipV: own?.flipV ?? false,
    groupTransformed,
    fill: resolveShapeFill(levels, env),
    outline: resolveShapeOutline(levels, env),
    autofit: autofitOf(levels),
  });
}

/** Background of a slide: its own `p:bg`, then layout, then master. */
export function resolveSlideBackground(deck: Deck, slide: Slide): Resolved<Fill> {
  const roots: ShapeLevel[] = [
    levelOf(deck, 'shape', slide.partName, deck.pkg.getXml(slide.partName).root),
  ];
  const layoutDoc = slide.layoutPart ? deck.softXml(slide.layoutPart) : null;
  if (slide.layoutPart && layoutDoc)
    roots.push(levelOf(deck, 'layout', slide.layoutPart, layoutDoc.root));
  const masterDoc = slide.masterPart ? deck.softXml(slide.masterPart) : null;
  if (slide.masterPart && masterDoc)
    roots.push(levelOf(deck, 'master', slide.masterPart, masterDoc.root));
  return deepFreeze(resolveBackgroundFill(roots, fillEnv(deck, slide)));
}
