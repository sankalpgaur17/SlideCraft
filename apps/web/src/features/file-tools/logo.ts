/** A logo ready for the worker: PNG or JPEG bytes. */
export interface PreparedLogo {
  name: string;
  bytes: Uint8Array;
  contentType: 'image/png' | 'image/jpeg';
}

export const MAX_LOGO_BYTES = 10 * 1024 * 1024;
export const LOGO_ACCEPT =
  'image/png,image/jpeg,image/svg+xml,image/webp,image/gif,.png,.jpg,.jpeg,.svg';

/** The format of picture bytes by their first bytes, or null. */
export function sniffImage(b: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
}

export class LogoError extends Error {}

const BAD = 'We could not read this picture. Use a PNG, JPG or SVG file.';

/** Draws any picture the browser can show (SVG, WebP, GIF) onto a canvas and saves it as PNG. */
async function toPng(file: File): Promise<Uint8Array> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new LogoError(BAD));
      img.src = url;
    });
    // an SVG without a size has none: draw it on a square
    let w = img.naturalWidth || 512;
    let h = img.naturalHeight || 512;
    const scale =
      Math.min(1, 2048 / Math.max(w, h)) * (Math.max(w, h) < 512 ? 512 / Math.max(w, h) : 1);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new LogoError(BAD);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new LogoError(BAD);
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** PNG and JPEG are used as they are; SVG and other formats are turned into a PNG first. */
export async function prepareLogo(file: File): Promise<PreparedLogo> {
  if (file.size > MAX_LOGO_BYTES)
    throw new LogoError('This picture is larger than 10 MB. Use a smaller logo.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const known = sniffImage(bytes);
  if (known) return { name: file.name, bytes, contentType: known };
  return {
    name: file.name.replace(/\.[^.]+$/, '') + '.png',
    bytes: await toPng(file),
    contentType: 'image/png',
  };
}
