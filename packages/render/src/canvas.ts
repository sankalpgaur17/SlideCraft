import { cssFont } from './metrics.js';
import { decorations, gradientLine, imageRect } from './svg.js';
import type { DrawItem, ImageItem, Paint, Scene } from './types.js';

/** The 2-D context of an HTML canvas or an OffscreenCanvas. */
export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Decoded pictures of a scene, by part (see `loadSceneImages`). */
export type SceneBitmaps = ReadonlyMap<string, CanvasImageSource>;

/** Decodes every picture of a scene (browser or worker); undecodable ones are left out. */
export async function loadSceneImages(scene: Scene): Promise<Map<string, ImageBitmap>> {
  const out = new Map<string, ImageBitmap>();
  if (typeof createImageBitmap === 'undefined') return out;
  await Promise.all(
    [...scene.images.values()].map(async (img) => {
      try {
        const blob = new Blob([img.bytes as BlobPart], { type: img.mime });
        out.set(img.part, await createImageBitmap(blob));
      } catch {
        /* drawn as a grey box */
      }
    }),
  );
  return out;
}

function style(ctx: Context2D, p: Paint): string | CanvasGradient {
  if (p.type === 'solid') return `#${p.rgb}`;
  const [x1, y1, x2, y2] = gradientLine(p.angle, p.box);
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  for (const s of p.stops) {
    const a = Math.round(s.alpha * 255)
      .toString(16)
      .padStart(2, '0');
    g.addColorStop(s.offset, `#${s.rgb}${a}`);
  }
  return g;
}

const alphaOf = (p: Paint): number => (p.type === 'solid' ? p.alpha : 1);

function drawImage(ctx: Context2D, it: ImageItem, bitmaps: SceneBitmaps): void {
  const img = bitmaps.get(it.part);
  ctx.save();
  if (!img) {
    ctx.fillStyle = '#E4E3EA';
    ctx.fillRect(it.x, it.y, it.w, it.h);
  } else {
    ctx.beginPath();
    ctx.rect(it.x, it.y, it.w, it.h);
    ctx.clip();
    ctx.globalAlpha *= it.alpha;
    const r = imageRect(it);
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
  }
  ctx.restore();
}

function drawItem(ctx: Context2D, it: DrawItem, bitmaps: SceneBitmaps): void {
  switch (it.kind) {
    case 'path': {
      const path = new Path2D(it.d);
      if (it.fill) {
        ctx.globalAlpha = alphaOf(it.fill);
        ctx.fillStyle = style(ctx, it.fill);
        ctx.fill(path, 'evenodd');
      }
      if (it.stroke) {
        ctx.globalAlpha = alphaOf(it.stroke.paint);
        ctx.strokeStyle = style(ctx, it.stroke.paint);
        ctx.lineWidth = it.stroke.width;
        ctx.lineJoin = 'round';
        ctx.setLineDash([...it.stroke.dash]);
        ctx.stroke(path);
        ctx.setLineDash([]);
        ctx.fillStyle = style(ctx, it.stroke.paint);
        for (const h of it.heads ?? []) ctx.fill(new Path2D(h));
      }
      ctx.globalAlpha = 1;
      return;
    }
    case 'text': {
      ctx.globalAlpha = alphaOf(it.paint);
      ctx.fillStyle = style(ctx, it.paint);
      ctx.font = cssFont(it.font, it.font.size);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${it.letterSpacing}px`;
      ctx.fillText(it.text, it.x, it.y);
      for (const d of decorations(it)) ctx.fillRect(d.x, d.y, d.w, d.h);
      ctx.globalAlpha = 1;
      return;
    }
    case 'image':
      drawImage(ctx, it, bitmaps);
      return;
    case 'group': {
      ctx.save();
      if (it.transform) ctx.transform(...it.transform);
      if (it.clip) ctx.clip(new Path2D(it.clip));
      for (const c of it.items) drawItem(ctx, c, bitmaps);
      ctx.restore();
      return;
    }
  }
}

/**
 * Draws a scene on a canvas context at `scale` pixels per point (the same draw list as
 * `sceneToSvg`). Pictures come from `bitmaps` (see `loadSceneImages`); missing ones are grey.
 */
export function drawScene(
  ctx: Context2D,
  scene: Scene,
  scale: number,
  bitmaps: SceneBitmaps = new Map(),
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, scene.width, scene.height);
  ctx.clip();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, scene.width, scene.height);
  if (scene.background) {
    ctx.globalAlpha = alphaOf(scene.background);
    ctx.fillStyle = style(ctx, scene.background);
    ctx.fillRect(0, 0, scene.width, scene.height);
    ctx.globalAlpha = 1;
  }
  if (scene.backgroundImage) drawImage(ctx, scene.backgroundImage, bitmaps);
  for (const it of scene.items) drawItem(ctx, it, bitmaps);
  ctx.restore();
}
