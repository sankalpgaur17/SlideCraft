import { normalizePartName, zipNameFor } from './opc/names.js';
import { serializeContentTypes } from './opc/content-types.js';
import type { PptxPackage } from './package.js';
import type { ZipEntry } from './zip/read.js';
import { deflateEntry, writeZip, type WriteEntry } from './zip/write.js';

const copy = (e: ZipEntry): WriteEntry => ({
  name: e.name,
  method: e.method,
  crc32: e.crc32,
  compressedSize: e.compressedSize,
  uncompressedSize: e.uncompressedSize,
  data: e.raw,
});

/**
 * Serialises the package to a new archive: `[Content_Types].xml` first, then original entries in
 * order (clean ones copied verbatim), then added parts. The package stays usable afterwards.
 */
export function writePackage(pkg: PptxPackage): Uint8Array {
  const ctEntry = pkg.contentTypesEntry;
  const out: WriteEntry[] = [
    pkg.contentTypesDirty
      ? deflateEntry(ctEntry.name, serializeContentTypes(pkg.contentTypes))
      : copy(ctEntry),
  ];
  for (const e of pkg.entries) {
    if (e === ctEntry) continue;
    const key = normalizePartName(e.name).toLowerCase();
    const item = pkg.index.get(key);
    if (!item || item.entry !== e) continue; // removed or replaced
    out.push(pkg.dirty.has(key) ? deflateEntry(e.name, pkg.getBytes(item.partName)) : copy(e));
  }
  for (const key of pkg.added) {
    const item = pkg.index.get(key);
    if (item) out.push(deflateEntry(zipNameFor(item.partName), pkg.getBytes(item.partName)));
  }
  return writeZip(out);
}
