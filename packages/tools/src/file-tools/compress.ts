import {
  assertEditOk,
  deduplicateMedia,
  imageUsage,
  loadDeck,
  openPackage,
  pruneUnreachable,
  pruneUnusedLayouts,
  removeUnusedMedia,
  replaceMedia,
  verifyStructure,
  writePackage,
} from '@slidecraft/pptx-core';
import type { PptxPackage, StructureReport } from '@slidecraft/pptx-core';
import type { ImageCodec } from './codec.js';
import { baseName, extOf, flag, invalid, isRels } from './common.js';
import { hasTransparency, imageSize, jpegMetadata, looksLikePhoto } from './image-info.js';
import { isSlideLike } from './rels.js';

export type CompressLevel = 'balanced' | 'smaller' | 'best';

/** Target resolution at the displayed size and JPEG quality of each level. */
export const COMPRESS_LEVELS: Readonly<Record<CompressLevel, { ppi: number; quality: number }>> = {
  balanced: { ppi: 150, quality: 0.8 },
  smaller: { ppi: 110, quality: 0.7 },
  best: { ppi: 220, quality: 0.9 },
};

export interface CompressOptions {
  /** Original file name, used for the output name. */
  fileName?: string;
  /** Default `balanced`. */
  level?: CompressLevel;
  /** Remove unused layouts (and masters) and images nothing shows (default true). */
  removeUnused?: boolean;
  /** Convert opaque, photo-like PNG images to JPEG (default true). */
  pngToJpeg?: boolean;
  /** Called after each image is handled (re-encoded or skipped). */
  onProgress?: (done: number, total: number) => void;
}

export interface CompressedImage {
  /** Part name in the original. */
  part: string;
  /** Part name in the output (differs when the format changed). */
  newPart: string;
  contentType: string;
  newContentType: string;
  width: number;
  height: number;
  newWidth: number;
  newHeight: number;
  bytesBefore: number;
  bytesAfter: number;
  /** Slides (1-based) that show the image directly. */
  slides: number[];
}

export type SkipReason =
  | 'audio-video'
  | 'unsupported-type'
  | 'unused'
  | 'tiled'
  | 'too-large'
  | 'decode-failed'
  | 'small-saving'
  | 'orientation'
  | 'colour-profile';

export interface SkippedMedia {
  part: string;
  contentType: string;
  reason: SkipReason;
  bytes: number;
  slides: number[];
}

export interface CompressReport {
  level: CompressLevel;
  /** File sizes in bytes. */
  before: number;
  after: number;
  changed: boolean;
  images: CompressedImage[];
  skipped: SkippedMedia[];
  /** Duplicate media parts merged into an identical copy. */
  duplicatesRemoved: number;
  /** Layouts and masters no slide used, removed. */
  layoutsRemoved: string[];
  /** Parts left unused and removed (layouts, masters, images, their dependants). */
  prunedParts: string[];
}

export interface CompressResult {
  bytes: Uint8Array;
  fileName: string;
  report: CompressReport;
  verify: StructureReport;
}

const EMU_PER_INCH = 914400;
const MAX_PIXELS = 100_000_000;
/** A re-encoded image must be at least this much smaller to replace the original. */
const MIN_SAVING = 0.1;

const isAudioVideo = (ct: string): boolean => ct.startsWith('audio/') || ct.startsWith('video/');

function levelOf(options: CompressOptions): CompressLevel {
  const level = options.level ?? 'balanced';
  if (!Object.hasOwn(COMPRESS_LEVELS, level))
    throw invalid('Option "level" must be balanced, smaller or best', { level });
  return level;
}

/** Parts each original image ends up as (after de-duplication and renames). */
type PartMap = Map<string, string>;

/** @internal Every image relationship of the original points where the transforms said it would. */
export function checkImageRels(
  original: PptxPackage,
  output: PptxPackage,
  moved: PartMap,
  allowDropped: boolean,
  report: StructureReport,
): void {
  for (const source of ['/', ...original.listParts()]) {
    if (isRels(source) || (source !== '/' && !output.hasPart(source))) continue;
    const outRels = output.relationships(source);
    for (const r of original.relationships(source)) {
      if (r.targetMode === 'External') continue;
      const ct = original.contentType(original.resolve(source, r) ?? '') ?? '';
      if (!ct.startsWith('image/')) continue;
      const before = original.resolve(source, r)!;
      const want = (moved.get(before.toLowerCase()) ?? before).toLowerCase();
      const now = outRels.find((x) => x.id === r.id);
      const got = now ? output.resolve(source, now)?.toLowerCase() : undefined;
      if (now === undefined ? !allowDropped : got !== want) {
        report.differences.push({
          kind: 'part',
          where: source,
          detail: `image relationship ${r.id} points at ${got ?? 'nothing'}, expected ${want}`,
        });
      }
    }
  }
  report.ok = report.differences.length === 0;
}

/**
 * Makes a deck smaller (Compress tool): removes unused layouts and images, merges identical
 * media, downscales each picture to the size it is shown at (largest use) and re-encodes it.
 * Transparent PNGs stay PNG; audio and video are never touched. The output is verified against
 * the original: every slide must be identical apart from the image bytes.
 */
export async function compressDeck(
  bytes: Uint8Array,
  options: CompressOptions,
  codec: ImageCodec,
): Promise<CompressResult> {
  const level = levelOf(options);
  const removeUnused = flag(options, 'removeUnused', true);
  const pngToJpeg = flag(options, 'pngToJpeg', true);
  const { ppi, quality } = COMPRESS_LEVELS[level];

  const opkg = openPackage(bytes);
  const original = loadDeck(opkg);
  const pkg = openPackage(bytes);
  const report: CompressReport = {
    level,
    before: bytes.length,
    after: bytes.length,
    changed: false,
    images: [],
    skipped: [],
    duplicatesRemoved: 0,
    layoutsRemoved: [],
    prunedParts: [],
  };
  const moved: PartMap = new Map();
  const added = new Set<string>();
  const replaced = new Set<string>();
  /** Parts removed because nothing showed them (their relationships went first). */
  const unused = new Set<string>();

  if (removeUnused) {
    const r = pruneUnusedLayouts(pkg);
    report.layoutsRemoved = r.layouts;
    const unusedMedia = removeUnusedMedia(pkg);
    for (const m of unusedMedia) unused.add(m.toLowerCase());
    for (const x of [...r.prunedParts, ...unusedMedia]) report.prunedParts.push(x);
  }
  const dedupe = deduplicateMedia(pkg).replaced;
  report.duplicatesRemoved = dedupe.size;
  for (const [dup, kept] of dedupe) moved.set(dup.toLowerCase(), kept);

  const slideOf = new Map(original.slides.map((s) => [s.partName, s.index]));
  const usage = imageUsage(pkg);
  const media = pkg.listParts().filter((p) => {
    const ct = pkg.contentType(p);
    return !isRels(p) && !!ct && (ct.startsWith('image/') || isAudioVideo(ct));
  });

  let handled = 0;
  for (const part of media) {
    options.onProgress?.(handled++, media.length);
    const ct = pkg.contentType(part)!;
    const size = pkg.getBytes(part).length;
    const uses = usage.get(part) ?? [];
    const slides = [
      ...new Set(uses.map((u) => slideOf.get(u.part)).filter((n): n is number => n !== undefined)),
    ].sort((a, b) => a - b);
    const skip = (reason: SkipReason): void => {
      report.skipped.push({ part, contentType: ct, reason, bytes: size, slides });
    };
    if (isAudioVideo(ct)) {
      skip('audio-video');
      continue;
    }
    if (ct !== 'image/png' && ct !== 'image/jpeg') {
      skip('unsupported-type');
      continue;
    }
    if (uses.length === 0) {
      skip('unused');
      continue;
    }
    if (uses.some((u) => u.tiled)) {
      skip('tiled');
      continue;
    }
    const data = pkg.getBytes(part);
    // the header tells the pixel size: very large images are skipped without decoding them
    const dims = imageSize(data);
    if (dims && dims.width * dims.height > MAX_PIXELS) {
      skip('too-large');
      continue;
    }
    if (ct === 'image/jpeg') {
      // a canvas re-encode drops the EXIF orientation and the colour profile: keep such images
      const meta = jpegMetadata(data);
      if (meta.orientation !== null && meta.orientation !== 1) {
        skip('orientation');
        continue;
      }
      if (meta.colourProfile === 'other') {
        skip('colour-profile');
        continue;
      }
    }
    let img;
    try {
      img = await codec.decode(data, ct);
    } catch {
      skip('decode-failed');
      continue;
    }
    const { width, height } = img;
    if (width * height > MAX_PIXELS) {
      skip('too-large');
      continue;
    }
    const maxCx = Math.max(...uses.map((u) => u.cx));
    const maxCy = Math.max(...uses.map((u) => u.cy));
    const needW = Math.ceil((maxCx / EMU_PER_INCH) * ppi);
    const needH = Math.ceil((maxCy / EMU_PER_INCH) * ppi);
    const scale = Math.min(1, Math.max(needW / width, needH / height));
    const newWidth = Math.max(1, Math.round(width * scale));
    const newHeight = Math.max(1, Math.round(height * scale));
    const transparent = ct === 'image/png' && img.hasAlpha && hasTransparency(img.pixels);
    const toJpeg =
      ct === 'image/jpeg' ||
      (pngToJpeg && !transparent && looksLikePhoto(img.pixels, width, height));
    const pixels =
      newWidth < width || newHeight < height
        ? await codec.resize(img.pixels, width, height, newWidth, newHeight)
        : img.pixels;
    const encoded = toJpeg
      ? await codec.encodeJpeg(pixels, newWidth, newHeight, quality)
      : await codec.encodePng(pixels, newWidth, newHeight);
    if (encoded.length > size * (1 - MIN_SAVING)) {
      skip('small-saving');
      continue;
    }
    const newContentType = toJpeg ? 'image/jpeg' : 'image/png';
    const newPart = replaceMedia(pkg, part, encoded, newContentType);
    if (newPart !== part) {
      added.add(newPart.toLowerCase());
      moved.set(part.toLowerCase(), newPart);
      for (const [k, v] of moved) if (v === part) moved.set(k, newPart);
    } else replaced.add(part.toLowerCase());
    report.images.push({
      part,
      newPart,
      contentType: ct,
      newContentType,
      width,
      height,
      newWidth,
      newHeight,
      bytesBefore: size,
      bytesAfter: encoded.length,
      slides,
    });
  }
  options.onProgress?.(media.length, media.length);
  for (const x of pruneUnreachable(pkg)) report.prunedParts.push(x);

  const out = writePackage(pkg);
  report.after = out.length;
  report.changed =
    report.images.length > 0 || report.duplicatesRemoved > 0 || report.prunedParts.length > 0;

  const removable = new Set([...moved.keys(), ...unused]);
  // originals whose bytes were re-encoded (directly or as a duplicate of one that was)
  const reencoded = new Set(report.images.map((i) => i.part.toLowerCase()));
  for (const [dup, kept] of dedupe)
    if (reencoded.has(kept.toLowerCase())) reencoded.add(dup.toLowerCase());
  const verify = verifyStructure(bytes, out, {
    keptSlides: original.slides.map((s) => s.index),
    mayChange: (p) =>
      isRels(p) ||
      replaced.has(p.toLowerCase()) ||
      (removeUnused && (p === opkg.mainPart || isSlideLike(opkg.contentType(p)))),
    mayAdd: (p) => added.has(p.toLowerCase()),
    mayRemove: (p) => removable.has(p.toLowerCase()),
    imageMayChange: (p) => reencoded.has(p.toLowerCase()),
  });
  checkImageRels(opkg, openPackage(out), moved, removeUnused, verify);
  assertEditOk(verify);
  return {
    bytes: out,
    fileName: `${baseName(options.fileName)}-compressed.${extOf(opkg.kind)}`,
    report,
    verify,
  };
}
