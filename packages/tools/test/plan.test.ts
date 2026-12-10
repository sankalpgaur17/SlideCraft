import { beginEdit, fontView } from '@slidecraft/pptx-core';
import type { Deck, Operation } from '@slidecraft/pptx-core';
import { describe, expect, it } from 'vitest';
import { analyseFonts, planFontFix, suggestFonts } from '../src/index.js';
import type { FontChoice, FontFixPlan } from '../src/index.js';
import {
  bodyPh,
  box,
  DEFAULT_MASTER,
  DEFAULT_THEME,
  deckOf,
  latin,
  para,
  run,
  runIdOf,
  titlePh,
  words,
} from './helpers.js';

const SZ18 = ' sz="1800"';
const CHOICE: FontChoice = { heading: 'Georgia', body: 'Verdana', scripts: {} };

function planAndApply(deck: Deck, choice?: FontChoice): { plan: FontFixPlan; choice: FontChoice } {
  const analysis = analyseFonts(deck);
  const c = choice ?? suggestFonts(analysis);
  const plan = planFontFix(deck, analysis, c);
  beginEdit(deck).apply(plan.ops);
  return { plan, choice: c };
}

const font = (deck: Deck, text: string): string | undefined =>
  deck.resolveRun(runIdOf(deck, text)).effectiveFont.value;
const runOps = (ops: Operation[]) =>
  ops.filter(
    (o): o is Extract<Operation, { op: 'setFontRef' }> =>
      o.op === 'setFontRef' && o.target.kind === 'run',
  );

const BODY_A = `${words(20, 'alpha')}.`;
const BODY_B = `${words(20, 'beta')}.`;
const BODY_C = `${words(20, 'gamma')}.`;

describe('planFontFix', () => {
  it('points mixed Arial/Times/Calibri text at the chosen heading and body fonts', () => {
    const deck = deckOf([
      titlePh(para(run('Annual review', '', latin('Arial')))) +
        bodyPh(
          para(run(BODY_A, SZ18, latin('Times New Roman'))) +
            para(run(BODY_B, SZ18, latin('Calibri'))),
        ) +
        box(para(run(BODY_C, SZ18, latin('Arial'))), 5000000) +
        box(para(run('const x = 1;', SZ18, latin('Consolas'))), 6000000),
    ]);
    const { plan } = planAndApply(deck, CHOICE);
    expect(font(deck, 'Annual review')).toBe('Georgia');
    for (const t of [BODY_A, BODY_B, BODY_C]) expect(font(deck, t)).toBe('Verdana');
    expect(font(deck, 'const x = 1;')).toBe('Consolas');
    expect(plan.kept).toContainEqual({ runId: runIdOf(deck, 'const x = 1;'), reason: 'monospace' });
    expect(plan.fixedRuns).toHaveLength(4);
    expect(plan.expectedFonts.get(runIdOf(deck, BODY_A))).toMatchObject({ latin: 'Verdana' });
    expect(plan.ops.slice(0, 2)).toEqual([
      expect.objectContaining({ op: 'setThemeFont', collection: 'major', typeface: 'Georgia' }),
      expect.objectContaining({ op: 'setThemeFont', collection: 'minor', typeface: 'Verdana' }),
    ]);
  });

  it('Review Focus 1: master txStyles Arial is edited once; rPr overrides at run level', () => {
    const master = DEFAULT_MASTER.replace(
      /(<p:bodyStyle>[\s\S]*?<a:lvl1pPr[\s\S]*?)<a:latin typeface="\+mn-lt"\/>/,
      '$1<a:latin typeface="Arial"/>',
    );
    const deck = deckOf(
      [
        bodyPh(para(run(BODY_A, SZ18)) + para(run(BODY_B, SZ18, latin('Times New Roman')))),
        bodyPh(para(run(BODY_C, SZ18))),
      ],
      { master },
    );
    expect(font(deck, BODY_A)).toBe('Arial');
    const { plan } = planAndApply(deck, CHOICE);
    const level = plan.ops.filter(
      (o) =>
        o.op === 'setFontRef' && o.target.kind === 'level' && o.target.owner === 'masterTextStyle',
    );
    expect(level).toEqual([expect.objectContaining({ slot: 'latin', typeface: '+mn-lt' })]);
    expect(runOps(plan.ops)).toEqual([
      expect.objectContaining({
        target: { kind: 'run', id: runIdOf(deck, BODY_B) },
        typeface: '+mn-lt',
      }),
    ]);
    for (const t of [BODY_A, BODY_B, BODY_C]) expect(font(deck, t)).toBe('Verdana');
  });

  it('Review Focus 2: a Consolas run inheriting +mn-lt stays Consolas after the theme change', () => {
    const theme = DEFAULT_THEME.replace(
      '<a:latin typeface="Calibri"/>',
      '<a:latin typeface="Consolas"/>',
    );
    const deck = deckOf(
      [
        bodyPh(para(run(BODY_A, SZ18, latin('Arial'))) + para(run(BODY_B, SZ18, latin('Arial')))) +
          box(para(run('print(x)', SZ18)), 5000000),
      ],
      { theme },
    );
    const id = runIdOf(deck, 'print(x)');
    expect(font(deck, 'print(x)')).toBe('Consolas');
    const { plan } = planAndApply(deck, { heading: 'Calibri Light', body: 'Calibri', scripts: {} });
    expect(runOps(plan.ops)).toContainEqual({
      op: 'setFontRef',
      target: { kind: 'run', id },
      slot: 'latin',
      typeface: 'Consolas',
    });
    expect(font(deck, 'print(x)')).toBe('Consolas');
    expect(font(deck, BODY_A)).toBe('Calibri');
    expect(plan.expectedFonts.has(id)).toBe(false);
  });

  it('a heading typed in a body box gets +mj-lt on its own rPr', () => {
    const deck = deckOf([
      bodyPh(
        para(run('Key insight', ' sz="4000" b="1"')) +
          para(run(BODY_A, SZ18)) +
          para(run(BODY_B, SZ18)),
      ),
    ]);
    const id = runIdOf(deck, 'Key insight');
    const { plan } = planAndApply(deck, CHOICE);
    expect(runOps(plan.ops)).toContainEqual({
      op: 'setFontRef',
      target: { kind: 'run', id },
      slot: 'latin',
      typeface: '+mj-lt',
    });
    expect(font(deck, 'Key insight')).toBe('Georgia');
    expect(font(deck, BODY_A)).toBe('Verdana');
  });

  it('Hindi + English: the cs slot reaches the script font through the theme script entry', () => {
    const deck = deckOf([
      bodyPh(
        para(run(BODY_A, SZ18)) +
          para(run(words(14, 'english'), SZ18) + run(' नमस्ते दुनिया और भी', SZ18)),
      ),
    ]);
    const { plan, choice } = planAndApply(deck);
    expect(choice.scripts).toEqual({ Deva: 'Nirmala UI' });
    expect(plan.ops).toContainEqual(
      expect.objectContaining({
        op: 'setThemeScriptFont',
        collection: 'minor',
        script: 'Deva',
        typeface: 'Nirmala UI',
      }),
    );
    const hindi = deck.resolveRun(runIdOf(deck, ' नमस्ते दुनिया और भी'));
    expect(hindi.script).toBe('Deva');
    expect(fontView(hindi).complexScript).toBe('Nirmala UI');
    expect(font(deck, words(14, 'english'))).toBe('Calibri');
  });

  it('fixes table cells at run level (table styles are not editable)', () => {
    const cell = (t: string) =>
      `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${para(run(t))}</a:txBody></a:tc>`;
    const GUID = '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}';
    const tableStyles =
      `<?xml version="1.0"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="${GUID}"><a:tblStyle styleId="${GUID}" styleName="S">` +
      '<a:wholeTbl><a:tcTxStyle><a:fontRef idx="minor"/><a:schemeClr val="dk1"/></a:tcTxStyle><a:tcStyle/></a:wholeTbl></a:tblStyle></a:tblStyleLst>';
    const table =
      '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="40" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' +
      '<p:xfrm><a:off x="0" y="4000000"/><a:ext cx="3000000" cy="1500000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>' +
      `<a:tblPr><a:tableStyleId>${GUID}</a:tableStyleId></a:tblPr><a:tblGrid><a:gridCol w="1000000"/><a:gridCol w="1000000"/></a:tblGrid>` +
      `<a:tr h="370840">${cell(BODY_A)}${cell(BODY_B)}</a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    const deck = deckOf([bodyPh(para(run(BODY_C, SZ18))) + table], { tableStyles });
    expect(font(deck, BODY_A)).toBe('Calibri');
    const { plan } = planAndApply(deck, CHOICE);
    expect(runOps(plan.ops).map((o) => o.target)).toEqual(
      expect.arrayContaining([
        { kind: 'run', id: runIdOf(deck, BODY_A) },
        { kind: 'run', id: runIdOf(deck, BODY_B) },
      ]),
    );
    expect(font(deck, BODY_A)).toBe('Verdana');
    expect(font(deck, BODY_B)).toBe('Verdana');
  });

  it('leaves WordArt and unsure runs unchanged (pinned where the theme change would reach them)', () => {
    const label = words(15, 'bold');
    const deck = deckOf([
      bodyPh(para(run(BODY_A, SZ18))) +
        box(
          para(run('Arched', SZ18)),
          4000000,
          '<a:prstTxWarp prst="textArchUp"><a:avLst/></a:prstTxWarp>',
        ) +
        box(para(run(label, ' sz="2200" b="1"')), 5000000),
    ]);
    const { plan } = planAndApply(deck, CHOICE);
    expect(font(deck, 'Arched')).toBe('Calibri');
    expect(font(deck, label)).toBe('Calibri');
    expect(plan.unsure).toEqual([
      expect.objectContaining({ id: runIdOf(deck, label), reason: 'role', size: 22 }),
    ]);
    expect(plan.kept).toContainEqual({ runId: runIdOf(deck, 'Arched'), reason: 'wordart' });
  });

  it('a field follows the fixed text of its paragraph, else the theme font', () => {
    const fld = (t: string) =>
      `<a:fld id="{1}" type="slidenum"><a:rPr lang="en-US"${SZ18}/><a:t>${t}</a:t></a:fld>`;
    const deck = deckOf([
      bodyPh(para(run(BODY_A, SZ18) + fld('7'))) + box(para(fld('9')), 6000000),
    ]);
    const { plan } = planAndApply(deck, CHOICE);
    expect(font(deck, '7')).toBe('Verdana');
    // alone, a field on the theme font follows the theme's new font instead of being pinned
    expect(font(deck, '9')).toBe('Verdana');
    expect(plan.kept.map((k) => k.runId)).not.toContain(runIdOf(deck, '9'));
    expect(
      plan.ops.some(
        (o) =>
          o.op === 'setFontRef' && o.target.kind === 'run' && o.target.id === runIdOf(deck, '9'),
      ),
    ).toBe(false);
  });

  it('honours overrides and leaves runs without a theme font unchanged', () => {
    const label = words(15, 'bold');
    const deck = deckOf([
      bodyPh(para(run(BODY_A, SZ18))) + box(para(run(label, ' sz="2200" b="1"')), 5000000),
    ]);
    const analysis = analyseFonts(deck);
    const plan = planFontFix(deck, analysis, CHOICE, new Map([[runIdOf(deck, label), 'heading']]));
    beginEdit(deck).apply(plan.ops);
    expect(font(deck, label)).toBe('Georgia');

    const deck2 = deckOf([
      bodyPh(para(run(BODY_A, SZ18))) + box(para(run(label, ' sz="2200" b="1"')), 5000000),
    ]);
    const plan2 = planFontFix(
      deck2,
      analyseFonts(deck2),
      CHOICE,
      new Map([[runIdOf(deck2, BODY_A), 'keep']]),
    );
    expect(plan2.kept).toContainEqual({ runId: runIdOf(deck2, BODY_A), reason: 'chosen' });

    const noTheme = deckOf([bodyPh(para(run(BODY_A, SZ18)))], { omitTheme: true });
    const plan3 = planFontFix(noTheme, analyseFonts(noTheme), CHOICE);
    expect(plan3.ops).toEqual([]);
    expect(plan3.kept).toContainEqual({ runId: runIdOf(noTheme, BODY_A), reason: 'noThemeFont' });
  });
});
