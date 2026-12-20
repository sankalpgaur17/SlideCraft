import type { Deck } from '@slidecraft/pptx-core';
import { packageOf } from '@slidecraft/pptx-core/internal';
import type { SceneImage } from './types.js';

/** Image types every browser (and librsvg) draws; others (EMF, WMF, TIFF, WDP) are not drawn. */
function sniff(bytes: Uint8Array, part: string): string | null {
  const b = bytes;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57)
    return 'image/webp';
  if (/\.svg$/i.test(part)) return 'image/svg+xml';
  return null;
}

/** Collects the image parts a scene draws, with their types. */
export class ImageStore {
  readonly images = new Map<string, SceneImage>();
  private readonly refused = new Set<string>();

  constructor(private readonly deck: Deck) {}

  /** Registers an image part; false when it is missing or of a type we cannot draw. */
  add(part: string): boolean {
    if (this.images.has(part)) return true;
    if (this.refused.has(part)) return false;
    try {
      const bytes = this.deck.partBytes(part);
      const mime = sniff(bytes, part);
      if (mime) {
        this.images.set(part, { part, mime, bytes });
        return true;
      }
    } catch {
      /* missing part */
    }
    this.refused.add(part);
    return false;
  }
}

/** The image part a relationship of `from` points at (internal targets only), or null. */
export function relTarget(deck: Deck, from: string, relId: string | null): string | null {
  if (!relId) return null;
  try {
    const pkg = packageOf(deck);
    const rel = pkg.relationships(from).find((r) => r.id === relId);
    if (!rel || rel.targetMode === 'External') return null;
    const t = pkg.resolve(from, rel);
    return t !== null && pkg.hasPart(t) ? t : null;
  } catch {
    return null;
  }
}
