import { describe, expect, it, vi } from 'vitest';
import type { AiRequest } from '@slidecraft/tools';
import { AiCheckProvider } from '@/features/ai-check/engine';
import { gatewayReady } from '@/features/ai-tools/gateway';
import { runJob } from '@/features/file-tools/engine';
import type { EngineDeps } from '@/features/file-tools/engine';
import type { ToolJob } from '@/features/file-tools/protocol';
import { dismissedLine, scanAiLine } from '@/features/file-tools/ScanTool';
import { TOOL_PAGES } from '@/lib/tool-pages';
import { enUS } from '../../../../packages/tools/test/helpers/speller';
import { buildSpellingDeck } from '../../../../packages/tools/test/helpers/spelling-deck';
import { buildRichDeck } from '../../../../packages/pptx-core/test/helpers/structure-decks';
import { KEEP_REASON, mockAnswer, NAME_REASON } from './ai-mock';

const GATEWAY = { url: 'https://ai.test', passToken: 'pass-123' };
const file = (bytes: Uint8Array, name = 'Plan.pptx') => ({ name, bytes });

type Mode = 'ok' | 'pass' | 'closed' | 'busy' | 'offline';

/** A scripted gateway as a `fetch`; `seen` records completions and the headers sent. */
function gateway(mode: Mode = 'ok') {
  const seen: { req: AiRequest; headers: Record<string, string> }[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (mode === 'offline') throw new TypeError('Failed to fetch');
    if (url.endsWith('/v1/health'))
      return new Response(
        JSON.stringify(
          mode === 'closed'
            ? { ok: true, mode: 'closed', ready: false }
            : mode === 'pass'
              ? { ok: true, mode: 'pass', ready: false, pass: 'none', scan: true }
              : { ok: true, mode: 'dev', ready: false, scan: true },
        ),
      );
    const req = JSON.parse(init.body as string) as AiRequest;
    seen.push({ req, headers: init.headers as Record<string, string> });
    if (mode === 'busy')
      return new Response(JSON.stringify({ error: 'AI_BUSY' }), {
        status: 429,
        headers: { 'retry-after': '0' },
      });
    return new Response(JSON.stringify(mockAnswer(req)));
  });
  return { fetch, seen };
}

const deps = (fetch?: EngineDeps['fetch'], speller = true): EngineDeps =>
  ({
    codec: () => ({}),
    renderPdf: async () => [],
    ...(speller ? { speller: async () => enUS } : {}),
    ...(fetch ? { fetch } : {}),
  }) as unknown as EngineDeps;

const scanJob = (bytes = buildSpellingDeck(), withGateway = true): ToolJob => ({
  tool: 'scan',
  file: file(bytes),
  ...(withGateway ? { gateway: GATEWAY } : {}),
});

async function scan(job: ToolJob, d: EngineDeps) {
  const r = await runJob(job, d, () => {});
  if (r.summary.tool !== 'scan') throw new Error('not a scan');
  return { ...r.summary, download: r.download };
}

describe('Quality scan with its free AI check', () => {
  it('without a gateway: rules only (plus spelling), nothing sent', async () => {
    const g = gateway();
    const s = await scan(scanJob(undefined, false), deps(g.fetch));
    expect(g.fetch).not.toHaveBeenCalled();
    expect(s.aiCheck).toBeUndefined();
    expect(s.dictionary).toBe('en-US');
    expect(s.result.ai).toBeUndefined();
    expect(s.result.issues.filter((i) => i.rule === 'spelling').map((i) => i.text)).toEqual([
      'recieve',
      'Teh',
    ]);
  });

  it('with a gateway: the AI dismisses names and false alarms; no pass, not sensitive', async () => {
    const g = gateway();
    const rules = await scan(scanJob(undefined, false), deps());
    const s = await scan(scanJob(), deps(g.fetch));
    expect(s.aiCheck).toEqual({ status: 'used', code: null });
    expect(g.seen.length).toBeGreaterThan(0);
    for (const { req, headers } of g.seen) {
      expect(req).toMatchObject({ task: 'scanJudge', tier: 'fast', sensitive: false });
      expect(headers['x-pass-token']).toBeUndefined();
    }
    const dismissed = s.result.dismissed!;
    expect(dismissed.find((d) => d.issue.text === 'Teh')!.reason).toBe(NAME_REASON);
    expect(s.result.issues.some((i) => i.text === 'Teh')).toBe(false);
    expect(s.result.issues.some((i) => i.text === 'recieve')).toBe(true);
    expect(s.result.counts.total).toBe(rules.result.counts.total - dismissed.length);
    expect(s.result.ai!.dismissed).toBe(dismissed.length);
    expect(scanAiLine(s.result)).toBe(
      `AI checked ${s.result.ai!.looked} findings, dismissed ${dismissed.length}.`,
    );
    expect(dismissedLine(dismissed[0]!)).toMatch(/^Slide \d+ · .+ - .+$/);
    const md = new TextDecoder().decode(s.download!.bytes);
    expect(md).toContain('## Checked by AI');
    expect(dismissed.some((d) => d.reason === KEEP_REASON || d.reason === NAME_REASON)).toBe(true);
  });

  it('a pass-mode gateway counts as ready without a pass', async () => {
    const g = gateway('pass');
    const s = await scan(scanJob(), deps(g.fetch));
    expect(s.aiCheck?.status).toBe('used');
    expect(g.seen.length).toBeGreaterThan(0);
    expect(await gatewayReady(GATEWAY, g.fetch, { publicTask: true })).toBeNull();
    expect((await gatewayReady(GATEWAY, g.fetch))?.code).toBe('PASS_REQUIRED');
  });

  it.each([
    ['closed', 'AI_NOT_SWITCHED_ON'],
    ['offline', 'AI_NETWORK'],
    ['busy', 'AI_BUSY'],
  ] as const)(
    '%s gateway: the rules report and a calm fallback, never an error',
    async (mode, code) => {
      const g = gateway(mode);
      const rules = await scan(scanJob(undefined, false), deps());
      const s = await scan(scanJob(), deps(g.fetch));
      expect(s.aiCheck).toEqual({ status: 'fallback', code });
      expect(s.result).toEqual(rules.result);
      if (mode !== 'busy') expect(g.seen).toEqual([]);
    },
  );

  it('a dictionary that cannot be loaded leaves out only the spelling rule', async () => {
    const d = {
      ...deps(),
      speller: async () => {
        throw new Error('offline');
      },
    } as EngineDeps;
    const s = await scan(scanJob(buildRichDeck(), false), d);
    expect(s.dictionary).toBeNull();
    expect(s.result.issues.some((i) => i.rule === 'spelling')).toBe(false);
  });

  it('the scan provider never marks requests sensitive; the AI check one always does', async () => {
    const sent: AiRequest[] = [];
    const fetch = async (url: string, init: RequestInit) => {
      if (url.endsWith('/v1/health'))
        return new Response(JSON.stringify({ ok: true, mode: 'dev', ready: true, scan: true }));
      sent.push(JSON.parse(init.body as string) as AiRequest);
      return new Response(JSON.stringify({ output: {}, usage: {}, model: 'm' }));
    };
    const req = { task: 'scanJudge', system: 's', input: {}, outputSchema: {}, maxOutputTokens: 9 };
    await new AiCheckProvider(GATEWAY, fetch, undefined, { publicTask: true }).complete(
      req as AiRequest,
    );
    await new AiCheckProvider(GATEWAY, fetch).complete(req as AiRequest);
    expect(sent.map((r) => r.sensitive)).toEqual([false, true]);
  });

  it('the page copy says it is free and AI checked', () => {
    const page = TOOL_PAGES['quality-scan'];
    expect(page.description).toMatch(/AI checked, free/);
    expect(page.faq.find((f) => f.q === 'Is it free?')!.a).toMatch(/free, AI check included/);
    expect(JSON.stringify(page)).not.toMatch(/[\u2013\u2014]/);
  });
});
