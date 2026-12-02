import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { analyseFonts, SELECTABLE_FONTS } from '@slidecraft/tools';
import { describe, expect, it } from 'vitest';
import { EngineError, FixFontsClient } from '@/features/fix-fonts/client';
import { fixFonts } from '@slidecraft/tools';
import { handleRequest } from '@/features/fix-fonts/engine';
import type { WorkerRequest, WorkerResponse } from '@/features/fix-fonts/protocol';
import { BODY_A, CODE, legacyPpt, mixedDeck, pptxgenDeck } from './decks';

const fontOf = (bytes: Uint8Array, text: string): string | undefined =>
  analyseFonts(loadDeck(openPackage(bytes))).runs.find((r) => r.text === text)?.font;

/** A Worker stand-in that runs the real worker logic in-process (structured-clones like postMessage). */
function fakeWorker() {
  const w = {
    onmessage: null as ((e: MessageEvent<WorkerResponse>) => void) | null,
    onerror: null as ((e: ErrorEvent) => void) | null,
    onmessageerror: null as ((e: MessageEvent) => void) | null,
    terminated: false,
    silent: false,
    postMessage(req: WorkerRequest) {
      if (w.silent) return;
      const copy = structuredClone(req);
      void handleRequest(copy).then(({ response }) =>
        w.onmessage?.({ data: response } as MessageEvent<WorkerResponse>),
      );
    },
    terminate() {
      w.terminated = true;
    },
  };
  return w;
}

describe('worker engine', () => {
  it('analyses a deck: fonts with counts, suggestion and selectable options', async () => {
    const { response } = await handleRequest({ id: 1, type: 'analyse', bytes: mixedDeck() });
    expect(response.type).toBe('analysed');
    if (response.type !== 'analysed') return;
    const s = response.summary;
    expect(s.slides).toBe(2);
    expect(s.fonts.map((f) => f.font)).toEqual(
      expect.arrayContaining(['Arial', 'Times New Roman', 'Consolas']),
    );
    expect(s.fonts[0]).toMatchObject({ font: 'Arial' });
    expect(s.suggested).toMatchObject({ heading: 'Arial', body: 'Arial' });
    expect(s.options).toEqual(expect.arrayContaining([...SELECTABLE_FONTS]));
    expect(new Set(s.options.map((o) => o.toLowerCase())).size).toBe(s.options.length);
    expect(s.scripts).toEqual([]);
  });

  it('fixes a deck: valid output, grouped changes and kept items with text', async () => {
    const input = mixedDeck();
    const copy = input.slice();
    const { response, transfer } = await handleRequest({
      id: 2,
      type: 'fix',
      bytes: input,
      choice: { heading: 'Georgia', body: 'Verdana', scripts: {} },
    });
    expect(input).toEqual(copy);
    expect(response.type).toBe('fixed');
    if (response.type !== 'fixed') return;
    expect(transfer).toEqual([response.bytes.buffer]);
    expect(verifyPackage(response.bytes).ok).toBe(true);
    expect(fontOf(response.bytes, 'Annual review')).toBe('Georgia');
    expect(fontOf(response.bytes, BODY_A)).toBe('Verdana');
    expect(fontOf(response.bytes, CODE)).toBe('Consolas');
    const s = response.summary;
    expect(s.fixed).toBeGreaterThan(0);
    expect(s.changes).toEqual(
      expect.arrayContaining([
        { from: 'Arial', to: 'Georgia', runs: 2 },
        { from: 'Times New Roman', to: 'Verdana', runs: 1 },
      ]),
    );
    expect(s.kept).toEqual([{ text: CODE, slide: 1, font: 'Consolas', reason: 'monospace' }]);
    expect(s.choice.heading).toBe('Georgia');
  });

  it('reports typed error codes instead of throwing', async () => {
    const bad = await handleRequest({ id: 3, type: 'analyse', bytes: new Uint8Array([1, 2, 3]) });
    expect(bad.response).toMatchObject({ id: 3, type: 'error', code: 'NOT_ZIP' });
    const old = await handleRequest({ id: 4, type: 'analyse', bytes: legacyPpt() });
    expect(old.response).toMatchObject({ type: 'error', code: 'LEGACY_PPT' });
    const choice = await handleRequest({
      id: 5,
      type: 'fix',
      bytes: mixedDeck(),
      choice: { heading: '', body: 'Arial', scripts: {} },
    });
    expect(choice.response).toMatchObject({ type: 'error', code: 'INVALID_CHOICE' });
  });

  it('fixes generated decks with a valid result', async () => {
    for (const deck of [
      { name: 'pptxgenjs', bytes: await pptxgenDeck() },
      { name: 'mixed', bytes: mixedDeck() },
    ]) {
      const a = await handleRequest({ id: 1, type: 'analyse', bytes: deck.bytes });
      expect(a.response.type, deck.name).toBe('analysed');
      if (a.response.type !== 'analysed') continue;
      const f = await handleRequest({
        id: 2,
        type: 'fix',
        bytes: deck.bytes,
        choice: a.response.summary.suggested,
      });
      expect(f.response.type, deck.name).toBe('fixed');
      if (f.response.type !== 'fixed') continue;
      expect(verifyPackage(f.response.bytes).ok, deck.name).toBe(true);
      // headline = the listed changes; cross-checked against the engine's own count
      const s = f.response.summary;
      expect(s.fixed, deck.name).toBe(s.changes.reduce((n, c) => n + c.runs, 0));
      const engine = await fixFonts(deck.bytes, { choice: a.response.summary.suggested });
      expect(s.fixed, deck.name).toBe(engine.report.fixed);
    }
  });

  it('reports non-Latin scripts and suggests a font for them', async () => {
    const { response } = await handleRequest({
      id: 1,
      type: 'analyse',
      bytes: await pptxgenDeck(),
    });
    if (response.type !== 'analysed') throw new Error(response.type);
    expect(response.summary.scripts).toEqual(['Deva']);
    expect(response.summary.suggested.scripts.Deva).toBeTruthy();
  });
});

describe('worker client protocol', () => {
  it('round-trips analyse and fix through the message protocol, leaving the input intact', async () => {
    const w = fakeWorker();
    const client = new FixFontsClient(() => w);
    const input = mixedDeck();
    const copy = input.slice();
    const analysis = await client.analyse(input);
    expect(analysis.slides).toBe(2);
    const { summary, bytes } = await client.fix(input, analysis.suggested);
    expect(input).toEqual(copy);
    expect(summary.fixed).toBe(1);
    expect(fontOf(bytes, BODY_A)).toBe('Arial');
    client.terminate();
    expect(w.terminated).toBe(true);
  });

  it('rejects with the engine error code', async () => {
    const client = new FixFontsClient(fakeWorker);
    const err = await client.analyse(legacyPpt()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EngineError);
    expect((err as EngineError).code).toBe('LEGACY_PPT');
  });

  /** A client whose workers are recorded, so a test can see replacements. */
  const recorded = (options: { timeoutMs?: number } = {}) => {
    const workers: ReturnType<typeof fakeWorker>[] = [];
    const client = new FixFontsClient(() => {
      const w = fakeWorker();
      workers.push(w);
      return w;
    }, options);
    return { client, workers };
  };

  it('rejects pending requests when the worker crashes, then starts a fresh worker', async () => {
    const { client, workers } = recorded();
    workers[0]!.silent = true;
    const p = client.analyse(mixedDeck());
    workers[0]!.onerror?.({ message: 'boom' } as ErrorEvent);
    await expect(p).rejects.toMatchObject({ code: 'WORKER_CRASHED', message: 'boom' });
    expect(workers[0]!.terminated).toBe(true);
    expect((await client.analyse(mixedDeck())).slides).toBe(2);
    expect(workers).toHaveLength(2);
  });

  it('rejects with a typed error when a reply cannot be read', async () => {
    const { client, workers } = recorded();
    workers[0]!.silent = true;
    const p = client.analyse(mixedDeck());
    workers[0]!.onmessageerror?.({} as MessageEvent);
    await expect(p).rejects.toMatchObject({ code: 'WORKER_MESSAGE_ERROR' });
    expect(workers).toHaveLength(2);
  });

  it('times out a request that gets no reply', async () => {
    const { client, workers } = recorded({ timeoutMs: 20 });
    workers[0]!.silent = true;
    const err = await client.analyse(mixedDeck()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EngineError);
    expect((err as EngineError).code).toBe('TIMEOUT');
    expect(workers[0]!.terminated).toBe(true);
    expect((await client.analyse(mixedDeck())).slides).toBe(2);
  });

  it('cancels pending requests on terminate without a new worker', async () => {
    const { client, workers } = recorded();
    workers[0]!.silent = true;
    const p = client.analyse(mixedDeck());
    client.terminate();
    await expect(p).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(workers).toHaveLength(1);
  });
});
