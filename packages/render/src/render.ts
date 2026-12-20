import type { Deck } from '@slidecraft/pptx-core';
import { drawScene, loadSceneImages } from './canvas.js';
import { canvasMeasurer } from './metrics.js';
import { buildScene } from './scene.js';
import type { SceneOptions } from './scene.js';
import { sceneToSvg } from './svg.js';
import type { Scene } from './types.js';

export interface ImageOptions extends SceneOptions {
  /** Output width in pixels (default 900). */
  width?: number;
}

export interface BlobOptions extends ImageOptions {
  /** `image/png` (default) or `image/jpeg` (smaller, for the AI). */
  type?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** JPEG/WebP quality 0 to 1 (default 0.85). */
  quality?: number;
}

/** A slide (1-based) as an SVG document. Works in Node, browsers and workers. */
export function renderSlideToSvg(
  deck: Deck,
  slideIndex: number,
  options: ImageOptions = {},
): string {
  const scene = buildScene(deck, slideIndex, options);
  return sceneToSvg(scene, options.width === undefined ? {} : { width: options.width });
}

/**
 * A slide drawn on a new OffscreenCanvas (browser main thread or worker). Text is measured
 * with the same canvas, so lines wrap with the fonts the viewer really has.
 */
export async function renderSlideToCanvas(
  deck: Deck,
  slideIndex: number,
  options: ImageOptions = {},
): Promise<{ canvas: OffscreenCanvas; scene: Scene }> {
  if (typeof OffscreenCanvas === 'undefined')
    throw new Error('OffscreenCanvas is not available here: use renderSlideToSvg');
  const width = options.width ?? 900;
  const probe = new OffscreenCanvas(1, 1).getContext('2d');
  const scene = buildScene(deck, slideIndex, {
    ...options,
    ...(probe && !options.measurer ? { measurer: canvasMeasurer(probe) } : {}),
  });
  const height = Math.max(1, Math.round((width * scene.height) / scene.width));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2-D canvas context');
  const bitmaps = await loadSceneImages(scene);
  drawScene(ctx, scene, width / scene.width, bitmaps);
  for (const b of bitmaps.values()) b.close();
  return { canvas, scene };
}

/** A slide as a PNG/JPEG/WebP blob (browser or worker), about 900 px wide by default. */
export async function renderSlideToBlob(
  deck: Deck,
  slideIndex: number,
  options: BlobOptions = {},
): Promise<{ blob: Blob; scene: Scene }> {
  const { canvas, scene } = await renderSlideToCanvas(deck, slideIndex, options);
  const type = options.type ?? 'image/png';
  const blob = await canvas.convertToBlob(
    type === 'image/png' ? { type } : { type, quality: options.quality ?? 0.85 },
  );
  return { blob, scene };
}
