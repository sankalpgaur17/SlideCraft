import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { describe, expect, it } from 'vitest';
import { footerOptions, outName, runJob } from '@/features/file-tools/engine';
import type { EngineDeps } from '@/features/file-tools/engine';
import { problemFor } from '@/features/file-tools/messages';
import type { ToolJob } from '@/features/file-tools/protocol';
import { footerReady, FOOTER_DEFAULTS } from '@/features/fix-tools/FooterTool';
import { FONT_SIZE_DEFAULTS } from '@/features/fix-tools/FontSizesTool';
import { PRO_DEFAULTS } from '@/features/fix-tools/ProfessionalTool';
import { buildMessyDeck } from '../../../../packages/tools/test/helpers/messy-deck';
import { buildImageDeck } from '../../../../packages/tools/test/helpers/image-deck';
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
    expect(r.summary.report.steps).toHaveLength(10);
    expect(labels[0]).toBe('Step 1 of 10: Fonts…');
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
    expect(problemFor('INVALID_QUERY', 'Bad pattern').detail).toBe('Bad pattern');
    expect(problemFor('INVALID_PATTERN').title).toBe('Check the pattern');
    expect(problemFor('RECHECK_FAILED').title).toBe('We stopped to keep your deck safe');
  });
});
