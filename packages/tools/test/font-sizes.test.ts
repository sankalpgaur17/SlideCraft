import { describe, expect, it } from 'vitest';
import {
  analyseFontSizes,
  DEFAULT_TYPE_SCALE,
  fixFontSizes,
  planFontSizes,
  ToolError,
} from '../src/index.js';
import {
  bodyPh,
  box,
  bytesOf,
  deckOf,
  DEFAULT_MASTER,
  para,
  reopen,
  run,
  runIdOf,
  table,
  titlePh,
  words,
} from './helpers.js';

const sz = (pt: number): string => ` sz="${pt * 100}"`;
const BODY1 = `${words(14, 'revenue')}.`;
const BODY2 = `${words(14, 'margin')}.`;
const BODY3 = `${words(14, 'growth')}.`;
const L1 = '<a:pPr lvl="1"/>';

/** Titles and body text inherit master sizes (44 / 28 / 24); a few explicit run sizes. */
const deckBytes = (): Uint8Array =>
  bytesOf([
    titlePh(para(run('Quarterly review'))) +
      bodyPh(para(run(BODY1)) + para(run(BODY2), L1)) +
      box(para(run('Source: company data', sz(10))), 6000000),
    titlePh(para(run('Next steps'))) +
      bodyPh(para(run(BODY3, sz(36)))) +
      box(para(run('45%', `${sz(60)} b="1"`)), 5800000) +
      box(para(run('Mixed ', sz(20)) + run(`${words(14, 'emphasis')}`, sz(28))), 4500000),
  ]);

const sizeIn = (bytes: Uint8Array, text: string): number | undefined => {
  const deck = reopen(bytes);
  return deck.resolveRun(runIdOf(deck, text)).size.value;
};

describe('analyseFontSizes', () => {
  it('assigns roles and targets', () => {
    const deck = deckOf([
      titlePh(para(run('Quarterly review'))) + bodyPh(para(run(BODY1)) + para(run(BODY2), L1)),
    ]);
    const a = analyseFontSizes(deck);
    expect(a.scale).toEqual(DEFAULT_TYPE_SCALE);
    expect(a.paragraphs.map((p) => [p.text, p.role, p.target, p.status])).toEqual([
      ['Quarterly review', 'title', 32, 'fix'],
      [BODY1, 'body1', 20, 'fix'],
      [BODY2, 'body2', 18, 'fix'],
    ]);
  });

  it('validates options', () => {
    const deck = deckOf([titlePh(para(run('T')))]);
    expect(() => analyseFontSizes(deck, { floor: 2 })).toThrow(ToolError);
    expect(() => analyseFontSizes(deck, { scale: { title: 0 } })).toThrow(ToolError);
    expect(() =>
      analyseFontSizes(deck, { scale: { headline: 30 } as unknown as { title: number } }),
    ).toThrow(/Unknown type scale role/);
  });

  it('applies the floor over a smaller scale and a custom scale', () => {
    const deck = deckOf([titlePh(para(run('T'))) + box(para(run('Note here', sz(9))), 6000000)]);
    const a = analyseFontSizes(deck, { scale: { caption: 8, title: 40 }, floor: 14 });
    expect(a.paragraphs.map((p) => [p.role, p.target])).toEqual([
      ['title', 40],
      ['caption', 14],
    ]);
  });
});

describe('fixFontSizes', () => {
  it('applies the scale at the defining level and per run, and verifies', () => {
    const input = deckBytes();
    const copy = input.slice();
    const result = fixFontSizes(input);
    expect(input).toEqual(copy);
    expect(result.verify.ok).toBe(true);
    const out = result.bytes;
    expect(sizeIn(out, 'Quarterly review')).toBe(32);
    expect(sizeIn(out, 'Next steps')).toBe(32);
    expect(sizeIn(out, BODY1)).toBe(20);
    expect(sizeIn(out, BODY2)).toBe(18);
    expect(sizeIn(out, BODY3)).toBe(20);
    expect(sizeIn(out, 'Source: company data')).toBe(12);
    expect(sizeIn(out, '45%')).toBe(60);
    // the master title style and body level 1/2 were edited once each
    const levelOps = result.changes.filter(
      (c) => c.op.op === 'setFontSize' && c.op.target.kind === 'level',
    );
    expect(levelOps.map((c) => c.part)).toEqual([
      '/ppt/slideMasters/slideMaster1.xml',
      '/ppt/slideMasters/slideMaster1.xml',
      '/ppt/slideMasters/slideMaster1.xml',
    ]);
    const r = result.report;
    expect(r.fixed.map((f) => f.detail)).toEqual([
      'Title: 44 pt → 32 pt',
      'Body text: 28 pt → 20 pt',
      'Body text (level 2): 24 pt → 18 pt',
      'Caption: 10 pt → 12 pt',
      'Title: 44 pt → 32 pt',
      'Body text: 36 pt → 20 pt',
    ]);
    expect(r.fixed[0]).toMatchObject({ slide: 1, reason: 'title', text: 'Quarterly review' });
    expect(r.kept.map((k) => [k.text, k.reason])).toEqual([['45%', 'display']]);
    expect(r.unsure.map((u) => u.reason)).toEqual(['mixedSizes']);
    expect(r.unsure[0]!.size).toBe(20);
    expect(r.unsure[0]!.signals).toBeDefined();
  });

  it('never edits a shared style level when layouts or masters draw their own text', () => {
    const conf =
      '<p:sp><p:nvSpPr><p:cNvPr id="40" name="Confidential"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="0" y="6400000"/><a:ext cx="3000000" cy="300000"/></a:xfrm></p:spPr>' +
      '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Confidential</a:t></a:r></a:p></p:txBody></p:sp>';
    const slides = [
      titlePh(para(run('Quarterly review'))) +
        bodyPh(para(run(BODY1))) +
        box(para(run(BODY2)), 5000000),
    ];
    const input = bytesOf(slides, { master: DEFAULT_MASTER.replace('<p:sp>', `${conf}<p:sp>`) });
    const result = fixFontSizes(input);
    expect(result.verify.ok).toBe(true);
    expect(sizeIn(result.bytes, 'Quarterly review')).toBe(32);
    expect(sizeIn(result.bytes, BODY1)).toBe(20);
    expect(sizeIn(result.bytes, BODY2)).toBe(20);
    const touched = result.changes.filter(
      (c) => c.op.op === 'setFontSize' && c.op.target.kind === 'level',
    );
    expect(touched).toEqual([]);
    const master = '/ppt/slideMasters/slideMaster1.xml';
    const xml = (b: Uint8Array) => new TextDecoder().decode(reopen(b).pkg.getBytes(master));
    expect(xml(result.bytes)).toBe(xml(input));
    // without the master text box the same deck is fixed at the style levels
    const plain = fixFontSizes(bytesOf(slides));
    expect(
      plain.changes.some((c) => c.op.op === 'setFontSize' && c.op.target.kind === 'level'),
    ).toBe(true);
  });

  it('is idempotent', () => {
    const first = fixFontSizes(deckBytes());
    const second = fixFontSizes(first.bytes);
    expect(second.changes).toEqual([]);
    expect(second.report.fixed).toEqual([]);
  });

  it('targets runs when a level is shared with text left unchanged; blank runs follow levels', () => {
    const input = bytesOf([
      titlePh(para(run('Plan'))) +
        bodyPh(para(run(BODY1)) + para(run('Big ') + run(`${words(14, 'mixed')}`, sz(40)))),
    ]);
    const result = fixFontSizes(input);
    expect(result.verify.ok).toBe(true);
    // the mixed paragraph's inherited run keeps 28 pt while level 1 goes to 20 pt
    expect(sizeIn(result.bytes, 'Big ')).toBe(28);
    expect(sizeIn(result.bytes, BODY1)).toBe(20);
    expect(result.report.unsure.map((u) => u.reason)).toEqual(['mixedSizes']);
    expect(result.changes.every((c) => c.op.op === 'setFontSize')).toBe(true);
    // a blank run inheriting the level follows the level change
    const blank = fixFontSizes(
      bytesOf([titlePh(para(run('Plan'))) + bodyPh(para(run(BODY1)) + para(run(' ')))]),
    );
    expect(blank.verify.ok).toBe(true);
    expect(sizeIn(blank.bytes, ' ')).toBe(20);
  });

  it('only applies the floor to tables and skips footers', () => {
    const footer =
      '<p:sp><p:nvSpPr><p:cNvPr id="60" name="Footer"/><p:cNvSpPr/><p:nvPr><p:ph type="ftr" idx="11"/></p:nvPr></p:nvSpPr><p:spPr/>' +
      `<p:txBody><a:bodyPr/><a:lstStyle/>${para(run('Confidential', sz(8)))}</p:txBody></p:sp>`;
    const input = bytesOf([
      titlePh(para(run('Numbers'))) +
        table(50, [para(run('Tiny cell', sz(9))), para(run('Fine cell', sz(14)))]) +
        footer,
    ]);
    const result = fixFontSizes(input, { scale: { title: 44 } });
    expect(result.verify.ok).toBe(true);
    expect(sizeIn(result.bytes, 'Tiny cell')).toBe(12);
    expect(sizeIn(result.bytes, 'Fine cell')).toBe(14);
    expect(sizeIn(result.bytes, 'Confidential')).toBe(8);
    expect(result.report.fixed.map((f) => [f.reason, f.detail])).toEqual([
      ['floor', 'Table text: 9 pt → 12 pt'],
    ]);
  });

  it('marks unsure roles and keeps WordArt-like text', () => {
    const grad =
      '<a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs><a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs></a:gsLst></a:gradFill>';
    const input = bytesOf([
      titlePh(para(run('Plan'))) +
        bodyPh(para(run(BODY1))) +
        box(para(run('Styled words', sz(30), grad)), 5000000) +
        // short, top (first paragraph) but neither bigger nor bold: unsure
        box(para(run('Short line here', sz(28))) + para(run(BODY2, sz(28))), 3500000),
    ]);
    const result = fixFontSizes(input);
    expect(result.report.kept.map((k) => k.reason)).toEqual(['wordart']);
    expect(result.report.unsure.map((u) => [u.text, u.reason])).toContainEqual([
      'Short line here',
      'role',
    ]);
    expect(sizeIn(result.bytes, 'Short line here')).toBe(28);
  });

  it('never makes text bigger than its box holds', () => {
    const small =
      '<p:sp><p:nvSpPr><p:cNvPr id="70" name="Small"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="500000" y="3000000"/><a:ext cx="1500000" cy="400000"/></a:xfrm></p:spPr>' +
      `<p:txBody><a:bodyPr/><a:lstStyle/>${para(run(words(30, 'longword'), sz(14)))}</p:txBody></p:sp>`;
    const result = fixFontSizes(bytesOf([titlePh(para(run('Plan'))) + small]));
    const left = result.report.unsure.find((u) => u.reason === 'wouldNotFit');
    expect(left).toMatchObject({ id: 's1-70/p0', slide: 1 });
    expect(left!.detail).toBe('Left at 14 pt: 20 pt would not fit its box');
    expect(sizeIn(result.bytes, words(30, 'longword'))).toBe(14);
    expect(result.fit).toMatchObject({ regressions: [], excluded: [] });
  });

  it('keeps unknown sizes and plans nothing for a deck already at scale', () => {
    const deck = deckOf([titlePh(para(run('Plan', sz(32)))) + bodyPh(para(run(BODY1, sz(20))))]);
    const plan = planFontSizes(deck, analyseFontSizes(deck));
    expect(plan.ops).toEqual([]);
    expect(plan.fixed).toEqual([]);
  });
});
