import { describe, expect, it } from 'vitest';
import { analyseFonts } from '../src/index.js';
import type { FontAnalysis, RunFontInfo } from '../src/index.js';
import { bodyPh, box, deckOf, latin, para, run, runIdOf, titlePh, words } from './helpers.js';

const SZ18 = ' sz="1800"';
const body18 = bodyPh(para(run(`${words(20, 'body')}.`, SZ18)));
const infoOf = (a: FontAnalysis, id: string): RunFontInfo => a.runs.find((r) => r.runId === id)!;

describe('analyseFonts roles', () => {
  it('a title placeholder is a heading', () => {
    const deck = deckOf([titlePh(para(run('Quarterly results'))) + body18]);
    const a = analyseFonts(deck);
    const t = infoOf(a, runIdOf(deck, 'Quarterly results'));
    expect(t.role).toBe('heading');
    expect(t.signals.titlePlaceholder).toBe(true);
    expect(t.slot).toBe('latin');
    expect(t.font).toBe('Calibri Light');
  });

  it('a 40 pt bold 4-word line in a text box on an 18 pt slide is a heading', () => {
    const deck = deckOf([body18 + box(para(run('Big bold four words', ' sz="4000" b="1"')))]);
    const t = infoOf(analyseFonts(deck), runIdOf(deck, 'Big bold four words'));
    expect(t.signals).toMatchObject({
      titlePlaceholder: false,
      bigger: true,
      short: true,
      top: true,
      boldOrCaps: true,
    });
    expect(t.signals.score).toBeGreaterThanOrEqual(3);
    expect(t.role).toBe('heading');
  });

  it('a long 18 pt paragraph is body', () => {
    const text = `${words(30, 'long')}.`;
    const deck = deckOf([body18 + box(para(run(text, SZ18)))]);
    const t = infoOf(analyseFonts(deck), runIdOf(deck, text));
    expect(t.signals.score).toBeLessThanOrEqual(1);
    expect(t.role).toBe('body');
    expect(t.unsureReason).toBeNull();
  });

  it('a 22 pt bold 15-word line scores 2 and is unsure', () => {
    const text = words(15, 'bold');
    const deck = deckOf([body18 + box(para(run(text, ' sz="2200" b="1"')))]);
    const t = infoOf(analyseFonts(deck), runIdOf(deck, text));
    expect(t.signals.score).toBe(2);
    expect(t.role).toBe('unsure');
    expect(t.unsureReason).toBe('role');
  });

  it('counts "followed by smaller text" and ALL CAPS', () => {
    const deck = deckOf([
      body18 +
        box(
          para(run(words(20, 'intro'), SZ18)) +
            para(run('SECTION', ' sz="2000" cap="all"')) +
            para(run(words(20, 'detail'), ' sz="1400"')),
        ),
    ]);
    const t = infoOf(analyseFonts(deck), runIdOf(deck, 'SECTION'));
    expect(t.signals).toMatchObject({
      bigger: false,
      short: true,
      boldOrCaps: true,
      followedBySmaller: true,
    });
    expect(t.role).toBe('heading');
  });

  it('falls back to the master body size when the slide has no body placeholder', () => {
    // master body level 1 is 28 pt, so 36 pt is not 1.3× bigger
    const deck = deckOf([box(para(run(words(20, 'x'), ' sz="3600"')), 5000000)]);
    const t = infoOf(analyseFonts(deck), deck.slides[0]!.shapes[0]!.paragraphs[0]!.runs[0]!.id);
    expect(t.signals.bigger).toBe(false);
    expect(t.signals.top).toBe(true);
  });
});

describe('analyseFonts keep and unsure', () => {
  it('keeps monospace, symbol, WordArt and field runs', () => {
    const deck = deckOf([
      body18 +
        box(para(run('const x = 1;', SZ18, latin('Consolas')))) +
        box(para(run('ü', SZ18, latin('Wingdings')))) +
        box(
          para(run('Arched', SZ18)),
          3000000,
          '<a:prstTxWarp prst="textArchUp"><a:avLst/></a:prstTxWarp>',
        ) +
        box(para('<a:fld id="{1}" type="slidenum"><a:rPr lang="en-US"/><a:t>3</a:t></a:fld>')),
    ]);
    const a = analyseFonts(deck);
    expect(infoOf(a, runIdOf(deck, 'const x = 1;')).keep).toBe('monospace');
    expect(infoOf(a, runIdOf(deck, 'ü')).keep).toBe('symbol');
    expect(infoOf(a, runIdOf(deck, 'Arched')).keep).toBe('wordart');
    expect(infoOf(a, runIdOf(deck, '3')).keep).toBe('field');
    expect(infoOf(a, runIdOf(deck, '3')).unsureReason).toBeNull();
  });

  it('a 2-word label in a rare font in a text box is unsure (rareShortFont)', () => {
    const filler = Array.from({ length: 6 }, (_, i) =>
      box(para(run(`${words(15, `filler${i}`)}.`, SZ18))),
    ).join('');
    const deck = deckOf([
      body18 + filler + box(para(run('Acme Corp', SZ18, latin('Brush Script MT')))),
    ]);
    const a = analyseFonts(deck);
    const t = infoOf(a, runIdOf(deck, 'Acme Corp'));
    expect(t.unsureReason).toBe('rareShortFont');
    expect(t.keep).toBeNull();
    expect(a.usage[0]).toMatchObject({ font: 'Calibri' });
    expect(a.usage.find((u) => u.font === 'Brush Script MT')).toEqual({
      font: 'Brush Script MT',
      chars: 9,
      runs: 1,
    });
  });

  it('a Hindi run has script Deva and slot complexScript', () => {
    const deck = deckOf([body18 + box(para(run('नमस्ते दुनिया')))]);
    const a = analyseFonts(deck);
    const t = infoOf(a, runIdOf(deck, 'नमस्ते दुनिया'));
    expect(t.script).toBe('Deva');
    expect(t.slot).toBe('complexScript');
    expect(t.font).toBe('Mangal');
    expect(a.scripts).toEqual(['Latn', 'Deva']);
    expect(a.themePart).toBe('/ppt/theme/theme1.xml');
    expect(a.themeFonts).toEqual({ major: 'Calibri Light', minor: 'Calibri' });
    expect(a.themeScriptFonts.Deva).toBe('Mangal');
  });

  it('handles a deck without a theme', () => {
    const deck = deckOf([body18], { omitTheme: true });
    const a = analyseFonts(deck);
    expect(a.themePart).toBeNull();
    expect(a.themeFonts).toEqual({ major: undefined, minor: undefined });
  });

  it('covers table cells and group shapes', () => {
    const cell = (t: string) =>
      `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${para(run(t))}</a:txBody></a:tc>`;
    const table =
      '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="40" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' +
      '<p:xfrm><a:off x="0" y="4000000"/><a:ext cx="3000000" cy="1500000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>' +
      `<a:tblGrid><a:gridCol w="1000000"/></a:tblGrid><a:tr h="370840">${cell('Cell text')}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const group = `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="41" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${box(para(run('In group')))}</p:grpSp>`;
    const deck = deckOf([body18 + table + group]);
    const a = analyseFonts(deck);
    expect(infoOf(a, runIdOf(deck, 'Cell text')).slide).toBe(1);
    expect(infoOf(a, runIdOf(deck, 'In group')).text).toBe('In group');
  });
});
