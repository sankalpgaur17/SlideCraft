import { readChartData } from '@slidecraft/pptx-core';
import type { Deck, Shape } from '@slidecraft/pptx-core';
import { packageOf } from '@slidecraft/pptx-core/internal';
import { fontStack } from './fonts.js';
import { boxTransform } from './matrix.js';
import type { TextMeasurer } from './metrics.js';
import { solid } from './paint.js';
import type { DrawItem, FontSpec, Paint } from './types.js';

interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

const r2 = (x: number): number => Math.round(x * 100) / 100;

function label(
  text: string,
  x: number,
  y: number,
  font: FontSpec,
  m: TextMeasurer,
  centre = true,
): DrawItem {
  const width = m.width(text, font);
  return {
    kind: 'text',
    x: centre ? x - width / 2 : x,
    y,
    text,
    font,
    paint: solid('595959'),
    width,
    rtl: false,
    underline: false,
    strike: false,
    letterSpacing: 0,
  };
}

/**
 * A simple sketch of a chart from its cached data: columns for bar charts, lines for line
 * charts, wedges for pie charts, in the theme's accent colours, with the title and category
 * names. Axes, gridlines, legends and number formats are left out. Null when the data cannot be
 * read (the caller then draws a labelled box).
 */
export function chartItems(
  deck: Deck,
  shape: Shape,
  place: Place,
  slideIndex: number,
  m: TextMeasurer,
): DrawItem[] | null {
  if (!shape.chartPart) return null;
  let data;
  try {
    data = readChartData(packageOf(deck).getXml(shape.chartPart));
  } catch {
    return null;
  }
  if (!data || data.series.length === 0 || data.chartType === 'other') return null;
  const colours = deck.themeColours({ slide: slideIndex });
  const accent = (i: number): Paint => solid(colours?.get(`accent${(i % 6) + 1}`) ?? '4472C4');
  const { w, h } = place;
  const items: DrawItem[] = [];
  const small: FontSpec = {
    family: fontStack('Calibri'),
    size: Math.max(6, Math.min(12, h / 22)),
    bold: false,
    italic: false,
  };
  let top = h * 0.05;
  if (data.title) {
    const tf = { ...small, size: small.size * 1.3 };
    items.push(label(data.title, w / 2, top + tf.size, tf, m));
    top += tf.size * 1.6;
  }
  const bottom = h - small.size * 2;
  const left = w * 0.08;
  const right = w * 0.96;

  if (data.chartType === 'pie') {
    const values = (data.series[0]?.values ?? []).map((v) => Math.max(0, v ?? 0));
    const total = values.reduce((s, v) => s + v, 0);
    if (total <= 0) return null;
    const cx = w / 2;
    const cy = (top + bottom) / 2;
    const r = Math.max(1, Math.min(right - left, bottom - top) / 2);
    let a = -Math.PI / 2;
    values.forEach((v, i) => {
      const sweep = (v / total) * Math.PI * 2;
      if (sweep <= 0) return;
      const x1 = cx + r * Math.cos(a);
      const y1 = cy + r * Math.sin(a);
      const x2 = cx + r * Math.cos(a + sweep);
      const y2 = cy + r * Math.sin(a + sweep);
      const d =
        sweep >= Math.PI * 2 - 1e-6
          ? `M${r2(cx - r)} ${r2(cy)} A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx + r)} ${r2(cy)} A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx - r)} ${r2(cy)} Z`
          : `M${r2(cx)} ${r2(cy)} L${r2(x1)} ${r2(y1)} A${r2(r)} ${r2(r)} 0 ${sweep > Math.PI ? 1 : 0} 1 ${r2(x2)} ${r2(y2)} Z`;
      items.push({
        kind: 'path',
        d,
        fill: accent(i),
        stroke: { paint: solid('FFFFFF'), width: 1, dash: [] },
      });
      a += sweep;
    });
  } else {
    const all = data.series.flatMap((s) => s.values.map((v) => v ?? 0));
    const max = Math.max(0, ...all);
    const min = Math.min(0, ...all);
    const span = max - min || 1;
    const yOf = (v: number): number => bottom - ((v - min) / span) * (bottom - top);
    const cats = Math.max(1, data.categories.length, ...data.series.map((s) => s.values.length));
    const slot = (right - left) / cats;
    items.push({
      kind: 'path',
      d: `M${r2(left)} ${r2(yOf(0))} L${r2(right)} ${r2(yOf(0))}`,
      fill: null,
      stroke: { paint: solid('BFBFBF'), width: 0.75, dash: [] },
    });
    if (data.chartType === 'bar' || data.chartType === 'column') {
      const n = data.series.length;
      const bw = (slot * 0.7) / n;
      data.series.forEach((s, si) =>
        s.values.forEach((v, ci) => {
          if (v === null) return;
          const x = left + ci * slot + slot * 0.15 + si * bw;
          const y0 = yOf(0);
          const y1 = yOf(v);
          items.push({
            kind: 'path',
            d: `M${r2(x)} ${r2(Math.min(y0, y1))} h${r2(bw)} v${r2(Math.abs(y1 - y0))} h${r2(-bw)} Z`,
            fill: accent(si),
            stroke: null,
          });
        }),
      );
    } else {
      data.series.forEach((s, si) => {
        const pts = s.values
          .map((v, ci) => (v === null ? null : `${r2(left + (ci + 0.5) * slot)} ${r2(yOf(v))}`))
          .filter((p): p is string => p !== null);
        if (pts.length)
          items.push({
            kind: 'path',
            d: `M${pts.join(' L')}`,
            fill: null,
            stroke: { paint: accent(si), width: 2, dash: [] },
          });
      });
    }
    data.categories.slice(0, 24).forEach((c, ci) => {
      if (c) items.push(label(c, left + (ci + 0.5) * slot, h - small.size * 0.6, small, m));
    });
  }
  return [
    {
      kind: 'group',
      transform: boxTransform(place.x, place.y, w, h, place.rot, false, false),
      clip: null,
      shapeId: shape.id,
      items,
    },
  ];
}
