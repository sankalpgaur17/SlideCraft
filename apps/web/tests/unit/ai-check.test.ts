import { describe, expect, it, vi } from 'vitest';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import type { AiRequest, SpellingResult } from '@slidecraft/tools';
import { aiCounts, AiCheckProvider, withAiCheck } from '@/features/ai-check/engine';
import {
  AI_FALLBACK_NOTE,
  aiCheckLine,
  aiItemNote,
  decisionLine,
  fallbackDetail,
  madeDecisions,
  revertedLine,
} from '@/features/ai-check/messages';
import { carryAi } from '@/features/ai-check/spelling';
import { AI_CHECK_KEY, readAiCheck, writeAiCheck } from '@/features/ai-check/state';
import { aiReportOf, runJob } from '@/features/file-tools/engine';
import type { EngineDeps } from '@/features/file-tools/engine';
import { AI_CHECK_TOOLS } from '@/features/file-tools/protocol';
import type { ToolJob, ToolResult } from '@/features/file-tools/protocol';
import { runFix, summariseAnalysis } from '@/features/fix-fonts/engine';
import { CANVA_DEFAULTS } from '@/features/fix-tools/CanvaTool';
import { FONT_SIZE_DEFAULTS } from '@/features/fix-tools/FontSizesTool';
import { FOOTER_DEFAULTS } from '@/features/fix-tools/FooterTool';
import { PRO_DEFAULTS } from '@/features/fix-tools/ProfessionalTool';
import { buildA11yDeck } from '../../../../packages/tools/test/helpers/a11y-deck';
import {
  buildOffBrandDeck,
  buildReferenceDeck,
} from '../../../../packages/tools/test/helpers/brand-deck';
import { buildCanvaDeck } from '../../../../packages/tools/test/helpers/canva-deck';
import { buildMessyDeck } from '../../../../packages/tools/test/helpers/messy-deck';
import { deck43 } from '../../../../packages/tools/test/helpers/slide-size-deck';
import { enGB } from '../../../../packages/tools/test/helpers/speller';
import { buildSpellingDeck } from '../../../../packages/tools/test/helpers/spelling-deck';
import { APPLY_REASON, KEEP_REASON, mockAnswer, REVERT_REASON, REVIEW_SUMMARY } from './ai-mock';

const GATEWAY = { url: 'https://ai.test' };
const file = (bytes: Uint8Array, name = 'Deck.pptx') => ({ name, bytes });

type Mode = 'ok' | 'closed' | 'busy' | 'offline';

/**
 * A scripted gateway as a `fetch` (the e2e mock's answers): `GET /v1/health` says ready unless
 * closed (an unreachable one answers nothing); `seen` records the completions it received.
 */
function gateway(mode: Mode = 'ok') {
  const seen: AiRequest[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (mode === 'offline') throw new TypeError('Failed to fetch');
    if (url.endsWith('/v1/health'))
      return new Response(JSON.stringify({ ok: true, mode: 'dev', ready: mode !== 'closed' }));
    const req = JSON.parse(init.body as string) as AiRequest;
    seen.push(req);
    const status = mode === 'closed' ? 402 : mode === 'busy' ? 429 : 200;
    const body =
      mode === 'ok'
        ? mockAnswer(req)
        : { error: mode === 'closed' ? 'AI_NOT_SWITCHED_ON' : 'RATE_LIMITED' };
    return new Response(JSON.stringify(body), {
      status,
      headers: mode === 'busy' ? { 'retry-after': '0' } : {},
    });
  });
  return { fetch, seen };
}

const depsWith = (fetch?: EngineDeps['fetch']): EngineDeps =>
  ({
    codec: () => ({}),
    renderPdf: async () => [],
    speller: async () => enGB,
    ...(fetch ? { fetch } : {}),
  }) as unknown as EngineDeps;

/** One job per page that has the AI check, on the deck its e2e test uses. */
const JOBS: Record<(typeof AI_CHECK_TOOLS)[number], () => ToolJob> = {
  fontSizes: () => ({
    tool: 'fontSizes',
    file: file(buildMessyDeck()),
    options: FONT_SIZE_DEFAULTS,
  }),
  colours: () => ({
    tool: 'colours',
    file: file(buildMessyDeck()),
    options: { map: true, palette: 'keep' },
  }),
  alignment: () => ({
    tool: 'alignment',
    file: file(buildMessyDeck()),
    options: { tolerance: 0.05 },
  }),
  stretched: () => ({
    tool: 'stretched',
    file: file(buildMessyDeck()),
    options: { flagLowResolution: true },
  }),
  footer: () => ({ tool: 'footer', file: file(buildMessyDeck()), options: FOOTER_DEFAULTS }),
  slideSize: () => ({ tool: 'slideSize', file: file(deck43()), options: { to: '16:9' } }),
  canva: () => ({ tool: 'canva', file: file(buildCanvaDeck()), options: CANVA_DEFAULTS }),
  pro: () => ({ tool: 'pro', file: file(buildMessyDeck()), options: PRO_DEFAULTS }),
  a11y: () => ({
    tool: 'a11y',
    file: file(buildA11yDeck()),
    options: { fixLanguage: true, fixTableHeaders: true, fixContrast: true },
  }),
  brand: () => ({
    tool: 'brand',
    file: file(buildOffBrandDeck()),
    kit: null,
    reference: file(buildReferenceDeck(), 'Brand.pptx'),
  }),
  spelling: () => ({
    tool: 'spelling',
    file: file(buildSpellingDeck()),
    options: { variant: 'en-GB', dictionary: true },
  }),
};

const run = (job: ToolJob, fetch?: EngineDeps['fetch']) => runJob(job, depsWith(fetch), () => {});

/** A result without its bytes and the AI parts, to compare runs. */
const shape = (r: ToolResult) => ({ summary: r.summary, files: r.files });

describe('AI check switch', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  };

  it('is on unless the visitor turned it off, and remembers the choice', () => {
    const s = memory();
    expect(readAiCheck(s)).toBe(true);
    writeAiCheck(false, s);
    expect(s.getItem(AI_CHECK_KEY)).toBe('off');
    expect(readAiCheck(s)).toBe(false);
    writeAiCheck(true, s);
    expect(readAiCheck(s)).toBe(true);
  });

  it('works when storage is missing or throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readAiCheck(broken)).toBe(true);
    expect(() => writeAiCheck(false, broken)).not.toThrow();
    expect(readAiCheck(null)).toBe(true);
    expect(() => writeAiCheck(false, null)).not.toThrow();
  });
});

describe('AiCheckProvider', () => {
  const REQ: AiRequest = {
    task: 'judgeItems',
    system: 'Judge.',
    input: { items: [] },
    outputSchema: { type: 'object' },
    maxOutputTokens: 100,
  };

  it('marks every request sensitive', async () => {
    const g = gateway();
    await new AiCheckProvider(GATEWAY, g.fetch).complete({ ...REQ, sensitive: false });
    expect(g.seen[0]!.sensitive).toBe(true);
  });

  it.each<[Mode, string]>([
    ['closed', 'AI_NOT_SWITCHED_ON'],
    ['offline', 'AI_NETWORK'],
  ])('sends nothing and stops asking once the gateway is %s', async (mode, code) => {
    const g = gateway(mode);
    const p = new AiCheckProvider(GATEWAY, g.fetch);
    await expect(p.complete(REQ)).rejects.toMatchObject({ code });
    await expect(p.complete(REQ)).rejects.toMatchObject({ code });
    // one health question, no completion
    expect(g.fetch).toHaveBeenCalledTimes(1);
    expect(g.seen).toEqual([]);
    expect(p.lastError?.code).toBe(code);
  });

  it('a busy gateway is asked once more, then no more in this run', async () => {
    const g = gateway('busy');
    const p = new AiCheckProvider(GATEWAY, g.fetch);
    for (let i = 0; i < 3; i++)
      await expect(p.complete(REQ)).rejects.toMatchObject({ code: 'AI_BUSY' });
    expect(g.seen).toHaveLength(2);
  });

  it('asks again after an answer that may change (502, unreadable)', async () => {
    const fetch = vi.fn(async () => new Response('nope', { status: 503 }));
    const p = new AiCheckProvider(GATEWAY, fetch);
    await expect(p.complete(REQ)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    await expect(p.complete(REQ)).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('withAiCheck falls back when the run reports no AI layer', async () => {
    const p = new AiCheckProvider(GATEWAY, gateway().fetch);
    const runs: unknown[] = [];
    const out = await withAiCheck(
      p,
      async (provider) => {
        runs.push(provider);
        return { ai: undefined };
      },
      (r) => r.ai,
    );
    expect(runs).toEqual([p, undefined]);
    expect(out.aiCheck).toEqual({ status: 'fallback', code: null });
  });
});

describe('fix and check jobs with the AI check', () => {
  // runs every AI-check tool in turn (Make it professional settles in an extra pass)
  it(
    'without a gateway: rules only, nothing called, no AI parts',
    { timeout: 30_000 },
    async () => {
      const g = gateway();
      for (const tool of AI_CHECK_TOOLS) {
        const r = await run(JOBS[tool](), g.fetch);
        expect(r.aiCheck, tool).toBeUndefined();
        expect(aiReportOf(r.summary), tool).toBeUndefined();
      }
      expect(g.fetch).not.toHaveBeenCalled();
    },
  );

  it.each(AI_CHECK_TOOLS)('%s: the AI decides, every request is sensitive', async (tool) => {
    const g = gateway();
    const r = await run({ ...JOBS[tool](), gateway: GATEWAY }, g.fetch);
    expect(r.aiCheck).toEqual({ status: 'used', code: null });
    const ai = aiReportOf(r.summary)!;
    expect(ai.failed).toBe(false);
    expect(g.seen.every((q) => q.sensitive === true)).toBe(true);
    if (r.download?.name.endsWith('.pptx')) expect(verifyPackage(r.download.bytes).ok).toBe(true);
    // the decks of the e2e tests give the AI something to decide on these pages
    if (!['colours', 'alignment', 'stretched', 'slideSize'].includes(tool)) {
      expect(madeDecisions(ai).length, tool).toBeGreaterThan(0);
      expect(g.seen.length).toBeGreaterThan(0);
    }
  });

  it('files the AI reasons in the report groups (Font sizes)', async () => {
    const r = await run({ ...JOBS.fontSizes(), gateway: GATEWAY }, gateway().fetch);
    if (r.summary.tool !== 'fix') throw new Error('wrong summary');
    const { report } = r.summary;
    expect(report.kept.some((k) => k.detail === `Kept: ${KEEP_REASON}`)).toBe(true);
    // the AI said "apply" for three items, but boxes drawn like them keep one size, so the rules
    // (which have the last word) keep them alike and say so
    expect(
      report.ai?.decisions.filter((d) => d.decision === 'apply' && d.reason === APPLY_REASON),
    ).toHaveLength(3);
    expect(report.kept.some((k) => k.reason === 'alike')).toBe(true);
    expect(aiCounts(report.ai)).toEqual({ looked: 6, kept: 6 });
    expect(aiCheckLine(report.ai)).toBe('AI looked at 6 items, kept 6.');
  });

  it.each<[Mode, string]>([
    ['closed', 'AI_NOT_SWITCHED_ON'],
    ['busy', 'AI_BUSY'],
    ['offline', 'AI_NETWORK'],
  ])('gateway %s: the rules-only result, with the reason', async (mode, code) => {
    for (const tool of ['fontSizes', 'footer', 'pro', 'a11y', 'brand', 'spelling'] as const) {
      const rules = await run(JOBS[tool]());
      const g = gateway(mode);
      const r = await run({ ...JOBS[tool](), gateway: GATEWAY }, g.fetch);
      expect(r.aiCheck, tool).toEqual({ status: 'fallback', code });
      expect(shape(r), tool).toEqual(shape(rules));
      expect(aiReportOf(r.summary), tool).toBeUndefined();
      // closed or offline: one health question and nothing sent; busy: asked twice, then no more
      expect(g.fetch, tool).toHaveBeenCalledTimes(mode === 'busy' ? 3 : 1);
      expect(g.seen.length, tool).toBe(mode === 'busy' ? 2 : 0);
    }
  });

  it('Make it professional: the AI summary and the step it undid', async () => {
    const r = await run({ ...JOBS.pro(), gateway: GATEWAY }, gateway().fetch);
    if (r.summary.tool !== 'pro') throw new Error('wrong summary');
    const ai = r.summary.report.ai!;
    expect(ai.summary).toBe(REVIEW_SUMMARY);
    expect(ai.reverted).toEqual([{ step: 'alignment', reason: REVERT_REASON }]);
    const step = r.summary.report.steps.find((s) => s.tool === 'alignment')!;
    expect(step.status).toBe('off');
    expect(step.notes).toContain(`Undone after the AI review: ${REVERT_REASON}`);
    expect(revertedLine(ai.reverted[0]!)).toBe(`Alignment & spacing: undone - ${REVERT_REASON}`);
    expect(verifyPackage(r.download!.bytes).ok).toBe(true);
  });

  it('Make it professional: at the soft deadline the answers so far count, nothing more is asked', async () => {
    const g = gateway();
    const clock = { t: 0 };
    const fetch: NonNullable<EngineDeps['fetch']> = async (url, init) => {
      // the first answer takes 250 s of (fake) time, past the 240 s soft deadline
      if (!url.endsWith('/v1/health')) clock.t += 250_000;
      return g.fetch(url, init);
    };
    const r = await runJob(
      { ...JOBS.pro(), gateway: GATEWAY },
      { ...depsWith(fetch), now: () => clock.t },
      () => {},
    );
    if (r.summary.tool !== 'pro') throw new Error('wrong summary');
    // the first step's call was answered; no later step, and no final review, was asked
    expect(g.seen).toHaveLength(1);
    expect(r.aiCheck).toEqual({ status: 'used', code: null });
    const ai = r.summary.report.ai!;
    expect(ai.failed).toBe(false);
    expect(ai.notes.join(' ')).toMatch(/review: skipped, the run ran out of time/);
    expect(verifyPackage(r.download!.bytes).ok).toBe(true);
  });

  it('Brand compliance: every deviation the AI saw carries its view', async () => {
    const r = await run({ ...JOBS.brand(), gateway: GATEWAY }, gateway().fetch);
    if (r.summary.tool !== 'brand') throw new Error('wrong summary');
    const views = r.summary.result.deviations.map((d) => d.ai?.decision);
    expect(views).toContain('keep');
    expect(views).toContain('apply');
  });

  it('Spelling: the AI pick comes first and survives a rules-only re-check', async () => {
    const r = await run({ ...JOBS.spelling(), gateway: GATEWAY }, gateway().fetch);
    if (r.summary.tool !== 'spelling') throw new Error('wrong summary');
    const result = r.summary.result;
    const judged = result.items.filter((i) => i.ai);
    expect(judged.length).toBeGreaterThan(1);
    const applied = judged.find((i) => i.ai!.decision === 'apply')!;
    expect(applied.suggestions[0]!.label).toBe(applied.ai!.choice);
    expect(judged.some((i) => i.ai!.decision === 'keep')).toBe(true);

    const again = await run(JOBS.spelling());
    if (again.summary.tool !== 'spelling') throw new Error('wrong summary');
    const carried = carryAi(result, again.summary.result);
    const same = carried.items.find((i) => i.id === applied.id)!;
    expect(same.ai).toEqual(applied.ai);
    expect(same.suggestions[0]!.label).toBe(applied.ai!.choice);
    expect(carried.ai?.decisions.length).toBe(result.ai!.decisions.length);
    // an item fixed in the meantime drops out of the AI report
    const fewer: SpellingResult = {
      ...again.summary.result,
      items: again.summary.result.items.filter((i) => i.id !== applied.id),
    };
    expect(carryAi(result, fewer).ai!.decisions.some((d) => d.id === applied.id)).toBe(false);
    // without AI views nothing changes
    expect(carryAi(again.summary.result, fewer)).toBe(fewer);
  });
});

describe('Fix fonts with the AI check', () => {
  it('the AI decides the unsure runs; its reasons are on the items', async () => {
    const deck = buildMessyDeck();
    const g = gateway();
    const r = await runFix(deck, summariseAnalysis(deck).suggested, GATEWAY, { fetch: g.fetch });
    expect(r.summary.aiCheck).toEqual({ status: 'used', code: null });
    expect(madeDecisions(r.summary.ai).length).toBeGreaterThan(0);
    expect(r.summary.kept.some((k) => k.ai === KEEP_REASON)).toBe(true);
    expect(g.seen.map((q) => q.task)).toEqual(['classifyFontRoles', 'reviewFontFix']);
    expect(g.seen.every((q) => q.sensitive === true)).toBe(true);
    loadDeck(openPackage(r.bytes));
  });

  it('falls back to the rules-only fix when the gateway is closed', async () => {
    const deck = buildMessyDeck();
    const choice = summariseAnalysis(deck).suggested;
    const rules = await runFix(deck, choice);
    const r = await runFix(deck, choice, GATEWAY, { fetch: gateway('closed').fetch });
    expect(r.summary.aiCheck).toEqual({ status: 'fallback', code: 'AI_NOT_SWITCHED_ON' });
    expect(r.summary.ai).toBeUndefined();
    expect({ ...r.summary, aiCheck: undefined }).toEqual({ ...rules.summary, aiCheck: undefined });
  });
});

describe('AI check messages', () => {
  it('summarises, explains and lists', () => {
    expect(aiCheckLine(undefined)).toBe(
      'AI check: nothing was unclear, so our rules decided everything.',
    );
    expect(AI_FALLBACK_NOTE).toBe('AI check was not available, rules only.');
    expect(fallbackDetail('AI_NOT_SWITCHED_ON')).toContain('not switched on');
    expect(fallbackDetail('AI_BUSY')).toContain('busy');
    expect(fallbackDetail('AI_NETWORK')).toContain('could not reach');
    expect(fallbackDetail(null)).toBe('Everything below comes from our rules.');
    expect(
      decisionLine({
        id: 'a',
        kind: 'sizeRole',
        slide: 2,
        text: 'Plan',
        decision: 'keep',
        reason: 'Looks deliberate',
        source: 'ai',
        outcome: 'kept',
      }),
    ).toBe('Slide 2 · “Plan” - Kept: Looks deliberate');
    expect(
      decisionLine({
        id: 'b',
        kind: 'titleSlide',
        slide: 0,
        text: '',
        decision: 'apply',
        reason: 'r',
        source: 'ai',
        outcome: 'unsure',
      }),
    ).toBe('Whole deck - Left for review: r');
    expect(aiItemNote(undefined)).toBe('');
    expect(aiItemNote({ decision: 'keep', reason: 'A name' })).toBe(' Kept: A name');
    expect(aiItemNote({ decision: 'apply', reason: 'A typo' })).toBe(' (AI: A typo)');
  });
});
