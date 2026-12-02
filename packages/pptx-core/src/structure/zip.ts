import { ErrorCode, PptxError } from '../errors.js';
import { deflateEntry, storeEntry, writeZip } from '../zip/write.js';

export interface ZipInput {
  /** Path inside the archive: relative, `/`-separated, no `.` or `..` segments. */
  name: string;
  bytes: Uint8Array;
}

export interface ZipFilesOptions {
  /** Store entries without compressing them (for content that is already compressed, e.g. decks). */
  store?: boolean;
}

/** Packs several outputs (decks, images, text) into one ZIP archive, in the given order. */
export function zipFiles(files: readonly ZipInput[], options: ZipFilesOptions = {}): Uint8Array {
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
  const entry = options.store ? storeEntry : deflateEntry;
  return writeZip(files.map((f) => entry(f.name, f.bytes)));
}
