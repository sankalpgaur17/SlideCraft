import { describe, expect, it, vi } from 'vitest';
import {
  approxMeasurer,
  canvasMeasurer,
  defaultMeasurer,
  drawScene,
  gradientLine,
  imageRect,
  presetGeometry,
  sceneToSvg,
} from '../src/index.js';
import type { Context2D, Scene } from '../src/index.js';
import { base64 } from '../src/base64.js';
import { arrowHead } from '../src/geometry.js';
import { fillPaint, mix, outlineStroke } from '../src/paint.js';

const font = { family: 'Calibri, Carlito, sans-serif', size: 10, bold: false, italic: false };
const scene: Scene = {
  slideIndex: 1,
  width: 100,
  height: 50,
  background: {
    type: 'linear',
    angle: 90,
    stops: [
      { offset: 0, rgb: 'FFFFFF', alpha: 1 },
      { offset: 1, rgb: '000000', alpha: 0.5 },
    ],
    box: { x: 0, y: 0, w: 100, h: 50 },
  },
  backgroundImage: null,
  images: new Map([
    [
      '/ppt/media/a.png',
      { part: '/ppt/media/a.png', mime: 'image/png', bytes: new Uint8Array([1, 2, 3, 4]) },
    ],
  ]),
  notes: [],
  textBlocks: [],
  items: [
    {
      kind: 'group',
      transform: [1, 0, 0, 1, 5, 5],
      clip: 'M0 0 L10 0 L10 10 Z',
      shapeId: 's1-2',
      items: [
        {
          kind: 'path',
          d: 'M0 0 L10 10',
          fill: null,
          stroke: { paint: { type: 'solid', rgb: 'FF0000', alpha: 0.5 }, width: 1, dash: [2, 1] },
          heads: ['M0 0 L1 1 L0 1 Z'],
        },
        {
          kind: 'text',
          x: 1,
          y: 8,
          text: 'A <b> & "c"',
          font: { ...font, bold: true, italic: true },
          paint: { type: 'solid', rgb: '000000', alpha: 1 },
          width: 20,
          rtl: false,
          underline: true,
          strike: true,
          letterSpacing: 1,
        },
        {
          kind: 'image',
          part: '/ppt/media/a.png',
          x: 0,
          y: 0,
          w: 10,
          h: 10,
          crop: { l: 0.25, t: 0, r: 0.25, b: 0 },
          alpha: 0.5,
          tile: false,
        },
        {
          kind: 'image',
          part: '/ppt/media/missing.png',
          x: 0,
          y: 0,
          w: 10,
          h: 10,
          crop: { l: 0, t: 0, r: 0, b: 0 },
          alpha: 1,
          tile: false,
        },
      ],
    },
    { kind: 'group', transform: null, clip: null, shapeId: null, items: [] },
  ],
};

describe('SVG back end', () => {
  it('writes gradients, clips, dashes, arrow heads, escaped text and decorations', () => {
    const svg = sceneToSvg(scene, { width: 200 });
    expect(svg).toContain('width="200" height="100"');
    expect(svg).toContain('<linearGradient');
    expect(svg).toContain('stop-opacity="0.5"');
    expect(svg).toContain('clip-path="url(#');
    expect(svg).toContain('stroke-dasharray="2 1"');
    expect(svg).toContain('A &lt;b&gt; &amp; &quot;c&quot;');
    expect(svg).toContain('font-weight="bold" font-style="italic" letter-spacing="1"');
    expect((svg.match(/<rect/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(svg).toContain('href="data:image/png;base64,AQIDBA=="');
  });
  it('places cropped images and gradient lines', () => {
    expect(
      imageRect(
        scene.items[0]!.kind === 'group' ? (scene.items[0]!.items[2] as never) : (null as never),
      ),
    ).toEqual({ x: -5, y: 0, w: 20, h: 10 });
    expect(gradientLine(0, { x: 0, y: 0, w: 10, h: 10 })).toEqual([0, 5, 10, 5]);
    expect(base64(new TextEncoder().encode('hello'))).toBe('aGVsbG8=');
    expect(base64(new Uint8Array(10000)).length).toBe(13336);
  });
});

describe('canvas back end', () => {
  it('draws the same list on a 2-D context', () => {
    class FakePath {
      constructor(readonly d: string) {}
    }
    vi.stubGlobal('Path2D', FakePath);
    const calls: string[] = [];
    const ctx = new Proxy({ letterSpacing: '0px' } as Record<string, unknown>, {
      get(t, k: string) {
        if (k in t) return t[k];
        if (k === 'createLinearGradient') return () => ({ addColorStop: () => calls.push('stop') });
        return (...args: unknown[]) => {
          calls.push(k);
          void args;
        };
      },
      set(t, k: string, v) {
        t[k] = v;
        return true;
      },
    }) as unknown as Context2D;
    drawScene(
      ctx,
      {
        ...scene,
        backgroundImage: {
          kind: 'image',
          part: '/ppt/media/a.png',
          x: 0,
          y: 0,
          w: 100,
          h: 50,
          crop: { l: 0, t: 0, r: 0, b: 0 },
          alpha: 1,
          tile: false,
        },
      },
      2,
      new Map([['/ppt/media/a.png', {} as CanvasImageSource]]),
    );
    expect(calls).toContain('fillText');
    expect(calls).toContain('drawImage');
    expect(calls).toContain('transform');
    expect(calls.filter((c) => c === 'stop')).toHaveLength(2);
    vi.unstubAllGlobals();
  });
  it('measures with a canvas context and caches', () => {
    const measure = vi.fn((t: string) => ({ width: t.length * 50 }));
    const m = canvasMeasurer({ font: '', measureText: measure });
    expect(m.width('ab', font)).toBe(10);
    expect(m.width('ab', font)).toBe(10);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(defaultMeasurer()).toBe(approxMeasurer);
  });
});

describe('measurer estimate', () => {
  it('scales by face and weight and counts wide letters as one em', () => {
    const w = (t: string, f = font) => approxMeasurer.width(t, f);
    expect(w('Hello world')).toBeGreaterThan(40);
    expect(w('Hello', { ...font, family: 'Arial' })).toBeGreaterThan(w('Hello'));
    expect(w('Hello', { ...font, bold: true })).toBeGreaterThan(w('Hello'));
    expect(w('中文', { ...font, family: 'Arial' })).toBeCloseTo(20, 5);
    expect(w('abc', { ...font, family: 'Courier New' })).toBeCloseTo(18, 5);
    expect(w('नमस्ते 123 مرحبا Ωé\t€')).toBeGreaterThan(0);
  });
});

describe('geometry and paint', () => {
  it('draws every listed preset with numbers only', () => {
    const presets = [
      'rect',
      'roundRect',
      'flowChartTerminator',
      'round2SameRect',
      'round1Rect',
      'snip1Rect',
      'snip2SameRect',
      'ellipse',
      'triangle',
      'rtTriangle',
      'diamond',
      'parallelogram',
      'flowChartInputOutput',
      'trapezoid',
      'pentagon',
      'hexagon',
      'octagon',
      'homePlate',
      'chevron',
      'rightArrow',
      'leftArrow',
      'upArrow',
      'downArrow',
      'plus',
      'star5',
      'star4',
      'star6',
      'donut',
      'line',
      'bentConnector2',
      'bentConnector3',
      'bentConnector4',
      'curvedConnector3',
      'cloud',
      'frame',
      'nonsense',
    ];
    for (const p of presets)
      for (const sp of presetGeometry(p, 120, 60).paths) expect(sp.d).not.toMatch(/NaN|undefined/);
    expect(presetGeometry('roundRect', 100, 50, new Map([['adj', 0]])).paths[0]!.d).not.toContain(
      'A',
    );
  });
  it('draws arrow heads', () => {
    expect(arrowHead([10, 0], [0, 0], 1, 'triangle')).toMatch(/^M10 0/);
    expect(arrowHead([10, 0], [0, 0], 1, 'oval')).toContain('A');
    expect(arrowHead([10, 0], [0, 0], 1, 'diamond')).toMatch(/Z$/);
  });
  it('turns fills and outlines into paints', () => {
    const c = {
      rgb: '112233',
      alpha: 1,
      ref: { kind: 'srgb' as const, value: '112233' },
      transforms: [],
    };
    const box = { x: 0, y: 0, w: 1, h: 1 };
    expect(fillPaint({ type: 'pattern', preset: 'pct50', fg: c, bg: null }, box)).toMatchObject({
      type: 'solid',
    });
    expect(
      fillPaint({ type: 'gradient', stops: [{ pos: 0, colour: c }], angle: null }, box),
    ).toMatchObject({ type: 'solid' });
    expect(fillPaint({ type: 'gradient', stops: [], angle: null }, box)).toBeNull();
    expect(fillPaint({ type: 'none' }, box)).toBeNull();
    expect(
      outlineStroke({ fill: { type: 'solid', colour: c }, width: 25400, dash: 'dash' }, box),
    ).toMatchObject({ width: 2, dash: [8, 6] });
    expect(
      outlineStroke({ fill: { type: 'solid', colour: c }, width: 0, dash: null }, box),
    ).toBeNull();
    expect(mix('000000', 'FFFFFF', 0.5)).toBe('808080');
  });
});
