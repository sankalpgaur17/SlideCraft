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

/**
 * Pixels look like a screenshot of text or a diagram: most of the picture is one flat light or
 * dark tone and a fair share of pixels contrast strongly with it (glyph strokes). Such pictures
 * blur visibly when scaled down or saved as a low-quality JPEG, so Compress keeps them sharp.
 */
export function looksLikeText(pixels: Uint8Array, width: number, height: number): boolean {
  const total = width * height;
  if (total === 0) return false;
  const step = Math.max(1, Math.floor(total / 8192));
  const buckets = new Uint32Array(32);
  const lums: number[] = [];
  for (let p = 0; p < total; p += step) {
    const i = p * 4;
    const l = (pixels[i]! * 299 + pixels[i + 1]! * 587 + pixels[i + 2]! * 114) / 1000;
    lums.push(l);
    buckets[Math.min(31, Math.floor(l / 8))]!++;
  }
  let top = 0;
  for (let b = 1; b < 32; b++) if (buckets[b]! > buckets[top]!) top = b;
  const bg = top * 8 + 4;
  let flat = 0;
  let ink = 0;
  for (const l of lums) {
    const d = Math.abs(l - bg);
    if (d <= 12) flat++;
    else if (d >= 100) ink++;
  }
  const n = lums.length;
  return flat / n >= 0.55 && ink / n >= 0.02 && ink / n <= 0.45;
}

export interface JpegMetadata {
  /** EXIF orientation (1 = upright), null when the file has none. */
  orientation: number | null;
  /** Embedded ICC profile: none, sRGB, or another colour space (Display P3, Adobe RGB, CMYK …). */
  colourProfile: 'none' | 'srgb' | 'other';
}

const ascii = (b: Uint8Array, at: number, s: string): boolean => {
  if (at + s.length > b.length) return false;
  for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false;
  return true;
};

/** EXIF orientation from an APP1 `Exif\0\0` segment body (TIFF header at `t`). */
function exifOrientation(b: Uint8Array, t: number, end: number): number | null {
  if (t + 8 > end) return null;
  const le = b[t] === 0x49 && b[t + 1] === 0x49;
  if (!le && !(b[t] === 0x4d && b[t + 1] === 0x4d)) return null;
  const u16 = (i: number): number => (le ? b[i]! | (b[i + 1]! << 8) : (b[i]! << 8) | b[i + 1]!);
  const u32 = (i: number): number =>
    le ? u16(i) + u16(i + 2) * 65536 : u16(i) * 65536 + u16(i + 2);
  const ifd = t + u32(t + 4);
  if (ifd + 2 > end) return null;
  const n = u16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > end) return null;
    if (u16(e) === 0x0112) return u16(e + 8);
  }
  return null;
}

/** True when the profile describes sRGB (its description names it, in ASCII or UTF-16). */
function isSrgbProfile(p: Uint8Array): boolean {
  if (p.length >= 20 && !ascii(p, 16, 'RGB ')) return false; // CMYK, grey …
  for (let i = 0; i + 7 < p.length; i++) {
    if (ascii(p, i, 'sRGB')) return true;
    if (p[i] === 0 && p[i + 1] === 0x73 && p[i + 2] === 0 && p[i + 3] === 0x52)
      if (p[i + 4] === 0 && p[i + 5] === 0x47 && p[i + 6] === 0 && p[i + 7] === 0x42) return true;
  }
  return false;
}

/**
 * Orientation and colour profile of a JPEG, read from its APP1 (EXIF) and APP2 (ICC) segments
 * without decoding. Re-encoding through a canvas loses both, so Compress keeps such images.
 */
export function jpegMetadata(bytes: Uint8Array): JpegMetadata {
  const out: JpegMetadata = { orientation: null, colourProfile: 'none' };
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return out;
  const icc: Uint8Array[] = [];
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) break;
    const marker = bytes[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break; // image data: metadata comes before it
    const len = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    const body = i + 4;
    const end = Math.min(bytes.length, i + 2 + len);
    if (len < 2) break;
    if (marker === 0xe1 && out.orientation === null && ascii(bytes, body, 'Exif\0\0'))
      out.orientation = exifOrientation(bytes, body + 6, end);
    if (marker === 0xe2 && ascii(bytes, body, 'ICC_PROFILE\0') && body + 14 <= end)
      icc.push(bytes.subarray(body + 14, end));
    i += 2 + len;
  }
  if (icc.length > 0) {
    const total = icc.reduce((n, c) => n + c.length, 0);
    const profile = new Uint8Array(total);
    let o = 0;
    for (const c of icc) {
      profile.set(c, o);
      o += c.length;
    }
    out.colourProfile = isSrgbProfile(profile) ? 'srgb' : 'other';
  }
  return out;
}
