import en from 'dictionary-en';
import { loadDeck, openPackage, verifyPackage } from '@slidecraft/pptx-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runJob } from '@/features/file-tools/engine';
import type { EngineDeps } from '@/features/file-tools/engine';
import { problemFor } from '@/features/file-tools/messages';
import { A11Y_DEFAULTS, issuesByRule } from '@/features/check-tools/AccessibilityTool';
import { brandDefaults, brandReady, bySlide } from '@/features/check-tools/BrandTool';
import {
  BRAND_KIT_KEY,
  EMPTY_FORM,
  forgetBrandKit,
  formFromKit,
  kitFromForm,
  kitHasRules,
  loadBrandKit,
  saveBrandKit,
} from '@/features/check-tools/brand-kit';
import { brandReportMarkdown } from '@/features/check-tools/reports';
import { applyLabel, itemsByRule, SPELLING_DEFAULTS } from '@/features/check-tools/SpellingTool';
import { loadSpeller } from '@/features/check-tools/speller';
import { buildA11yDeck } from '../../../../packages/tools/test/helpers/a11y-deck';
import {
  buildOffBrandDeck,
  buildReferenceDeck,
} from '../../../../packages/tools/test/helpers/brand-deck';
import { buildSpellingDeck } from '../../../../packages/tools/test/helpers/spelling-deck';
import { enGB } from '../../../../packages/tools/test/helpers/speller';

const file = (bytes: Uint8Array, name = 'Deck.pptx') => ({ name, bytes });
const base = { codec: () => ({}), renderPdf: async () => [] } as unknown as EngineDeps;
const deps: EngineDeps = { ...base, speller: async () => enGB };
const ok = (bytes: Uint8Array) => {
  expect(verifyPackage(bytes).ok).toBe(true);
  return loadDeck(openPackage(bytes));
};

describe('accessibility job', () => {
  it('lists issues by rule, makes the safe fixes and names the file -accessible', async () => {
    const r = await runJob(
      { tool: 'a11y', file: file(buildA11yDeck(), 'Talk.pptx'), options: A11Y_DEFAULTS },
      base,
      () => {},
    );
    if (r.summary.tool !== 'a11y') throw new Error('wrong summary');
    expect(issuesByRule(r.summary.issues).map(([rule]) => rule)).toEqual([
      'alt-text',
      'missing-title',
      'duplicate-title',
      'reading-order',
      'small-text',
      'table-header',
      'link-text',
    ]);
    // languages (3), the table header and the faint text's colour
    expect(r.summary.report.fixed).toHaveLength(5);
    expect(r.summary.report.fixed.map((f) => f.reason)).toContain('contrast');
    expect(r.download?.name).toBe('Talk-accessible.pptx');
    expect(ok(r.download!.bytes).tableHeaderRow('s2-3')).toBe(true);
  });

  it('offers no download when nothing was fixed', async () => {
    const r = await runJob(
      {
        tool: 'a11y',
        file: file(buildA11yDeck()),
        options: { fixLanguage: false, fixTableHeaders: false, fixContrast: false },
      },
      base,
      () => {},
    );
    expect(r.download).toBeNull();
  });
});

describe('brand job', () => {
  it('checks against a reference deck and writes a Markdown report', async () => {
    const r = await runJob(
      {
        tool: 'brand',
        file: file(buildOffBrandDeck(), 'Sales.pptx'),
        kit: null,
        reference: file(buildReferenceDeck(), 'Brand.pptx'),
      },
      base,
      () => {},
    );
    if (r.summary.tool !== 'brand') throw new Error('wrong summary');
    expect(r.summary.from).toBe('reference');
    expect(r.summary.result.deviations).toHaveLength(7);
    expect(bySlide(r.summary.result.deviations).map(([s, l]) => [s, l.length])).toEqual([
      [0, 2],
      [1, 2],
      [2, 3],
    ]);
    expect(r.download?.name).toBe('Sales-brand-check.md');
    const md = new TextDecoder().decode(r.download!.bytes);
    expect(md).toContain('# Brand check: Sales.pptx');
    expect(md).toContain('- Slide 2: The logo is not on this slide');
  });

  it('checks against a brand kit, and needs one of the two', async () => {
    const r = await runJob(
      { tool: 'brand', file: file(buildOffBrandDeck()), kit: { fonts: ['Calibri'], colours: [] } },
      base,
      () => {},
    );
    if (r.summary.tool !== 'brand') throw new Error('wrong summary');
    expect(r.summary.from).toBe('kit');
    expect(r.summary.result.deviations.map((d) => d.rule)).toContain('theme-font');
    await expect(
      runJob({ tool: 'brand', file: file(buildOffBrandDeck()), kit: null }, base, () => {}),
    ).rejects.toMatchObject({ code: 'BRAND_KIT_MISSING' });
    expect(problemFor('BRAND_KIT_MISSING').title).toMatch(/brand/i);
  });

  it('writes an on-brand report', () => {
    const md = brandReportMarkdown(
      { deviations: [], slides: 2, slidesOnBrand: 2 },
      {
        fonts: ['Inter'],
        colours: ['112233'],
        logo: { hash: 'x', name: 'logo.png' },
        slideSize: { cx: 12192000, cy: 6858000 },
        sizes: { title: 40, body: 20 },
      },
      'A.pptx',
    );
    expect(md).toContain('On brand: no deviations on 2 slides.');
    expect(md).toContain('- Slide size: 13.33 × 7.50 in');
    expect(md).toContain('- Body size: 20 pt');
  });
});

describe('brand kit form and storage', () => {
  it('turns the form into a kit and back', () => {
    const form = {
      ...EMPTY_FORM,
      fonts: 'Inter, Georgia',
      colours: '#1a73e8; FBBC04\nnope',
      slideSize: '16:9' as const,
      title: '40',
      body: '',
    };
    const kit = kitFromForm(form);
    expect(kit).toEqual({
      fonts: ['Inter', 'Georgia'],
      colours: ['1A73E8', 'FBBC04'],
      slideSize: { cx: 12192000, cy: 6858000 },
      sizes: { title: 40 },
    });
    expect(formFromKit(kit)).toEqual({
      ...form,
      colours: '#1A73E8, #FBBC04',
      fonts: 'Inter, Georgia',
    });
    expect(kitHasRules(kitFromForm(EMPTY_FORM))).toBe(false);
    expect(
      formFromKit({ fonts: [], colours: [], slideSize: { cx: 9144000, cy: 6858000 } }).slideSize,
    ).toBe('4:3');
  });

  it('is ready with a reference deck or at least one rule', () => {
    const d = brandDefaults(null);
    expect(d.mode).toBe('reference');
    expect(brandReady(d)).toBe(false);
    expect(brandReady({ ...d, reference: file(new Uint8Array(1)) })).toBe(true);
    const kit = brandDefaults({ fonts: ['Inter'], colours: [] });
    expect(kit.mode).toBe('kit');
    expect(brandReady(kit)).toBe(true);
    expect(brandReady({ ...kit, form: { ...kit.form, fonts: '' } })).toBe(false);
  });

  it('saves to, reads from and forgets in storage, surviving blocked storage', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    expect(saveBrandKit({ fonts: ['Inter'], colours: ['FF0000'] }, storage)).toBe(true);
    expect(JSON.parse(mem.get(BRAND_KIT_KEY)!)).toEqual({ fonts: ['Inter'], colours: ['FF0000'] });
    expect(loadBrandKit(storage)).toEqual({ fonts: ['Inter'], colours: ['FF0000'] });
    mem.set(BRAND_KIT_KEY, '{broken');
    expect(loadBrandKit(storage)).toBeNull();
    forgetBrandKit(storage);
    expect(loadBrandKit(storage)).toBeNull();
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadBrandKit(blocked)).toBeNull();
    expect(saveBrandKit({ fonts: [], colours: [] }, blocked)).toBe(false);
    expect(() => forgetBrandKit(blocked)).not.toThrow();
    expect(loadBrandKit(null)).toBeNull();
    expect(saveBrandKit({ fonts: [], colours: [] }, null)).toBe(false);
  });
});

describe('spelling jobs', () => {
  it('checks with the dictionary, then applies one item and re-checks', async () => {
    const input = file(buildSpellingDeck(), 'Plan.pptx');
    const r = await runJob(
      { tool: 'spelling', file: input, options: SPELLING_DEFAULTS },
      deps,
      () => {},
    );
    if (r.summary.tool !== 'spelling') throw new Error('wrong summary');
    expect(r.summary.dictionary).toBe('en-GB');
    expect(r.download).toBeNull();
    const groups = itemsByRule(r.summary.result.items).map(([rule]) => rule);
    expect(groups[0]).toBe('spelling');
    const teh = r.summary.result.items.find((i) => i.text === 'Teh')!;
    expect(applyLabel(teh, teh.suggestions[0]!.label)).toBe('Change to “The”');
    const fixed = await runJob(
      {
        tool: 'spellFix',
        file: input,
        fix: teh.fix!,
        replacement: teh.suggestions[0]!.replacement,
      },
      deps,
      () => {},
    );
    if (fixed.summary.tool !== 'spellFix') throw new Error('wrong summary');
    expect(fixed.summary.replaced).toBe(1);
    expect(fixed.download?.name).toBe('Plan-checked.pptx');
    const again = await runJob(
      {
        tool: 'spelling',
        file: file(fixed.download!.bytes, 'Plan.pptx'),
        options: SPELLING_DEFAULTS,
      },
      deps,
      () => {},
    );
    if (again.summary.tool !== 'spelling') throw new Error('wrong summary');
    expect(again.summary.result.items.some((i) => i.text === 'Teh')).toBe(false);
  });

  it('falls back to consistency only when the dictionary cannot be loaded', async () => {
    const failing: EngineDeps = {
      ...base,
      speller: async () => {
        throw new Error('offline');
      },
    };
    const r = await runJob(
      { tool: 'spelling', file: file(buildSpellingDeck()), options: SPELLING_DEFAULTS },
      failing,
      () => {},
    );
    if (r.summary.tool !== 'spelling') throw new Error('wrong summary');
    expect(r.summary.dictionary).toBeNull();
    expect(r.summary.dictionaryNote).toMatch(/could not be loaded/);
    const off = await runJob(
      {
        tool: 'spelling',
        file: file(buildSpellingDeck()),
        options: { variant: 'en-US', dictionary: false },
      },
      base,
      () => {},
    );
    if (off.summary.tool !== 'spelling') throw new Error('wrong summary');
    expect(off.summary.dictionaryNote).toBeUndefined();
    expect(off.summary.result.spelling).toBe(false);
  });

  it('labels the double-space and multi-match buttons', () => {
    const item = {
      id: 'x',
      rule: 'double-space' as const,
      slide: 1,
      slides: [1],
      text: '2 double spaces',
      detail: '',
      occurrences: 2,
      suggestions: [],
      fix: null,
    };
    expect(applyLabel(item, 'one space')).toBe('Make all 2 one space');
    expect(applyLabel({ ...item, occurrences: 1 }, 'one space')).toBe('Make it one space');
    expect(applyLabel({ ...item, rule: 'mixed-spelling', occurrences: 3 }, 'colour')).toBe(
      'Change all 3 to “colour”',
    );
  });
});

describe('dictionary loader', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches the files from /dict once and builds a speller', async () => {
    const urls: string[] = [];
    const dec = new TextDecoder();
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return new Response(dec.decode(url.endsWith('.aff') ? en.aff : en.dic));
    });
    const s = await loadSpeller('en-US');
    expect(s.correct('color')).toBe(true);
    expect(await loadSpeller('en-US')).toBe(s);
    expect(urls).toEqual(['/dict/en-US.aff', '/dict/en-US.dic']);
  });

  it('retries after a failed load', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    await expect(loadSpeller('en-GB')).rejects.toThrow(/404/);
    vi.stubGlobal('fetch', async (url: string) => {
      const dec = new TextDecoder();
      return new Response(dec.decode(url.endsWith('.aff') ? en.aff : en.dic));
    });
    await expect(loadSpeller('en-GB')).resolves.toBeTruthy();
  });
});
