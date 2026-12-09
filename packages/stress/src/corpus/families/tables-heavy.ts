// Table-heavy decks: big grids, merged cells, empty cells, numeric tables for Data to chart,
// header rows bold or flagged, tables inside placeholders' space.
import { finish, newPres } from '../kit.js';
import type { Slide } from '../kit.js';
import { intIn, pick, rng } from '../rng.js';
import type { DeckCase, Family } from '../types.js';

type Cell = { text: string; options?: Record<string, unknown> };

const REGIONS = ['North', 'South', 'East', 'West', 'Central', 'Online', 'Export', 'Other'];
const QUARTERS = ['Q1 FY26', 'Q2 FY26', 'Q3 FY26', 'Q4 FY26', 'Q1 FY27', 'Q2 FY27', 'Q3 FY27'];

function numeric(
  r: () => number,
  rows: number,
  cols: number,
  fmt: (n: number) => string,
  boldHead: boolean,
): Cell[][] {
  const head: Cell[] = [
    { text: 'Region' },
    ...QUARTERS.slice(0, cols - 1).map((q) => ({ text: q })),
  ].map((c) => ({
    ...c,
    options: boldHead ? { bold: true, fill: { color: 'DDEBF7' } } : {},
  }));
  const body = REGIONS.slice(0, rows - 1).map((reg) => [
    { text: reg },
    ...Array.from({ length: cols - 1 }, () => ({ text: fmt(intIn(r, 100, 99999)) })),
  ]);
  return [head, ...body];
}

function merged(r: () => number): Cell[][] {
  return [
    [
      { text: 'Product', options: { rowspan: 2, bold: true } },
      { text: 'FY2026', options: { colspan: 2, bold: true, align: 'center' } },
      { text: 'FY2027 (plan)', options: { colspan: 2, bold: true, align: 'center' } },
    ],
    [{ text: 'Units' }, { text: 'Revenue' }, { text: 'Units' }, { text: 'Revenue' }],
    ...['Alpha', 'Beta', 'Gamma'].map((p) => [
      { text: p },
      { text: String(intIn(r, 10, 900)) },
      { text: `$${intIn(r, 1, 90)}.${intIn(r, 0, 9)}M` },
      { text: '' },
      { text: r() > 0.5 ? `$${intIn(r, 1, 90)}M` : '-' },
    ]),
    [
      {
        text: 'Notes: plan figures exclude FX; see appendix B.',
        options: { colspan: 5, fontSize: 9, italic: true },
      },
    ],
  ];
}

function addTable(s: Slide, rows: Cell[][], o: Record<string, unknown>): void {
  s.addTable(rows as never, { border: { type: 'solid', color: 'A6A6A6', pt: 0.75 }, ...o });
}

function tables(
  seed: number,
  o: { slides: number; big?: boolean; merged?: boolean; tiny?: boolean },
): DeckCase {
  return {
    id: `tables-heavy-${seed}`,
    family: 'tables-heavy',
    description: `${o.slides} slides of tables${o.big ? ' (8x8 grids)' : ''}${o.merged ? ', merged and empty cells' : ''}${o.tiny ? ', tiny fonts and narrow columns' : ''}`,
    tags: ['tables', 'numbers', 'chartable'],
    async build() {
      const r = rng(seed * 4241);
      const pres = newPres();
      for (let i = 0; i < o.slides; i++) {
        const s = pres.addSlide();
        s.addText(`Sales by region, table ${i + 1}`, {
          x: 0.4,
          y: 0.2,
          w: 9.2,
          h: 0.6,
          fontSize: 24,
          bold: true,
        });
        const fmt = pick(r, [
          (n: number) => n.toLocaleString('en-US'),
          (n: number) => `₹${n.toLocaleString('en-IN')}`,
          (n: number) => `${(n / 1000).toFixed(1)}%`,
          (n: number) =>
            n % 7 === 0 ? `(${n.toLocaleString('en-US')})` : `$${n.toLocaleString('en-US')}`,
        ]);
        if (o.merged && i % 2 === 1)
          addTable(s, merged(r), { x: 0.4, y: 1.0, w: 9.2, fontSize: 12 });
        else {
          const rows = o.big ? 8 : intIn(r, 3, 6);
          const cols = o.big ? 8 : intIn(r, 3, 5);
          addTable(s, numeric(r, rows, cols, fmt, i % 3 !== 2), {
            x: 0.4,
            y: 1.0,
            w: o.tiny ? 6 : 9.2,
            fontSize: o.tiny ? 7 : o.big ? 10 : 14,
            ...(o.tiny ? { colW: Array(cols).fill(6 / cols) } : {}),
          });
        }
        if (i % 2 === 0)
          s.addText(
            `Total: ${intIn(r, 1, 99)},${intIn(r, 100, 999)} units (+${intIn(r, 1, 30)}%)`,
            { x: 0.4, y: 5.0, w: 9.2, h: 0.4, fontSize: 12 },
          );
      }
      return finish(pres);
    },
  };
}

export const family: Family = {
  name: 'tables-heavy',
  cases: [
    tables(1, { slides: 4 }),
    tables(2, { slides: 6, big: true }),
    tables(3, { slides: 6, merged: true }),
    tables(4, { slides: 5, tiny: true }),
    tables(5, { slides: 10, merged: true, big: true }),
  ],
};
