import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import type { Bounds, DrawShape } from '@slidecraft/pptx-core';
import {
  buildInfographic,
  checkMapping,
  drawInfographic,
  frameFor,
  LAYOUT_IDS,
  LAYOUTS,
  measureText,
  planOfMapping,
  proposeInfographic,
  rankLayouts,
  isMetric,
  polishInfographic,
  rankLayoutsFitted,
  readSlideContent,
  rulesMapping,
  styleFor,
} from '../src/index.js';
import type { InfographicAnswer, InfoItem, LayoutId } from '../src/index.js';
import { ToolError } from '../src/errors.js';
import { FakeProvider } from '../src/ai/fake-provider.js';
import { answering } from './helpers/ai-deck.js';
import {
  buildInfoDeck,
  COMPARE,
  AGENDA,
  KPI,
  LONG,
  PCT,
  PROCESS,
  PROS,
  QUOTE,
  SIZES,
  SWOT,
  TIMELINE,
} from './helpers/info-deck.js';
import type { InfoSlide } from './helpers/info-deck.js';

const open = (b: Uint8Array) => loadDeck(openPackage(b));

/** Items for a layout: n points with labels, details and (for value styles) a value. */
function items(layout: LayoutId, n: number, long = false): InfoItem[] {
  const use = LAYOUTS[layout].uses.value;
  return Array.from({ length: n }, (_, i) => ({
    label: `Point ${i + 1}`,
    detail: long
      ? 'A longer sentence that explains this point with enough words to wrap over a few lines'
      : 'Short detail text',
    value: use === 'date' ? `Q${(i % 4) + 1} 2027` : use === 'number' ? `${10 + i}%` : '',
    group: (LAYOUTS[layout].uses.groups ? i % 2 : 0) as 0 | 1,
    source: [],
  }));
}

const STYLE = {
  palette: 'shades' as const,
  rtl: false,
  fonts: { major: 'Calibri Light', minor: 'Calibri' },
  colours: null,
  lang: 'en-US',
};

const meets = (a: Bounds, b: Bounds, slack = 2): boolean =>
  a.x + slack < b.x + b.cx &&
  b.x + slack < a.x + a.cx &&
  a.y + slack < b.y + b.cy &&
  b.y + slack < a.y + a.cy;

const FRAMES = {
  wide: { x: 731520, y: 1400000, w: 10728960, h: 4800000 },
  standard: { x: 548640, y: 1400000, w: 8046720, h: 4800000 },
  portrait: { x: 411480, y: 1600000, w: 6035040, h: 9800000 },
};

describe('drawInfographic geometry', () => {
  for (const layout of LAYOUT_IDS)
    for (const [aspect, frame] of Object.entries(FRAMES))
      for (const long of [false, true])
        it(`${layout} on ${aspect}${long ? ' with long text' : ''}: in frame, text boxes apart, text fits`, () => {
          const def = LAYOUTS[layout];
          const n = Math.min(def.max, def.uses.groups ? 6 : def.min + 1);
          const d = drawInfographic({
            layout,
            items: items(layout, n, long),
            groupTitles: ['Before', 'After'],
            centre: 'Our plan',
            frame,
            style: STYLE,
          });
          expect(d, 'drawn').not.toBeNull();
          const shapes = d!.shapes;
          expect(shapes.length).toBeGreaterThanOrEqual(Math.min(n, 3));
          for (const s of shapes) {
            const b = s.bounds;
            expect(b.x).toBeGreaterThanOrEqual(frame.x - 2);
            expect(b.y).toBeGreaterThanOrEqual(frame.y - 2);
            expect(b.x + b.cx).toBeLessThanOrEqual(frame.x + frame.w + 2);
            expect(b.y + b.cy).toBeLessThanOrEqual(frame.y + frame.h + 2);
          }
          // plain text boxes never overlap each other
          const boxes = shapes.filter((s) => s.geometry === 'textBox' && s.text);
          for (let i = 0; i < boxes.length; i++)
            for (let j = i + 1; j < boxes.length; j++)
              expect(
                meets(boxes[i]!.bounds, boxes[j]!.bounds),
                `${boxes[i]!.name} / ${boxes[j]!.name}`,
              ).toBe(false);
          // every item's text appears exactly once
          const texts = shapes.flatMap((s) => s.text?.paragraphs.map((p) => p.text) ?? []);
          for (const it of items(layout, n, long)) expect(texts).toContain(it.detail);
          expect(d!.level).toBeGreaterThanOrEqual(11);
        });

  it('refuses too few or too many items', () => {
    expect(
      drawInfographic({ layout: 'kpi', items: items('kpi', 1), frame: FRAMES.wide, style: STYLE }),
    ).toBeNull();
    expect(
      drawInfographic({ layout: 'kpi', items: items('kpi', 5), frame: FRAMES.wide, style: STYLE }),
    ).toBeNull();
  });

  it('returns null when the text cannot fit', () => {
    const huge = items('process', 6).map((i) => ({ ...i, detail: 'word '.repeat(400) }));
    expect(
      drawInfographic({ layout: 'process', items: huge, frame: FRAMES.standard, style: STYLE }),
    ).toBeNull();
  });

  it('mirrors the layout for right-to-left text', () => {
    const its = items('process', 3);
    const ltr = drawInfographic({
      layout: 'process',
      items: its,
      frame: FRAMES.wide,
      style: STYLE,
    })!;
    const rtl = drawInfographic({
      layout: 'process',
      items: its,
      frame: FRAMES.wide,
      style: { ...STYLE, rtl: true },
    })!;
    const first = (d: { shapes: DrawShape[] }) =>
      d.shapes.find((s) => s.text?.paragraphs[0]?.text === 'Point 1')!;
    const f = FRAMES.wide;
    expect(first(rtl).bounds.x).toBe(2 * f.x + f.w - first(ltr).bounds.x - first(ltr).bounds.cx);
    expect(first(rtl).text!.paragraphs.every((p) => p.rtl)).toBe(true);
  });

  it('uses theme colours only', () => {
    const d = drawInfographic({
      layout: 'hub',
      items: items('hub', 4),
      centre: 'Core',
      frame: FRAMES.wide,
      style: { ...STYLE, palette: 'accents' },
    })!;
    for (const s of d.shapes) {
      if (s.fill) expect(s.fill.scheme).toMatch(/^(accent[1-6]|bg1|tx1|lt1|dk1|bg2|tx2|lt2|dk2)$/);
      for (const p of s.text?.paragraphs ?? [])
        expect(p.colour.scheme).toMatch(/^(accent[1-6]|bg1|tx1|lt1|dk1|tx2|dk2)$/);
    }
  });
});

describe('measureText', () => {
  it('wraps words and refuses a word wider than the line', () => {
    const p = {
      text: 'one two three four five six',
      size: 18,
      bold: false,
      font: 'Calibri',
      spaceAfter: 0,
    };
    expect(measureText([p], 400, 100).lines).toEqual([1]);
    expect(measureText([p], 60, 400).lines[0]).toBeGreaterThan(2);
    expect(measureText([{ ...p, text: 'Supercalifragilistic' }], 40, 400).fits).toBe(false);
  });
});

describe('reading and ranking the slide', () => {
  it('reads the title, the body paragraphs and the shapes to keep', () => {
    const deck = open(buildInfoDeck([PROCESS]));
    const c = readSlideContent(deck, 1);
    expect(c.title).toBe('How we onboard a customer');
    expect(c.paragraphs.map((p) => p.text)).toEqual(PROCESS.body);
    expect(c.keepShapes.sort()).toEqual(['s1-2', 's1-8']);
    expect(c.sourceShapes).toEqual(['s1-3']);
    expect(c.rtl).toBe(false);
  });

  it('ranks dated points as a timeline, numbers as KPI cards, two boxes as a comparison', () => {
    const deck = open(buildInfoDeck([TIMELINE, KPI, COMPARE, PROCESS]));
    const best = (n: number) => rankLayouts(readSlideContent(deck, n))[0]!.layout;
    expect(best(1)).toBe('timeline');
    expect(best(2)).toBe('kpi');
    expect(best(3)).toBe('comparison');
    expect(best(4)).toBe('process');
    const kpi = rankLayouts(readSlideContent(deck, 4)).find((f) => f.layout === 'kpi')!;
    expect(kpi.fits).toBe(false);
    expect(kpi.why).toMatch(/number/);
  });

  it('maps by rules: label and detail split, values, groups', () => {
    const deck = open(buildInfoDeck([TIMELINE, KPI, COMPARE]));
    const t = rulesMapping(readSlideContent(deck, 1), 'timeline');
    expect(t.items[0]).toMatchObject({ value: '2019', detail: 'founded in Pune' });
    const k = rulesMapping(readSlideContent(deck, 2), 'kpi');
    expect(k.items.map((i) => i.value)).toEqual(['42%', '1,200', '3.1%']);
    const c = rulesMapping(readSlideContent(deck, 3), 'comparison');
    expect(c.groupTitles).toEqual(['Before', 'After']);
    expect(c.items.map((i) => i.group)).toEqual([0, 0, 1, 1]);
  });

  it('caps the items and lists what is left', () => {
    const deck = open(buildInfoDeck([LONG]));
    const m = rulesMapping(readSlideContent(deck, 1), 'process', 3);
    expect(m.items).toHaveLength(3);
    expect(m.left).toHaveLength(2);
  });

  it('frames the area under the title and above the footer, on any slide size', () => {
    for (const size of Object.keys(SIZES) as Array<keyof typeof SIZES>) {
      const deck = open(buildInfoDeck([PROCESS], size));
      const f = frameFor(deck, readSlideContent(deck, 1), 'add')!;
      const [cx, cy] = SIZES[size];
      expect(f.y).toBeGreaterThan(cy * 0.17);
      expect(f.y + f.h).toBeLessThan(cy * 0.92);
      expect(f.x + f.w).toBeLessThanOrEqual(cx);
    }
  });
});

describe('buildInfographic', () => {
  const plan = (s: InfoSlide, layout: LayoutId, deckBytes: Uint8Array, slide = 1) =>
    planOfMapping(slide, layout, rulesMapping(readSlideContent(open(deckBytes), slide), layout));

  it('adds a new slide after the original with the title, footer, notes and a group of shapes', () => {
    const input = buildInfoDeck([PROCESS, KPI]);
    const before = input.slice();
    const r = buildInfographic(input, plan(PROCESS, 'process', input));
    expect(input).toEqual(before);
    expect(r.verify.ok).toBe(true);
    expect(r.slide).toBe(2);
    expect(verifyPackage(r.bytes).ok).toBe(true);
    const out = open(r.bytes);
    expect(out.slides).toHaveLength(3);
    expect(out.slides[0]!.shapes.map((s) => s.name)).toContain('TextBox 3');
    const names = out.slides[1]!.shapes.map((s) => s.name);
    expect(names).toEqual(['Title 1', 'Footer 7', 'Infographic']);
    expect(out.notesParagraphs(2).map((p) => p.text)).toEqual(['Mention the 30 minute call']);
    const text = out.slides[1]!.shapes[2]!.children.flatMap((c) =>
      c.paragraphs.map((p) => p.runs.map((x) => x.text).join('')),
    );
    for (const t of ['30 minute', '5 days', '2 weeks']) expect(text.join(' ')).toContain(t);
    expect(r.report.fixed[0]!.detail).toMatch(/added as slide 2/);
  });

  it('replaces the slide text in place', () => {
    const input = buildInfoDeck([KPI]);
    const r = buildInfographic(input, plan(KPI, 'kpi', input), {
      mode: 'replace',
      palette: 'accents',
    });
    const out = open(r.bytes);
    expect(out.slides).toHaveLength(1);
    expect(out.slides[0]!.shapes.map((s) => s.name)).toEqual([
      'Title 1',
      'Footer 7',
      'Infographic',
    ]);
  });

  describe('replace mode wherever the body sits in the shape tree', () => {
    const cases: Array<['box' | 'placeholder' | 'group', 'first' | 'middle' | 'last']> = [];
    for (const as of ['box', 'placeholder', 'group'] as const)
      for (const at of ['first', 'middle', 'last'] as const) cases.push([as, at]);
    it.each(cases)('body as %s, %s in the tree', (bodyAs, bodyAt) => {
      for (const [base, layout] of [
        [PROCESS, 'process'],
        [COMPARE, 'comparison'],
      ] as const) {
        const s: InfoSlide = { ...base, bodyAs, bodyAt };
        const input = buildInfoDeck([s]);
        const r = buildInfographic(input, plan(s, layout, input), { mode: 'replace' });
        expect(r.verify.ok, `${layout}`).toBe(true);
        const out = open(r.bytes);
        expect(out.slides).toHaveLength(1);
        const shapes = out.slides[0]!.shapes;
        expect(shapes.map((x) => x.name).sort()).toEqual(['Footer 7', 'Infographic', 'Title 1']);
        // every shape id on the slide is new or kept, never a deleted one
        const ids = new Set<number>();
        const walk = (list: typeof shapes): void => {
          for (const x of list) {
            expect(ids.has(x.nvId)).toBe(false);
            ids.add(x.nvId);
            walk(x.children);
          }
        };
        walk(shapes);
        const gone = open(input).slides[0]!.shapes.filter(
          (x) => !['Title 1', 'Footer 7'].includes(x.name),
        );
        const goneIds = gone.flatMap((x) => [x.nvId, ...x.children.map((c) => c.nvId)]);
        const group = shapes.find((x) => x.name === 'Infographic')!;
        for (const x of [group, ...group.children]) expect(goneIds).not.toContain(x.nvId);
      }
    });
  });

  it('builds every layout on 16:9, 4:3 and portrait, verified', () => {
    const decks: Record<string, InfoSlide> = {
      process: PROCESS,
      timeline: TIMELINE,
      comparison: COMPARE,
      kpi: KPI,
      cycle: PROCESS,
      funnel: PROCESS,
      pyramid: PROCESS,
      hub: PROCESS,
      roadmap: TIMELINE,
      list: LONG,
      chevrons: PROCESS,
      staircase: PROCESS,
      zigzag: TIMELINE,
      vtimeline: TIMELINE,
      numberedCards: PROCESS,
      featureGrid: PROCESS,
      matrix: PROCESS,
      swot: SWOT,
      venn: PROCESS,
      prosCons: PROS,
      beforeAfter: COMPARE,
      org: PROCESS,
      pillars: PROCESS,
      target: PROCESS,
      stack: PROCESS,
      bars: KPI,
      progress: PCT,
      bigNumber: KPI,
      numberRow: KPI,
      checklist: PROCESS,
      agenda: AGENDA,
      takeaways: PROCESS,
      quote: QUOTE,
    };
    for (const size of Object.keys(SIZES) as Array<keyof typeof SIZES>)
      for (const layout of LAYOUT_IDS) {
        const input = buildInfoDeck([decks[layout]!], size);
        const r = buildInfographic(input, plan(decks[layout]!, layout, input));
        expect(r.verify.ok, `${layout} ${size}`).toBe(true);
      }
  }, 60_000);

  it('refuses a plan that changes a number, and leaves the deck unchanged', () => {
    const input = buildInfoDeck([KPI]);
    const p = plan(KPI, 'kpi', input);
    p.items[0] = { ...p.items[0]!, value: '43%' };
    expect(() => buildInfographic(input, p)).toThrow(/43%/);
  });

  it('refuses to replace when text would be dropped', () => {
    const input = buildInfoDeck([LONG]);
    const p = planOfMapping(
      1,
      'process',
      rulesMapping(readSlideContent(open(input), 1), 'process', 3),
    );
    expect(() => buildInfographic(input, p, { mode: 'replace' })).toThrow(/drop text/);
    expect(buildInfographic(input, p).verify.ok).toBe(true);
  });

  it('refuses to replace when another shape is in the way', () => {
    const s = { ...PROCESS, blocker: true };
    const input = buildInfoDeck([s]);
    expect(() => buildInfographic(input, plan(s, 'process', input), { mode: 'replace' })).toThrow(
      ToolError,
    );
  });

  it('accepts hand-edited items as written', () => {
    const input = buildInfoDeck([PROCESS]);
    const p = plan(PROCESS, 'process', input);
    p.items[0] = { ...p.items[0]!, detail: 'Our own words with 99 things', edited: true };
    const r = buildInfographic(input, p);
    expect(r.report.notes.join(' ')).toMatch(/edited by hand/);
  });

  it('mirrors an Arabic slide', () => {
    const s: InfoSlide = {
      title: 'خطتنا',
      lang: 'ar-SA',
      body: [
        { text: 'الخطوة الأولى', rtl: true },
        { text: 'الخطوة الثانية', rtl: true },
        { text: 'الخطوة الثالثة', rtl: true },
      ],
    };
    const input = buildInfoDeck([s]);
    const deck = open(input);
    const content = readSlideContent(deck, 1);
    expect(content.rtl).toBe(true);
    expect(styleFor(deck, content).rtl).toBe(true);
    const r = buildInfographic(input, plan(s, 'process', input));
    const g = open(r.bytes).slides[1]!.shapes.find((x) => x.name === 'Infographic')!;
    expect(g.children.some((c) => c.paragraphs.length > 0)).toBe(true);
  });
});

describe('AI mapping', () => {
  const deckBytes = buildInfoDeck([KPI]);
  const content = readSlideContent(open(deckBytes), 1);
  const ids = content.paragraphs.map((p) => p.id);
  const good: InfographicAnswer = {
    id: 'slide1',
    items: [
      {
        paragraphs: [ids[0]!],
        label: 'Revenue',
        detail: 'Revenue grew 42%',
        value: '42%',
        group: 0,
      },
      {
        paragraphs: [ids[1]!],
        label: 'Customers',
        detail: '1,200 new customers',
        value: '1,200',
        group: 0,
      },
      {
        paragraphs: [ids[2]!],
        label: 'Churn',
        detail: 'Churn down to 3.1%',
        value: '3.1%',
        group: 0,
      },
    ],
    groupTitles: ['', ''],
    centre: '',
  };

  it('accepts a faithful mapping and refuses changed or invented text', () => {
    expect(checkMapping(content, 'kpi', good)).toBeNull();
    const tweak = (f: (a: InfographicAnswer) => void) => {
      const a = structuredClone(good);
      f(a);
      return checkMapping(content, 'kpi', a);
    };
    expect(tweak((a) => (a.items[0]!.value = '43%'))).not.toBeNull();
    expect(tweak((a) => (a.items[0]!.detail = 'Revenue went up a lot'))).not.toBeNull();
    expect(tweak((a) => (a.items[1]!.paragraphs = [ids[0]!]))).not.toBeNull();
    expect(tweak((a) => (a.items[0]!.label = 'Revenue grew very much this year'))).not.toBeNull();
    expect(tweak((a) => (a.items[0]!.paragraphs = ['nope']))).not.toBeNull();
    expect(tweak((a) => (a.items[0]!.label = 'Revenue 50%'))).not.toBeNull();
    expect(tweak((a) => a.items.splice(1, 2))).not.toBeNull();
  });

  it('proposes the AI mapping when it passes the checks', async () => {
    const provider = answering(() => ({
      items: good.items,
      groupTitles: good.groupTitles,
      centre: '',
    }));
    const p = await proposeInfographic(deckBytes, 1, 'kpi', provider);
    expect(p.by).toBe('ai');
    expect(p.plan.items.map((i) => i.label)).toEqual(['Revenue', 'Customers', 'Churn']);
    expect(provider.requests[0]!.task).toBe('infographic');
    expect(provider.requests[0]!.tier).toBe('fast');
    expect(buildInfographic(deckBytes, p.plan).verify.ok).toBe(true);
  });

  it('falls back to rules when the AI answer is refused or the AI is down', async () => {
    const liar = answering(() => ({
      ...good,
      items: good.items.map((i) => ({ ...i, value: '99%' })),
    }));
    const p = await proposeInfographic(deckBytes, 1, 'kpi', liar);
    expect(p.by).toBe('rules');
    expect(p.notes[0]).toMatch(/not used/);
    const down = new FakeProvider(() => {
      throw new Error('offline');
    });
    const q = await proposeInfographic(deckBytes, 1, 'kpi', down);
    expect(q.by).toBe('rules');
    expect(q.notes[0]).toMatch(/could not be reached/);
    const none = await proposeInfographic(deckBytes, 1, 'kpi', null);
    expect(none.by).toBe('rules');
  });
});

describe('hexOf', () => {
  it('maps text and background colours through the usual colour map', async () => {
    const { hexOf } = await import('../src/index.js');
    expect(hexOf({ scheme: 'tx1' }, null)).toBe('000000');
    expect(hexOf({ scheme: 'bg1' }, new Map([['lt1', 'FAFAFA']]))).toBe('FAFAFA');
    expect(hexOf({ scheme: 'accent1', lumMod: 20, lumOff: 80 }, null)).toMatch(/^[0-9A-F]{6}$/);
  });
});

describe('ranking on real-style slides', () => {
  const rank = (slide: InfoSlide, size: keyof typeof SIZES = 'wide') => {
    const d = open(buildInfoDeck([slide], size));
    return rankLayoutsFitted(d, readSlideContent(d, 1));
  };

  it('isMetric accepts figures and refuses counters and years', () => {
    expect(['42%', '$1.2m', '1,200', '3.1', '3x', '₹ 500'].map(isMetric)).toEqual(
      Array(6).fill(true),
    );
    expect(['', '2', '2019', '2025'].map(isMetric)).toEqual(Array(4).fill(false));
    expect(isMetric('45')).toBe(true);
  });

  it('does not offer KPI cards for years or for numbered names', () => {
    expect(rank(TIMELINE).find((f) => f.layout === 'kpi')!.fits).toBe(false);
    const many = rank({
      title: 'Parts',
      body: Array.from({ length: 12 }, (_, i) => `Capability ${i + 1}: does part ${i + 1}`),
    });
    expect(many.find((f) => f.layout === 'kpi')!.fits).toBe(false);
  });

  it('prefers the style that shows more of a long list', () => {
    const many = rank({
      title: 'Everything',
      body: Array.from({ length: 12 }, (_, i) => `Capability ${i + 1}: handles part ${i + 1}`),
    });
    expect(many[0]!.layout).toBe('list');
  });

  it('keeps wordy points out of the small-box styles', () => {
    const top = rank(LONG, 'standard')[0]!;
    expect(['process', 'list']).toContain(top.layout);
    const cycle = rank(LONG, 'standard').find((f) => f.layout === 'cycle')!;
    expect(cycle.score).toBeLessThan(top.score);
    expect(top.smallest).toBeGreaterThanOrEqual(12);
  });

  it('marks a style whose text cannot fit as not fitting', () => {
    const huge = rank({
      title: 'Too much',
      body: Array.from({ length: 4 }, (_, i) => `Point ${i}: ${'word '.repeat(150)}`),
    });
    expect(huge.some((f) => !f.fits && /too long/.test(f.why))).toBe(true);
  });

  it('handles an empty slide and a mixed-language slide without throwing', () => {
    expect(rank({ title: 'Nothing here', body: [] }).every((f) => !f.fits)).toBe(true);
    const mixed = rank({
      title: 'Plan',
      body: ['Phase 1: योजना बनाना', 'Phase 2: build the app', 'Phase 3: 发布 in Q4'],
    });
    expect(mixed[0]!.fits).toBe(true);
  });
});

describe('comparison without two columns', () => {
  const deckBytes = buildInfoDeck([PROCESS, COMPARE]);
  it('is refused when every point is in one column', () => {
    const c = readSlideContent(open(deckBytes), 1);
    expect(() =>
      buildInfographic(deckBytes, planOfMapping(1, 'comparison', rulesMapping(c, 'comparison'))),
    ).toThrow(/two columns/);
  });
  it('draws no heading bars when the columns have no headings', () => {
    const d = open(deckBytes);
    const c = readSlideContent(d, 2);
    const m = rulesMapping(c, 'comparison');
    const draw = (titles: [string, string]) =>
      drawInfographic({
        layout: 'comparison',
        items: m.items,
        groupTitles: titles,
        frame: frameFor(d, c, 'add')!,
        style: styleFor(d, c),
      })!.shapes.map((s) => s.name);
    expect(draw(['Before', 'After'])).toContain('Heading 1');
    expect(draw(['', ''])).not.toContain('Heading 1');
  });
});

describe('polishInfographic', () => {
  const deckBytes = buildInfoDeck([PROCESS]);
  const built = () => {
    const d = open(deckBytes);
    const c = readSlideContent(d, 1);
    return buildInfographic(deckBytes, planOfMapping(1, 'process', rulesMapping(c, 'process')));
  };
  const reply = (ops: unknown[], done = true) =>
    answering((req) => {
      const slide = (req.input as { slides: Array<{ slide: number }> }).slides[0]!.slide;
      return { slides: [{ slide, ops, done }] } as never;
    });

  it('keeps the deck when the AI finds nothing to fix', async () => {
    const r = built();
    const p = await polishInfographic(r.bytes, r.slide, reply([]));
    expect(p.changed).toBe(false);
    expect(p.bytes).toBe(r.bytes);
  });

  it('keeps the deck when the AI is down', async () => {
    const r = built();
    const down = new FakeProvider(() => {
      throw new Error('offline');
    });
    const p = await polishInfographic(r.bytes, r.slide, down);
    expect(p.changed).toBe(false);
    expect(p.bytes).toBe(r.bytes);
  });

  it('applies a verified safe edit and still has every word', async () => {
    const r = built();
    const probe = new FakeProvider((req) => {
      const brief = (
        req.input as {
          slides: Array<{
            brief: {
              shapes: Array<{
                id: string;
                kind: string;
                in?: string;
                paras?: Array<{ size?: number }>;
              }>;
            };
          }>;
        }
      ).slides[0]!.brief;
      const t = brief.shapes.find((s) => s.in && s.paras?.some((x) => x.size && x.size > 11));
      const ops = t ? [{ op: 'setFontSize', id: t.id, size: 11, reason: 'smaller' }] : [];
      return {
        output: { slides: [{ slide: r.slide, ops, done: true }] },
        usage: { inputTokens: 1, outputTokens: 1 },
        model: 'm',
      } as never;
    });
    const p = await polishInfographic(r.bytes, r.slide, probe);
    expect(p.ai?.calls).toBeGreaterThan(0);
    expect(p.changed).toBe(true);
    const texts = (b: Uint8Array) => {
      const d = open(b);
      return d.slides[r.slide - 1]!.shapes.flatMap((s) => (s.kind === 'group' ? s.children : [s]))
        .flatMap((s) => s.paragraphs.map((x) => x.runs.map((y) => y.text).join('')))
        .sort();
    };
    expect(texts(p.bytes)).toEqual(texts(r.bytes));
    expect(verifyPackage(p.bytes).ok).toBe(true);
  });
});
