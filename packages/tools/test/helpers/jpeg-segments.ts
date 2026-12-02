/** Crafted JPEG metadata segments (EXIF orientation, ICC profiles) for tests. */

/** A JPEG with extra segments inserted right after SOI. */
export const withSegments = (jpeg: Uint8Array, ...segs: Uint8Array[]): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...segs.flatMap((x) => [...x]), ...jpeg.slice(2)]);
export const seg = (marker: number, body: number[]): Uint8Array =>
  new Uint8Array([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body]);
export const str = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
/** APP1 EXIF with one IFD0 entry: orientation. */
export const exif = (orientation: number, le = true): Uint8Array => {
  const u16 = (n: number) => (le ? [n & 0xff, n >> 8] : [n >> 8, n & 0xff]);
  const u32 = (n: number) =>
    le ? [n & 0xff, (n >> 8) & 0xff, 0, 0] : [0, 0, (n >> 8) & 0xff, n & 0xff];
  const tiff = [...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), ...u16(1)];
  const entry = [...u16(0x0112), ...u16(3), ...u32(1), ...u16(orientation), 0, 0];
  return seg(0xe1, [...str('Exif\0\0'), ...tiff, ...entry, ...u32(0)]);
};
/** APP2 ICC profile chunk with a colour space and a description. */
export const icc = (space: string, desc: string, utf16 = false): Uint8Array => {
  const header = new Array(16).fill(0).concat(str(space), new Array(20).fill(0));
  const text = utf16 ? [...desc].flatMap((c) => [0, c.charCodeAt(0)]) : str(desc);
  return seg(0xe2, [...str('ICC_PROFILE\0'), 1, 1, ...header, ...str('desc'), ...text]);
};
