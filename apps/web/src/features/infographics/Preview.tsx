'use client';

import { useId } from 'react';
import { hexOf } from '@slidecraft/tools';
import type { DrawColour, DrawShape } from '@slidecraft/pptx-core';
import type { InfoStyle } from '@slidecraft/tools';

const EMU_PER_PT = 12700;

function points(s: DrawShape): string | null {
  const { cx: w, cy: h } = s.bounds;
  const ss = Math.min(w, h);
  const adj = (s.adjust?.adj ?? 0) / 100000;
  switch (s.geometry) {
    case 'triangle':
      return `${w / 2},0 ${w},${h} 0,${h}`;
    case 'trapezoid': {
      const a = ss * adj;
      return `${a},0 ${w - a},0 ${w},${h} 0,${h}`;
    }
    case 'homePlate': {
      const d = ss * adj;
      return `0,0 ${w - d},0 ${w},${h / 2} ${w - d},${h} 0,${h}`;
    }
    case 'chevron': {
      const d = ss * adj;
      return `0,0 ${w - d},0 ${w},${h / 2} ${w - d},${h} 0,${h} ${d},${h / 2}`;
    }
    default:
      return null;
  }
}

/** A shape in points (browsers cap huge CSS font sizes, so the preview is drawn in pt, not EMU). */
function inPoints(s: DrawShape): DrawShape {
  const k = 1 / EMU_PER_PT;
  const b = s.bounds;
  const out: DrawShape = {
    ...s,
    bounds: { x: b.x * k, y: b.y * k, cx: b.cx * k, cy: b.cy * k },
  };
  if (s.line) out.line = { ...s.line, width: s.line.width * k };
  if (s.text) {
    const ins = s.text.insets ?? { l: 91440, t: 45720, r: 91440, b: 45720 };
    out.text = { ...s.text, insets: { l: ins.l * k, t: ins.t * k, r: ins.r * k, b: ins.b * k } };
  }
  return out;
}

const css = (c: DrawColour | null | undefined, style: InfoStyle): string =>
  c ? `#${hexOf(c, style.colours)}` : 'none';

function Shape({ s, style, arrow }: { s: DrawShape; style: InfoStyle; arrow: string }) {
  const { x, y, cx: w, cy: h } = s.bounds;
  const sx = s.flipH ? -1 : 1;
  const sy = s.flipV ? -1 : 1;
  const transform = [
    `translate(${x + w / 2} ${y + h / 2})`,
    s.rotation ? `rotate(${s.rotation})` : '',
    `scale(${sx} ${sy})`,
    `translate(${-w / 2} ${-h / 2})`,
  ].join(' ');
  const fill = css(s.fill, style);
  const stroke = s.line ? css(s.line.colour, style) : 'none';
  const sw = s.line?.width ?? 0;
  const fo = s.fill?.alpha !== undefined ? s.fill.alpha / 100 : undefined;
  let body = null;
  if (s.geometry === 'line')
    body = (
      <line
        x1={0}
        y1={0}
        x2={w}
        y2={h}
        stroke={stroke}
        strokeWidth={sw}
        markerEnd={s.line?.tailEnd === 'triangle' ? `url(#${arrow})` : undefined}
      />
    );
  else if (s.geometry === 'ellipse')
    body = (
      <ellipse
        cx={w / 2}
        cy={h / 2}
        rx={w / 2}
        ry={h / 2}
        fill={fill}
        fillOpacity={fo}
        stroke={stroke}
        strokeWidth={sw}
      />
    );
  else if (s.geometry === 'rect' || s.geometry === 'roundRect') {
    const rx =
      s.geometry === 'roundRect' ? ((s.adjust?.adj ?? 16667) / 100000) * Math.min(w, h) : 0;
    body = (
      <rect
        width={w}
        height={h}
        rx={rx}
        fill={fill}
        fillOpacity={fo}
        stroke={stroke}
        strokeWidth={sw}
      />
    );
  } else {
    const p = points(s);
    if (p)
      body = <polygon points={p} fill={fill} fillOpacity={fo} stroke={stroke} strokeWidth={sw} />;
  }
  return (
    <g>
      {body && <g transform={transform}>{body}</g>}
      {s.text && <Text s={s} style={style} />}
    </g>
  );
}

function Text({ s, style }: { s: DrawShape; style: InfoStyle }) {
  const t = s.text!;
  const ins = t.insets ?? { l: 91440, t: 45720, r: 91440, b: 45720 };
  const { x, y, cx: w, cy: h } = s.bounds;
  const k = s.geometry === 'ellipse' ? 0.15 : 0;
  const font = (f?: 'major' | 'minor') =>
    `${(f === 'major' ? style.fonts.major : style.fonts.minor) ?? 'Calibri'}, Carlito, Arial, sans-serif`;
  return (
    <foreignObject x={x + w * k} y={y + h * k} width={w * (1 - 2 * k)} height={h * (1 - 2 * k)}>
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent:
            t.anchor === 'ctr' ? 'center' : t.anchor === 'b' ? 'flex-end' : 'flex-start',
          padding: `${ins.t}px ${ins.r}px ${ins.b}px ${ins.l}px`,
          boxSizing: 'border-box',
          overflow: 'hidden',
          lineHeight: 1.2,
        }}
      >
        {t.paragraphs.map((p, i) => (
          <div
            key={i}
            dir={p.rtl ? 'rtl' : undefined}
            style={{
              fontSize: `${p.size}px`,
              fontWeight: p.bold ? 700 : 400,
              color: css(p.colour, style),
              textAlign: p.align === 'ctr' ? 'center' : p.align === 'r' ? 'right' : 'left',
              fontFamily: font(p.font),
              marginBottom: p.spaceAfter ? `${p.spaceAfter}px` : 0,
              whiteSpace: 'pre-line',
              overflowWrap: 'break-word',
            }}
          >
            {p.text}
          </div>
        ))}
      </div>
    </foreignObject>
  );
}

/**
 * A slide drawn from the same shapes the engine writes: the gallery previews and the preview
 * before building. Units are EMU; `title` is drawn where the slide's title is.
 */
export function InfographicPreview({
  shapes,
  style,
  slideSize,
  title,
  label,
  testId,
}: {
  shapes: readonly DrawShape[];
  style: InfoStyle;
  slideSize: { cx: number; cy: number };
  title?: string;
  label: string;
  testId?: string;
}) {
  const arrow = useId().replace(/:/g, '');
  const cx = slideSize.cx / EMU_PER_PT;
  const cy = slideSize.cy / EMU_PER_PT;
  const m = cx * 0.06;
  return (
    <svg
      viewBox={`0 0 ${cx} ${cy}`}
      role="img"
      aria-label={label}
      data-testid={testId}
      className="block h-auto w-full rounded-md border border-line bg-white"
    >
      <defs>
        <marker
          id={arrow}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path
            d="M0,0 L10,5 L0,10 z"
            fill={`#${hexOf({ scheme: 'tx1', lumMod: 50, lumOff: 50 }, style.colours)}`}
          />
        </marker>
      </defs>
      <rect width={cx} height={cy} fill={`#${hexOf({ scheme: 'lt1' }, style.colours)}`} />
      {title && (
        <text
          x={style.rtl ? cx - m : m}
          y={cy * 0.13}
          fontSize={cy * 0.06}
          textAnchor={style.rtl ? 'end' : 'start'}
          fill={`#${hexOf({ scheme: 'dk1' }, style.colours)}`}
          fontFamily={`${style.fonts.major ?? 'Calibri'}, Carlito, Arial, sans-serif`}
        >
          {title.length > 60 ? `${title.slice(0, 59)}…` : title}
        </text>
      )}
      {shapes.map((s, i) => (
        <Shape key={`${s.name}-${i}`} s={inPoints(s)} style={style} arrow={arrow} />
      ))}
    </svg>
  );
}
