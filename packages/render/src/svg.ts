import { base64 } from './base64.js';
import type { DrawItem, ImageItem, Matrix, Paint, Scene, Stroke, TextItem } from './types.js';

export interface SvgOptions {
  /** Output width in pixels (default 900); the height follows the slide's aspect ratio. */
  width?: number;
  /** Embed pictures as data URLs (default true); false draws a grey box instead. */
  images?: boolean;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (x: number): string => String(Math.round(x * 100) / 100);
const mat = (m: Matrix): string =>
  `matrix(${m.map((v) => Math.round(v * 10000) / 10000).join(' ')})`;

/** Where the whole (uncropped) image goes so that its visible part fills the item's box. */
export function imageRect(item: ImageItem): { x: number; y: number; w: number; h: number } {
  const { l, t, r, b } = item.crop;
  const fw = 1 - l - r;
  const fh = 1 - t - b;
  const w = fw > 1e-6 ? item.w / fw : item.w;
  const h = fh > 1e-6 ? item.h / fh : item.h;
  return { x: item.x - l * w, y: item.y - t * h, w, h };
}

/** Gradient line end points for an angle (degrees clockwise from left-to-right) across a box. */
export function gradientLine(
  angle: number,
  box: { x: number; y: number; w: number; h: number },
): [number, number, number, number] {
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const half = (Math.abs(box.w * dx) + Math.abs(box.h * dy)) / 2;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return [cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half];
}

/** Underline and strike-through lines of a text item (pt), as filled rectangles. */
export function decorations(item: TextItem): Array<{ x: number; y: number; w: number; h: number }> {
  const out: Array<{ x: number; y: number; w: number; h: number }> = [];
  const t = Math.max(0.5, item.font.size * 0.06);
  if (item.underline)
    out.push({ x: item.x, y: item.y + item.font.size * 0.12, w: item.width, h: t });
  if (item.strike) out.push({ x: item.x, y: item.y - item.font.size * 0.3, w: item.width, h: t });
  return out;
}

class SvgWriter {
  private n = 0;
  readonly defs: string[] = [];
  constructor(
    private readonly scene: Scene,
    private readonly embed: boolean,
  ) {}

  id(prefix: string): string {
    return `${prefix}${++this.n}`;
  }

  paint(p: Paint): { value: string; opacity: number } {
    if (p.type === 'solid') return { value: `#${p.rgb}`, opacity: p.alpha };
    const id = this.id('g');
    const [x1, y1, x2, y2] = gradientLine(p.angle, p.box);
    this.defs.push(
      `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}">` +
        p.stops
          .map(
            (s) =>
              `<stop offset="${num(s.offset)}" stop-color="#${s.rgb}"${s.alpha < 1 ? ` stop-opacity="${num(s.alpha)}"` : ''}/>`,
          )
          .join('') +
        '</linearGradient>',
    );
    return { value: `url(#${id})`, opacity: 1 };
  }

  fillAttrs(p: Paint | null): string {
    if (!p) return ' fill="none"';
    const { value, opacity } = this.paint(p);
    return ` fill="${value}"${opacity < 1 ? ` fill-opacity="${num(opacity)}"` : ''}`;
  }

  strokeAttrs(s: Stroke | null): string {
    if (!s) return '';
    const { value, opacity } = this.paint(s.paint);
    return (
      ` stroke="${value}" stroke-width="${num(s.width)}" stroke-linejoin="round"` +
      (opacity < 1 ? ` stroke-opacity="${num(opacity)}"` : '') +
      (s.dash.length ? ` stroke-dasharray="${s.dash.map(num).join(' ')}"` : '')
    );
  }

  item(it: DrawItem): string {
    switch (it.kind) {
      case 'path': {
        let out = `<path d="${esc(it.d)}"${this.fillAttrs(it.fill)}${this.strokeAttrs(it.stroke)}/>`;
        if (it.heads && it.stroke)
          for (const h of it.heads)
            out += `<path d="${esc(h)}"${this.fillAttrs(it.stroke.paint)}/>`;
        return out;
      }
      case 'text': {
        const f = it.font;
        let out =
          `<text x="${num(it.x)}" y="${num(it.y)}" font-family="${esc(f.family)}" font-size="${num(f.size)}"` +
          (f.bold ? ' font-weight="bold"' : '') +
          (f.italic ? ' font-style="italic"' : '') +
          (it.letterSpacing ? ` letter-spacing="${num(it.letterSpacing)}"` : '') +
          `${this.fillAttrs(it.paint)} xml:space="preserve">${esc(it.text)}</text>`;
        for (const d of decorations(it))
          out += `<rect x="${num(d.x)}" y="${num(d.y)}" width="${num(d.w)}" height="${num(d.h)}"${this.fillAttrs(it.paint)}/>`;
        return out;
      }
      case 'image':
        return this.image(it);
      case 'group': {
        const inner = it.items.map((x) => this.item(x)).join('');
        if (!inner) return '';
        let attrs = it.transform ? ` transform="${mat(it.transform)}"` : '';
        if (it.clip) {
          const id = this.id('c');
          this.defs.push(`<clipPath id="${id}"><path d="${esc(it.clip)}"/></clipPath>`);
          // the clip is in the group's own coordinates: an inner group carries it
          return `<g${attrs}><g clip-path="url(#${id})">${inner}</g></g>`;
        }
        if (it.shapeId) attrs += ` data-shape="${esc(it.shapeId)}"`;
        return `<g${attrs}>${inner}</g>`;
      }
    }
  }

  image(it: ImageItem): string {
    const img = this.scene.images.get(it.part);
    if (!img || !this.embed)
      return `<rect x="${num(it.x)}" y="${num(it.y)}" width="${num(it.w)}" height="${num(it.h)}" fill="#E4E3EA"/>`;
    const r = imageRect(it);
    const id = this.id('c');
    this.defs.push(
      `<clipPath id="${id}"><rect x="${num(it.x)}" y="${num(it.y)}" width="${num(it.w)}" height="${num(it.h)}"/></clipPath>`,
    );
    return (
      `<g clip-path="url(#${id})"><image x="${num(r.x)}" y="${num(r.y)}" width="${num(r.w)}" height="${num(r.h)}"` +
      ` preserveAspectRatio="none"${it.alpha < 1 ? ` opacity="${num(it.alpha)}"` : ''}` +
      ` href="data:${img.mime};base64,${base64(img.bytes)}"/></g>`
    );
  }
}

/**
 * The scene as a standalone SVG document (slide points as user units). Works in any runtime;
 * browsers and librsvg draw it alike, apart from the fonts each has.
 */
export function sceneToSvg(scene: Scene, options: SvgOptions = {}): string {
  const width = options.width ?? 900;
  const height = Math.round((width * scene.height) / scene.width);
  const w = new SvgWriter(scene, options.images !== false);
  const parts: string[] = [];
  parts.push(
    `<rect x="0" y="0" width="${num(scene.width)}" height="${num(scene.height)}"${w.fillAttrs(scene.background ?? { type: 'solid', rgb: 'FFFFFF', alpha: 1 })}/>`,
  );
  if (scene.backgroundImage) parts.push(w.image(scene.backgroundImage));
  for (const it of scene.items) parts.push(w.item(it));
  const clip = w.id('c');
  w.defs.push(
    `<clipPath id="${clip}"><rect x="0" y="0" width="${num(scene.width)}" height="${num(scene.height)}"/></clipPath>`,
  );
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${num(scene.width)} ${num(scene.height)}">` +
    `<defs>${w.defs.join('')}</defs><g clip-path="url(#${clip})">${parts.join('')}</g></svg>`
  );
}
