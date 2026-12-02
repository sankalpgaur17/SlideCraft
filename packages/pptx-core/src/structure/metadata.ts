import { setPartXml } from '../internal.js';
import { forgetNsView, nsView } from '../model/ns.js';
import type { PptxPackage } from '../package.js';
import { detachRels, pruneUnreachable, STRUCT_REL, targetPart } from './common.js';

const DC = 'http://purl.org/dc/elements/1.1/';
const CP = 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties';
const EP = 'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties';

/** Core properties that identify people or carry private notes; dates stay. */
const CORE_FIELDS: Array<[string, string]> = [
  [DC, 'creator'],
  [CP, 'lastModifiedBy'],
  [CP, 'revision'],
  [CP, 'keywords'],
  [DC, 'description'],
];
const APP_FIELDS = ['Company', 'Manager', 'Template'];

export interface RemoveMetadataOptions {
  /** Also remove the document title (default false). */
  title?: boolean;
}

export interface RemoveMetadataResult {
  /** Local names of the properties removed, e.g. `creator`, `Company`. */
  fields: string[];
}

function packagePart(pkg: PptxPackage, type: string): string | null {
  const rel = pkg.relationships('/').find((r) => r.type === type);
  return rel ? targetPart(pkg, '/', rel) : null;
}

function stripChildren(pkg: PptxPackage, part: string, fields: Array<[string, string]>): string[] {
  const doc = pkg.getXml(part);
  const v = nsView(doc);
  const removed: string[] = [];
  doc.root.children = doc.root.children.filter((c) => {
    if (c.type !== 'element') return true;
    const hit = fields.find(([ns, l]) => v.is(c, ns, l));
    if (hit) removed.push(hit[1]);
    return !hit;
  });
  if (removed.length > 0) {
    forgetNsView(doc);
    setPartXml(pkg, part, doc);
  }
  return removed;
}

/**
 * Removes author, last-modified-by, revision, keywords and comments from the core properties and
 * company, manager and template from the extended properties.
 */
export function removeMetadata(
  pkg: PptxPackage,
  options: RemoveMetadataOptions = {},
): RemoveMetadataResult {
  const fields: string[] = [];
  const core = packagePart(pkg, STRUCT_REL.coreProps);
  if (core)
    fields.push(
      ...stripChildren(pkg, core, options.title ? [...CORE_FIELDS, [DC, 'title']] : CORE_FIELDS),
    );
  const app = packagePart(pkg, STRUCT_REL.appProps);
  if (app)
    fields.push(
      ...stripChildren(
        pkg,
        app,
        APP_FIELDS.map((l) => [EP, l] as [string, string]),
      ),
    );
  return { fields };
}

function dropPackageRel(pkg: PptxPackage, type: string): boolean {
  const ids = new Set(
    pkg
      .relationships('/')
      .filter((r) => r.type === type)
      .map((r) => r.id),
  );
  if (ids.size === 0) return false;
  detachRels(pkg, '/', ids);
  pruneUnreachable(pkg);
  return true;
}

/** Removes the custom document properties part; returns whether there was one. */
export function removeCustomProperties(pkg: PptxPackage): boolean {
  return dropPackageRel(pkg, STRUCT_REL.customProps);
}

/** Removes the package thumbnail (a picture of the first slide); returns whether there was one. */
export function removeThumbnail(pkg: PptxPackage): boolean {
  return dropPackageRel(pkg, STRUCT_REL.thumbnail);
}
