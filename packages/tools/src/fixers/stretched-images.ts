import { beginEdit, loadDeck, openPackage } from '@slidecraft/pptx-core';
import type { Bounds, Deck, Operation, SrcRect } from '@slidecraft/pptx-core';
import { imageSize } from '../file-tools/image-info.js';
import {
  checkNumber,
  emptyReport,
  EMU_PER_INCH,
  finish,
  flatShapes,
  partSet,
  shapeLabel,
} from './common.js';
import type { FixItem, FixResult } from './common.js';
import { runJudged } from '../ai/judged.js';
import type {
  AiOptions,
  JudgeCandidate,
  MaybeProvider,
  NoProvider,
  WithProvider,
} from '../ai/judged.js';

export interface StretchOptions extends AiOptions {
  /** Distortion (|displayed ratio ÷ image ratio − 1|) above which a picture is fixed; default 0.03. */
  threshold?: number;
  /** Effective resolution below which a picture is flagged (report only); default 96 ppi. */
  minPpi?: number;
}

export const DEFAULT_STRETCH_THRESHOLD = 0.03;
export const DEFAULT_MIN_PPI = 96;
/** Distortion above this is likely deliberate (a band or texture): left for review. */
export const HEAVY_STRETCH = 0.5;
/** A slide-filling picture is cropped to fill when that trims at most this share of the image. */
export const MAX_FILL_CROP = 0.15;
/** A picture covering at least this share of the slide width and height fills the slide. */
const FULL_SLIDE = 0.9;

export interface PictureFitInfo {
  shapeId: string;
  slide: number;
  name: string;
  imagePart: string | null;
  pixels: { width: number; height: number } | null;
  crop: SrcRect | null;
  bounds: Bounds | null;
  /** |displayed ratio ÷ visible image ratio − 1|; null when unknown. */
  distortion: number | null;
  /** Bounds after the fit (fit inside the current box, centred), for `fix`. */
  newBounds: Bounds | null;
  /** Crop after the fix when a slide-filling picture is cropped to fill instead of shrunk. */
  newCrop: SrcRect | null;
  /** Effective resolution at the (new) displayed size, pixels per inch. */
  ppi: number | null;
  /**
   * `fix`; `ok`; `kept`: `tiled`, `insets` (stretched into an inset area: not measured),
   * `unknownSize`, `locked`, `inTransformedGroup`, `noImage`;
   * `unsure`: `heavyStretch`.
   */
  status: 'fix' | 'ok' | 'kept' | 'unsure';
  reason: string | null;
  lowResolution: boolean;
}

export interface StretchAnalysis {
  pictures: PictureFitInfo[];
  threshold: number;
  minPpi: number;
}

/**
 * The crop that makes the visible image (current crop `c`, ratio `image`) fill a box of ratio
 * `box` evenly on both sides; null when that trims more than `MAX_FILL_CROP` of the image.
 */
function fillCrop(c: SrcRect, image: number, box: number): SrcRect | null {
  const out = { ...c };
  if (box > image) {
    const trim = 1 - image / box; // share of the visible height to remove
    if (trim > MAX_FILL_CROP) return null;
    const each = Math.round((trim / 2) * (100000 - c.t - c.b));
    out.t = c.t + each;
    out.b = c.b + each;
  } else {
    const trim = 1 - box / image;
    if (trim > MAX_FILL_CROP) return null;
    const each = Math.round((trim / 2) * (100000 - c.l - c.r));
    out.l = c.l + each;
    out.r = c.r + each;
  }
  return out;
}

/**
 * Measures every picture: the visible image's aspect ratio (pixel size from the image header,
 * minus the crop) against its box, and its effective resolution.
 */
export function analyseStretchedImages(
  deck: Deck,
  options: StretchOptions = {},
  approved: ReadonlySet<string> = new Set(),
): StretchAnalysis {
  const threshold = options.threshold ?? DEFAULT_STRETCH_THRESHOLD;
  const minPpi = options.minPpi ?? DEFAULT_MIN_PPI;
  checkNumber('threshold', threshold, 0, 1);
  checkNumber('minPpi', minPpi, 1, 2400);
  const pictures: PictureFitInfo[] = [];
  const sizes = new Map<string, { width: number; height: number } | null>();
  for (const slide of deck.slides)
    for (const shape of flatShapes(slide.shapes)) {
      if (shape.kind !== 'picture') continue;
      const info = deck.pictureInfo(shape.id);
      const r = deck.resolveShape(shape.id);
      const part = info?.imagePart ?? null;
      let pixels: { width: number; height: number } | null = null;
      if (part) {
        if (!sizes.has(part)) sizes.set(part, imageSize(deck.partBytes(part)));
        pixels = sizes.get(part)!;
      }
      const p: PictureFitInfo = {
        shapeId: shape.id,
        slide: slide.index,
        name: shapeLabel(shape),
        imagePart: part,
        pixels,
        crop: info?.srcRect ?? null,
        bounds: r.bounds.value ?? null,
        distortion: null,
        newBounds: null,
        newCrop: null,
        ppi: null,
        status: 'ok',
        reason: null,
        lowResolution: false,
      };
      pictures.push(p);
      const kept = (reason: string) => Object.assign(p, { status: 'kept', reason });
      if (!info || !part) {
        kept('noImage');
        continue;
      }
      if (info.mode !== 'stretch') {
        kept('tiled');
        continue;
      }
      const f = info.fillRect;
      if (f.l || f.t || f.r || f.b) {
        kept('insets');
        continue;
      }
      const b = p.bounds;
      if (!pixels || !b || b.cx <= 0 || b.cy <= 0) {
        kept('unknownSize');
        continue;
      }
      const c = info.srcRect;
      const vw = pixels.width * (1 - (c.l + c.r) / 100000);
      const vh = pixels.height * (1 - (c.t + c.b) / 100000);
      if (vw <= 0 || vh <= 0) {
        kept('unknownSize');
        continue;
      }
      const image = vw / vh;
      p.distortion = Math.abs(b.cx / b.cy / image - 1);
      let shown = b;
      if (p.distortion > threshold) {
        if (p.distortion > HEAVY_STRETCH && !approved.has(p.shapeId))
          Object.assign(p, { status: 'unsure', reason: 'heavyStretch' });
        else if (shape.noResize) kept('locked');
        else if (r.groupTransformed) kept('inTransformedGroup');
        else if (
          b.cx >= deck.slideSize.cx * FULL_SLIDE &&
          b.cy >= deck.slideSize.cy * FULL_SLIDE &&
          fillCrop(c, image, b.cx / b.cy)
        ) {
          // a full-slide picture keeps filling the slide: trim the overhang instead of
          // leaving bars (only when little of the image is lost)
          p.newBounds = b;
          p.newCrop = fillCrop(c, image, b.cx / b.cy);
          p.status = 'fix';
        } else {
          shown =
            b.cx / b.cy > image
              ? {
                  ...b,
                  cx: Math.round(b.cy * image),
                  x: b.x + Math.round((b.cx - b.cy * image) / 2),
                }
              : {
                  ...b,
                  cy: Math.round(b.cx / image),
                  y: b.y + Math.round((b.cy - b.cx / image) / 2),
                };
          p.newBounds = shown;
          p.status = 'fix';
        }
      }
      if (p.newCrop) {
        const k = (1 - (p.newCrop.l + p.newCrop.r) / 100000) / (1 - (c.l + c.r) / 100000);
        const m = (1 - (p.newCrop.t + p.newCrop.b) / 100000) / (1 - (c.t + c.b) / 100000);
        p.ppi = Math.min((vw * k) / (b.cx / EMU_PER_INCH), (vh * m) / (b.cy / EMU_PER_INCH));
        p.lowResolution = p.ppi < minPpi;
        continue;
      }
      p.ppi = Math.min(vw / (shown.cx / EMU_PER_INCH), vh / (shown.cy / EMU_PER_INCH));
      p.lowResolution = p.ppi < minPpi;
    }
  return { pictures, threshold, minPpi };
}

export function planStretchedImages(analysis: StretchAnalysis): {
  ops: Operation[];
  expectedBounds: Map<string, Partial<Bounds>>;
  expectedCrops: Map<string, SrcRect>;
} {
  const ops: Operation[] = [];
  const expectedBounds = new Map<string, Partial<Bounds>>();
  const expectedCrops = new Map<string, SrcRect>();
  for (const p of analysis.pictures)
    if (p.status === 'fix') {
      ops.push({
        op: 'setPictureFit',
        id: p.shapeId,
        bounds: { ...p.newBounds! },
        ...(p.newCrop ? { srcRect: p.newCrop } : {}),
      });
      expectedBounds.set(p.shapeId, { ...p.newBounds! });
      if (p.newCrop) expectedCrops.set(p.shapeId, p.newCrop);
    }
  return { ops, expectedBounds, expectedCrops };
}

const KEPT: Record<string, string> = {
  tiled: 'The picture is tiled or not stretched to its box',
  insets:
    'The picture is stretched into an inset area of its box, so its proportions are left as they are',
  unknownSize: 'The image size cannot be read (e.g. SVG or EMF)',
  locked: 'Locked against resizing',
  inTransformedGroup: 'Inside a rotated or flipped group',
  noImage: 'The picture has no embedded image',
};
const pct = (x: number): string => `${Math.round(x * 100)}%`;

/**
 * Stretched images: restores the aspect ratio of pictures distorted by more than the
 * threshold by fitting the image inside its current box, centred (no crop); flags pictures
 * below `minPpi` at their displayed size (report only). Never mutates `input`; verified.
 */
export function fixStretchedImages(
  input: Uint8Array,
  options: StretchOptions & WithProvider,
): Promise<FixResult>;
export function fixStretchedImages(
  input: Uint8Array,
  options: StretchOptions & MaybeProvider,
): FixResult | Promise<FixResult>;
export function fixStretchedImages(
  input: Uint8Array,
  options?: StretchOptions & NoProvider,
): FixResult;
export function fixStretchedImages(
  input: Uint8Array,
  options: StretchOptions = {},
): FixResult | Promise<FixResult> {
  if (!options.provider) return stretchCore(input, options);
  const deck = loadDeck(openPackage(input));
  const W = deck.slideSize.cx;
  const H = deck.slideSize.cy;
  const candidates: JudgeCandidate[] = analyseStretchedImages(deck, options)
    .pictures.filter((p) => p.status === 'unsure')
    .map((p) => ({
      id: p.shapeId,
      kind: 'stretchedImage',
      slide: p.slide,
      text: p.name,
      facts: {
        name: p.name,
        stretchedBy: p.distortion,
        boxWidthShare: p.bounds!.cx / W,
        boxHeightShare: p.bounds!.cy / H,
        imagePixels: `${p.pixels!.width}x${p.pixels!.height}`,
      },
      ids: [p.shapeId],
      match: (item: FixItem, group: 'fixed' | 'unsure' | 'kept') =>
        item.id === p.shapeId && (group === 'fixed' || item.reason === 'heavyStretch'),
    }));
  return runJudged(options as StretchOptions & WithProvider, candidates, (approved) =>
    stretchCore(input, options, new Set(approved.keys())),
  );
}

function stretchCore(
  input: Uint8Array,
  options: StretchOptions,
  approved: ReadonlySet<string> = new Set(),
): FixResult {
  const deck = loadDeck(openPackage(input));
  const analysis = analyseStretchedImages(deck, options, approved);
  const plan = planStretchedImages(analysis);
  const edit = beginEdit(deck);
  if (plan.ops.length) edit.apply(plan.ops);
  const report = emptyReport();
  for (const p of analysis.pictures) {
    const base = { id: p.shapeId, slide: p.slide, text: p.name };
    if (p.status === 'fix')
      report.fixed.push({
        ...base,
        reason: p.newCrop ? 'croppedToFill' : 'aspectRestored',
        detail: p.newCrop
          ? `Stretched by ${pct(p.distortion!)}; trimmed the edges so the picture still fills the slide`
          : `Stretched by ${pct(p.distortion!)}; original proportions restored inside the same box`,
      });
    else if (p.status === 'kept' && p.reason !== 'noImage')
      report.kept.push({ ...base, reason: p.reason!, detail: KEPT[p.reason!]! });
    else if (p.status === 'unsure')
      report.unsure.push({
        ...base,
        reason: p.reason!,
        detail: `Stretched by ${pct(p.distortion!)}; that much may be deliberate (a band or texture)`,
        signals: { distortion: Math.round(p.distortion! * 1000) / 1000 },
      });
    if (p.lowResolution)
      report.unsure.push({
        ...base,
        reason: 'lowResolution',
        detail: `Only ${Math.round(p.ppi!)} ppi at its size on the slide; it may look blurry`,
        signals: { ppi: Math.round(p.ppi!) },
      });
  }
  const done = finish(
    input,
    edit,
    {
      allowedParts: partSet(deck.slides.map((s) => s.partName)),
      expectedBounds: plan.expectedBounds,
      ...(plan.expectedCrops.size ? { expectedCrops: plan.expectedCrops } : {}),
    },
    'fixStretchedImages',
  );
  return { ...done, report };
}
