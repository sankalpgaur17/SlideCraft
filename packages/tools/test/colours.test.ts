import { describe, expect, it } from 'vitest';
import {
  analyseColours,
  COLOUR_PALETTES,
  fixColours,
  planColours,
  ToolError,
} from '../src/index.js';
import { bytesOf, deckOf, para, reopen, run, runIdOf, shapeAt, table, titlePh } from './helpers.js';

const fillOf = (hex: string): string => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
const coloured = (t: string, hex: string, attrs = ''): string => run(t, attrs, fillOf(hex));
const PIC =
  '<p:pic><p:nvPicPr><p:cNvPr id="80" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>' +
  '<p:blipFill><a:blip/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
  `<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm><a:ln w="12700">${fillOf('4573C2')}</a:ln></p:spPr></p:pic>`;
const GROUP =
  '<p:grpSp><p:nvGrpSpPr><p:cNvPr id="90" name="Logo group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
  shapeAt(91, { x: 0, y: 6000000, cx: 100000, cy: 100000 }, { extra: fillOf('4472C5') }) +
  '</p:grpSp>';

const deckBytes = (): Uint8Array =>
  bytesOf([
    titlePh(para(coloured('Results', '4573C2'))) +
      shapeAt(
        20,
        { x: 500000, y: 1500000, cx: 3000000, cy: 1000000 },
        {
          extra: fillOf('EE7E30') + `<a:ln w="12700">${fillOf('71AE48')}</a:ln>`,
          paras: para(coloured('On orange', 'FFFFFF')),
        },
      ) +
      shapeAt(
        21,
        { x: 500000, y: 3000000, cx: 6000000, cy: 1000000 },
        {
          paras: para(
            coloured('Black text', '000000') +
              coloured(' magenta', 'FF00FF') +
              coloured(' pale blue', '5A98D0', ' sz="1200"'),
          ),
        },
      ) +
      table(30, [para(coloured('Cell blue', '4573C2'))]) +
      PIC +
      GROUP,
  ]);

const colourIn = (bytes: Uint8Array, text: string) => {
  const deck = reopen(bytes);
  return deck.resolveRun(runIdOf(deck, text)).colour.value!;
};

describe('analyseColours', () => {
  it('classifies literal colours against the nearest theme colour', () => {
    const deck = deckOf([
      titlePh(para(coloured('Results', '4573C2'))) +
        shapeAt(21, { x: 0, y: 0, cx: 100, cy: 100 }, { paras: para(coloured('M', 'FF00FF')) }) +
        PIC +
        GROUP,
    ]);
    const a = analyseColours(deck);
    expect(a.candidates.map((c) => [c.text, c.target.kind, c.status, c.reason])).toEqual([
      ['Results', 'runText', 'map', null],
      ['M', 'runText', 'unsure', 'offPalette'],
      ['Shape 91', 'shapeFill', 'unsure', 'inGroup'],
    ]);
    expect(a.candidates[0]!.nearest).toMatchObject({
      slot: 'accent1',
      scheme: 'accent1',
      rgb: '4472C4',
    });
    expect(() => analyseColours(deck, { threshold: -1 })).toThrow(ToolError);
  });

  it('names dk1/lt1 through the colour map (tx1/bg1)', () => {
    const deck = deckOf([titlePh(para(coloured('Navy', '45556B')))]);
    expect(analyseColours(deck).candidates[0]!.nearest).toMatchObject({
      slot: 'dk2',
      scheme: 'tx2',
    });
  });
});

describe('fixColours', () => {
  it('maps near-theme colours, keeps neutrals, skips worse contrast, never touches pictures', () => {
    const input = deckBytes();
    const copy = input.slice();
    const result = fixColours(input);
    expect(input).toEqual(copy);
    expect(result.verify.ok).toBe(true);
    const out = reopen(result.bytes);
    const results = colourIn(result.bytes, 'Results');
    expect(results).toMatchObject({ rgb: '4472C4', ref: { kind: 'scheme', name: 'accent1' } });
    expect(colourIn(result.bytes, 'Cell blue').ref).toEqual({ kind: 'scheme', name: 'accent1' });
    expect(colourIn(result.bytes, ' pale blue').rgb).toBe('5A98D0');
    expect(colourIn(result.bytes, ' magenta').rgb).toBe('FF00FF');
    const box = out.resolveShape('s1-20');
    expect(box.fill.value).toMatchObject({ type: 'solid', colour: { ref: { name: 'accent2' } } });
    expect(box.outline.value!.fill).toMatchObject({ colour: { ref: { name: 'accent6' } } });
    expect(out.resolveShape('s1-80').outline.value!.fill).toMatchObject({
      colour: { rgb: '4573C2' },
    });
    const r = result.report;
    expect(r.fixed.map((f) => [f.text, f.reason])).toEqual([
      ['Results', 'runText'],
      ['Shape 20', 'shapeFill'],
      ['Shape 20', 'shapeLine'],
      ['Cell blue', 'runText'],
    ]);
    expect(r.fixed[0]!.detail).toBe('Text colour #4573C2 → theme colour accent1 (#4472C4)');
    expect(r.kept.map((k) => [k.text, k.reason])).toEqual([
      ['On orange', 'neutral'],
      ['Black text', 'neutral'],
      ['pale blue', 'contrast'],
    ]);
    expect(r.unsure.map((u) => [u.text, u.reason])).toEqual([
      ['magenta', 'offPalette'],
      ['Shape 91', 'inGroup'],
    ]);
    expect(r.unsure[0]!.signals).toMatchObject({ rgb: 'FF00FF' });
  });

  it('is idempotent', () => {
    const first = fixColours(deckBytes(), { palette: 'ocean' });
    const second = fixColours(first.bytes, { palette: 'ocean' });
    expect(second.changes).toEqual([]);
    expect(second.report.fixed).toEqual([]);
  });

  it('maps colours that only sit near a new palette accent in the same run', () => {
    const bytes = bytesOf([
      titlePh(para(coloured('Results', '4573C2'))) +
        shapeAt(
          21,
          { x: 500000, y: 3000000, cx: 6000000, cy: 1000000 },
          { paras: para(coloured('Amber note', 'CB6903')) },
        ),
    ]);
    const first = fixColours(bytes, { palette: 'ocean' });
    expect(first.verify.ok).toBe(true);
    expect(colourIn(first.bytes, 'Amber note').ref.kind).toBe('scheme');
    const second = fixColours(first.bytes, { palette: 'ocean' });
    expect(second.changes).toEqual([]);
  });

  it('swaps the theme palette (preset or custom) and verifies theme references', () => {
    const ocean = COLOUR_PALETTES.find((p) => p.id === 'ocean')!;
    expect(COLOUR_PALETTES).toHaveLength(8);
    const result = fixColours(deckBytes(), { palette: 'ocean' });
    expect(result.verify.ok).toBe(true);
    expect(colourIn(result.bytes, 'Results').rgb).toBe(ocean.accents[0]);
    expect(result.report.fixed.at(-1)).toMatchObject({ id: 'theme', reason: 'palette', slide: 0 });
    const custom = fixColours(deckBytes(), {
      map: false,
      palette: { accents: ['111111', '222222', '333333', '444444', '555555', 'abcdef'] },
    });
    expect(custom.verify.ok).toBe(true);
    expect(custom.report.fixed.map((f) => f.reason)).toEqual(['palette']);
    expect(custom.report.unsure).toEqual([]);
    expect(colourIn(custom.bytes, 'Results').rgb).toBe('4573C2');
  });

  it('rejects unknown palettes and bad custom colours', () => {
    expect(() => fixColours(deckBytes(), { palette: 'neon' })).toThrow(ToolError);
    expect(() => fixColours(deckBytes(), { palette: { accents: ['123456'] } })).toThrow(
      /six RRGGBB/,
    );
  });

  it('skips a fill change that would make its text harder to read', () => {
    // dark text on a fill near accent4 (FFC000): the darker theme yellow lowers contrast below 4.5
    const deck = deckOf([
      shapeAt(
        20,
        { x: 0, y: 0, cx: 3000000, cy: 1000000 },
        { extra: fillOf('FFD040'), paras: para(coloured('Label', '7F7F7F')) },
      ),
    ]);
    const plan = planColours(deck, analyseColours(deck));
    expect(plan.skipped.map((c) => c.target.kind)).toEqual(['shapeFill']);
    expect(plan.ops).toEqual([]);
  });

  it('leaves text on an unknown backdrop (a picture) for review', () => {
    const pic =
      '<p:pic><p:nvPicPr><p:cNvPr id="70" name="Photo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>' +
      '<p:blipFill><a:blip/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
      '<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9000000" cy="6000000"/></a:xfrm></p:spPr></p:pic>';
    const input = bytesOf([
      pic +
        shapeAt(
          21,
          { x: 500000, y: 500000, cx: 3000000, cy: 1000000 },
          { paras: para(coloured('On photo', '4573C2')) },
        ),
    ]);
    const result = fixColours(input);
    expect(colourIn(result.bytes, 'On photo').rgb).toBe('4573C2');
    expect(result.report.fixed).toEqual([]);
    expect(result.report.unsure.map((u) => [u.text, u.reason])).toEqual([
      ['On photo', 'unknownBackdrop'],
    ]);
  });

  it('skips a fill change that would make a text box lying over it harder to read', () => {
    const under = shapeAt(
      20,
      { x: 0, y: 0, cx: 6000000, cy: 3000000 },
      { extra: fillOf('FFD040') },
    );
    const label = shapeAt(
      21,
      { x: 500000, y: 500000, cx: 3000000, cy: 1000000 },
      { paras: para(coloured('Label', '7F7F7F')) },
    );
    const deck = deckOf([under + label]);
    const plan = planColours(deck, analyseColours(deck));
    expect(plan.skipped.map((c) => [c.target.kind, c.shapeId])).toEqual([['shapeFill', 's1-20']]);
    expect(plan.ops).toEqual([]);
    // the same text box hidden behind a covering white panel does not hold the fill back
    const panel = shapeAt(
      22,
      { x: 400000, y: 400000, cx: 3500000, cy: 1500000 },
      { extra: fillOf('FFFFFF') },
    );
    const deck2 = deckOf([under + panel + label]);
    // the label now sits on the panel, which is drawn above the yellow fill
    const plan2 = planColours(deck2, analyseColours(deck2));
    expect(plan2.skipped).toEqual([]);
    expect(plan2.mapped.map((c) => c.shapeId)).toEqual(['s1-20']);
  });
});
