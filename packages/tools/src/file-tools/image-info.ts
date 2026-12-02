/** Pixel size of PNG or JPEG bytes, read from the header (no decoding); null when unknown. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const be16 = (i: number): number => (bytes[i]! << 8) | bytes[i + 1]!;
  const be32 = (i: number): number => be16(i) * 65536 + be16(i + 2);
  // PNG: signature, then the IHDR chunk
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e) {
    const width = be32(16);
    const height = be32(20);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  // JPEG: walk the markers to the first start-of-frame
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1]!;
      if (marker === 0xff) {
        i++;
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const sof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (sof) {
        const height = be16(i + 5);
        const width = be16(i + 7);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      i += 2 + be16(i + 2);
    }
  }
  return null;
}

/** Any pixel is not fully opaque. */
export function hasTransparency(pixels: Uint8Array): boolean {
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i]! < 255) return true;
  return false;
}

/**
 * Photo-like content: many distinct colours in an even sample. Flat graphics (screenshots,
 * diagrams, logos) compress better and stay sharper as PNG.
 */
export function looksLikePhoto(pixels: Uint8Array, width: number, height: number): boolean {
  const total = width * height;
  const step = Math.max(1, Math.floor(total / 4096));
  const seen = new Set<number>();
  for (let p = 0; p < total; p += step) {
    const i = p * 4;
    seen.add((pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!);
    if (seen.size >= 512) return true;
  }
  return false;
}
