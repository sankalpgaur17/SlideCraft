import { ErrorCode, PptxError } from '../errors.js';
import { deflateEntry, writeZip } from '../zip/write.js';

export interface ZipInput {
  /** Path inside the archive: relative, `/`-separated, no `.` or `..` segments. */
  name: string;
  bytes: Uint8Array;
}

/** Packs several outputs (decks, images, text) into one ZIP archive, in the given order. */
export function zipFiles(files: readonly ZipInput[]): Uint8Array {
  const seen = new Set<string>();
  for (const f of files) {
    const segs = f.name.split('/');
    if (
      f.name === '' ||
      f.name.includes('\\') ||
      segs.some((s) => s === '' || s === '.' || s === '..')
    )
      throw new PptxError(
        ErrorCode.ZIP_UNSAFE_PATH,
        `Unsafe file name for a ZIP entry: ${f.name}`,
        {
          name: f.name,
        },
      );
    const key = f.name.toLowerCase();
    if (seen.has(key))
      throw new PptxError(ErrorCode.ZIP_DUPLICATE_ENTRY, `Duplicate file name: ${f.name}`, {
        name: f.name,
      });
    seen.add(key);
  }
  return writeZip(files.map((f) => deflateEntry(f.name, f.bytes)));
}
