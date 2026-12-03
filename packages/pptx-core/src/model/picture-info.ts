import type { SrcRect } from '../ops/types.js';
import type { XmlElement } from '../xml/tree.js';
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
  if (shape.kind !== 'picture') return null;
  const slide = deck.slides[shape.slideIndex - 1]!;
  const v = nsView(deck.pkg.getXml(slide.partName));
  const bf = v.child(elementOf.get(shape)!, NS.P, 'blipFill');
  if (!bf) return null;
  const blip = v.child(bf, NS.A, 'blip');
  const rId = blip && v.attr(blip, 'embed', NS.R);
  const rel = rId ? deck.pkg.relationships(slide.partName).find((r) => r.id === rId) : undefined;
  const target =
    rel && rel.targetMode !== 'External' ? deck.pkg.resolve(slide.partName, rel) : null;
  const rectOf = (el: XmlElement | undefined): SrcRect => {
    const n = (k: string): number => {
      const x = Number(el && v.attr(el, k));
      return Number.isFinite(x) ? x : 0;
    };
    return { l: n('l'), t: n('t'), r: n('r'), b: n('b') };
  };
  const stretch = v.child(bf, NS.A, 'stretch');
  return {
    imagePart: target !== null && deck.pkg.hasPart(target) ? target : null,
    srcRect: rectOf(v.child(bf, NS.A, 'srcRect')),
    fillRect: rectOf(stretch ? v.child(stretch, NS.A, 'fillRect') : undefined),
    mode: v.child(bf, NS.A, 'stretch') ? 'stretch' : v.child(bf, NS.A, 'tile') ? 'tile' : 'none',
  };
}
