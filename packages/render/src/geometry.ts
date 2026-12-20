import { NS } from '@slidecraft/pptx-core/internal';
import type { NsView, XmlElement } from './xml.js';

/** One outline of a shape in its own box (0,0 to w,h, points). */
export interface SubPath {
  d: string;
  fill: boolean;
  stroke: boolean;
  /** Open line (connectors, arcs): arrow heads may sit on its ends. */
  open: boolean;
  /** First and last point, for arrow heads on open paths. */
  start?: readonly [number, number];
  end?: readonly [number, number];
  /** Direction into the start and out of the end (points just inside the ends). */
  startFrom?: readonly [number, number];
  endFrom?: readonly [number, number];
}

export interface Geometry {
  paths: SubPath[];
  /** The preset is not known: drawn as its bounding rectangle (or a close shape). */
  approximated: boolean;
}

const n = (x: number): string => (Math.abs(x) < 1e-6 ? '0' : String(Math.round(x * 100) / 100));
const pt = (x: number, y: number): string => `${n(x)} ${n(y)}`;
const poly = (pts: ReadonlyArray<readonly [number, number]>): string =>
  `M${pts.map(([x, y]) => pt(x, y)).join(' L')} Z`;
const closed = (d: string): SubPath => ({ d, fill: true, stroke: true, open: false });

export function rectPath(w: number, h: number): string {
  return poly([
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ]);
}

function roundRectPath(w: number, h: number, r: number): string {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  if (k === 0) return rectPath(w, h);
  return (
    `M${pt(k, 0)} L${pt(w - k, 0)} A${n(k)} ${n(k)} 0 0 1 ${pt(w, k)} L${pt(w, h - k)}` +
    ` A${n(k)} ${n(k)} 0 0 1 ${pt(w - k, h)} L${pt(k, h)} A${n(k)} ${n(k)} 0 0 1 ${pt(0, h - k)}` +
    ` L${pt(0, k)} A${n(k)} ${n(k)} 0 0 1 ${pt(k, 0)} Z`
  );
}

function ellipsePath(w: number, h: number): string {
  const rx = n(w / 2);
  const ry = n(h / 2);
  return `M${pt(0, h / 2)} A${rx} ${ry} 0 1 0 ${pt(w, h / 2)} A${rx} ${ry} 0 1 0 ${pt(0, h / 2)} Z`;
}

function line(x1: number, y1: number, x2: number, y2: number, pts?: number[][]): SubPath {
  const all = [[x1, y1], ...(pts ?? []), [x2, y2]] as Array<[number, number]>;
  return {
    d: `M${all.map(([x, y]) => pt(x, y)).join(' L')}`,
    fill: false,
    stroke: true,
    open: true,
    start: all[0]!,
    startFrom: all[1]!,
    end: all[all.length - 1]!,
    endFrom: all[all.length - 2]!,
  };
}

function star(w: number, h: number, points: number, inner: number): string {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? 1 : inner;
    out.push([w / 2 + (Math.cos(a) * r * w) / 2, h / 2 + (Math.sin(a) * r * h) / 2]);
  }
  return poly(out);
}

/**
 * Outline of a preset shape (`a:prstGeom@prst`) with its adjust values (`adj` in 1/100 000).
 * Covers the presets common in business decks; any other preset draws as its rectangle and is
 * reported as approximated.
 */
export function presetGeometry(
  prst: string,
  w: number,
  h: number,
  adj: ReadonlyMap<string, number> = new Map(),
): Geometry {
  const ss = Math.min(w, h);
  const a = (name: string, dflt: number): number => (adj.get(name) ?? dflt) / 100000;
  const one = (d: string): Geometry => ({ paths: [closed(d)], approximated: false });
  switch (prst) {
    case 'rect':
    case 'flowChartProcess':
    case 'textBox':
      return one(rectPath(w, h));
    case 'roundRect':
    case 'flowChartAlternateProcess':
      return one(roundRectPath(w, h, ss * a('adj', 16667)));
    case 'flowChartTerminator':
      return one(roundRectPath(w, h, ss / 2));
    case 'round2SameRect': {
      const r = ss * a('adj1', 16667);
      return one(
        `M${pt(r, 0)} L${pt(w - r, 0)} A${n(r)} ${n(r)} 0 0 1 ${pt(w, r)} L${pt(w, h)} L${pt(0, h)} L${pt(0, r)} A${n(r)} ${n(r)} 0 0 1 ${pt(r, 0)} Z`,
      );
    }
    case 'round1Rect': {
      const r = ss * a('adj', 16667);
      return one(
        `M0 0 L${pt(w - r, 0)} A${n(r)} ${n(r)} 0 0 1 ${pt(w, r)} L${pt(w, h)} L${pt(0, h)} Z`,
      );
    }
    case 'snip1Rect': {
      const s = ss * a('adj', 16667);
      return one(
        poly([
          [0, 0],
          [w - s, 0],
          [w, s],
          [w, h],
          [0, h],
        ]),
      );
    }
    case 'snip2SameRect': {
      const s = ss * a('adj1', 16667);
      return one(
        poly([
          [s, 0],
          [w - s, 0],
          [w, s],
          [w, h],
          [0, h],
          [0, s],
        ]),
      );
    }
    case 'ellipse':
    case 'flowChartConnector':
      return one(ellipsePath(w, h));
    case 'triangle': {
      const x = w * a('adj', 50000);
      return one(
        poly([
          [x, 0],
          [w, h],
          [0, h],
        ]),
      );
    }
    case 'rtTriangle':
      return one(
        poly([
          [0, 0],
          [w, h],
          [0, h],
        ]),
      );
    case 'diamond':
    case 'flowChartDecision':
      return one(
        poly([
          [w / 2, 0],
          [w, h / 2],
          [w / 2, h],
          [0, h / 2],
        ]),
      );
    case 'parallelogram':
    case 'flowChartInputOutput': {
      const s = prst === 'parallelogram' ? ss * a('adj', 25000) : w / 5;
      return one(
        poly([
          [s, 0],
          [w, 0],
          [w - s, h],
          [0, h],
        ]),
      );
    }
    case 'trapezoid': {
      const s = ss * a('adj', 25000);
      return one(
        poly([
          [s, 0],
          [w - s, 0],
          [w, h],
          [0, h],
        ]),
      );
    }
    case 'pentagon':
      return one(
        poly([
          [w / 2, 0],
          [w, h * 0.382],
          [w * 0.809, h],
          [w * 0.191, h],
          [0, h * 0.382],
        ]),
      );
    case 'hexagon': {
      const s = ss * a('adj', 25000);
      return one(
        poly([
          [s, 0],
          [w - s, 0],
          [w, h / 2],
          [w - s, h],
          [s, h],
          [0, h / 2],
        ]),
      );
    }
    case 'octagon': {
      const s = ss * a('adj', 29289);
      return one(
        poly([
          [s, 0],
          [w - s, 0],
          [w, s],
          [w, h - s],
          [w - s, h],
          [s, h],
          [0, h - s],
          [0, s],
        ]),
      );
    }
    case 'homePlate': {
      const s = ss * a('adj', 50000);
      return one(
        poly([
          [0, 0],
          [w - s, 0],
          [w, h / 2],
          [w - s, h],
          [0, h],
        ]),
      );
    }
    case 'chevron': {
      const s = ss * a('adj', 50000);
      return one(
        poly([
          [0, 0],
          [w - s, 0],
          [w, h / 2],
          [w - s, h],
          [0, h],
          [s, h / 2],
        ]),
      );
    }
    case 'rightArrow':
    case 'leftArrow': {
      const t = (h * a('adj1', 50000)) / 2;
      const head = ss * a('adj2', 50000);
      const pts: Array<[number, number]> = [
        [0, h / 2 - t],
        [w - head, h / 2 - t],
        [w - head, 0],
        [w, h / 2],
        [w - head, h],
        [w - head, h / 2 + t],
        [0, h / 2 + t],
      ];
      return one(poly(prst === 'leftArrow' ? pts.map(([x, y]) => [w - x, y] as const) : pts));
    }
    case 'upArrow':
    case 'downArrow': {
      const t = (w * a('adj1', 50000)) / 2;
      const head = ss * a('adj2', 50000);
      const pts: Array<[number, number]> = [
        [w / 2 - t, h],
        [w / 2 - t, head],
        [0, head],
        [w / 2, 0],
        [w, head],
        [w / 2 + t, head],
        [w / 2 + t, h],
      ];
      return one(poly(prst === 'downArrow' ? pts.map(([x, y]) => [x, h - y] as const) : pts));
    }
    case 'plus':
    case 'mathPlus': {
      const s = ss * a('adj', 25000);
      return one(
        poly([
          [s, 0],
          [w - s, 0],
          [w - s, s],
          [w, s],
          [w, h - s],
          [w - s, h - s],
          [w - s, h],
          [s, h],
          [s, h - s],
          [0, h - s],
          [0, s],
          [s, s],
        ]),
      );
    }
    case 'star5':
      return one(star(w, h, 5, 0.38));
    case 'star4':
      return one(star(w, h, 4, 0.25));
    case 'star6':
      return one(star(w, h, 6, 0.58));
    case 'donut': {
      const t = ss * a('adj', 25000);
      return one(
        `${ellipsePath(w, h)} M${pt(t, h / 2)} A${n(w / 2 - t)} ${n(h / 2 - t)} 0 1 1 ${pt(w - t, h / 2)} A${n(w / 2 - t)} ${n(h / 2 - t)} 0 1 1 ${pt(t, h / 2)} Z`,
      );
    }
    case 'line':
    case 'straightConnector1':
      return { paths: [line(0, 0, w, h)], approximated: false };
    case 'bentConnector2':
      return { paths: [line(0, 0, w, h, [[w, 0]])], approximated: false };
    case 'bentConnector3':
    case 'bentConnector4':
    case 'bentConnector5': {
      const x = w * a('adj1', 50000);
      return {
        paths: [
          line(0, 0, w, h, [
            [x, 0],
            [x, h],
          ]),
        ],
        approximated: prst !== 'bentConnector3',
      };
    }
    case 'curvedConnector2':
    case 'curvedConnector3':
    case 'curvedConnector4':
    case 'curvedConnector5':
      return {
        paths: [
          {
            d: `M0 0 C${pt(w / 2, 0)} ${pt(w / 2, h)} ${pt(w, h)}`,
            fill: false,
            stroke: true,
            open: true,
            start: [0, 0],
            startFrom: [w / 2, 0],
            end: [w, h],
            endFrom: [w / 2, h],
          },
        ],
        approximated: prst !== 'curvedConnector3',
      };
    case 'wedgeRectCallout':
    case 'wedgeRoundRectCallout':
    case 'frame':
    case 'cube':
    case 'can':
    case 'flowChartDocument':
    case 'flowChartPredefinedProcess':
    case 'flowChartManualInput':
    case 'plaque':
    case 'foldedCorner':
    case 'bevel':
      return { paths: [closed(rectPath(w, h))], approximated: true };
    case 'cloud':
    case 'cloudCallout':
    case 'wedgeEllipseCallout':
    case 'sun':
    case 'heart':
    case 'pie':
    case 'chord':
      return { paths: [closed(ellipsePath(w, h))], approximated: true };
    default:
      return { paths: [closed(rectPath(w, h))], approximated: true };
  }
}

/** Adjust values (`a:avLst/a:gd fmla="val N"`) of a geometry element. */
export function adjustValues(v: NsView, geom: XmlElement): Map<string, number> {
  const out = new Map<string, number>();
  const av = v.child(geom, NS.A, 'avLst');
  for (const gd of av ? v.children(av, NS.A, 'gd') : []) {
    const name = v.attr(gd, 'name');
    const m = /^val\s+(-?\d+)$/.exec(v.attr(gd, 'fmla') ?? '');
    if (name && m) out.set(name, Number(m[1]));
  }
  return out;
}

/**
 * Custom geometry (`a:custGeom`) scaled to the box: moveTo, lnTo, cubicBezTo, quadBezTo, arcTo
 * and close with numeric points. Points given by guide formulas are not evaluated: then the
 * shape draws as its rectangle and the result is null.
 */
export function customGeometry(v: NsView, geom: XmlElement, w: number, h: number): Geometry | null {
  const lst = v.child(geom, NS.A, 'pathLst');
  if (!lst) return null;
  const paths: SubPath[] = [];
  for (const p of v.children(lst, NS.A, 'path')) {
    const pw = Number(v.attr(p, 'w') ?? 0);
    const ph = Number(v.attr(p, 'h') ?? 0);
    const sx = pw > 0 ? w / pw : 1 / 12700;
    const sy = ph > 0 ? h / ph : 1 / 12700;
    const num = (el: XmlElement, name: string): number => {
      const raw = v.attr(el, name);
      const x = Number(raw);
      if (raw === undefined || !Number.isFinite(x)) throw new Error('formula');
      return x;
    };
    const point = (el: XmlElement): [number, number] => [num(el, 'x') * sx, num(el, 'y') * sy];
    let d = '';
    let cur: [number, number] = [0, 0];
    let first: [number, number] | null = null;
    let second: [number, number] | null = null;
    let prev: [number, number] = [0, 0];
    let isClosed = false;
    try {
      for (const c of v.children(p, NS.A)) {
        const local = v.local(c);
        const pts = v.children(c, NS.A, 'pt').map(point);
        if (local === 'moveTo' && pts[0]) {
          cur = pts[0];
          d += `M${pt(...cur)} `;
          first ??= cur;
        } else if (local === 'lnTo' && pts[0]) {
          prev = cur;
          cur = pts[0];
          second ??= cur;
          d += `L${pt(...cur)} `;
        } else if (local === 'cubicBezTo' && pts.length === 3) {
          prev = pts[1]!;
          cur = pts[2]!;
          second ??= pts[0]!;
          d += `C${pts.map((q) => pt(...q)).join(' ')} `;
        } else if (local === 'quadBezTo' && pts.length === 2) {
          prev = pts[0]!;
          cur = pts[1]!;
          second ??= pts[0]!;
          d += `Q${pts.map((q) => pt(...q)).join(' ')} `;
        } else if (local === 'arcTo') {
          const wr = num(c, 'wR') * sx;
          const hr = num(c, 'hR') * sy;
          const st = (num(c, 'stAng') / 60000) * (Math.PI / 180);
          const sw = (num(c, 'swAng') / 60000) * (Math.PI / 180);
          const cx = cur[0] - wr * Math.cos(st);
          const cy = cur[1] - hr * Math.sin(st);
          const end: [number, number] = [cx + wr * Math.cos(st + sw), cy + hr * Math.sin(st + sw)];
          const large = Math.abs(sw) > Math.PI ? 1 : 0;
          const sweep = sw > 0 ? 1 : 0;
          prev = cur;
          cur = end;
          second ??= end;
          d += `A${n(wr)} ${n(hr)} 0 ${large} ${sweep} ${pt(...end)} `;
        } else if (local === 'close') {
          d += 'Z ';
          isClosed = true;
        }
      }
    } catch {
      return null;
    }
    if (!d) continue;
    const stroke = v.attr(p, 'stroke') !== '0' && v.attr(p, 'stroke') !== 'false';
    paths.push({
      d: d.trim(),
      fill: v.attr(p, 'fill') !== 'none',
      stroke,
      open: !isClosed,
      ...(!isClosed && first && second
        ? { start: first, startFrom: second, end: cur, endFrom: prev }
        : {}),
    });
  }
  return paths.length ? { paths, approximated: false } : null;
}

/** Filled triangle for an arrow head at `tip`, pointing away from `from`. */
export function arrowHead(
  tip: readonly [number, number],
  from: readonly [number, number],
  width: number,
  type: string,
): string {
  const dx = tip[0] - from[0];
  const dy = tip[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const size = Math.max(3 * width, 4);
  const bx = tip[0] - ux * size;
  const by = tip[1] - uy * size;
  const px = -uy * size * 0.5;
  const py = ux * size * 0.5;
  if (type === 'oval') {
    const r = size / 2;
    return `M${pt(tip[0] - r, tip[1])} A${n(r)} ${n(r)} 0 1 0 ${pt(tip[0] + r, tip[1])} A${n(r)} ${n(r)} 0 1 0 ${pt(tip[0] - r, tip[1])} Z`;
  }
  if (type === 'diamond') {
    const mx = tip[0] - ux * size * 0.5;
    const my = tip[1] - uy * size * 0.5;
    return poly([
      [tip[0], tip[1]],
      [mx + px, my + py],
      [bx, by],
      [mx - px, my - py],
    ]);
  }
  return poly([
    [tip[0], tip[1]],
    [bx + px, by + py],
    [bx - px, by - py],
  ]);
}
