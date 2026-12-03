import type { SrcRect } from '../ops/types.js';
import type { Deck } from './deck.js';
import { NS, nsView } from './ns.js';
import { elementOf } from './shapes.js';

/** What a picture shows and how: its image part, crop and fill mode. */
export interface PictureInfo {
  /** Image part of the blip (`r:embed`), or null when linked, missing or absent. */
  imagePart: string | null;
  /** Crop in 1/1000 % (`a:srcRect`); zeros when uncropped. */
  srcRect: SrcRect;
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
  const rect = v.child(bf, NS.A, 'srcRect');
  const n = (k: string): number => {
    const x = Number(rect && v.attr(rect, k));
    return Number.isFinite(x) ? x : 0;
  };
  return {
    imagePart: target !== null && deck.pkg.hasPart(target) ? target : null,
    srcRect: { l: n('l'), t: n('t'), r: n('r'), b: n('b') },
    mode: v.child(bf, NS.A, 'stretch') ? 'stretch' : v.child(bf, NS.A, 'tile') ? 'tile' : 'none',
  };
}
