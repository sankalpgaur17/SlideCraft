import type { Deck, Shape } from '@slidecraft/pptx-core';
import { NS, elementOf } from '@slidecraft/pptx-core/internal';
import { rectPath } from './geometry.js';
import { boxTransform } from './matrix.js';
import type { TextMeasurer } from './metrics.js';
import { fillPaint, pt } from './paint.js';
import { modelParagraphs } from './shape-text.js';
import type { TextContext } from './shape-text.js';
import { layoutText } from './text.js';
import type { DrawItem, Paint, TextBlock } from './types.js';
import type { NsView, XmlElement } from './xml.js';

export interface TableEnv {
  measurer: TextMeasurer;
  textCtx: TextContext;
  ns: NsView;
  colour: (holder: XmlElement | undefined) => Paint | null;
  blocks: TextBlock[];
}

interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
}

const num = (ns: NsView, el: XmlElement | undefined, name: string, dflt: number): number => {
  const v = el && ns.attr(el, name);
  const n = Number(v);
  return v !== undefined && Number.isFinite(n) ? n : dflt;
};

/**
 * A table: column widths from the grid, rows at least their set height and as tall as their
 * text needs (as PowerPoint grows them), merged cells, cell fills (table styles included, as the
 * model resolves them), borders set on the cells, and cell text with margins and anchor.
 * Borders that only a table style defines are not drawn.
 */
export function tableItems(deck: Deck, shape: Shape, place: Place, env: TableEnv): DrawItem[] {
  const { ns } = env;
  const el = elementOf.get(shape);
  const graphic = el && ns.child(el, NS.A, 'graphic');
  const data = graphic && ns.child(graphic, NS.A, 'graphicData');
  const tbl = data && ns.child(data, NS.A, 'tbl');
  const model = shape.table;
  if (!tbl || !model) return [];
  const grid = ns.child(tbl, NS.A, 'tblGrid');
  const cols = (grid ? ns.children(grid, NS.A, 'gridCol') : []).map((c) => pt(num(ns, c, 'w', 0)));
  const trs = ns.children(tbl, NS.A, 'tr');
  const heights = trs.map((tr) => pt(num(ns, tr, 'h', 0)));
  if (!cols.length || !heights.length) return [];

  const cellEl = new Map<string, XmlElement>();
  for (const c of model.cells) {
    const e = elementOf.get(c);
    if (e) cellEl.set(c.id, e);
  }
  const colX = (i: number): number => cols.slice(0, i).reduce((s, w) => s + w, 0);
  const spanW = (col: number, span: number): number =>
    cols.slice(col, col + span).reduce((s, w) => s + w, 0);

  // text of each visible cell, laid out at its width; rows grow to hold single-row cells' text
  const laid = model.cells
    .filter((c) => !c.hMerge && !c.vMerge)
    .map((c) => {
      const tcPr = cellEl.get(c.id) && ns.child(cellEl.get(c.id)!, NS.A, 'tcPr');
      const mar = {
        l: pt(num(ns, tcPr, 'marL', 91440)),
        r: pt(num(ns, tcPr, 'marR', 91440)),
        t: pt(num(ns, tcPr, 'marT', 45720)),
        b: pt(num(ns, tcPr, 'marB', 45720)),
      };
      const w = spanW(c.col, c.gridSpan);
      const hasText = c.paragraphs.some((p) => p.runs.some((r) => r.text.trim()));
      const paras = hasText ? modelParagraphs(deck, c.paragraphs, env.textCtx) : [];
      const probe = layoutText(
        paras,
        {
          x: 0,
          y: 0,
          w: Math.max(1, w - mar.l - mar.r),
          h: 0,
          anchor: 't',
          wrap: true,
          lineReduction: 0,
        },
        env.measurer,
      );
      return { c, tcPr, mar, w, paras, need: hasText ? probe.h + mar.t + mar.b : 0 };
    });
  for (const x of laid)
    if (x.c.rowSpan <= 1 && x.c.row < heights.length)
      heights[x.c.row] = Math.max(heights[x.c.row]!, x.need);
  const rowY = (i: number): number => heights.slice(0, i).reduce((s, h) => s + h, 0);
  const spanH = (row: number, span: number): number =>
    heights.slice(row, row + span).reduce((s, h) => s + h, 0);

  const fills: DrawItem[] = [];
  const texts: DrawItem[] = [];
  const borders: DrawItem[] = [];
  for (const { c, tcPr, mar, w, paras } of laid) {
    const x = colX(c.col);
    const y = rowY(c.row);
    const h = spanH(c.row, Math.max(1, c.rowSpan));
    const paint = fillPaint(deck.resolveCellFill(c.id).value, { x, y, w, h });
    if (paint)
      fills.push({ kind: 'path', d: shift(rectPath(w, h), x, y), fill: paint, stroke: null });
    if (paras.length) {
      const anchor = (tcPr && ns.attr(tcPr, 'anchor')) ?? 't';
      const r = layoutText(
        paras,
        {
          x: x + mar.l,
          y: y + mar.t,
          w: Math.max(1, w - mar.l - mar.r),
          h: Math.max(0, h - mar.t - mar.b),
          anchor,
          wrap: true,
          lineReduction: 0,
        },
        env.measurer,
      );
      texts.push(...r.items);
      env.blocks.push({
        shapeId: shape.id,
        x: place.x + r.x,
        y: place.y + r.y,
        w: r.w,
        h: r.h,
        lines: r.lines,
        text: r.text,
      });
    }
    const side = (local: string, d: string): void => {
      const ln = tcPr && ns.child(tcPr, NS.A, local);
      if (!ln || ns.child(ln, NS.A, 'noFill')) return;
      const paint = env.colour(ns.child(ln, NS.A, 'solidFill'));
      if (!paint) return;
      const width = pt(num(ns, ln, 'w', 12700));
      if (width <= 0) return;
      borders.push({ kind: 'path', d, fill: null, stroke: { paint, width, dash: [] } });
    };
    side('lnT', `M${x} ${y} L${x + w} ${y}`);
    side('lnB', `M${x} ${y + h} L${x + w} ${y + h}`);
    side('lnL', `M${x} ${y} L${x} ${y + h}`);
    side('lnR', `M${x + w} ${y} L${x + w} ${y + h}`);
  }
  return [
    {
      kind: 'group',
      transform: boxTransform(place.x, place.y, place.w, place.h, place.rot, false, false),
      clip: null,
      shapeId: shape.id,
      items: [...fills, ...borders, ...texts],
    },
  ];
}

/** Moves an absolute path made by `rectPath` (M/L commands only) by (dx, dy). */
function shift(d: string, dx: number, dy: number): string {
  return d.replace(
    /(-?[\d.]+) (-?[\d.]+)/g,
    (_, a: string, b: string) => `${Number(a) + dx} ${Number(b) + dy}`,
  );
}
