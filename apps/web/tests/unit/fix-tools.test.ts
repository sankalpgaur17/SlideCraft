import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { describe, expect, it } from 'vitest';
import { footerOptions, outName, runJob } from '@/features/file-tools/engine';
import type { EngineDeps } from '@/features/file-tools/engine';
import { problemFor } from '@/features/file-tools/messages';
import type { FindRequest, FindResponse, ToolJob } from '@/features/file-tools/protocol';
import { handleFind } from '@/features/fix-tools/find-engine';
import { PATTERN_TOO_COMPLEX, runFind } from '@/features/fix-tools/find-client';
import type { FindWorkerLike } from '@/features/fix-tools/find-client';
import { footerReady, FOOTER_DEFAULTS } from '@/features/fix-tools/FooterTool';
import { FONT_SIZE_DEFAULTS } from '@/features/fix-tools/FontSizesTool';
import { PRO_DEFAULTS } from '@/features/fix-tools/ProfessionalTool';
import { FIND_DEFAULTS, queryOf } from '@/features/fix-tools/FindReplaceTool';
import { buildMessyDeck } from '../../../../packages/tools/test/helpers/messy-deck';
import { buildImageDeck } from '../../../../packages/tools/test/helpers/image-deck';
import { mixedDeck } from './decks';
import { buildCanvaDeck } from '../../../../packages/tools/test/helpers/canva-deck';
import { currentShape, otherShape } from '@/features/fix-tools/SlideSizeTool';
import { canvaReady, CANVA_DEFAULTS } from '@/features/fix-tools/CanvaTool';

const deps = { codec: () => ({}), renderPdf: async () => [] } as unknown as EngineDeps;
const file = (bytes: Uint8Array, name = 'Deck.pptx') => ({ name, bytes });
const ok = (bytes: Uint8Array) => {
  expect(verifyPackage(bytes).ok).toBe(true);
  return loadDeck(openPackage(bytes));
};

describe('fix-tool jobs', () => {
  it('inspect reads fonts and footer facts when asked', async () => {
    const r = await runJob(
      { tool: 'inspect', file: file(buildMessyDeck()), extras: ['fonts', 'footer'] },
      deps,
      () => {},
    );
    if (r.summary.tool !== 'inspect') throw new Error('wrong summary');
    expect(r.summary.info.fonts?.suggested.heading).toBeTruthy();
    expect(r.summary.info.fonts?.options.length).toBeGreaterThan(3);
    expect(r.summary.info.footer).toEqual({ slideNumber: 1, footer: 0, date: 0, footerText: null });
  });

  it.each<[string, ToolJob['tool'], unknown]>([
    ['fontSizes', 'fontSizes', FONT_SIZE_DEFAULTS],
    ['colours', 'colours', { map: true, palette: 'ocean' }],
    ['alignment', 'alignment', { tolerance: 0.05 }],
    ['stretched', 'stretched', { flagLowResolution: false }],
    ['footer', 'footer', FOOTER_DEFAULTS],
  ])('%s runs, verifies and names the file -fixed', async (fixer, tool, options) => {
    const r = await runJob(
      { tool, file: file(buildMessyDeck()), options } as ToolJob,
      deps,
      () => {},
    );
    expect(r.summary).toMatchObject({ tool: 'fix', fixer });
    expect(r.download?.name).toBe('Deck-fixed.pptx');
    ok(r.download!.bytes);
    if (r.summary.tool === 'fix') expect(r.summary.report.fixed.length).toBeGreaterThan(0);
  });

  it('4:3 → 16:9: inspect tells the shape, the job changes it and names the file', async () => {
    const info = await runJob(
      { tool: 'inspect', file: file(buildMessyDeck()), extras: ['slideSize'] },
      deps,
      () => {},
    );
    if (info.summary.tool !== 'inspect') throw new Error('wrong summary');
    expect(info.summary.info.slideSize).toEqual({ cx: 12192000, cy: 6858000, aspect: '16:9' });
    expect(currentShape(info.summary.info)).toBe('Your slides are 16:9 (13.33 × 7.5 in).');
    expect(otherShape(info.summary.info)).toBe('4:3');
    expect(otherShape(null)).toBe('16:9');
    expect(currentShape(null)).toBeNull();
    expect(
      currentShape({
        ...info.summary.info,
        slideSize: { cx: 7560000, cy: 10692000, aspect: 'other' },
      }),
    ).toBe('Your slides are a custom size (8.27 × 11.69 in).');
    const r = await runJob(
      { tool: 'slideSize', file: file(buildMessyDeck()), options: { to: '4:3' } },
      deps,
      () => {},
    );
    expect(r.summary).toMatchObject({ tool: 'fix', fixer: 'slideSize' });
    expect(r.download?.name).toBe('Deck-4x3.pptx');
    expect(ok(r.download!.bytes).slideSize).toEqual({ cx: 9144000, cy: 6858000 });
  });

  it('Fix Canva/Google exports: repairs, names the file -fixed and hands fonts to Fix fonts', async () => {
    expect(canvaReady(CANVA_DEFAULTS)).toBe(true);
    expect(canvaReady({ fontNames: false, mergeLines: false, titles: false })).toBe(false);
    const r = await runJob(
      { tool: 'canva', file: file(buildCanvaDeck(), 'Canva.pptx'), options: CANVA_DEFAULTS },
      deps,
      () => {},
    );
    if (r.summary.tool !== 'fix') throw new Error('wrong summary');
    expect(r.summary.fixer).toBe('canva');
    expect(r.summary.offThemeFonts).toEqual(['Montserrat', 'Open Sans', 'Poppins SemiBold']);
    expect(r.summary.report.fixed.map((f) => f.reason)).toEqual([
      'fontName',
      'linesMerged',
      'titleSet',
    ]);
    expect(r.download?.name).toBe('Canva-fixed.pptx');
    ok(r.download!.bytes);
  });

  it('stretched images: blurry pictures are flagged only when asked', async () => {
    const job = (flagLowResolution: boolean): ToolJob => ({
      tool: 'stretched',
      file: file(buildImageDeck()),
      options: { flagLowResolution },
    });
    const low = (r: Awaited<ReturnType<typeof runJob>>) =>
      r.summary.tool === 'fix'
        ? r.summary.report.unsure.filter((u) => u.reason === 'lowResolution')
        : [];
    expect(low(await runJob(job(true), deps, () => {})).length).toBeGreaterThan(0);
    expect(low(await runJob(job(false), deps, () => {}))).toEqual([]);
  });

  it('Make it professional reports each step with progress', async () => {
    const labels: string[] = [];
    const r = await runJob(
      {
        tool: 'pro',
        file: file(buildMessyDeck(), 'Pitch.pptx'),
        options: { ...PRO_DEFAULTS, heading: 'Georgia' },
      },
      deps,
      (_, __, label) => labels.push(label),
    );
    if (r.summary.tool !== 'pro') throw new Error('wrong summary');
    expect(r.download?.name).toBe('Pitch-professional.pptx');
    expect(r.summary.report.steps).toHaveLength(8);
    expect(labels[0]).toBe('Step 1 of 8: Fonts…');
    expect(labels.at(-1)).toBe('Checking the result…');
    const deck = ok(r.download!.bytes);
    expect(deck.resolveRun('s1-2/p0/r0').effectiveFont.value).toBe('Georgia');
  });

  it('maps footer choices to fixer options', () => {
    expect(footerOptions(FOOTER_DEFAULTS)).toEqual({ skipTitleSlides: true, slideNumber: true });
    expect(
      footerOptions({
        ...FOOTER_DEFAULTS,
        slideNumber: 'keep',
        date: 'remove',
        footer: 'add',
        footerText: ' Acme ',
      }),
    ).toEqual({ skipTitleSlides: true, date: false, footerText: 'Acme' });
    expect(footerOptions({ ...FOOTER_DEFAULTS, footer: 'remove' }).footerText).toBeNull();
    expect(footerReady(FOOTER_DEFAULTS)).toBe(true);
    expect(footerReady({ ...FOOTER_DEFAULTS, slideNumber: 'keep' })).toBe(false);
    expect(footerReady({ ...FOOTER_DEFAULTS, footer: 'add', footerText: ' ' })).toBe(false);
  });

  it('names outputs after the input', () => {
    expect(outName('Q3 review.pptx', 'fixed')).toBe('Q3 review-fixed.pptx');
    expect(outName('deck.PPTM', 'replaced')).toBe('deck-replaced.PPTM');
    expect(outName('notes.txt', 'fixed')).toBe('notes-fixed.pptx');
  });

  it('explains the new error codes', () => {
    expect(problemFor('SEARCH_TIMEOUT').title).toBe('This pattern is too complex');
    expect(problemFor(PATTERN_TOO_COMPLEX).title).toBe('This pattern is too complex');
    expect(problemFor('INVALID_QUERY', 'Bad pattern').detail).toBe('Bad pattern');
    expect(problemFor('INVALID_PATTERN').title).toBe('Check the pattern');
    expect(problemFor('RECHECK_FAILED').title).toBe('We stopped to keep your deck safe');
  });
});

describe('find & replace', () => {
  const collect = (req: FindRequest) => {
    const out: Array<FindResponse | { type: 'searching' }> = [];
    handleFind(req, (m) => out.push(m));
    return out;
  };

  it('finds with context, then replaces the chosen matches', () => {
    const bytes = mixedDeck();
    const query = queryOf({ ...FIND_DEFAULTS, text: 'alpha', wholeWord: true });
    const found = collect({ type: 'find', bytes, query });
    expect(found[0]).toEqual({ type: 'searching' });
    const f = found[1]!;
    if (f.type !== 'found') throw new Error(JSON.stringify(f));
    expect(f.matches).toHaveLength(20);
    const ids = f.matches.slice(0, 2).map((m) => m.id);
    const done = collect({
      type: 'replace',
      file: file(bytes, 'A.pptx'),
      query,
      ids,
      replacement: 'omega',
    })[1]!;
    if (done.type !== 'replaced') throw new Error(JSON.stringify(done));
    expect(done.replaced).toBe(2);
    expect(done.download.name).toBe('A-replaced.pptx');
    ok(done.download.bytes);
  });

  it('reports a bad pattern as an error message', () => {
    const r = collect({ type: 'find', bytes: mixedDeck(), query: { text: '(', regex: true } });
    expect(r.at(-1)).toMatchObject({ type: 'error', code: 'INVALID_PATTERN' });
  });

  /** A fake worker that answers with `script` (or hangs after `searching`). */
  const fakeWorker = (script: 'answer' | 'hang' | 'crash') => {
    const w: FindWorkerLike & { terminated: boolean } = {
      terminated: false,
      onmessage: null,
      onerror: null,
      postMessage(msg) {
        setTimeout(() => {
          if (script === 'crash') return w.onerror?.({ message: 'boom' } as ErrorEvent);
          w.onmessage?.({ data: { type: 'searching' } } as MessageEvent);
          if (script === 'answer')
            handleFind(msg, (m) => w.onmessage?.({ data: m } as MessageEvent));
        }, 0);
      },
      terminate() {
        w.terminated = true;
      },
    };
    return w;
  };

  it('a search that runs too long is stopped and its worker terminated', async () => {
    const w = fakeWorker('hang');
    const p = runFind(
      { type: 'find', bytes: mixedDeck(), query: { text: 'a' } },
      { createWorker: () => w, searchLimitMs: 30 },
    );
    await expect(p).rejects.toMatchObject({ code: PATTERN_TOO_COMPLEX });
    expect(w.terminated).toBe(true);
  });

  it('answers, copies the input and terminates the worker', async () => {
    const w = fakeWorker('answer');
    const bytes = mixedDeck();
    const copy = bytes.slice();
    const r = await runFind(
      { type: 'find', bytes, query: { text: 'beta' } },
      { createWorker: () => w },
    );
    expect(r.type).toBe('found');
    expect(bytes).toEqual(copy);
    expect(w.terminated).toBe(true);
    const e = await runFind(
      { type: 'find', bytes, query: { text: '', regex: true } },
      { createWorker: () => fakeWorker('answer') },
    ).catch((x: unknown) => x);
    expect(e).toMatchObject({ code: 'INVALID_QUERY' });
  });

  it('a crashed worker or a silent open rejects', async () => {
    await expect(
      runFind(
        { type: 'find', bytes: mixedDeck(), query: { text: 'a' } },
        { createWorker: () => fakeWorker('crash') },
      ),
    ).rejects.toMatchObject({ code: 'WORKER_CRASHED' });
    const silent: FindWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage() {},
      terminate() {},
    };
    await expect(
      runFind(
        {
          type: 'replace',
          file: file(mixedDeck()),
          query: { text: 'a' },
          ids: [],
          replacement: 'b',
        },
        { createWorker: () => silent, openLimitMs: 20 },
      ),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
  });
});
