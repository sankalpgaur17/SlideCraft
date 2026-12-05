import type { SrcRect } from '../ops/types.js';
import { blipMode, rectOf } from './fill.js';
import type { Deck } from './deck.js';
import { NS, nsView } from './ns.js';
import { elementOf } from './shapes.js';

/** What a picture shows and how: its image part, crop and fill mode. */
export interface PictureInfo {
  /** Image part of the blip (`r:embed`), or null when linked, missing or absent. */
  imagePart: string | null;
  /** Crop in 1/1000 % (`a:srcRect`); zeros when uncropped. */
  srcRect: SrcRect;
  /**
   * Stretch insets in 1/1000 % of the box (`a:stretch/a:fillRect`; negative values reach
   * outside it); zeros without insets or when tiled.
   */
  fillRect: SrcRect;
  /** `stretch` (the image fills the box), `tile` (texture) or `none` (neither given). */
  mode: 'stretch' | 'tile' | 'none';
}

/** @internal See `Deck.pictureInfo`. */
export function pictureInfoOf(deck: Deck, id: string): PictureInfo | null {
  const shape = deck.getShape(id);
  if (shape.kind !== 'picture' && shape.kind !== 'shape') return null;
  const slide = deck.slides[shape.slideIndex - 1]!;
  const v = nsView(deck.pkg.getXml(slide.partName));
  const el = elementOf.get(shape)!;
  // a picture's p:blipFill, or a shape's own picture fill (p:spPr/a:blipFill)
  const spPr = shape.kind === 'shape' ? v.child(el, NS.P, 'spPr') : undefined;
  const bf =
    shape.kind === 'picture'
      ? v.child(el, NS.P, 'blipFill')
      : spPr && v.child(spPr, NS.A, 'blipFill');
  if (!bf) return null;
  const blip = v.child(bf, NS.A, 'blip');
  const rId = blip && v.attr(blip, 'embed', NS.R);
  const rel = rId ? deck.pkg.relationships(slide.partName).find((r) => r.id === rId) : undefined;
  const target =
    rel && rel.targetMode !== 'External' ? deck.pkg.resolve(slide.partName, rel) : null;
  const stretch = v.child(bf, NS.A, 'stretch');
  return {
    imagePart: target !== null && deck.pkg.hasPart(target) ? target : null,
    srcRect: rectOf(v, v.child(bf, NS.A, 'srcRect')),
    fillRect: rectOf(v, stretch ? v.child(stretch, NS.A, 'fillRect') : undefined),
    mode: blipMode(v, bf),
  };
}
