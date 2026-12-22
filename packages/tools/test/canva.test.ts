import { describe, expect, it } from 'vitest';
import { verifyPackage } from '@slidecraft/pptx-core';
import { analyseCanvaExport, fixCanvaExport, splitStyledName } from '../src/index.js';
import { patch } from '../../pptx-core/test/helpers/opc-patch.js';
import { timing } from '../../pptx-core/test/helpers/structure-decks.js';
import { buildCanvaDeck, canvaBox } from './helpers/canva-deck.js';
import { DEFAULT_LAYOUT } from '../../pptx-core/test/helpers/deck-builder.js';
import { buildDeck, reopen, slideXml } from './helpers.js';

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
  // a copy taken before the fix (rebuilding the deck later is not byte-equal: zip timestamps)
  const before = input.slice();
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
    expect(Buffer.from(input).equals(Buffer.from(before))).toBe(true);
    const none = fixCanvaExport(input, { fontNames: false, mergeLines: false, titles: false });
    expect(none.changes).toEqual([]);
  });
});

describe('fixCanvaExport line boxes that must not be merged', () => {
  const YELLOW = '<a:solidFill><a:srgbClr val="FFFF00"/></a:solidFill>';
  const line = (id: number, y: number, text: string, o: Parameters<typeof canvaBox>[6] = {}) =>
    canvaBox(id, 600000, y, [text], 'Open Sans', 1800, { cy: 300000, ...o });
  const run = (body: string, extra = '') => {
    const input = buildDeck({
      slides: [{ xml: slideXml(body).replace('</p:sld>', `${extra}</p:sld>`) }],
    });
    const r = fixCanvaExport(input, { fontNames: false, titles: false });
    expect(r.verify.ok).toBe(true);
    return { r, out: reopen(r.bytes) };
  };
  const reasons = (r: ReturnType<typeof fixCanvaExport>) =>
    r.report.unsure.map((u) => [u.id, u.reason]);

  it('merges plain lines that are one line apart', () => {
    const { r, out } = run(line(2, 1000000, 'Line one') + line(3, 1300000, 'Line two'));
    expect(r.report.fixed.map((f) => f.reason)).toEqual(['linesMerged']);
    expect(out.slides[0]!.shapes).toHaveLength(1);
  });

  it('leaves boxes with different fills or outlines for review (no strip lost or spread)', () => {
    const strip = line(3, 1300000, 'Line two').replace('<a:noFill/>', YELLOW);
    for (const body of [
      line(2, 1000000, 'Line one') + strip,
      line(2, 1000000, 'Line one').replace('<a:noFill/>', YELLOW) + line(3, 1300000, 'Line two'),
      line(2, 1000000, 'Line one').replace(
        '<a:noFill/>',
        '<a:noFill/><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>',
      ) + line(3, 1300000, 'Line two'),
    ]) {
      const { r, out } = run(body);
      expect(reasons(r)).toEqual([['s1-2', 'mergeBoxesDiffer']]);
      expect(r.report.fixed).toEqual([]);
      expect(out.slides[0]!.shapes).toHaveLength(2);
    }
    const { out } = run(line(2, 1000000, 'Line one') + strip);
    expect(out.resolveShape('s1-3').fill.value).toMatchObject({ type: 'solid' });
  });

  it('leaves boxes that would lose alt text for review', () => {
    const alt = line(3, 1300000, 'Line two').replace(
      'name="TextBox 3"/>',
      'name="TextBox 3" descr="Tagline"/>',
    );
    const { r } = run(line(2, 1000000, 'Line one') + alt);
    expect(reasons(r)).toEqual([['s1-2', 'mergeBoxesDiffer']]);
    expect(r.report.unsure[0]!.detail).toMatch(/alt text or link/);
  });

  it('leaves lines of different widths, odd spacing, animation or a shape between for review', () => {
    expect(
      reasons(run(line(2, 1000000, 'Line one') + line(3, 1300000, 'Two', { cx: 3000000 })).r),
    ).toEqual([['s1-2', 'mergeWidths']]);
    // wrap="none": widths do not matter
    const noWrap = (s: string) => s.replace('wrap="square"', 'wrap="none"');
    expect(
      run(noWrap(line(2, 1000000, 'Line one')) + noWrap(line(3, 1300000, 'Two', { cx: 3000000 }))).r
        .report.fixed,
    ).toHaveLength(1);
    // 18 pt lines 0.55 in apart: more than one line, merged they would move up
    expect(
      reasons(
        run(
          line(2, 1000000, 'Line one', { cy: 400000 }) +
            line(3, 1500000, 'Line two', { cy: 400000 }),
        ).r,
      ),
    ).toEqual([['s1-2', 'mergeLineSpacing']]);
    expect(
      reasons(run(line(2, 1000000, 'Line one') + line(3, 1300000, 'Line two'), timing([2])).r),
    ).toEqual([['s1-2', 'mergeAnimated']]);
    const bar =
      '<p:sp><p:nvSpPr><p:cNvPr id="9" name="Bar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="600000" y="1250000"/><a:ext cx="6000000" cy="100000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></p:spPr></p:sp>';
    expect(
      reasons(run(line(2, 1000000, 'Line one') + bar + line(3, 1300000, 'Line two')).r),
    ).toEqual([['s1-2', 'mergeCovered']]);
    // a shape between them in z-order that does not overlap is fine
    expect(
      run(
        line(2, 1000000, 'Line one') +
          bar.replace('y="1250000"', 'y="5000000"') +
          line(3, 1300000, 'Line two'),
      ).r.report.fixed,
    ).toHaveLength(1);
  });
});

describe('fixCanvaExport embedded fonts', () => {
  it('leaves a styled font name that is embedded under that name for review', () => {
    const input = patch(buildCanvaDeck())
      .replace(
        'ppt/presentation.xml',
        '</p:sldIdLst>',
        '</p:sldIdLst><p:embeddedFontLst><p:embeddedFont><p:font typeface="Montserrat Bold"/></p:embeddedFont></p:embeddedFontLst>',
      )
      .bytes();
    expect(reopen(input).embeddedFonts()).toEqual(['Montserrat Bold']);
    const r = fixCanvaExport(input);
    expect(r.verify.ok).toBe(true);
    expect(r.report.fixed.map((f) => f.reason)).not.toContain('fontName');
    const u = r.report.unsure.find((x) => x.reason === 'fontNameEmbedded')!;
    expect([u.id, u.text]).toEqual(['s1-2/p0/r0', 'Montserrat Bold']);
    expect(reopen(r.bytes).resolveRun('s1-2/p0/r0').fonts.latin.value).toBe('Montserrat Bold');
    expect(r.offThemeFonts).toContain('Montserrat Bold');
  });
});

describe('fixCanvaExport title promotion keeps letter spacing and text effects', () => {
  const layoutWith = (defRPr: string) =>
    DEFAULT_LAYOUT.replace(
      '<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>',
      `<p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle><a:lvl1pPr>${defRPr}</a:lvl1pPr></a:lstStyle>`,
    );
  const deckWith = (layout: string) =>
    buildDeck({
      layouts: [layout],
      slides: [
        {
          xml: slideXml(
            canvaBox(2, 600000, 400000, ['Quarterly Review', ''], 'Open Sans', 4000, {
              cy: 1400000,
            }),
          ),
        },
      ],
    });

  it('pins character spacing the title style would change', () => {
    const input = deckWith(layoutWith('<a:defRPr spc="-100"/>'));
    const r = fixCanvaExport(input);
    expect(r.verify.ok).toBe(true);
    expect(r.report.fixed.map((f) => f.reason)).toEqual(['titleSet']);
    const out = reopen(r.bytes);
    expect(out.resolveRun('s1-2/p0/r0').charSpacing.value).toBe(0);
    // the end marks keep their size (not the title's 44 pt)
    expect(out.endParagraphSize('s1-2/p1').value).toBe(
      reopen(input).endParagraphSize('s1-2/p1').value,
    );
  });

  it('does not promote when the title style adds an outline to the text', () => {
    const input = deckWith(
      layoutWith(
        '<a:defRPr><a:ln w="12700"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln></a:defRPr>',
      ),
    );
    const r = fixCanvaExport(input);
    expect(r.report.unsure.map((u) => u.reason)).toEqual(['titleChangesLook']);
    expect(reopen(r.bytes).getShape('s1-2').placeholder).toBeNull();
  });
});

describe('per-word exports', () => {
  /** Two rows of per-word boxes, the second row right under the first (one word each). */
  const wordRows = () => {
    const row = (y: number, id: number, words: string[]) =>
      words.map((w, i) =>
        canvaBox(id + i, 600000 + i * 800000, y, [w], 'Open Sans', 2000, { cx: 700000 }),
      );
    const xml =
      row(1500000, 2, ['Hello', 'big', 'world']).join('') +
      row(1830000, 5, ['and', 'all', 'friends']).join('');
    return buildDeck({ slides: [{ xml: slideXml(xml) }] });
  };

  it('never merges the words of different rows into one box or makes one word the title', () => {
    const a = analyseCanvaExport(reopen(wordRows()));
    expect(a.merges).toEqual([]);
    expect(a.splitWords.map((w) => w.ids)).toEqual([
      ['s1-2', 's1-3', 's1-4'],
      ['s1-5', 's1-6', 's1-7'],
    ]);
    expect(
      a.titles.every((t) => !['s1-2', 's1-3', 's1-4', 's1-5', 's1-6', 's1-7'].includes(t.shapeId)),
    ).toBe(true);
    const r = fixCanvaExport(wordRows());
    expect(r.report.fixed.map((f) => f.reason)).toEqual([]);
    expect(r.report.unsure.map((u) => u.reason)).toEqual(['splitWords', 'splitWords']);
  });
});
