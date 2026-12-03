import { describe, expect, it } from 'vitest';
import { beginEdit, ErrorCode, loadDeck, openPackage, verifyEdit } from '@slidecraft/pptx-core';
import {
  makeProfessional,
  PRO_STEP_LABELS,
  PRO_STEPS,
  ToolError,
  ToolErrorCode,
  unionExpectations,
} from '../src/index.js';
import type { ProStep } from '../src/index.js';
import { buildMessyDeck, MESSY_TEXT } from './helpers/messy-deck.js';
import { reopen, runIdOf } from './helpers.js';

const W = 12192000;

describe('make it professional', { timeout: 60_000 }, () => {
  it('runs every step in order on a messy deck with a per-step report', async () => {
    const input = buildMessyDeck();
    const copy = input.slice();
    const progress: Array<ProStep | null> = [];
    const r = await makeProfessional(input, { onProgress: (_, __, s) => progress.push(s) });
    expect(input).toEqual(copy);
    expect(r.verify.ok).toBe(true);
    expect(progress).toEqual([...PRO_STEPS, null]);
    expect(r.report.steps.map((s) => s.tool)).toEqual([...PRO_STEPS]);
    expect(r.report.steps.every((s) => s.status === 'done')).toBe(true);
    const step = (t: ProStep) => r.report.steps.find((s) => s.tool === t)!;
    const reasons = (t: ProStep) => step(t).fixed.map((f) => `${f.id}:${f.reason}`);

    expect(reasons('fonts')).toContain('s1-2/p0/r0:heading');
    expect(reasons('fontSizes')).toEqual(
      expect.arrayContaining(['s1-2/p0:title', 's1-3/p0:body1']),
    );
    expect(reasons('colours')).toEqual(['s1-3/p1/r0:runText']);
    expect(reasons('alignment')).toEqual(expect.arrayContaining(['s2-5:moved', 's2-6:moved']));
    expect(reasons('stretchedImages')).toEqual(['s3-4:aspectRestored']);
    expect(reasons('emptyPlaceholders')).toEqual(['s2-3:removed']);
    expect(reasons('offSlide')).toEqual([]);
    expect(step('offSlide').unsure.map((u) => `${u.id}:${u.reason}`)).toEqual([
      's2-7:offSlide',
      expect.stringMatching(/:overlap$/),
    ]);
    expect(reasons('slideNumbers')).toEqual(['slide:2:added', 'slide:3:added']);

    const t = r.report.totals;
    expect(t.fixed).toBe(r.report.steps.reduce((n, s) => n + s.fixed.length, 0));
    expect(t.unsure).toBeGreaterThan(0);
    expect(t.failed).toBe(0);

    const deck = reopen(r.bytes);
    expect(deck.slides[1]!.shapes.some((s) => s.id === 's2-3')).toBe(false);
    // a shape parked off the slide stays there (often deliberate): listed for review
    expect(deck.resolveShape('s2-7').bounds.value!.x).toBeGreaterThanOrEqual(W);
    expect(deck.resolveRun(runIdOf(deck, MESSY_TEXT.title1)).effectiveFont.value).toBe(
      'Calibri Light',
    );
    expect(deck.resolveRun(runIdOf(deck, MESSY_TEXT.revenue)).size.value).toBe(20);
    expect(deck.slides.map((s) => s.shapes.some((x) => x.placeholder?.type === 'sldNum'))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('is stable: a second run changes nothing', async () => {
    const once = await makeProfessional(buildMessyDeck());
    const twice = await makeProfessional(once.bytes);
    expect(twice.report.steps.filter((s) => s.changes > 0).map((s) => s.tool)).toEqual([]);
  });

  it('honours step switches and the font choice', async () => {
    const r = await makeProfessional(buildMessyDeck(), {
      steps: { colours: false, slideNumbers: false, emptyPlaceholders: false },
      fonts: { heading: 'Georgia', body: 'Verdana' },
    });
    const status = Object.fromEntries(r.report.steps.map((s) => [s.tool, s.status]));
    expect(status).toMatchObject({ colours: 'off', slideNumbers: 'off', emptyPlaceholders: 'off' });
    expect(status.fonts).toBe('done');
    const deck = reopen(r.bytes);
    expect(deck.resolveRun(runIdOf(deck, MESSY_TEXT.title1)).effectiveFont.value).toBe('Georgia');
    expect(deck.slides[1]!.shapes.some((s) => s.id === 's2-3')).toBe(true);
    expect(deck.resolveRun('s1-3/p1/r0').colour.value?.ref).toEqual({
      kind: 'srgb',
      value: '4070C0',
    });
    expect(deck.slides[1]!.shapes.some((s) => s.placeholder?.type === 'sldNum')).toBe(false);
  });

  it('adds no slide numbers when no slide has one', async () => {
    const r = await makeProfessional(buildMessyDeck({ slideNumber: false }), {
      steps: { fonts: false },
    });
    const s = r.report.steps.find((x) => x.tool === 'slideNumbers')!;
    expect(s.changes).toBe(0);
    expect(s.notes).toEqual(['No slide has a slide number, so none were added']);
    expect(r.report.steps[0]!.status).toBe('off');
  });

  it('rejects bad options', async () => {
    const off = Object.fromEntries(PRO_STEPS.map((s) => [s, false]));
    await expect(makeProfessional(buildMessyDeck(), { steps: off })).rejects.toMatchObject({
      code: ToolErrorCode.INVALID_OPTION,
    });
    await expect(
      makeProfessional(buildMessyDeck(), { steps: { nope: true } as never }),
    ).rejects.toBeInstanceOf(ToolError);
    await expect(
      makeProfessional(buildMessyDeck(), { steps: { fonts: 'yes' } as never }),
    ).rejects.toBeInstanceOf(ToolError);
    await expect(
      makeProfessional(buildMessyDeck(), { fonts: { heading: '' } }),
    ).resolves.toMatchObject({
      report: { totals: { failed: 1 } },
    });
    await expect(makeProfessional(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({
      code: ErrorCode.NOT_ZIP,
    });
  });

  it('a failing step is skipped and reported; the rest still run', async () => {
    const r = await makeProfessional(buildMessyDeck(), { fonts: { heading: '' } });
    const fonts = r.report.steps[0]!;
    expect(fonts.status).toBe('failed');
    expect(fonts.notes[0]).toMatch(/^This step was skipped: INVALID_CHOICE/);
    expect(r.report.steps.slice(1).every((s) => s.status === 'done')).toBe(true);
    expect(r.verify.ok).toBe(true);
    const deck = reopen(r.bytes);
    expect(deck.resolveRun(runIdOf(deck, MESSY_TEXT.title1)).effectiveFont.value).toBe(
      'Comic Sans MS',
    );
  });

  it('has a label for every step', () => {
    expect(Object.keys(PRO_STEP_LABELS)).toEqual([...PRO_STEPS]);
  });
});

describe('unionExpectations', () => {
  it('merges allowances and still catches undeclared changes', () => {
    const input = buildMessyDeck();
    const deck = loadDeck(openPackage(input));
    const edit = beginEdit(deck);
    edit.apply([{ op: 'setShapeBounds', id: 's2-4', x: 100 }]);
    edit.apply([{ op: 'setFontSize', target: { kind: 'run', id: 's2-5/p0/r0' }, size: 30 }]);
    const out = edit.write();
    const slides = (p: string) => p.startsWith('/ppt/slides/');
    const bounds = unionExpectations([
      { allowedParts: slides, expectedBounds: new Map([['s2-4', { x: 50 }]]) },
      { allowedParts: () => false, expectedBounds: new Map([['s2-4', { x: 100 }]]) },
    ]);
    // the size change is not declared
    expect(verifyEdit(input, out, bounds).ok).toBe(false);
    const both = unionExpectations([
      bounds,
      { allowedParts: () => false, expectedSizes: new Map([['s2-5/p0/r0', 30]]) },
    ]);
    expect(verifyEdit(input, out, both).ok).toBe(true);
    expect(both.expectedBounds?.get('s2-4')).toEqual({ x: 100 });
  });

  it('combines deletions, footer slides, theme and part allowances', () => {
    const u = unionExpectations([
      {
        allowedParts: (p) => p === 'a',
        deletedShapes: new Set(['s1-2']),
        footerMayChange: (i) => i === 1,
        partMayGo: (p) => p === 'm1',
        expectedFonts: new Map([['r', { latin: 'A' }]]),
      },
      {
        allowedParts: (p) => p === 'b',
        deletedShapes: new Set(['s2-3']),
        footerMayChange: (i) => i === 3,
        themeColoursChanged: true,
        expectedFonts: new Map([['r', { eastAsian: 'B' }]]),
      },
    ]);
    expect(['a', 'b', 'c'].map(u.allowedParts)).toEqual([true, true, false]);
    expect(u.deletedShapes).toEqual(new Set(['s1-2', 's2-3']));
    expect([1, 2, 3].map((i) => u.footerMayChange!(i))).toEqual([true, false, true]);
    expect(u.partMayGo!('m1')).toBe(true);
    expect(u.themeColoursChanged).toBe(true);
    expect(u.expectedFonts!.get('r')).toEqual({ latin: 'A', eastAsian: 'B' });
    expect(unionExpectations([])).toEqual({ allowedParts: expect.any(Function) });
    // footer kinds: the union when every footer step declares them, else unrestricted
    const f = (types?: Set<'sldNum' | 'ftr' | 'dt'>) => ({
      allowedParts: () => false,
      footerMayChange: () => true,
      ...(types ? { footerTypes: types } : {}),
    });
    expect(unionExpectations([f(new Set(['sldNum'])), f(new Set(['dt']))]).footerTypes).toEqual(
      new Set(['sldNum', 'dt']),
    );
    expect(unionExpectations([f(new Set(['sldNum'])), f()]).footerTypes).toBeUndefined();
    expect(unionExpectations([f(new Set(['sldNum']))]).footerTypes).toEqual(new Set(['sldNum']));
  });
});
