// Developer tool: writes built infographics to $INFO_RENDER_DIR for a visual check (LibreOffice).
// Skipped unless INFO_RENDER_DIR is set.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import {
  buildInfographic,
  LAYOUT_IDS,
  LAYOUTS,
  planOfMapping,
  readSlideContent,
  rulesMapping,
} from '../src/index.js';
import { buildInfoDeck, SIZES } from './helpers/info-deck.js';
import type { InfoSlide } from './helpers/info-deck.js';

const dir = process.env.INFO_RENDER_DIR;

type Kind = 'plain' | 'num' | 'pct' | 'date' | 'groups' | 'swot' | 'one' | 'quote';
const KIND: Record<string, Kind> = {
  timeline: 'date',
  roadmap: 'date',
  zigzag: 'date',
  vtimeline: 'date',
  kpi: 'num',
  bars: 'num',
  bigNumber: 'num',
  numberRow: 'num',
  progress: 'pct',
  comparison: 'groups',
  prosCons: 'groups',
  beforeAfter: 'groups',
  swot: 'swot',
  quote: 'quote',
};
const COUNT: Record<string, [number, number]> = {
  matrix: [4, 4],
  swot: [4, 4],
  venn: [3, 3],
  bigNumber: [3, 3],
  quote: [1, 1],
  org: [4, 4],
  target: [4, 4],
  pillars: [4, 4],
  stack: [4, 4],
};
const SHORT = ['Plan', 'Build', 'Test', 'Launch', 'Review', 'Scale', 'Learn', 'Grow'];
const LONGD = [
  'We agree the goals with every team and write them down in one shared page',
  'The core team builds the first version and shows it to ten customers',
  'Every release is tested by two people who did not write the code',
  'Launch day is a small event with the whole company and a review a week later',
  'We review the numbers every month and decide what to stop doing',
  'We add one new market at a time and keep the same playbook',
  'Every project ends with a short written note on what we learned',
  'Everyone can propose a change to the process through a simple form',
];
function slideFor(style: string, n: number, long: boolean, ar = false): InfoSlide {
  const kind = KIND[style] ?? 'plain';
  const row = (i: number): string => {
    const lab = SHORT[i % 8]!;
    const det = long ? LONGD[i % 8]! : `short note ${i + 1}`;
    if (kind === 'num') return `${lab}: ${[42, 18, 7, 91, 55, 63, 12, 30][i % 8]}% ${det}`;
    if (kind === 'pct') return `${lab}: ${[72, 45, 90, 30, 60, 85][i % 6]}% ${det}`;
    if (kind === 'date') return `Q${(i % 4) + 1} 202${5 + Math.floor(i / 4)}: ${lab} ${det}`;
    if (kind === 'swot')
      return `${['Strengths', 'Weaknesses', 'Opportunities', 'Threats'][i % 4]}: ${det}`;
    if (kind === 'quote') return LONGD[0]! + (long ? '. ' + LONGD[1]! : '');
    return `${lab}: ${det}`;
  };
  const rows = Array.from({ length: n }, (_, i) => row(i));
  if (ar && kind !== 'groups') {
    const AR = [
      'التخطيط',
      'التنفيذ',
      'المراجعة',
      'الإطلاق',
      'التحسين',
      'التوسع',
      'التعلم',
      'النمو',
    ];
    return {
      title: 'خطوات العمل',
      lang: 'ar-SA',
      body: rows.map((_, i) => ({
        text:
          kind === 'num' || kind === 'pct'
            ? `${AR[i % 8]}: ${[42, 18, 7, 91, 55, 63][i % 6]}% ${long ? 'نراجع النتائج مع كل الفرق ونكتب الخلاصة في صفحة واحدة مشتركة' : 'ملاحظة'}`
            : kind === 'date'
              ? `الربع ${(i % 4) + 1} 2025: ${AR[i % 8]} ${long ? 'نراجع النتائج مع كل الفرق' : 'ملاحظة'}`
              : `${AR[i % 8]}: ${long ? 'نراجع النتائج مع كل الفرق ونكتب الخلاصة في صفحة واحدة مشتركة' : 'ملاحظة قصيرة'}`,
        rtl: true,
      })),
    };
  }
  if (kind === 'groups') {
    const h = Math.max(1, Math.floor(n / 2));
    return {
      title: 'Before vs after',
      body: [
        ['Before', ...rows.slice(0, h)],
        ['After', ...rows.slice(h)],
      ],
    };
  }
  return { title: style === 'org' ? 'Our team structure' : 'Style check', body: rows };
}

describe.skipIf(!dir)('render infographics', () => {
  it('writes decks', () => {
    mkdirSync(dir!, { recursive: true });
    const only = process.env.STYLES?.split(',');
    for (const layout of LAYOUT_IDS) {
      if (only && !only.includes(layout)) continue;
      const [lo, hi] = COUNT[layout] ?? [LAYOUTS[layout].min, LAYOUTS[layout].max];
      const counts = [
        ...new Set([Math.max(lo, LAYOUTS[layout].min), Math.min(hi, LAYOUTS[layout].max)]),
      ];
      for (const size of Object.keys(SIZES) as Array<keyof typeof SIZES>)
        for (const long of [false, true])
          for (const ar of [false, true])
            for (const n of counts) {
              if (ar && (long || size !== 'wide') && !process.env.ALLAR) continue;
              if (!long && n !== counts[counts.length - 1] && size !== 'wide') continue;
              const deck = buildInfoDeck([slideFor(layout, n, long, ar)], size);
              const d = loadDeck(openPackage(deck));
              const content = readSlideContent(d, 1);
              try {
                const plan = planOfMapping(1, layout, rulesMapping(content, layout));
                const out = buildInfographic(deck, plan);
                writeFileSync(
                  `${dir}/${layout}-${size}-${n}-${long ? 'long' : 'short'}${ar ? '-ar' : ''}.pptx`,
                  out.bytes,
                );
              } catch (e) {
                console.log(layout, size, n, long, ar, 'FAILED', (e as Error).message);
              }
            }
    }
  });
});
