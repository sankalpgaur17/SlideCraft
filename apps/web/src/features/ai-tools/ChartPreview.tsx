'use client';

import type { ReactNode } from 'react';
import type { ChartSpec } from '@slidecraft/pptx-core';

/**
 * Series colours: six categorical slots in fixed order (`.chart-preview` in globals.css, light
 * and dark). The real chart uses the deck's theme accents; the preview shows the chart's shape,
 * numbers and labels.
 */
const colour = (i: number) => `var(--series-${(i % 6) + 1})`;

const W = 360;
const H = 200;
const PAD = { l: 36, r: 8, t: 8, b: 28 };

const short = (t: string, n = 10) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Number as the table showed it (best effort: thousands grouping, the format's % sign). */
function label(v: number, format?: string): string {
  const s = v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return format?.includes('%') ? `${s}%` : s;
}

function ticks(min: number, max: number): number[] {
  const span = max - min || 1;
  const step = 10 ** Math.floor(Math.log10(span / 4));
  const nice = [1, 2, 5, 10].map((m) => m * step).find((s) => span / s <= 5) ?? step * 10;
  const out: number[] = [];
  for (let v = Math.ceil(min / nice) * nice; v <= max + 1e-9; v += nice) out.push(v);
  return out;
}

/** A small drawing of the proposed chart, from the numbers the engine will write. */
export function ChartPreview({ spec, testId }: { spec: ChartSpec; testId?: string }) {
  const { chartType, categories, series } = spec;
  const all = series.flatMap((s) => s.values);
  const stacked = spec.grouping === 'stacked';
  const sums = categories.map((_, c) => series.reduce((n, s) => n + Math.max(0, s.values[c]!), 0));
  const max = Math.max(0, ...(stacked ? sums : all));
  const min = Math.min(0, ...all);
  const pw = W - PAD.l - PAD.r;
  const ph = H - PAD.t - PAD.b;
  const name = `${chartType} chart${spec.title ? `: ${spec.title}` : ''}`;
  const legend =
    series.length > 1 || chartType === 'pie' ? (
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {(chartType === 'pie' ? categories : series.map((s) => s.name)).map((n, i) => (
          <li key={`${n}-${i}`} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ background: colour(i) }}
              aria-hidden="true"
            />
            {n}
          </li>
        ))}
      </ul>
    ) : null;

  if (chartType === 'pie') {
    const values = series[0]?.values ?? [];
    const total = values.reduce((a, b) => a + b, 0) || 1;
    let angle = -Math.PI / 2;
    const r = 80;
    const cx = W / 2;
    const cy = H / 2;
    return (
      <figure data-testid={testId} className="chart-preview">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={name} className="w-full max-w-md">
          {values.map((v, i) => {
            const a = (v / total) * Math.PI * 2;
            const x1 = cx + r * Math.cos(angle);
            const y1 = cy + r * Math.sin(angle);
            angle += a;
            const x2 = cx + r * Math.cos(angle);
            const y2 = cy + r * Math.sin(angle);
            const d =
              a >= Math.PI * 2 - 1e-6
                ? `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`
                : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${x2} ${y2} Z`;
            return (
              <path key={i} d={d} fill={colour(i)} stroke="var(--surface)" strokeWidth={2}>
                <title>{`${categories[i]}: ${label(v, spec.numberFormat)}`}</title>
              </path>
            );
          })}
        </svg>
        {legend}
      </figure>
    );
  }

  const horizontal = chartType === 'bar';
  const span = max - min || 1;
  const valueAxis = ticks(min, max);
  // position of a value along the value axis, in px from the axis start
  const pos = (v: number) => ((v - min) / span) * (horizontal ? pw : ph);
  const n = categories.length;
  const band = (horizontal ? ph : pw) / Math.max(1, n);
  const groups = stacked || chartType === 'line' ? 1 : series.length;
  const barW = Math.max(2, (band * 0.7) / groups);
  const marks: ReactNode[] = [];
  categories.forEach((cat, c) => {
    let base = 0;
    series.forEach((s, i) => {
      const v = s.values[c]!;
      const tip = `${s.name}, ${cat}: ${label(v, spec.numberFormat)}`;
      if (chartType === 'line') return;
      const from = stacked ? base : 0;
      const to = stacked ? base + Math.max(0, v) : v;
      if (stacked) base = to;
      const lo = Math.min(pos(from), pos(to));
      const len = Math.max(1, Math.abs(pos(to) - pos(from)));
      const offset = band * 0.15 + (stacked ? 0 : i * barW);
      marks.push(
        horizontal ? (
          <rect
            key={`${c}-${i}`}
            x={PAD.l + lo}
            y={PAD.t + c * band + offset}
            width={len}
            height={barW - 1}
            rx={2}
            fill={colour(i)}
          >
            <title>{tip}</title>
          </rect>
        ) : (
          <rect
            key={`${c}-${i}`}
            x={PAD.l + c * band + offset}
            y={PAD.t + ph - lo - len}
            width={barW - 1}
            height={len}
            rx={2}
            fill={colour(i)}
          >
            <title>{tip}</title>
          </rect>
        ),
      );
    });
  });
  if (chartType === 'line')
    series.forEach((s, i) => {
      const pts = s.values.map((v, c) => [PAD.l + c * band + band / 2, PAD.t + ph - pos(v)]);
      marks.push(
        <polyline
          key={`l-${i}`}
          points={pts.map((p) => p.join(',')).join(' ')}
          fill="none"
          stroke={colour(i)}
          strokeWidth={2}
        />,
        ...pts.map(([x, y], c) => (
          <circle key={`p-${i}-${c}`} cx={x} cy={y} r={4} fill={colour(i)}>
            <title>{`${s.name}, ${categories[c]}: ${label(s.values[c]!, spec.numberFormat)}`}</title>
          </circle>
        )),
      );
    });

  return (
    <figure data-testid={testId} className="chart-preview">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={name} className="w-full max-w-md">
        {valueAxis.map((v) =>
          horizontal ? (
            <g key={v}>
              <line
                x1={PAD.l + pos(v)}
                x2={PAD.l + pos(v)}
                y1={PAD.t}
                y2={PAD.t + ph}
                stroke="var(--border)"
              />
              <text
                x={PAD.l + pos(v)}
                y={H - 12}
                textAnchor="middle"
                fontSize={10}
                fill="var(--muted)"
              >
                {label(v, spec.numberFormat)}
              </text>
            </g>
          ) : (
            <g key={v}>
              <line
                x1={PAD.l}
                x2={W - PAD.r}
                y1={PAD.t + ph - pos(v)}
                y2={PAD.t + ph - pos(v)}
                stroke="var(--border)"
              />
              <text
                x={PAD.l - 4}
                y={PAD.t + ph - pos(v) + 3}
                textAnchor="end"
                fontSize={10}
                fill="var(--muted)"
              >
                {label(v, spec.numberFormat)}
              </text>
            </g>
          ),
        )}
        {marks}
        {categories.map((cat, c) =>
          horizontal ? (
            <text
              key={c}
              x={PAD.l - 4}
              y={PAD.t + c * band + band / 2 + 3}
              textAnchor="end"
              fontSize={10}
              fill="var(--muted)"
            >
              {short(cat, 6)}
            </text>
          ) : (
            <text
              key={c}
              x={PAD.l + c * band + band / 2}
              y={H - 12}
              textAnchor="middle"
              fontSize={10}
              fill="var(--muted)"
            >
              {n > 12 && c % Math.ceil(n / 12) !== 0 ? '' : short(cat)}
            </text>
          ),
        )}
      </svg>
      {legend}
    </figure>
  );
}
