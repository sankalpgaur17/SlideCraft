import { describe, expect, it } from 'vitest';
import { verifyPackage } from '@slidecraft/pptx-core';
import { analyseCanvaExport, fixCanvaExport, splitStyledName } from '../src/index.js';
import { buildCanvaDeck } from './helpers/canva-deck.js';
import { reopen } from './helpers.js';

describe('splitStyledName', () => {
  it('splits bold/italic/regular styles and keeps other weights', () => {
    expect(splitStyledName('Montserrat Bold')).toEqual({
      family: 'Montserrat',
      bold: true,
      italic: false,
    });
    expect(splitStyledName('Lato-BoldItalic')).toEqual({
      family: 'Lato',
      bold: true,
      italic: true,
    });
    expect(splitStyledName('Open Sans Italic')).toEqual({
      family: 'Open Sans',
      bold: false,
      italic: true,
    });
    expect(splitStyledName('Roboto Regular')).toEqual({
      family: 'Roboto',
      bold: false,
      italic: false,
    });
    for (const name of [
      'Poppins SemiBold',
      'Poppins Semi Bold',
      'Montserrat Light Italic',
      'Inter',
      'Bold',
    ])
      expect(splitStyledName(name)).toBeNull();
  });
});

describe('analyseCanvaExport', () => {
  it('finds font names, line boxes, titles, tiles, word boxes and off-theme fonts', () => {
    const a = analyseCanvaExport(reopen(buildCanvaDeck()));
    expect(a.fontNames.map((f) => [f.name, f.family, f.bold, f.runs.length])).toEqual([
      ['Montserrat Bold', 'Montserrat', true, 1],
    ]);
    expect(a.merges.map((m) => m.ids)).toEqual([
      ['s1-3', 's1-4', 's1-5'],
      ['s4-3', 's4-4'],
    ]);
    expect(a.titles.map((t) => [t.shapeId, t.type, t.status])).toEqual([
      ['s1-2', 'title', 'promote'],
      ['s2-8', 'title', 'lowOnSlide'],
      ['s4-2', 'title', 'promote'],
    ]);
    expect(a.tiles).toEqual([{ slide: 2, ids: ['s2-2', 's2-3', 's2-4', 's2-5'] }]);
    expect(a.splitWords.map((w) => [w.ids, w.text])).toEqual([[['s2-6', 's2-7'], 'Hello world']]);
    expect(a.noTitleLayout).toEqual([3]);
    expect(a.offThemeFonts).toEqual(['Montserrat', 'Open Sans', 'Poppins SemiBold']);
  });

  it('skips parts that are switched off', () => {
    const a = analyseCanvaExport(reopen(buildCanvaDeck()), {
      fontNames: false,
      mergeLines: false,
      titles: false,
    });
    expect([a.fontNames, a.merges, a.titles]).toEqual([[], [], []]);
    expect(a.offThemeFonts).toContain('Montserrat Bold');
  });
});

describe('fixCanvaExport', () => {
  const input = buildCanvaDeck();
  const r = fixCanvaExport(input);
  const out = reopen(r.bytes);

  it('renames styled fonts, merges line boxes and sets titles; verified', () => {
    expect(verifyPackage(r.bytes).ok).toBe(true);
    expect(r.verify.ok).toBe(true);
    const head = out.resolveRun('s1-2/p0/r0');
    expect([head.fonts.latin.value, head.bold.value]).toEqual(['Montserrat', true]);
    expect(out.getShape('s1-2').placeholder?.type).toBe('title');
    expect(head.size.value).toBe(44);
    expect(out.slides[0]!.shapes.map((s) => s.id)).toEqual(['s1-2', 's1-3']);
    expect(out.getShape('s1-3').paragraphs.map((p) => p.runs[0]!.text)).toEqual([
      'Revenue grew 12% to ₹4.5 crore',
      'Two new offices opened',
      'Hiring plan on track',
    ]);
    expect(out.resolveShape('s1-3').bounds.value).toEqual({
      x: 600000,
      y: 2000000,
      cx: 6000000,
      cy: 990000,
    });
    expect(r.report.fixed.map((f) => [f.id, f.reason])).toEqual([
      ['s1-2/p0/r0', 'fontName'],
      ['s1-3', 'linesMerged'],
      ['s1-2', 'titleSet'],
    ]);
    expect(r.report.fixed[0]!.detail).toBe('Montserrat Bold → Montserrat, bold (1 text run)');
  });

  it('leaves for review what would change the look, tiles, word boxes and low text', () => {
    expect(r.report.unsure.map((u) => [u.id, u.reason])).toEqual([
      ['s4-3', 'mergeChangesLook'],
      ['s2-8', 'lowOnSlide'],
      ['s4-2', 'titleChangesLook'],
      ['s2-2', 'tiledImage'],
      ['s2-6', 'splitWords'],
    ]);
    expect(out.slides[3]!.shapes).toHaveLength(3);
    expect(out.getShape('s4-2').placeholder).toBeNull();
    expect(r.report.kept.map((k) => [k.id, k.reason])).toEqual([['slide:3', 'noTitleLayout']]);
    expect(r.offThemeFonts).toEqual(['Montserrat', 'Open Sans', 'Poppins SemiBold']);
    expect(r.report.notes[0]).toMatch(
      /^Fonts outside the theme: Montserrat, Open Sans, Poppins SemiBold\. Use Fix fonts/,
    );
  });

  it('never changes the input and does nothing when everything is switched off', () => {
    const copy = buildCanvaDeck();
    expect(Buffer.from(input).equals(Buffer.from(copy))).toBe(true);
    const none = fixCanvaExport(input, { fontNames: false, mergeLines: false, titles: false });
    expect(none.changes).toEqual([]);
  });
});
