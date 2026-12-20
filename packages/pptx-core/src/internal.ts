import { ErrorCode, PptxError } from './errors.js';
import {
  contentTypeOf,
  ensureDefault,
  removeDefault,
  removeOverride,
  setOverride,
} from './opc/content-types.js';
import { canonPart, partKey, relsPartFor, zipNameFor } from './opc/names.js';
import { addRel, parseRels, removeRel, setRelTarget, type RelsPart } from './opc/rels.js';
import type { PptxPackage } from './package.js';
import { reachableParts } from './reachability.js';
import type { XmlDocument } from './xml/tree.js';
import type { Deck } from './model/deck.js';
import type { Shape, Theme } from './model/types.js';

export { reachableParts };
export { elementOf } from './model/shapes.js';
export { nsView, NS } from './model/ns.js';

const RELS_TYPE = 'application/vnd.openxmlformats-package.relationships+xml';
const EMPTY_RELS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';

const notFound = (name: string): PptxError =>
  new PptxError(ErrorCode.PART_NOT_FOUND, `Part not found: ${name}`, { part: name });

function existing(pkg: PptxPackage, partName: string): string {
  const key = partKey(partName);
  if (!pkg.index.has(key)) throw notFound(partName);
  return key;
}

function invalidate(pkg: PptxPackage, key: string): void {
  pkg.bytesCache.delete(key);
  pkg.xmlCache.delete(key);
  pkg.relsCache.delete(key);
  pkg.dirty.add(key);
}

/** Replace a part's content with a (mutated) XML document. */
export function setPartXml(pkg: PptxPackage, partName: string, doc: XmlDocument): void {
  const key = existing(pkg, partName);
  invalidate(pkg, key);
  pkg.xmlCache.set(key, doc);
}

/** Replace a part's content with raw bytes. */
export function setPartBytes(pkg: PptxPackage, partName: string, bytes: Uint8Array): void {
  const key = existing(pkg, partName);
  invalidate(pkg, key);
  pkg.bytesCache.set(key, bytes);
}

function registerNew(pkg: PptxPackage, name: string, contentType: string): string {
  const key = partKey(name);
  pkg.index.set(key, { partName: name });
  pkg.added.push(key);
  pkg.dirty.add(key);
  if (contentTypeOf(pkg.contentTypes, name) !== contentType) {
    setOverride(pkg.contentTypes, name, contentType);
    pkg.contentTypesDirty = true;
  }
  return key;
}

/** Add a new part; its content type is covered by an existing Default or a new Override. */
export function addPart(
  pkg: PptxPackage,
  partName: string,
  bytes: Uint8Array,
  contentType: string,
): void {
  const name = canonPart(partName);
  const segs = name.split('/');
  const unsafe = (why: string): PptxError =>
    new PptxError(ErrorCode.ZIP_UNSAFE_PATH, `Cannot add part ${why}: ${partName}`, {
      part: partName,
    });
  if (name === '/') throw unsafe('with an empty name');
  if (partKey(name) === '/[content_types].xml') throw unsafe('named like the content types part');
  if (name.toLowerCase().endsWith('.rels') && segs[segs.length - 2]?.toLowerCase() !== '_rels') {
    throw unsafe('named like a relationships part outside a _rels folder');
  }
  zipNameFor(name); // rejects names that cannot be encoded
  if (pkg.index.has(partKey(name))) {
    throw new PptxError(ErrorCode.PART_EXISTS, `Part already exists: ${name}`, { part: name });
  }
  const key = registerNew(pkg, name, contentType);
  pkg.bytesCache.set(key, bytes);
}

/** Remove an unreachable part, its Override and its own rels part. */
export function removePart(pkg: PptxPackage, partName: string): void {
  const key = existing(pkg, partName);
  const item = pkg.index.get(key)!;
  if (reachableParts(pkg).has(item.partName)) {
    throw new PptxError(ErrorCode.PART_REACHABLE, `Part is still reachable: ${item.partName}`, {
      part: item.partName,
    });
  }
  dropPart(pkg, item.partName);
}

/**
 * Remove a part, its Override and its own rels part without the reachability check (callers
 * prove the part is unreachable, e.g. from one reachability pass over many parts).
 */
export function dropPart(pkg: PptxPackage, partName: string): void {
  const key = existing(pkg, partName);
  const item = pkg.index.get(key)!;
  const drop = (k: string): void => {
    pkg.index.delete(k);
    pkg.dirty.delete(k);
    pkg.bytesCache.delete(k);
    pkg.xmlCache.delete(k);
    pkg.relsCache.delete(k);
    pkg.added = pkg.added.filter((a) => a !== k);
    if (pkg.contentTypes.overrides.has(k)) {
      removeOverride(pkg.contentTypes, k);
      pkg.contentTypesDirty = true;
    }
  };
  drop(key);
  const relsKey = partKey(relsPartFor(item.partName));
  if (pkg.index.has(relsKey)) drop(relsKey);
}

/** Set (or replace) the Override content type of an existing part. */
export function setContentType(pkg: PptxPackage, partName: string, contentType: string): void {
  existing(pkg, partName);
  if (contentTypeOf(pkg.contentTypes, partName) === contentType) return;
  setOverride(pkg.contentTypes, partName, contentType);
  pkg.contentTypesDirty = true;
}

/** Remove Default entries of `contentType` that no remaining part relies on. */
export function removeUnusedDefaults(pkg: PptxPackage, contentType: string): number {
  const inUse = new Set<string>();
  for (const p of pkg.listParts()) {
    const k = partKey(p);
    if (pkg.contentTypes.overrides.has(k)) continue;
    const slash = k.lastIndexOf('/');
    const dot = k.lastIndexOf('.');
    if (dot > slash) inUse.add(k.slice(dot + 1));
  }
  let n = 0;
  for (const [ext, type] of [...pkg.contentTypes.defaults]) {
    if (type !== contentType || inUse.has(ext)) continue;
    removeDefault(pkg.contentTypes, ext);
    pkg.contentTypesDirty = true;
    n++;
  }
  return n;
}

/** Rels of `sourcePart` marked dirty; `validate` runs first so a failure leaves the part clean. */
function mutableRels(
  pkg: PptxPackage,
  sourcePart: string,
  create: boolean,
  validate?: (rels: RelsPart | undefined) => void,
): RelsPart | undefined {
  const source = sourcePart === '/' ? '/' : canonPart(sourcePart);
  if (source !== '/' && !pkg.hasPart(source)) throw notFound(sourcePart);
  const relsName = relsPartFor(source);
  const key = partKey(relsName);
  let rels = pkg.relsFor(source);
  validate?.(rels);
  if (!rels) {
    if (!create) return undefined;
    rels = parseRels(new TextEncoder().encode(EMPTY_RELS));
    registerNew(pkg, relsName, RELS_TYPE);
    pkg.relsCache.set(key, rels);
  }
  pkg.bytesCache.delete(key);
  pkg.xmlCache.delete(key);
  pkg.dirty.add(key);
  return rels;
}

/** Add a relationship to `sourcePart` (`'/'` for the package), returning its new Id. */
export function addRelationship(
  pkg: PptxPackage,
  sourcePart: string,
  type: string,
  target: string,
  mode: 'Internal' | 'External' = 'Internal',
): string {
  return addRel(mutableRels(pkg, sourcePart, true) as RelsPart, type, target, mode);
}

/** Remove the relationship `id` from `sourcePart`. */
export function removeRelationship(pkg: PptxPackage, sourcePart: string, id: string): void {
  const rels = mutableRels(pkg, sourcePart, false, (r) => {
    if (!r?.rels.some((x) => x.id === id)) {
      throw new PptxError(ErrorCode.PART_NOT_FOUND, `Relationship not found: ${id}`, {
        part: sourcePart,
        id,
      });
    }
  });
  removeRel(rels as RelsPart, id);
}

/** Point the relationship `id` of `sourcePart` at a new (relative or absolute) target. */
export function retargetRelationship(
  pkg: PptxPackage,
  sourcePart: string,
  id: string,
  target: string,
): void {
  const rels = mutableRels(pkg, sourcePart, false, (r) => {
    if (!r?.rels.some((x) => x.id === id)) {
      throw new PptxError(ErrorCode.PART_NOT_FOUND, `Relationship not found: ${id}`, {
        part: sourcePart,
        id,
      });
    }
  }) as RelsPart;
  setRelTarget(rels, id, target);
}

/** Add a Default content type for an extension unless one exists. */
export function ensureDefaultType(pkg: PptxPackage, ext: string, contentType: string): void {
  if (pkg.contentTypes.defaults.has(ext.toLowerCase())) return;
  ensureDefault(pkg.contentTypes, ext, contentType);
  pkg.contentTypesDirty = true;
}

// Renderer support (@slidecraft/render): shapes of layouts and masters, and raw DrawingML colours
// and fills, resolved with the same rules as slide shapes.
export { resolveShapeFill, resolveShapeOutline } from './model/fill.js';
export type { FillEnv, ShapeLevel } from './model/fill.js';
export { resolveColour } from './model/colour.js';
export { mapThroughGroup, readXfrm, xfrmElementOf } from './model/geometry.js';
export type { XfrmInfo } from './model/geometry.js';
export { fillEnv } from './model/shape-resolve.js';

/** Shape tree of a layout or master part (parsed once, cached; ids are not slide-model ids). */
export function partShapesOf(deck: Deck, part: string): readonly Shape[] {
  return deck.partShapes(part);
}

/** Theme of a slide master, or null when it has no usable theme. */
export function themeOfMaster(deck: Deck, masterPart: string): Theme | null {
  return deck.themeFor(masterPart);
}

/** The package a deck was loaded from. */
export function packageOf(deck: Deck): PptxPackage {
  return deck.pkg;
}
