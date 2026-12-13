// Number-heavy decks like a finance contest entry: KPI cards, lakh/crore, currencies,
// percentages, dates, negative values in brackets, tables and tiny footnotes.
import { finish, newPres, titleBodyMaster } from '../kit.js';
import type { Pres, Slide } from '../kit.js';
import { intIn, pick, rng } from '../rng.js';
import type { DeckCase, Family } from '../types.js';

const inr = (n: number): string => {
  // Indian grouping: 12,34,56,789
  const s = String(Math.round(n));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `₹${rest ? `${rest},` : ''}${last3}`;
};
const usd = (n: number): string => `$${n.toLocaleString('en-US', { maximumFractionDigits: 1 })}`;

const LABELS = [
  'Revenue',
  'EBITDA',
  'Net profit',
  'Free cash flow',
  'Order book',
  'Headcount',
  'ROCE',
  'Debt/Equity',
];

function card(
  s: Slide,
  x: number,
  y: number,
  w: number,
  h: number,
  big: string,
  label: string,
  delta: string,
  colour: string,
  font: string,
): void {
  s.addShape('roundRect', {
    x,
    y,
    w,
    h,
    fill: { color: 'F4F6FA' },
    line: { color: 'D0D7E2', width: 1 },
    rectRadius: 0.12,
  });
  s.addText(big, {
    x: x + 0.1,
    y: y + 0.1,
    w: w - 0.2,
    h: h * 0.45,
    fontSize: 26,
    bold: true,
    color: colour,
    fontFace: font,
    align: 'left',
  });
  s.addText(label, {
    x: x + 0.1,
    y: y + h * 0.5,
    w: w - 0.2,
    h: h * 0.22,
    fontSize: 12,
    color: '555555',
    fontFace: font,
  });
  s.addText(delta, {
    x: x + 0.1,
    y: y + h * 0.72,
    w: w - 0.2,
    h: h * 0.22,
    fontSize: 11,
    color: delta.startsWith('(') || delta.startsWith('-') ? 'C00000' : '00B050',
    fontFace: font,
  });
}

function kpiSlide(
  pres: Pres,
  r: () => number,
  font: string,
  cols: number,
  rows: number,
  cards: boolean,
): void {
  const s = pres.addSlide();
  s.addText(`FY2025-26 at a glance (${pick(r, ['Q1', 'Q2', 'Q3', 'Q4'])})`, {
    x: 0.4,
    y: 0.25,
    w: 9.2,
    h: 0.7,
    fontSize: 26,
    bold: true,
    fontFace: font,
  });
  const gw = 9.2 / cols;
  const gh = 3.9 / rows;
  for (let rI = 0; rI < rows; rI++)
    for (let c = 0; c < cols; c++) {
      const v = intIn(r, 1, 999) * 10000 + intIn(r, 0, 9999);
      const big = pick(r, [
        inr(v * 10),
        usd(v / 1000),
        `${(v / 1e5).toFixed(2)} Cr`,
        `${intIn(r, 1, 95)}.${intIn(r, 0, 9)}%`,
        `€${(v / 1e6).toFixed(1)}M`,
      ]);
      const delta =
        r() > 0.3
          ? `+${intIn(r, 1, 40)}.${intIn(r, 0, 9)}% YoY`
          : `(${intIn(r, 100, 9999).toLocaleString('en-US')}) vs plan`;
      const label = LABELS[(rI * cols + c) % LABELS.length]!;
      if (cards)
        card(
          s,
          0.4 + c * gw + 0.05,
          1.1 + rI * gh + 0.05,
          gw - 0.1,
          gh - 0.1,
          big,
          label,
          delta,
          pick(r, ['1F4E79', '0B6E4F', '7030A0']),
          font,
        );
      else
        s.addText(`${big}\n${label}\n${delta}`, {
          x: 0.4 + c * gw,
          y: 1.1 + rI * gh,
          w: gw - 0.1,
          h: gh - 0.1,
          fontSize: 14,
          fontFace: font,
        });
    }
  s.addText(
    `Source: audited accounts as of 31/03/2026; figures in INR unless stated. 1 Cr = 1,00,00,000. Rates: USD/INR 83.45 on 28-Mar-2026.`,
    {
      x: 0.4,
      y: 5.15,
      w: 9.2,
      h: 0.3,
      fontSize: 7,
      color: '7F7F7F',
      fontFace: font,
    },
  );
}

function tableSlide(pres: Pres, r: () => number, font: string): void {
  const s = pres.addSlide();
  s.addText('Segment results (₹ lakh)', {
    x: 0.4,
    y: 0.25,
    w: 9.2,
    h: 0.6,
    fontSize: 24,
    bold: true,
    fontFace: font,
  });
  const head = ['Segment', 'FY24', 'FY25', 'FY26', 'Growth'].map((t) => ({
    text: t,
    options: { bold: true, fill: { color: '1F4E79' }, color: 'FFFFFF' },
  }));
  const rows = ['Retail', 'Corporate', 'Treasury', 'Digital', 'International', 'Total'].map(
    (seg) => {
      const a = intIn(r, 1000, 90000);
      const b = Math.round(a * (0.9 + r() * 0.4));
      const c = Math.round(b * (0.85 + r() * 0.5));
      const g = ((c - b) / b) * 100;
      return [
        seg,
        inr(a).slice(1),
        inr(b).slice(1),
        inr(c).slice(1),
        g < 0 ? `(${Math.abs(g).toFixed(1)}%)` : `${g.toFixed(1)}%`,
      ].map((t) => ({ text: t, options: { fontFace: font } }));
    },
  );
  s.addTable([head, ...rows], {
    x: 0.4,
    y: 1.0,
    w: 9.2,
    fontSize: 12,
    border: { type: 'solid', color: 'BFBFBF', pt: 0.5 },
  });
}

function finance(
  seed: number,
  o: { cards: boolean; slides: number; font: string; placeholders?: boolean },
): DeckCase {
  return {
    id: `finance-numbers-${seed}`,
    family: 'finance-numbers',
    description: `${o.slides} slides of KPI ${o.cards ? 'cards (rounded rects + number boxes)' : 'text blocks'}, segment tables, lakh/crore, $, €, %, dates, footnotes in ${o.font}`,
    tags: ['numbers', 'tokens', o.cards ? 'cards' : 'text', 'tables'],
    async build() {
      const r = rng(seed * 7919);
      const pres = newPres();
      const master = o.placeholders
        ? titleBodyMaster(pres, { w: 10, h: 5.625, font: o.font })
        : undefined;
      const cover = pres.addSlide(master ? { masterName: master } : {});
      if (master) cover.addText('Annual results FY2025-26', { placeholder: 'title' });
      else
        cover.addText('Annual results FY2025-26', {
          x: 0.5,
          y: 1.8,
          w: 9,
          h: 1.0,
          fontSize: 36,
          bold: true,
          fontFace: o.font,
        });
      cover.addText('Investor presentation | 12 May 2026 | ir@example.com', {
        x: 0.5,
        y: 3.0,
        w: 9,
        h: 0.5,
        fontSize: 14,
        fontFace: o.font,
      });
      for (let i = 1; i < o.slides; i++) {
        if (i % 3 === 2) tableSlide(pres, r, o.font);
        else kpiSlide(pres, r, o.font, pick(r, [2, 3, 4]), pick(r, [1, 2]), o.cards);
      }
      return finish(pres);
    },
  };
}

export const family: Family = {
  name: 'finance-numbers',
  cases: [
    finance(1, { cards: true, slides: 6, font: 'Calibri' }),
    finance(2, { cards: true, slides: 10, font: 'Arial' }),
    finance(3, { cards: false, slides: 6, font: 'Georgia' }),
    finance(4, { cards: true, slides: 4, font: 'Segoe UI', placeholders: true }),
    finance(5, { cards: true, slides: 14, font: 'Arial Narrow' }),
    finance(6, { cards: false, slides: 8, font: 'Calibri', placeholders: true }),
  ],
};
