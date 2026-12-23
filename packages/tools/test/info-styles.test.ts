import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import {
  drawInfographic,
  LAYOUT_GROUPS,
  LAYOUT_IDS,
  LAYOUTS,
  rankLayouts,
  rankLayoutsFitted,
  readSlideContent,
} from '../src/index.js';
import type { InfoItem, LayoutId } from '../src/index.js';
import {
  AGENDA,
  buildInfoDeck,
  KPI,
  PCT,
  PROCESS,
  PROS,
  QUOTE,
  SWOT,
  TIMELINE,
} from './helpers/info-deck.js';
import type { InfoSlide } from './helpers/info-deck.js';

const open = (b: Uint8Array) => loadDeck(openPackage(b));
const content = (s: InfoSlide, size: 'wide' | 'standard' | 'portrait' = 'wide') =>
  readSlideContent(open(buildInfoDeck([s], size)), 1);
const top = (s: InfoSlide) => rankLayouts(content(s))[0]!.layout;
const fit = (s: InfoSlide, id: LayoutId) => rankLayouts(content(s)).find((f) => f.layout === id)!;

const STYLE = {
  palette: 'shades' as const,
  rtl: false,
  fonts: { major: 'Calibri Light', minor: 'Calibri' },
  colours: null,
  lang: 'en-US',
};
const FRAMES = {
  wide: { x: 731520, y: 1400000, w: 10728960, h: 4800000 },
  standard: { x: 548640, y: 1400000, w: 8046720, h: 4800000 },
  portrait: { x: 411480, y: 1600000, w: 6035040, h: 9800000 },
};

const arabic = (layout: LayoutId, n: number): InfoItem[] =>
  Array.from({ length: n }, (_, i) => ({
    label: `الخطوة ${i + 1}`,
    detail: 'نراجع النتائج مع كل الفرق ونكتب الخلاصة',
    value: LAYOUTS[layout].uses.value === 'date' ? `الربع ${i + 1} 2026` : `${20 + i}%`,
    group: (LAYOUTS[layout].uses.groups ? i % 2 : 0) as 0 | 1,
    source: [],
  }));

describe('the style catalogue', () => {
  it('has at least 30 styles, each in a gallery group, with sane counts', () => {
    expect(LAYOUT_IDS.length).toBeGreaterThanOrEqual(30);
    const groups = new Set<string>(LAYOUT_GROUPS.map((g) => g.id));
    for (const id of LAYOUT_IDS) {
      const d = LAYOUTS[id];
      expect(d.id).toBe(id);
      expect(groups.has(d.group), id).toBe(true);
      expect(d.min).toBeGreaterThanOrEqual(1);
      expect(d.max).toBeGreaterThanOrEqual(d.min);
      expect(d.name.length).toBeGreaterThan(2);
    }
    for (const g of LAYOUT_GROUPS)
      expect(LAYOUT_IDS.some((id) => LAYOUTS[id].group === g.id)).toBe(true);
  });
});

describe('every style, right to left', () => {
  for (const layout of LAYOUT_IDS)
    for (const [aspect, frame] of Object.entries(FRAMES))
      it(`${layout} on ${aspect}: mirrored, in the frame, paragraphs right to left`, () => {
        const def = LAYOUTS[layout];
        const n = Math.min(def.max, def.uses.groups ? 4 : Math.max(def.min, 3));
        const input = {
          layout,
          items: arabic(layout, n),
          groupTitles: ['قبل', 'بعد'] as [string, string],
          centre: 'خطتنا',
          frame,
        };
        const ltr = drawInfographic({ ...input, style: STYLE })!;
        const rtl = drawInfographic({ ...input, style: { ...STYLE, rtl: true, lang: 'ar-SA' } })!;
        expect(rtl, 'drawn').not.toBeNull();
        expect(rtl.shapes.length).toBe(ltr.shapes.length);
        for (const s of rtl.shapes) {
          const b = s.bounds;
          expect(b.x).toBeGreaterThanOrEqual(frame.x - 2);
          expect(b.x + b.cx).toBeLessThanOrEqual(frame.x + frame.w + 2);
          for (const p of s.text?.paragraphs ?? []) expect(p.rtl).toBe(true);
        }
        // mirrored: the centre of mass of the shapes moves to the other side (or stays centred)
        const mid = (ss: typeof rtl.shapes) =>
          ss.reduce((a, s) => a + (s.bounds.x + s.bounds.cx / 2) * s.bounds.cx * s.bounds.cy, 0) /
          ss.reduce((a, s) => a + s.bounds.cx * s.bounds.cy, 0);
        const centre = frame.x + frame.w / 2;
        expect(Math.abs(mid(rtl.shapes) + mid(ltr.shapes) - 2 * centre)).toBeLessThan(
          frame.w * 0.02,
        );
      });
});

describe('ranking among the styles', () => {
  const slide = (title: string, body: InfoSlide['body']): InfoSlide => ({ title, body });

  it('picks the style that matches what the slide is', () => {
    expect(top(TIMELINE)).toBe('timeline');
    expect(top(KPI)).toBe('kpi');
    expect(top(PROCESS)).toBe('process');
    expect(top(SWOT)).toBe('swot');
    expect(top(QUOTE)).toBe('quote');
    expect(top(AGENDA)).toBe('agenda');
    expect(top(PROS)).toBe('prosCons');
    expect(top(PCT)).toBe('progress');
    expect(
      top(slide('Revenue', ['Revenue grew 142% in one year, driven by repeat customers'])),
    ).toBe('bigNumber');
    expect(
      top(slide('Impact vs effort', ['Quick wins', 'Big bets', 'Fill-ins', 'Money pits'])),
    ).toBe('matrix');
    expect(top(slide('Our team structure', ['Product', 'Design', 'Engineering', 'Sales']))).toBe(
      'org',
    );
    expect(
      top(slide('Launch checklist', ['Test the build', 'Brief support', 'Tell customers'])),
    ).toBe('checklist');
    expect(top(slide('Key takeaways', ['Start small', 'Measure weekly', 'Ask customers']))).toBe(
      'takeaways',
    );
    expect(top(slide('Where the ideas overlap', ['Design', 'Engineering', 'Business']))).toBe(
      'venn',
    );
    expect(top(slide('Our pillars', ['Trust', 'Craft', 'Speed', 'Care']))).toBe('pillars');
  });

  it('prefers bars when six numbers in one unit do not fit KPI cards', () => {
    const six = slide('Share by region', [
      'North: 40%',
      'South: 22%',
      'East: 18%',
      'West: 12%',
      'Centre: 5%',
      'Islands: 3%',
    ]);
    expect(['bars', 'progress']).toContain(top(six));
    expect(fit(six, 'kpi').score).toBeLessThan(fit(six, 'bars').score);
  });

  it('says plainly why a style cannot fit', () => {
    const plain = slide('Notes', ['Alpha point', 'Beta point', 'Gamma point', 'Delta point']);
    const why = (id: LayoutId) => fit(plain, id);
    expect(why('swot')).toMatchObject({ fits: false });
    expect(why('swot').why).toMatch(/strengths, weaknesses/i);
    expect(why('quote').why).toMatch(/Needs 1 point/);
    expect(why('venn').why).toMatch(/Needs 2 to 3 points \(this slide has 4\)|shows the first/);
    expect(fit(slide('Few', ['Alpha point', 'Beta point']), 'matrix').why).toMatch(
      /Needs 4 points \(this slide has 2\)/,
    );
    expect(why('bars').why).toMatch(/number/);
    expect(why('progress').why).toMatch(/percentage/);
    expect(why('prosCons').why).toMatch(/two groups/i);
    expect(why('bigNumber').why).toMatch(/number in the first/);
    for (const f of rankLayouts(content(plain))) expect(f.why.length).toBeGreaterThan(5);
  });

  it('does not offer bars for numbers in different units', () => {
    const mixed = slide('Mixed', ['Revenue: $12m', 'Churn: 3%', 'Customers: 1,200']);
    expect(fit(mixed, 'bars').fits).toBe(false);
    expect(fit(mixed, 'bars').why).toMatch(/same unit/);
  });

  it('keeps the whole ranking fast and every fitting style really draws', () => {
    for (const size of ['wide', 'standard', 'portrait'] as const) {
      const deck = open(buildInfoDeck([PROCESS], size));
      const c = readSlideContent(deck, 1);
      const t0 = performance.now();
      const ranked = rankLayoutsFitted(deck, c);
      const ms = performance.now() - t0;
      expect(ranked).toHaveLength(LAYOUT_IDS.length);
      expect(ms, `${size} ranking took ${Math.round(ms)} ms`).toBeLessThan(2500);
      const fitting = ranked.filter((f) => f.fits);
      expect(fitting.length).toBeGreaterThan(8);
      for (const f of ranked.filter((x) => !x.fits)) expect(f.why.length).toBeGreaterThan(5);
    }
  });
});
