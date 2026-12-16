import { createPictureDeck, loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { EngineError, ToolClient } from '@/features/file-tools/client';
import type { ToolWorkerLike } from '@/features/file-tools/client';
import { isLowMemoryDevice } from '@/features/file-tools/device';
import {
  handleRequest,
  PDF_MAX_PAGES,
  PDF_MAX_PAGES_LOW_MEMORY,
  pdfSlideSize,
  runJob,
  WebToolError,
} from '@/features/file-tools/engine';
import type { EngineDeps, RenderedPage } from '@/features/file-tools/engine';
import { checkPdf, plural, problemFor } from '@/features/file-tools/messages';
import type {
  ToolJob,
  ToolResult,
  WorkerRequest,
  WorkerResponse,
} from '@/features/file-tools/protocol';
import { nodeCodec } from '../../../../packages/tools/test/helpers/node-codec';
import { buildImageDeck } from '../../../../packages/tools/test/helpers/image-deck';
import { makeJpeg } from '../../../../packages/pptx-core/test/helpers/images';
import {
  buildNumberedDeck,
  buildRichDeck,
} from '../../../../packages/pptx-core/test/helpers/structure-decks';
import { legacyPpt, mixedDeck } from './decks';

const page = (text: string): RenderedPage => ({
  bytes: makeJpeg(60, 80, 80),
  widthPx: 60,
  heightPx: 80,
  widthPt: 612,
  heightPt: 792,
  text,
});

const deps = (pages: RenderedPage[] = [page('Hello\nworld'), page('')]): EngineDeps => ({
  codec: () => nodeCodec,
  renderPdf: async (_bytes, options, progress) => {
    expect(options.maxPages).toBe(300);
    pages.forEach((_, i) => progress(i, pages.length));
    return pages;
  },
});

const run = (job: ToolJob, d = deps()) => runJob(job, d, () => {});
const file = (name: string, bytes: Uint8Array) => ({ name, bytes });

describe('file-tools engine', () => {
  it('inspects a deck: slides, hidden slides, sections, kind', async () => {
    const r = await run({
      tool: 'inspect',
      file: file(
        'a.pptx',
        buildNumberedDeck(4, [
          ['One', [256, 257]],
          ['Two', [258, 259]],
        ]),
      ),
    });
    expect(r.summary).toEqual({
      tool: 'inspect',
      info: {
        slides: 4,
        hidden: 0,
        sections: [
          { name: 'One', slides: 2 },
          { name: 'Two', slides: 2 },
        ],
        kind: 'pptx',
      },
    });
    expect(r.download).toBeNull();
  });

  it('cleans, splits and extracts with downloads named after the file', async () => {
    const rich = file('Plan.pptx', buildRichDeck());
    const clean = await run({
      tool: 'clean',
      file: rich,
      options: {
        notes: false,
        comments: true,
        metadata: true,
        customProperties: true,
        thumbnail: true,
        hiddenSlides: false,
        hyperlinks: false,
        keepSlideJumps: true,
        macros: true,
      },
    });
    expect(clean.download?.name).toBe('Plan-clean.pptx');
    expect(verifyPackage(clean.download!.bytes).ok).toBe(true);
    expect(clean.files).toHaveLength(1);

    const split = await run({
      tool: 'split',
      file: file('N.pptx', buildNumberedDeck(3)),
      mode: { by: 'each' },
    });
    expect(split.download).toMatchObject({ name: 'N-split.zip', mime: 'application/zip' });
    expect(split.files.map((f) => f.name)).toEqual([
      'N-part-01.pptx',
      'N-part-02.pptx',
      'N-part-03.pptx',
    ]);
    expect(Object.keys(unzipSync(split.download!.bytes))).toHaveLength(3);

    const one = await run({
      tool: 'split',
      file: file('N.pptx', buildNumberedDeck(3)),
      mode: { by: 'every', size: 10 },
    });
    expect(one.download?.name).toBe('N-part-01.pptx');

    const text = await run({
      tool: 'extract',
      file: rich,
      options: { images: false, text: true, notes: false, textFormat: 'json' },
    });
    expect(text.download).toMatchObject({ name: 'Plan-text.json', mime: 'application/json' });

    const none = await run({
      tool: 'extract',
      file: file('N.pptx', buildNumberedDeck(1)),
      options: { images: true, text: false, notes: false, textFormat: 'markdown' },
    });
    expect(none.download).toBeNull();
    expect(none.files).toEqual([]);
  });

  it('reports split progress per file', async () => {
    const progress = vi.fn();
    await runJob(
      { tool: 'split', file: file('N.pptx', buildNumberedDeck(3)), mode: { by: 'each' } },
      deps(),
      progress,
    );
    expect(progress.mock.calls.map((c) => c[2])).toEqual([
      'Processing file 1 of 3…',
      'Processing file 2 of 3…',
      'Processing file 3 of 3…',
      'Processing file 3 of 3…',
    ]);
  });

  it('compresses with the injected codec', async () => {
    const progress = vi.fn();
    const r = await runJob(
      {
        tool: 'compress',
        file: file('Photos.pptx', buildImageDeck()),
        options: { level: 'smaller', removeUnused: true, pngToJpeg: true },
      },
      deps(),
      progress,
    );
    expect(progress).toHaveBeenCalledWith(
      0,
      expect.any(Number),
      expect.stringMatching(/^Processing image 1 of \d+…$/),
    );
    expect(r.download?.name).toBe('Photos-compressed.pptx');
    expect(r.summary.tool === 'compress' && r.summary.report.after).toBeLessThan(
      r.summary.tool === 'compress' ? r.summary.report.before : 0,
    );
  });

  it('merges, reporting progress', async () => {
    const progress = vi.fn();
    const r = await runJob(
      { tool: 'merge', files: [file('A.pptx', mixedDeck()), file('B.pptx', buildNumberedDeck(2))] },
      deps(),
      progress,
    );
    expect(progress).toHaveBeenCalledWith(0, 2, 'Processing file 1 of 2…');
    expect(progress).toHaveBeenLastCalledWith(2, 2, 'Processing file 2 of 2…');
    expect(r.download?.name).toBe('merged.pptx');
    expect(loadDeck(openPackage(r.download!.bytes)).slides).toHaveLength(4);
  });

  it('scans and offers the Markdown report', async () => {
    const r = await run({ tool: 'scan', file: file('Deck.pptx', buildRichDeck()) });
    expect(r.download).toMatchObject({ name: 'Deck-quality-scan.md', mime: 'text/markdown' });
    expect(r.summary.tool === 'scan' && r.summary.result.issues.length).toBeGreaterThan(0);
  });

  it('turns rendered PDF pages into a picture deck with notes', async () => {
    const progress = vi.fn();
    const r = await runJob(
      {
        tool: 'pdf',
        file: file('Report.pdf', new Uint8Array([1])),
        options: { slideSize: 'match', quality: 'high', notes: true },
      },
      deps(),
      progress,
    );
    expect(progress).toHaveBeenCalledWith(0, 2, 'Processing page 1 of 2…');
    expect(progress).toHaveBeenLastCalledWith(2, 2, 'Building the deck');
    expect(r.download?.name).toBe('Report.pptx');
    expect(r.summary).toEqual({
      tool: 'pdf',
      summary: { pages: 2, notesPages: 1, slideSize: { cx: 7772400, cy: 10058400 }, ppi: 220 },
    });
    const deck = loadDeck(openPackage(r.download!.bytes));
    expect(deck.slides.map((s) => s.notesText)).toEqual(['Hello\nworld', null]);

    const plain = await run({
      tool: 'pdf',
      file: file('x.pdf', new Uint8Array([1])),
      options: { slideSize: '4:3', quality: 'balanced', notes: false },
    });
    expect(plain.summary.tool === 'pdf' && plain.summary.summary.notesPages).toBe(0);
    await expect(
      run(
        {
          tool: 'pdf',
          file: file('x.pdf', new Uint8Array([1])),
          options: { slideSize: '16:9', quality: 'balanced', notes: true },
        },
        deps([]),
      ),
    ).rejects.toMatchObject({ code: 'PDF_EMPTY' });
  });

  it('keeps PDF slide sizes within PowerPoint limits', () => {
    expect(pdfSlideSize('16:9', undefined)).toEqual({ cx: 12192000, cy: 6858000 });
    expect(pdfSlideSize('match', undefined)).toEqual({ cx: 12192000, cy: 6858000 });
    expect(pdfSlideSize('4:3', { widthPt: 1, heightPt: 1 })).toEqual({ cx: 9144000, cy: 6858000 });
    expect(pdfSlideSize('match', { widthPt: 612, heightPt: 792 })).toEqual({
      cx: 7772400,
      cy: 10058400,
    });
    // a 100 in banner is scaled down to 56 in, keeping its shape
    const big = pdfSlideSize('match', { widthPt: 7200, heightPt: 720 });
    expect(big.cx).toBe(51206400);
    expect(big.cy).toBe(5120640);
    // a tiny label is scaled up to at least 1 in
    const tiny = pdfSlideSize('match', { widthPt: 36, heightPt: 18 });
    expect(tiny).toEqual({ cx: 1828800, cy: 914400 });
    expect(() =>
      createPictureDeck({
        slideSize: pdfSlideSize('match', { widthPt: 72000, heightPt: 7 }),
        pages: [
          {
            image: {
              bytes: makeJpeg(4, 4, 80),
              contentType: 'image/jpeg',
              widthPx: 4,
              heightPx: 4,
            },
          },
        ],
      }),
    ).not.toThrow();
  });

  it('turns failures into typed error responses', async () => {
    const posts: WorkerResponse[] = [];
    await handleRequest(
      { id: 7, tool: 'inspect', file: file('old.pptx', legacyPpt()) },
      deps(),
      (m) => posts.push(m),
    );
    expect(posts).toEqual([
      { id: 7, type: 'error', code: 'LEGACY_PPT', message: expect.any(String) },
    ]);
    posts.length = 0;
    await handleRequest(
      { id: 8, tool: 'merge', files: [file('a.pptx', mixedDeck())] },
      deps(),
      (m) => posts.push(m),
    );
    expect(posts[1]).toMatchObject({ id: 8, type: 'error', code: 'INVALID_OPTION' });
    posts.length = 0;
    await handleRequest({ id: 9, tool: 'nope' } as unknown as WorkerRequest, deps(), (m) =>
      posts.push(m),
    );
    expect(posts[0]).toMatchObject({ code: 'UNKNOWN_TOOL' });
    posts.length = 0;
    const throwing: EngineDeps = { ...deps(), renderPdf: () => Promise.reject('boom') };
    await handleRequest(
      {
        id: 10,
        tool: 'pdf',
        file: file('x.pdf', new Uint8Array([1])),
        options: { slideSize: 'match', quality: 'balanced', notes: true },
      },
      throwing,
      (m) => posts.push(m),
    );
    expect(posts[0]).toEqual({ id: 10, type: 'error', code: null, message: 'boom' });
    expect(new WebToolError('X', 'y')).toMatchObject({ code: 'X', name: 'WebToolError' });
  });

  it('sends a done message with the download buffer transferred', async () => {
    const posts: { msg: WorkerResponse; transfer: ArrayBuffer[] }[] = [];
    await handleRequest(
      { id: 1, tool: 'scan', file: file('a.pptx', mixedDeck()) },
      deps(),
      (msg, transfer) => posts.push({ msg, transfer }),
    );
    // progress first (dictionary, scan), then the result with its download transferred
    const done = posts.filter((p) => p.msg.type === 'done');
    expect(done).toHaveLength(1);
    expect(posts.at(-1)!.msg.type).toBe('done');
    expect(done[0]!.transfer).toHaveLength(1);
  });
});

describe('file-tools messages', () => {
  it('checks PDFs before reading them', () => {
    expect(checkPdf({ name: 'a.pdf', size: 10 })).toBeNull();
    expect(checkPdf({ name: 'a.pptx', size: 10 })?.title).toBe('This isn’t a PDF');
    expect(checkPdf({ name: 'a.PDF', size: 0 })?.title).toBe('This file is empty');
    expect(checkPdf({ name: 'a.pdf', size: 200 * 1024 * 1024 })?.title).toBe(
      'This file is too large',
    );
  });

  it('caps PDF pages at 100 on small-memory devices', async () => {
    expect(isLowMemoryDevice({ deviceMemory: 4 }, false)).toBe(true);
    expect(isLowMemoryDevice({ deviceMemory: 8 }, false)).toBe(false);
    expect(isLowMemoryDevice({}, true)).toBe(true);
    expect(isLowMemoryDevice({}, false)).toBe(false);
    const seen: number[] = [];
    const tooMany: EngineDeps = {
      ...deps(),
      renderPdf: async (_b, o) => {
        seen.push(o.maxPages);
        throw new WebToolError('PDF_TOO_MANY_PAGES', 'The PDF has 150 pages');
      },
    };
    const job = (lowMemory: boolean): ToolJob => ({
      tool: 'pdf',
      file: file('Big.pdf', new Uint8Array([1])),
      options: { slideSize: 'match', quality: 'balanced', notes: false, lowMemory },
    });
    await expect(runJob(job(true), tooMany, () => {})).rejects.toMatchObject({
      code: 'PDF_TOO_MANY_PAGES_LOW_MEMORY',
    });
    await expect(runJob(job(false), tooMany, () => {})).rejects.toMatchObject({
      code: 'PDF_TOO_MANY_PAGES',
    });
    expect(seen).toEqual([PDF_MAX_PAGES_LOW_MEMORY, PDF_MAX_PAGES]);
    expect(problemFor('PDF_TOO_MANY_PAGES_LOW_MEMORY').title).toMatch(/100 pages/);
  });

  it('explains every failure in plain words', () => {
    expect(problemFor('INVALID_OPTION', 'Range 5-40 is outside slides 1-12')).toEqual({
      title: 'Check the options',
      detail: 'Range 5-40 is outside slides 1-12',
    });
    expect(problemFor('INVALID_OPTION').detail).toMatch(/can’t be used/);
    for (const code of [
      'PDF_PASSWORD',
      'PDF_DAMAGED',
      'PDF_TOO_MANY_PAGES',
      'PDF_TOO_MANY_PAGES_LOW_MEMORY',
      'PDF_EMPTY',
      'PDF_RENDER_FAILED',
    ])
      expect(problemFor(code).title).not.toBe('Something went wrong');
    expect(problemFor('ENCRYPTED').title).toBe('This file is password-protected');
    expect(problemFor(null).detail).toMatch(/couldn’t process this file/);
    expect(plural(1, 'slide')).toBe('1 slide');
    expect(plural(2, 'slide')).toBe('2 slides');
  });
});

/** A Worker stand-in that runs the real engine in-process (structured-clones like postMessage). */
function fakeWorker(opts: { silent?: boolean } = {}) {
  const w: ToolWorkerLike & { terminated: boolean } = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    terminated: false,
    postMessage(req: WorkerRequest) {
      if (opts.silent) return;
      void handleRequest(structuredClone(req), deps(), (msg) =>
        w.onmessage?.({ data: structuredClone(msg) } as MessageEvent<WorkerResponse>),
      );
    },
    terminate() {
      w.terminated = true;
    },
  };
  return w;
}

describe('tool client', () => {
  it('runs jobs, reports progress and leaves the input intact', async () => {
    const client = new ToolClient(() => fakeWorker());
    const input = mixedDeck();
    const copy = input.slice();
    const r: ToolResult = await client.run({ tool: 'inspect', file: file('a.pptx', input) });
    expect(r.summary.tool).toBe('inspect');
    expect(input).toEqual(copy);
    const progress = vi.fn();
    const pdf = await client.run(
      {
        tool: 'pdf',
        file: file('x.pdf', new Uint8Array([1])),
        options: { slideSize: 'match', quality: 'balanced', notes: true },
      },
      progress,
    );
    expect(pdf.download?.name).toBe('x.pptx');
    expect(progress).toHaveBeenCalledWith({ done: 0, total: 2, label: 'Processing page 1 of 2…' });
    const merged = await client.run({
      tool: 'merge',
      files: [file('a.pptx', input), file('b.pptx', input)],
    });
    expect(merged.download?.name).toBe('merged.pptx');
    client.terminate();
  });

  it('rejects with the engine error code', async () => {
    const client = new ToolClient(() => fakeWorker());
    const err = await client
      .run({ tool: 'scan', file: file('a.pptx', legacyPpt()) })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EngineError);
    expect((err as EngineError).code).toBe('LEGACY_PPT');
  });

  it('times out, survives crashes and unreadable replies by starting a new worker', async () => {
    const workers: ReturnType<typeof fakeWorker>[] = [];
    const client = new ToolClient(
      () => {
        const w = fakeWorker({ silent: workers.length === 0 });
        workers.push(w);
        return w;
      },
      { timeoutMs: 20 },
    );
    const err = await client
      .run({ tool: 'scan', file: file('a.pptx', mixedDeck()) })
      .catch((e: unknown) => e);
    expect((err as EngineError).code).toBe('TIMEOUT');
    expect(workers[0]!.terminated).toBe(true);
    expect(workers).toHaveLength(2);

    const pending = client.run({ tool: 'inspect', file: file('a.pptx', mixedDeck()) });
    workers[1]!.onerror?.({ message: '' } as ErrorEvent);
    expect(((await pending.catch((e: unknown) => e)) as EngineError).code).toBe('WORKER_CRASHED');
    const pending2 = client.run({ tool: 'inspect', file: file('a.pptx', mixedDeck()) });
    workers[2]!.onmessageerror?.({} as MessageEvent);
    expect(((await pending2.catch((e: unknown) => e)) as EngineError).code).toBe(
      'WORKER_MESSAGE_ERROR',
    );
    // a reply for an unknown request is ignored
    workers[3]!.onmessage?.({
      data: { id: 999, type: 'progress', done: 0, total: 1, label: '' },
    } as MessageEvent<WorkerResponse>);
    client.terminate();
    expect(workers).toHaveLength(4);
  });
});
