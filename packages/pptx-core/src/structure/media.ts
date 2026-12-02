import { ErrorCode, PptxError } from '../errors.js';
import {
  addPart,
  dropPart,
  ensureDefaultType,
  retargetRelationship,
  setContentType,
  setPartBytes,
} from '../internal.js';
import { loadDeck } from '../model/deck.js';
import { NS, nsView } from '../model/ns.js';
import type { NsView } from '../model/ns.js';
import { readPresentation } from '../model/presentation.js';
import type { Shape } from '../model/types.js';
import { partKey } from '../opc/names.js';
import type { PptxPackage } from '../package.js';
import type { XmlElement } from '../xml/tree.js';
import {
  isSlideLike,
  partsOfType,
  pruneUnreachable,
  referencedIds,
  relAttrs,
  removeRels,
  STRUCT_REL,
  targetPart,
} from './common.js';

/**
 * Image parts a part's XML references (`r:embed`, `r:link` … on pictures, fills, bullets),
 * in document order, each once; references to non-image relationships are skipped.
 */
export function imageRefs(pkg: PptxPackage, part: string): string[] {
  const doc = pkg.getXml(part);
  const v = nsView(doc);
  const rels = pkg.relationships(part);
  const out: string[] = [];
  const walk = (el: XmlElement): void => {
    for (const id of relAttrs(v, el)) {
      const rel = rels.find((r) => r.id === id);
      if (!rel || rel.type !== STRUCT_REL.image) continue;
      const t = targetPart(pkg, part, rel);
      if (t !== null && !out.includes(t)) out.push(t);
    }
    for (const c of el.children) if (c.type === 'element') walk(c);
  };
  walk(doc.root);
  return out;
}

/** One place an image is shown. */
export interface ImageUse {
  /** Part whose relationship points at the image. */
  part: string;
  /**
   * Size (EMU) the whole image is drawn at: the shape's extent, enlarged by any crop so the
   * visible region keeps its resolution. The slide size when the use is a background or the
   * size cannot be told (bullets, charts, diagrams, VML …).
   */
  cx: number;
  cy: number;
  /** The extent is a fallback (slide size), not measured from the shape. */
  estimated: boolean;
  /** The picture is tiled (a texture), so downscaling would change how it looks. */
  tiled: boolean;
}

const BLIP_HOSTS = new Set(['pic', 'sp', 'graphicFrame', 'cxnSp']);

function num(v: NsView, el: XmlElement | undefined, name: string): number {
  const n = el ? Number(v.attr(el, name)) : NaN;
  return Number.isFinite(n) ? n : 0;
}

/** `a:xfrm` (or `p:xfrm` on graphic frames) extent of a shape element, group scaling applied. */
function hostExtent(v: NsView, host: XmlElement): { cx: number; cy: number } | null {
  const own =
    v.local(host) === 'graphicFrame'
      ? v.child(host, NS.P, 'xfrm')
      : (() => {
          const spPr = v.child(host, NS.P, 'spPr');
          return spPr && v.child(spPr, NS.A, 'xfrm');
        })();
  const ext = own && v.child(own, NS.A, 'ext');
  if (!ext) return null;
  let cx = num(v, ext, 'cx');
  let cy = num(v, ext, 'cy');
  for (let p = v.parent(host); p; p = v.parent(p)) {
    if (!v.is(p, NS.P, 'grpSp')) continue;
    const gp = v.child(p, NS.P, 'grpSpPr');
    const gx = gp && v.child(gp, NS.A, 'xfrm');
    if (!gx) continue;
    const e = v.child(gx, NS.A, 'ext');
    const ce = v.child(gx, NS.A, 'chExt');
    const ecx = num(v, e, 'cx');
    const ccx = num(v, ce, 'cx');
    const ecy = num(v, e, 'cy');
    const ccy = num(v, ce, 'cy');
    if (ccx > 0 && ecx > 0) cx = (cx * ecx) / ccx;
    if (ccy > 0 && ecy > 0) cy = (cy * ecy) / ccy;
  }
  return cx > 0 && cy > 0 ? { cx, cy } : null;
}

function findShape(shapes: readonly Shape[], nvId: number): Shape | null {
  for (const s of shapes) {
    if (s.nvId === nvId) return s;
    const c = findShape(s.children, nvId);
    if (c) return c;
  }
  return null;
}

/**
 * Where every image part is shown and how large (largest use is what a downscale must keep).
 * Images that only relationships point at (nothing in the XML) have no uses.
 */
export function imageUsage(pkg: PptxPackage): Map<string, ImageUse[]> {
  const slideSize = readPresentation(pkg).slideSize;
  const out = new Map<string, ImageUse[]>();
  const add = (image: string, use: ImageUse): void => {
    const list = out.get(image) ?? [];
    list.push(use);
    out.set(image, list);
  };
  const fallback = (part: string, tiled = false): ImageUse => ({
    part,
    cx: slideSize.cx,
    cy: slideSize.cy,
    estimated: true,
    tiled,
  });
  let deck: ReturnType<typeof loadDeck> | null = null;
  const slideIndex = new Map<string, number>();

  for (const part of pkg.listParts()) {
    if (part.toLowerCase().endsWith('.rels')) continue;
    const rels = pkg.relationships(part).filter((r) => r.type === STRUCT_REL.image);
    if (rels.length === 0) continue;
    const ct = pkg.contentType(part);
    if (!ct || !isSlideLike(ct)) {
      for (const r of rels) {
        const t = targetPart(pkg, part, r);
        if (t !== null) add(t, fallback(part));
      }
      continue;
    }
    const doc = pkg.getXml(part);
    const v = nsView(doc);
    const byId = new Map(rels.map((r) => [r.id, r]));
    const visit = (el: XmlElement): void => {
      for (const id of relAttrs(v, el)) {
        const rel = byId.get(id);
        if (!rel) continue;
        const t = targetPart(pkg, part, rel);
        if (t !== null) add(t, measure(el));
      }
      for (const c of el.children) if (c.type === 'element') visit(c);
    };
    const isSlide = ct.endsWith('.slide+xml');
    const measure = (el: XmlElement): ImageUse => {
      const blipFill = v.parent(el);
      const tiled = !!blipFill && !!v.child(blipFill, NS.A, 'tile');
      let host: XmlElement | undefined = v.parent(el);
      while (host && !(v.uri(host) === NS.P && BLIP_HOSTS.has(v.local(host)))) {
        if (v.is(host, NS.P, 'bg') || v.is(host, NS.A, 'buBlip')) return fallback(part, tiled);
        host = v.parent(host);
      }
      if (!host) return fallback(part, tiled);
      let ext = hostExtent(v, host);
      if (!ext && isSlide) {
        deck ??= loadDeck(pkg);
        if (slideIndex.size === 0) for (const s of deck.slides) slideIndex.set(s.partName, s.index);
        const idx = slideIndex.get(part);
        const nvEl = v
          .children(host)
          .map((c) => v.children(c).find((g) => v.local(g) === 'cNvPr'))
          .find((x) => x !== undefined);
        const nvId = nvEl ? Number(v.attr(nvEl, 'id')) : NaN;
        const shape = idx !== undefined ? findShape(deck.slides[idx - 1]!.shapes, nvId) : null;
        const b = shape ? deck.resolveShape(shape.id).bounds.value : undefined;
        if (b && b.cx > 0 && b.cy > 0) ext = { cx: b.cx, cy: b.cy };
      }
      if (!ext) return fallback(part, tiled);
      // crop: the visible region is (1 - l - r) of the image; keep its resolution
      const src = blipFill && v.child(blipFill, NS.A, 'srcRect');
      const keepX = 1 - (num(v, src, 'l') + num(v, src, 'r')) / 100000;
      const keepY = 1 - (num(v, src, 't') + num(v, src, 'b')) / 100000;
      return {
        part,
        cx: keepX > 0.01 ? ext.cx / Math.min(keepX, 1) : ext.cx,
        cy: keepY > 0.01 ? ext.cy / Math.min(keepY, 1) : ext.cy,
        estimated: false,
        tiled,
      };
    };
    visit(doc.root);
  }
  return out;
}

const EXT_FOR: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/webp': 'webp',
};

/** Relative relationship target from `source` to `target` (both part names). */
export function relativeTarget(source: string, target: string): string {
  const from = source.split('/').slice(1, -1);
  const to = target.split('/').slice(1);
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i]!.toLowerCase() === to[i]!.toLowerCase())
    i++;
  return [...from.slice(i).map(() => '..'), ...to.slice(i)].join('/');
}

/** Points every internal relationship that targets `from` at `to`; returns how many changed. */
function retargetAll(pkg: PptxPackage, from: string, to: string): number {
  const key = partKey(from);
  let n = 0;
  for (const source of ['/', ...pkg.listParts()]) {
    if (source.toLowerCase().endsWith('.rels')) continue;
    for (const r of [...pkg.relationships(source)]) {
      if (r.targetMode === 'External') continue;
      const t = pkg.resolve(source, r);
      if (t === null || partKey(t) !== key) continue;
      retargetRelationship(
        pkg,
        source,
        r.id,
        source === '/' ? to.slice(1) : relativeTarget(source, to),
      );
      n++;
    }
  }
  return n;
}

/**
 * Replaces a media part's bytes. When the content type changes (e.g. PNG → JPEG) the part is
 * renamed to the new extension (a Default content type is added when missing) and every
 * relationship that pointed at it is repointed; types without a known extension keep the name
 * and get an Override. Returns the part's (possibly new) name.
 */
export function replaceMedia(
  pkg: PptxPackage,
  part: string,
  bytes: Uint8Array,
  contentType: string,
): string {
  const item = pkg.index.get(partKey(part));
  if (!item || part.toLowerCase().endsWith('.rels'))
    throw new PptxError(ErrorCode.PART_NOT_FOUND, `Part not found: ${part}`, { part });
  const name = item.partName;
  const current = pkg.contentType(name);
  const ext = EXT_FOR[contentType];
  if (current === contentType || ext === undefined) {
    setPartBytes(pkg, name, bytes);
    if (current !== contentType) setContentType(pkg, name, contentType);
    return name;
  }
  const slash = name.lastIndexOf('/');
  const dot = name.lastIndexOf('.');
  const stem = dot > slash ? name.slice(0, dot) : name;
  let next = `${stem}.${ext}`;
  for (let i = 1; pkg.hasPart(next); i++) next = `${stem}-${i}.${ext}`;
  ensureDefaultType(pkg, ext, contentType);
  addPart(pkg, next, bytes, contentType);
  retargetAll(pkg, name, next);
  dropPart(pkg, name);
  return next;
}

export interface DeduplicateResult {
  /** Removed duplicate → the identical part kept in its place. */
  replaced: Map<string, string>;
}

const isMediaType = (ct: string): boolean =>
  ct.startsWith('image/') || ct.startsWith('audio/') || ct.startsWith('video/');

function hash(b: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return `${b.length}:${(h >>> 0).toString(16)}`;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Media parts (images, audio, video) with identical bytes and content type are merged: every
 * relationship to a duplicate is repointed at the first copy and the duplicates are removed.
 */
export function deduplicateMedia(pkg: PptxPackage): DeduplicateResult {
  const replaced = new Map<string, string>();
  const groups = new Map<string, string[]>();
  for (const p of partsOfType(pkg, isMediaType)) {
    const k = `${pkg.contentType(p)}|${hash(pkg.getBytes(p))}`;
    const list = groups.get(k) ?? [];
    list.push(p);
    groups.set(k, list);
  }
  for (const list of groups.values()) {
    const kept: string[] = [];
    for (const p of list) {
      const same = kept.find((k) => sameBytes(pkg.getBytes(k), pkg.getBytes(p)));
      if (same === undefined) {
        kept.push(p);
        continue;
      }
      retargetAll(pkg, p, same);
      replaced.set(p, same);
    }
  }
  if (replaced.size > 0) pruneUnreachable(pkg);
  return { replaced };
}

/**
 * Removes image relationships of slides, layouts, masters and notes that nothing in the part's
 * XML references, then every part left unreachable. Returns the removed parts.
 */
export function removeUnusedMedia(pkg: PptxPackage): string[] {
  let removedRels = 0;
  for (const part of partsOfType(pkg, isSlideLike)) {
    const refs = referencedIds(pkg.getXml(part));
    const ids = pkg
      .relationships(part)
      .filter((r) => r.type === STRUCT_REL.image && !refs.has(r.id))
      .map((r) => r.id);
    removeRels(pkg, part, ids);
    removedRels += ids.length;
  }
  return removedRels > 0 ? pruneUnreachable(pkg) : [];
}
