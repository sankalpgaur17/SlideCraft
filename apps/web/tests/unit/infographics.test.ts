import { describe, expect, it, vi } from 'vitest';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import type { AiRequest } from '@slidecraft/tools';
import { runJob } from '@/features/file-tools/engine';
import type { EngineDeps } from '@/features/file-tools/engine';
import { nodeCodec } from '../../../../packages/tools/test/helpers/node-codec';
import {
  buildInfoDeck,
  KPI,
  PROCESS,
  TIMELINE,
} from '../../../../packages/tools/test/helpers/info-deck';
import { healthy, mockAnswer } from './ai-mock';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const mockFetch = (status = 200) =>
  vi.fn(async (_url: string, init: RequestInit) =>
    status === 200
      ? json(200, mockAnswer(JSON.parse(init.body as string) as AiRequest))
      : json(status, { error: status === 402 ? 'AI_NOT_SWITCHED_ON' : 'PLAN_TOO_LOW' }),
  );

const deps = (fetch = mockFetch()): EngineDeps => ({
  codec: () => nodeCodec,
  renderPdf: async () => [],
  fetch: healthy(fetch),
});

const file = () => ({ name: 'Plan.pptx', bytes: buildInfoDeck([PROCESS, KPI, TIMELINE]) });
const ai = { url: 'https://ai.example' };

describe('Infographics worker jobs', () => {
  it('lists the slides with their best style', async () => {
    const r = await runJob({ tool: 'infoRead', file: file() }, deps(), () => {});
    if (r.summary.tool !== 'infoRead') throw new Error('wrong summary');
    expect(r.summary.slides.map((s) => [s.slide, s.paragraphs, s.best])).toEqual([
      [1, 4, 'process'],
      [2, 3, 'kpi'],
      [3, 4, 'timeline'],
    ]);
    expect(r.download).toBeNull();
  });

  it('reads one slide for the gallery: fits, mappings, frames and style', async () => {
    const r = await runJob({ tool: 'infoSlide', file: file(), slide: 2 }, deps(), () => {});
    if (r.summary.tool !== 'infoSlide') throw new Error('wrong summary');
    const d = r.summary.detail;
    expect(d.fits[0]!.layout).toBe('kpi');
    expect(d.mappings.kpi.items.map((i) => i.value)).toEqual(['42%', '1,200', '3.1%']);
    expect(d.frames.add).not.toBeNull();
    expect(d.slideSize).toEqual({ cx: 12192000, cy: 6858000 });
  });

  it('asks the AI once for the choice and the mapping, then builds the first suggestion', async () => {
    const fetch = mockFetch();
    const f = file();
    const r = await runJob(
      { tool: 'infoChoose', file: f, slide: 1, maxItems: 0, ai },
      deps(fetch),
      () => {},
    );
    if (r.summary.tool !== 'infoChoose') throw new Error('wrong summary');
    expect(r.summary.by).toBe('ai');
    expect(r.summary.kind).toBe('process');
    expect(r.summary.suggestions.length).toBeGreaterThan(0);
    expect(r.summary.suggestions[0]!.reason).toMatch(/points in order suit/);
    expect(fetch.mock.calls).toHaveLength(1);
    const sent = JSON.parse(fetch.mock.calls[0]![1].body as string) as AiRequest;
    expect(sent.task).toBe('infographicChoose');
    const first = r.summary.suggestions[0]!;
    const out = await runJob(
      { tool: 'infoApply', file: f, plan: first.plan, mode: 'add', palette: 'shades' },
      deps(),
      () => {},
    );
    expect(verifyPackage(out.download!.bytes).ok).toBe(true);
    expect(fetch.mock.calls).toHaveLength(1);
  });

  it('chooses by rules without AI (no call), and shows pass errors', async () => {
    const fetch = mockFetch();
    const r = await runJob(
      { tool: 'infoChoose', file: file(), slide: 2, maxItems: 0, ai: null },
      deps(fetch),
      () => {},
    );
    if (r.summary.tool !== 'infoChoose') throw new Error('wrong summary');
    expect(r.summary.by).toBe('rules');
    expect(r.summary.suggestions[0]!.layout).toBe('kpi');
    expect(fetch).not.toHaveBeenCalled();
    await expect(
      runJob(
        { tool: 'infoChoose', file: file(), slide: 1, maxItems: 0, ai },
        deps(mockFetch(403)),
        () => {},
      ),
    ).rejects.toMatchObject({ code: 'PLAN_TOO_LOW' });
  });

  it('asks the AI for the mapping, then builds a verified new slide', async () => {
    const fetch = mockFetch();
    const f = file();
    const plan = await runJob(
      { tool: 'infoPlan', file: f, slide: 1, layout: 'process', maxItems: 6, ai },
      deps(fetch),
      () => {},
    );
    if (plan.summary.tool !== 'infoPlan') throw new Error('wrong summary');
    expect(plan.summary.by).toBe('ai');
    expect(plan.summary.plan.items.map((i) => i.label)).toEqual([
      'Discover',
      'Design',
      'Build',
      'Launch',
    ]);
    const sent = JSON.parse(fetch.mock.calls[0]![1].body as string) as AiRequest;
    expect(sent.task).toBe('infographic');
    const before = f.bytes.slice();
    const out = await runJob(
      { tool: 'infoApply', file: f, plan: plan.summary.plan, mode: 'add', palette: 'shades' },
      deps(),
      () => {},
    );
    expect(f.bytes).toEqual(before);
    if (out.summary.tool !== 'infoApply') throw new Error('wrong summary');
    expect(out.summary.slide).toBe(2);
    expect(out.download!.name).toBe('Plan-infographic.pptx');
    expect(verifyPackage(out.download!.bytes).ok).toBe(true);
    const deck = loadDeck(openPackage(out.download!.bytes));
    expect(deck.slides).toHaveLength(4);
    expect(deck.slides[1]!.shapes.map((s) => s.name)).toContain('Infographic');
  });

  it('gives the AI a last look at the built slide and keeps the deck when it finds nothing', async () => {
    const fetch = mockFetch();
    const f = file();
    const plan = await runJob(
      { tool: 'infoPlan', file: f, slide: 1, layout: 'process', maxItems: 6, ai: null },
      deps(fetch),
      () => {},
    );
    if (plan.summary.tool !== 'infoPlan') throw new Error('wrong summary');
    const out = await runJob(
      { tool: 'infoApply', file: f, plan: plan.summary.plan, mode: 'add', palette: 'shades', ai },
      deps(fetch),
      () => {},
    );
    if (out.summary.tool !== 'infoApply') throw new Error('wrong summary');
    const tasks = fetch.mock.calls.map((c) => (JSON.parse(c[1].body as string) as AiRequest).task);
    expect(tasks).toEqual(['slideEdit']);
    expect(out.summary.polish).toEqual({ sentences: [], note: null });
    expect(verifyPackage(out.download!.bytes).ok).toBe(true);
  });

  it('maps by rules without AI, and shows pass errors instead of falling back', async () => {
    const rules = await runJob(
      { tool: 'infoPlan', file: file(), slide: 2, layout: 'kpi', maxItems: 4, ai: null },
      deps(),
      () => {},
    );
    if (rules.summary.tool !== 'infoPlan') throw new Error('wrong summary');
    expect(rules.summary.by).toBe('rules');
    await expect(
      runJob(
        { tool: 'infoPlan', file: file(), slide: 1, layout: 'process', maxItems: 6, ai },
        deps(mockFetch(403)),
        () => {},
      ),
    ).rejects.toMatchObject({ code: 'PLAN_TOO_LOW' });
  });

  it('refuses a plan with a changed number in plain words', async () => {
    const r = await runJob(
      { tool: 'infoPlan', file: file(), slide: 2, layout: 'kpi', maxItems: 4, ai: null },
      deps(),
      () => {},
    );
    if (r.summary.tool !== 'infoPlan') throw new Error('wrong summary');
    const plan = { ...r.summary.plan };
    plan.items = plan.items.map((it, i) => (i === 0 ? { ...it, value: '45%' } : it));
    await expect(
      runJob(
        { tool: 'infoApply', file: file(), plan, mode: 'add', palette: 'shades' },
        deps(),
        () => {},
      ),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION', message: expect.stringMatching(/45%/) });
  });
});
