import { describe, expect, it } from 'vitest';
import { loadDeck, openPackage } from '@slidecraft/pptx-core';
import {
  buildInfographic,
  CHOOSE_ANSWER_SCHEMA,
  chooseInfographics,
  LAYOUT_IDS,
  readSlideContent,
  rulesMapping,
  styleFacts,
} from '../src/index.js';
import type { ChooseAnswer, ChooseSuggestionAnswer, LayoutId } from '../src/index.js';
import { validateJson } from '../src/ai/validate-json.js';
import { FakeProvider } from '../src/ai/fake-provider.js';
import { RecordingProvider } from '../src/ai/recorder.js';
import type { AiRequest, AiResponse } from '../src/ai/provider.js';
import { promptCatalogue } from '../src/ai-tools/prompt-catalogue.js';
import { buildInfoDeck, COMPARE, KPI, PROCESS, QUOTE, TIMELINE } from './helpers/info-deck.js';
import type { InfoSlide } from './helpers/info-deck.js';

const open = (b: Uint8Array) => loadDeck(openPackage(b));

/** One suggestion with the rules' mapping written out as the AI would answer (valid by design). */
function suggest(
  bytes: Uint8Array,
  layout: LayoutId,
  reason = 'It suits the slide',
  confidence = 0.8,
): ChooseSuggestionAnswer {
  const m = rulesMapping(readSlideContent(open(bytes), 1), layout);
  return {
    style: layout,
    reason,
    confidence,
    items: m.items.map((i) => ({
      paragraphs: i.source,
      label: i.label,
      detail: i.detail,
      value: i.value,
      group: i.group,
    })),
    groupTitles: [...m.groupTitles],
    centre: m.centre,
  };
}

const answerOf = (a: Partial<ChooseAnswer>): AiResponse => ({
  output: {
    items: [
      {
        id: 'slide1',
        kind: 'process',
        noneFit: false,
        noneReason: '',
        suggestions: [],
        ...a,
      },
    ],
  },
  usage: { inputTokens: 100, outputTokens: 50 },
  model: 'fake-model',
  provider: 'fake',
});

const replying = (a: Partial<ChooseAnswer>) => new FakeProvider(() => answerOf(a));

const WORDY: InfoSlide = {
  title: 'Why this matters',
  body: [
    'We believe that every team deserves tools that stay out of the way and let people concentrate on the work in front of them, so we spent a year listening to how decks are really made in busy offices and wrote down what we learned in a single long story that does not break into steps or sides or figures at all.',
  ],
};

describe('the chooser schema', () => {
  it('is a valid answer shape and listed in the prompt catalogue', () => {
    const bytes = buildInfoDeck([PROCESS]);
    const ok = {
      items: [
        {
          id: 'slide1',
          kind: 'process',
          noneFit: false,
          noneReason: '',
          suggestions: [suggest(bytes, 'process')],
        },
      ],
    };
    const wrapped = (catalogue: ReturnType<typeof promptCatalogue>) =>
      catalogue.find((e) => e.task === 'infographicChoose')!;
    const entry = wrapped(promptCatalogue());
    expect(entry.images).toBe(true);
    expect(entry.tier).toBe('fast');
    expect(validateJson(ok, entry.outputSchema)).toEqual([]);
    const badStyle = structuredClone(ok);
    (badStyle.items[0]!.suggestions[0] as { style: string }).style = 'fireworks';
    expect(validateJson(badStyle, entry.outputSchema).length).toBeGreaterThan(0);
    expect(CHOOSE_ANSWER_SCHEMA.required).toContain('noneFit');
    expect(LAYOUT_IDS).toContain('chevrons');
  });
});

describe('chooseInfographics with the AI', () => {
  it('returns the AI order, reasons and mappings, and the plans build verified', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const p = replying({
      kind: 'process',
      suggestions: [
        suggest(bytes, 'chevrons', '4 steps in order suit Chevron steps', 0.9),
        suggest(bytes, 'process', 'Numbered steps read clearly', 0.7),
      ],
    });
    const r = await chooseInfographics(bytes, 1, p);
    expect(r.by).toBe('ai');
    expect(r.kind).toBe('process');
    expect(r.suggestions.map((s) => s.layout)).toEqual(['chevrons', 'process']);
    expect(r.suggestions[0]!.reason).toBe('4 steps in order suit Chevron steps');
    expect(r.suggestions.every((s) => s.by === 'ai')).toBe(true);
    for (const s of r.suggestions) expect(buildInfographic(bytes, s.plan).verify.ok).toBe(true);
    const req = p.requests[0]!;
    expect(req.task).toBe('infographicChoose');
    expect(req.tier).toBe('fast');
    expect(p.requests).toHaveLength(1);
  });

  it('sends only styles that fit, with their facts, and no picture without a renderer', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const p = replying({ suggestions: [suggest(bytes, 'process')] });
    await chooseInfographics(bytes, 1, p);
    const item = (p.requests[0]!.input as { items: Array<Record<string, unknown>> }).items[0]!;
    const styles = item.styles as Array<{ id: string; textPt: number }>;
    const fitting = styleFacts(bytes, 1).facts.map((f) => f.layout);
    expect(styles.map((s) => s.id)).toEqual(fitting);
    expect(styles.every((s) => s.textPt > 0)).toBe(true);
    expect(styles.find((s) => s.id === 'kpi')).toBeUndefined();
    expect(p.requests[0]!.images).toBeUndefined();
  });

  it('drops a style that does not fit at a readable size, with a log line', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const kpi = suggest(bytes, 'process');
    kpi.style = 'kpi'; // not offered for this slide: its points carry no figures
    const p = replying({ suggestions: [kpi, suggest(bytes, 'chevrons')] });
    const r = await chooseInfographics(bytes, 1, p);
    expect(r.by).toBe('ai');
    expect(r.suggestions.map((s) => s.layout)).toEqual(['chevrons']);
    expect(r.dropped.join(' ')).toMatch(/KPI cards.*does not fit/);
  });

  it('drops a suggestion that invents or changes text, and keeps the others', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const liar = suggest(bytes, 'process');
    liar.items[0]!.detail = 'We learn the goals in a 45 minute call';
    const inventor = suggest(bytes, 'chevrons');
    inventor.items[1]!.label = 'Design 99';
    const p = replying({ suggestions: [liar, inventor, suggest(bytes, 'zigzag')] });
    const r = await chooseInfographics(bytes, 1, p);
    expect(r.suggestions.map((s) => s.layout)).toEqual(['zigzag']);
    expect(r.dropped).toHaveLength(2);
    // refused answers are not asked again when one suggestion survives
    expect(p.requests).toHaveLength(1);
  });

  it('asks once more (escalating) when nothing usable came back, then uses the rules', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const liar = suggest(bytes, 'process');
    liar.items[0]!.value = '99%';
    const p = replying({ suggestions: [liar] });
    const r = await chooseInfographics(bytes, 1, p);
    expect(p.requests).toHaveLength(2);
    expect(p.requests[1]!.escalate).toBe(true);
    expect(r.by).toBe('rules');
    expect(r.notes[0]).toMatch(/not used/);
    expect(r.suggestions.length).toBeGreaterThan(0);
    expect(r.suggestions.every((s) => s.by === 'rules')).toBe(true);
  });

  it('reports noneFit with the reason and offers the best standard options', async () => {
    const bytes = buildInfoDeck([WORDY]);
    const p = replying({
      kind: 'other',
      noneFit: true,
      noneReason: 'One long story with no steps, sides or figures',
      suggestions: [],
    });
    const r = await chooseInfographics(bytes, 1, p);
    expect(r.by).toBe('ai');
    expect(r.noneFit).toBe(true);
    expect(r.noneReason).toMatch(/long story/);
    expect(r.kind).toBe('other');
    for (const s of r.suggestions) expect(s.by).toBe('rules');
  });

  it('clamps confidence and keeps at most the asked number of suggestions', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const p = replying({
      suggestions: [
        suggest(bytes, 'process', 'a', 0.95),
        suggest(bytes, 'chevrons', 'b', 0.8),
        suggest(bytes, 'zigzag', 'c', 0.6),
      ],
    });
    const r = await chooseInfographics(bytes, 1, p, { maxSuggestions: 2 });
    expect(r.suggestions).toHaveLength(2);
    expect(r.suggestions.every((s) => s.confidence >= 0 && s.confidence <= 1)).toBe(true);
  });

  it('honours the most-items limit', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const p = replying({ suggestions: [suggest(bytes, 'process')] }); // 4 items
    const r = await chooseInfographics(bytes, 1, p, { maxItems: 3 });
    expect(r.by).toBe('rules');
    expect(r.notes.join(' ')).toMatch(/4 items, at most 3/);
  });
});

describe('chooseInfographics falls back to the rules', () => {
  it('without a provider, with a failing provider, and with an empty slide', async () => {
    const bytes = buildInfoDeck([PROCESS, { title: 'Empty', body: [] }]);
    const none = await chooseInfographics(bytes, 1, null);
    expect(none.by).toBe('rules');
    expect(none.suggestions.length).toBeGreaterThan(0);
    expect(none.suggestions.length).toBeLessThanOrEqual(3);
    const ranked = styleFacts(bytes, 1).facts.map((f) => f.layout);
    expect(none.suggestions.map((s) => s.layout)).toEqual(ranked.slice(0, none.suggestions.length));
    const down = new FakeProvider(() => {
      throw new Error('offline');
    });
    const r = await chooseInfographics(bytes, 1, down);
    expect(r.by).toBe('rules');
    expect(r.notes[0]).toMatch(/could not be reached/);
    expect(r.ai.failed).toBe(true);
    const empty = await chooseInfographics(bytes, 2, replying({}));
    expect(empty.by).toBe('rules');
    expect(empty.suggestions).toEqual([]);
  });
});

describe('the slide picture', () => {
  const image = { mediaType: 'image/jpeg', dataBase64: 'AAAA' };

  it('is sent with the request when the renderer gives one', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const p = replying({ suggestions: [suggest(bytes, 'process')] });
    const r = await chooseInfographics(bytes, 1, p, { render: () => image });
    expect(r.by).toBe('ai');
    expect(p.requests[0]!.images).toEqual([image]);
    const item = (p.requests[0]!.input as { items: Array<{ image?: number }> }).items[0]!;
    expect(item.image).toBe(0);
  });

  it('asks with the text only when drawing fails or the picture is too big', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const p = replying({ suggestions: [suggest(bytes, 'process')] });
    const r = await chooseInfographics(bytes, 1, p, {
      render: () => {
        throw new Error('no canvas');
      },
    });
    expect(r.by).toBe('ai');
    expect(p.requests[0]!.images).toBeUndefined();
    const big = { mediaType: 'image/jpeg', dataBase64: 'A'.repeat(1_400_000) };
    const q = replying({ suggestions: [suggest(bytes, 'process')] });
    await chooseInfographics(bytes, 1, q, { render: () => big });
    expect(q.requests[0]!.images).toBeUndefined();
  });

  it('is asked again without the picture when the call with it fails', async () => {
    const bytes = buildInfoDeck([PROCESS]);
    const ok = answerOf({ suggestions: [suggest(bytes, 'process')] });
    const p = new FakeProvider((req: AiRequest) => {
      if (req.images?.length) throw new Error('model cannot see pictures');
      return ok;
    });
    const r = await chooseInfographics(bytes, 1, p, { render: () => image });
    expect(r.by).toBe('ai');
    expect(p.requests.map((q) => q.images?.length ?? 0)).toEqual([1, 0]);
    expect(r.ai.failed).toBe(false);
  });
});

describe('replay on real-style slides', () => {
  /** A scripted AI: looks at the slide and answers like a model that read it. */
  const slides: Array<{ name: string; slide: InfoSlide; picks: LayoutId[]; noneFit?: boolean }> = [
    { name: 'process', slide: PROCESS, picks: ['chevrons', 'process'] },
    { name: 'comparison', slide: COMPARE, picks: ['comparison', 'beforeAfter'] },
    { name: 'kpi', slide: KPI, picks: ['kpi', 'numberRow'] },
    { name: 'timeline', slide: TIMELINE, picks: ['timeline', 'vtimeline'] },
    { name: 'quote', slide: QUOTE, picks: ['quote'] },
    { name: 'wordy', slide: WORDY, picks: [], noneFit: true },
  ];

  it('gives the same choices from a recording, with no new calls', async () => {
    for (const { name, slide, picks, noneFit } of slides) {
      const bytes = buildInfoDeck([slide]);
      const fits = new Set(styleFacts(bytes, 1).facts.map((f) => f.layout));
      const usable = picks.filter((l) => fits.has(l));
      const scripted = new FakeProvider(() =>
        answerOf({
          kind: noneFit ? 'other' : 'list',
          noneFit: !!noneFit,
          noneReason: noneFit ? 'One long story' : '',
          suggestions: usable.map((l) => suggest(bytes, l, `Suits the ${name} slide`)),
        }),
      );
      const rec = new RecordingProvider(scripted);
      const first = await chooseInfographics(bytes, 1, rec);
      const again = await chooseInfographics(bytes, 1, rec.replay());
      expect(rec.missed).toBe(0);
      expect(again.suggestions).toEqual(first.suggestions);
      expect(first.noneFit).toBe(!!noneFit);
      if (!noneFit) {
        expect(first.by).toBe('ai');
        expect(first.suggestions.length).toBeGreaterThan(0);
        expect(first.suggestions.map((s) => s.layout)).toEqual(usable);
      }
    }
  });
});
