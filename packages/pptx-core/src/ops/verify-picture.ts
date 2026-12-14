import type { Deck } from '../model/deck.js';
import type { Bounds, Shape } from '../model/types.js';
import type { SrcRect } from './types.js';

/** A picture an edit was expected to add (see `EditExpectations.expectedPictures`). */
export interface PictureExpect {
  bounds: Bounds;
  /** The image bytes, exactly. */
  bytes: Uint8Array;
  contentType: 'image/jpeg' | 'image/png';
  /** Crop (absent: none). */
  srcRect?: SrcRect;
  altText: string;
}

interface Diff {
  kind: 'shapes' | 'geometry' | 'part' | 'property';
  where: string;
  detail: string;
}

const localId = (id: string): string => id.replace(/^s\d+-/, '');

/** Top-level pictures of slide `slide` in `b` whose id the same slide of `a` does not have. */
export function newPictures(a: Deck, b: Deck, slide: number): Shape[] {
  const ids = new Set<string>();
  const walk = (list: readonly Shape[]): void => {
    for (const s of list) {
      ids.add(localId(s.id));
      walk(s.children);
    }
  };
  walk(a.slides[slide - 1]?.shapes ?? []);
  return (b.slides[slide - 1]?.shapes ?? []).filter(
    (s) => s.kind === 'picture' && !ids.has(localId(s.id)),
  );
}

const sameBytes = (x: Uint8Array, y: Uint8Array): boolean =>
  x.length === y.length && x.every((n, i) => n === y[i]);

const ZERO: SrcRect = { l: 0, t: 0, r: 0, b: 0 };

/**
 * Checks the pictures added to one slide against what was expected (in order): bounds, crop,
 * alt text, a stretched blip on a new image part of the expected type holding exactly the
 * expected bytes. Returns the added part names (lower case) these pictures account for.
 */
export function checkAddedPictures(
  diffs: { push(d: Diff): unknown },
  a: Deck,
  b: Deck,
  slide: number,
  expected: readonly PictureExpect[],
): Set<string> {
  const parts = new Set<string>();
  const pics = newPictures(a, b, slide);
  if (pics.length !== expected.length) {
    diffs.push({
      kind: 'shapes',
      where: `slide ${slide}`,
      detail: `${pics.length} pictures added (expected ${expected.length})`,
    });
    return parts;
  }
  pics.forEach((pic, i) => {
    const want = expected[i]!;
    const got = b.resolveShape(pic.id).bounds.value;
    if (!got || (['x', 'y', 'cx', 'cy'] as const).some((k) => got[k] !== want.bounds[k]))
      diffs.push({
        kind: 'geometry',
        where: pic.id,
        detail: `picture bounds ${JSON.stringify(got)} (expected ${JSON.stringify(want.bounds)})`,
      });
    if (pic.altText !== want.altText)
      diffs.push({
        kind: 'property',
        where: pic.id,
        detail: `alt text ${JSON.stringify(pic.altText)} (expected ${JSON.stringify(want.altText)})`,
      });
    const info = b.pictureInfo(pic.id);
    const crop = want.srcRect ?? ZERO;
    if (!info || info.mode !== 'stretch') {
      diffs.push({ kind: 'part', where: pic.id, detail: 'picture is not a stretched image' });
      return;
    }
    if ((['l', 't', 'r', 'b'] as const).some((k) => info.srcRect[k] !== crop[k]))
      diffs.push({
        kind: 'geometry',
        where: pic.id,
        detail: `picture crop ${JSON.stringify(info.srcRect)} (expected ${JSON.stringify(crop)})`,
      });
    const part = info.imagePart;
    if (!part || a.pkg.hasPart(part)) {
      diffs.push({ kind: 'part', where: pic.id, detail: 'picture has no new image part' });
      return;
    }
    parts.add(part.toLowerCase());
    if (b.pkg.contentType(part) !== want.contentType)
      diffs.push({
        kind: 'part',
        where: part,
        detail: `image type ${b.pkg.contentType(part)} (expected ${want.contentType})`,
      });
    if (!sameBytes(b.pkg.getBytes(part), want.bytes))
      diffs.push({
        kind: 'part',
        where: part,
        detail: 'image bytes differ from the picture given',
      });
  });
  return parts;
}
