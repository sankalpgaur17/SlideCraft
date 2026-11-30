import { ErrorCode, PptxError } from './errors.js';
import { contentTypeOf, type ContentTypes } from './opc/content-types.js';
import { normalizePartName, relsPartFor, resolveTarget } from './opc/names.js';
import { parseRels, type Relationship, type RelsPart } from './opc/rels.js';
import { parseXmlBytes } from './xml/parse.js';
import type { XmlDocument } from './xml/tree.js';
import { inflateEntry, type ZipEntry } from './zip/read.js';

export type PackageKind = 'pptx' | 'pptm' | 'potx' | 'ppsx';

/** @internal */
export interface PackageState {
  entries: ZipEntry[];
  /** lower-case part name -> part name as normalised from its ZIP entry */
  index: Map<string, string>;
  contentTypes: ContentTypes;
}

/** Read-only view of an opened OOXML presentation package. */
export class PptxPackage {
  readonly kind: PackageKind;
  /** Part name of the main presentation part, e.g. `/ppt/presentation.xml`. */
  readonly mainPart: string;

  /** @internal */
  readonly entries: ZipEntry[];
  /** @internal */
  readonly index: Map<string, string>;
  /** @internal */
  readonly contentTypes: ContentTypes;
  /** @internal */
  readonly bytesCache = new Map<string, Uint8Array>();
  /** @internal */
  readonly xmlCache = new Map<string, XmlDocument>();
  /** @internal */
  readonly relsCache = new Map<string, RelsPart>();

  /** @internal */
  constructor(kind: PackageKind, mainPart: string, state: PackageState) {
    this.kind = kind;
    this.mainPart = mainPart;
    this.entries = state.entries;
    this.index = state.index;
    this.contentTypes = state.contentTypes;
  }

  /** Part names in archive order, excluding `[Content_Types].xml`. */
  listParts(): string[] {
    return [...this.index.values()];
  }

  hasPart(name: string): boolean {
    return this.index.has(normalizePartName(name).toLowerCase());
  }

  contentType(name: string): string | undefined {
    return contentTypeOf(this.contentTypes, name);
  }

  /** Inflated bytes of a part (cached; callers must not mutate the result). */
  getBytes(name: string): Uint8Array {
    const key = normalizePartName(name).toLowerCase();
    const cached = this.bytesCache.get(key);
    if (cached) return cached;
    const entry = this.entries.find((e) => normalizePartName(e.name).toLowerCase() === key);
    if (!entry || !this.index.has(key)) {
      throw new PptxError(ErrorCode.PART_NOT_FOUND, `Part not found: ${name}`, { part: name });
    }
    const bytes = inflateEntry(entry);
    this.bytesCache.set(key, bytes);
    return bytes;
  }

  /** Parsed XML of a part (cached; callers must not mutate the result). */
  getXml(name: string): XmlDocument {
    const key = normalizePartName(name).toLowerCase();
    const cached = this.xmlCache.get(key);
    if (cached) return cached;
    const doc = parseXmlBytes(this.getBytes(name));
    this.xmlCache.set(key, doc);
    return doc;
  }

  /** Relationships of `sourcePart`; `'/'` is the package itself. Empty if it has no rels part. */
  relationships(sourcePart: string): readonly Relationship[] {
    return this.relsFor(sourcePart)?.rels ?? [];
  }

  /** Target part name of an internal relationship; null for External. */
  resolve(sourcePart: string, rel: Relationship): string | null {
    if (rel.targetMode === 'External') return null;
    return sourcePart === '/'
      ? resolveTarget('/', rel.target)
      : resolveTarget(sourcePart, rel.target);
  }

  /** @internal */
  relsFor(sourcePart: string): RelsPart | undefined {
    const source = sourcePart === '/' ? '/' : normalizePartName(sourcePart);
    const relsName = relsPartFor(source);
    const key = relsName.toLowerCase();
    const cached = this.relsCache.get(key);
    if (cached) return cached;
    if (!this.index.has(key)) return undefined;
    const parsed = parseRels(this.getBytes(relsName));
    this.relsCache.set(key, parsed);
    return parsed;
  }
}
