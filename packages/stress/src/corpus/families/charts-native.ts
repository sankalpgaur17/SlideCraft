// Native charts (embedded workbooks): bar, line, pie, doughnut, area, scatter, combined with
// titles, captions and source tables.
import { finish, newPres } from '../kit.js';
import type { Pres } from '../kit.js';
import { intIn, pick, rng } from '../rng.js';
import type { DeckCase, Family } from '../types.js';

const KINDS = ['bar', 'line', 'pie', 'doughnut', 'area', 'scatter', 'bar3D', 'radar'] as const;
type Kind = (typeof KINDS)[number];

function series(r: () => number, n: number, labels: string[]) {
  return Array.from({ length: n }, (_, k) => ({
    name: `Series ${k + 1}`,
    labels,
    values: labels.map(() => intIn(r, 5, 120)),
  }));
}

function addChart(pres: Pres, r: () => number, kind: Kind, i: number, withTable: boolean): void {
  const s = pres.addSlide();
  s.addText(`Chart ${i + 1}: ${kind} of quarterly volume`, {
    x: 0.4,
    y: 0.2,
    w: 9.2,
    h: 0.6,
    fontSize: 24,
    bold: true,
  });
  const labels = ['Q1', 'Q2', 'Q3', 'Q4'].slice(
    0,
    kind === 'pie' || kind === 'doughnut' ? 4 : intIn(r, 3, 4),
  );
  const ct = (pres as unknown as { ChartType: Record<string, string> }).ChartType;
  const data =
    kind === 'scatter'
      ? [
          { name: 'X', values: [1, 2, 3, 4, 5] },
          { name: 'Y1', values: [4, 7, 3, 9, 12] },
        ]
      : series(r, kind === 'pie' || kind === 'doughnut' ? 1 : intIn(r, 1, 3), labels);
  s.addChart(
    ct[kind] as never,
    data as never,
    {
      x: 0.4,
      y: 1.0,
      w: withTable ? 5.6 : 9.2,
      h: 4.0,
      showLegend: true,
      showTitle: true,
      title: `Volume ${2024 + (i % 3)} (units)`,
      showValue: r() > 0.5,
    } as never,
  );
  if (withTable)
    s.addTable(
      [
        [{ text: 'Quarter' }, { text: 'Units' }],
        ...labels.map((l) => [{ text: l }, { text: String(intIn(r, 5, 120)) }]),
      ] as never,
      { x: 6.2, y: 1.0, w: 3.4, fontSize: 12 },
    );
  s.addText(`Source: internal data, ${pick(r, ['March', 'June', 'September'])} 2026.`, {
    x: 0.4,
    y: 5.1,
    w: 9.2,
    h: 0.3,
    fontSize: 9,
    color: '7F7F7F',
  });
}

function charts(seed: number, kinds: Kind[], withTable: boolean): DeckCase {
  return {
    id: `charts-native-${seed}`,
    family: 'charts-native',
    description: `${kinds.length} native charts (${kinds.join(', ')})${withTable ? ' with source tables' : ''}`,
    tags: ['charts', ...(withTable ? ['tables', 'chartable'] : [])],
    async build() {
      const r = rng(seed * 97);
      const pres = newPres();
      kinds.forEach((k, i) => addChart(pres, r, k, i, withTable));
      return finish(pres);
    },
  };
}

export const family: Family = {
  name: 'charts-native',
  cases: [
    charts(1, ['bar', 'line', 'pie'], false),
    charts(2, ['doughnut', 'area', 'scatter'], false),
    charts(3, ['bar', 'bar3D', 'radar', 'line'], true),
    charts(4, [...KINDS], false),
    charts(5, ['bar', 'pie'], true),
  ],
};
