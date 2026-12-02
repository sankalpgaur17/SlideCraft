import { describe, expect, it } from 'vitest';
import { beginEdit, ErrorCode, openPackage, PptxError, verifyPackage } from '../src/index.js';
import type { FontSlot, Operation } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import type { Deck } from '../src/model/deck.js';
import { elementAtPath } from '../src/model/font-origin.js';
import { serializeXml, serializeXmlBytes } from '../src/xml/serialize.js';
import { sp, txBody } from './helpers/deck-builder.js';
import { deckOf } from './helpers/shape-deck.js';

const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const MASTER = '/ppt/slideMasters/slideMaster1.xml';
const THEME = '/ppt/theme/theme1.xml';
const SLIDE = '/ppt/slides/slide1.xml';

const box = (id: number, inner: string): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Box ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>${inner}</p:sp>`;
const run = (t: string, rPr = ''): string => `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;
const bodyPh = (paras: string): string =>
  sp({ id: 3, name: 'Content 2', ph: { idx: 1 }, inner: txBody(paras) });

const ref = (id: string, typeface: string, slot: FontSlot = 'latin'): Operation =>
  ({ op: 'setFontRef', target: { kind: 'run', id }, slot, typeface }) as Operation;

function snapshot(deck: Deck): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of deck.pkg.listParts())
    if (p.endsWith('.xml')) out.set(p, serializeXml(deck.pkg.getXml(p)));
  return out;
}

function expectCode(fn: () => unknown, code: string): PptxError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(PptxError);
    expect((e as PptxError).code).toBe(code);
    return e as PptxError;
  }
  throw new Error('expected a PptxError');
}

const elementXml = (deck: Deck, part: string, path: number[]): string =>
  serializeXml({
    prolog: '',
    bom: false,
    root: elementAtPath(deck.pkg.getXml(part), path)!,
    epilog: '',
  });

describe('setFontRef on runs', () => {
  it('creates a:rPr as the first child of a run without one', () => {
    const deck = deckOf(box(2, txBody(`<a:p>${run('x')}</a:p>`)));
    const edit = beginEdit(deck);
    const [c] = edit.apply([ref('s1-2/p0/r0', 'X')]);
    expect(c).toMatchObject({ id: 'c1', opIndex: 0, part: SLIDE, targets: ['s1-2/p0/r0'] });
    expect(c!.after).toContain('<a:rPr><a:latin typeface="X"/></a:rPr><a:t>x</a:t>');
    expect(c!.before).toBe('<a:r><a:t>x</a:t></a:r>');
    expect(c!.summary.length).toBeGreaterThan(0);
    expect(deck.resolveRun('s1-2/p0/r0').fonts.latin).toMatchObject({
      value: 'X',
      source: 'run',
    });
    expect(edit.changes()).toHaveLength(1);
    expect(Object.isFrozen(c!.op)).toBe(true);
    expect(Object.isFrozen(c!.targets)).toBe(true);
  });

  it('inserts the slot in DrawingML order and keeps other attributes', () => {
    const rPr =
      '<a:rPr lang="en-US" b="1"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill>' +
      '<a:hlinkClick r:id="rId99"/></a:rPr>';
    const rPr2 =
      '<a:rPr lang="en-US"><a:latin typeface="Arial" panose="020B0604020202020204"/><a:cs typeface="Mangal"/></a:rPr>';
    const deck = deckOf(box(2, txBody(`<a:p>${run('x', rPr)}${run('y', rPr2)}</a:p>`)));
    const edit = beginEdit(deck);
    const cs = edit.apply([
      ref('s1-2/p0/r0', 'Georgia'),
      ref('s1-2/p0/r1', 'Verdana'),
      ref('s1-2/p0/r1', 'MS Gothic', 'eastAsian'),
    ]);
    expect(cs.map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
    expect(cs[0]!.after).toBe(
      '<a:rPr lang="en-US" b="1"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill>' +
        '<a:latin typeface="Georgia"/><a:hlinkClick r:id="rId99"/></a:rPr>',
    );
    expect(cs[2]!.after).toBe(
      '<a:rPr lang="en-US"><a:latin typeface="Verdana" panose="020B0604020202020204"/>' +
        '<a:ea typeface="MS Gothic"/><a:cs typeface="Mangal"/></a:rPr>',
    );
    expect(deck.resolveRun('s1-2/p0/r1').fonts.eastAsian.value).toBe('MS Gothic');
  });

  it('uses the DrawingML prefix bound in scope', () => {
    const tx = `<p:txBody xmlns:d="${A}"><d:bodyPr/><d:lstStyle/><d:p><d:fld id="{1}" type="slidenum"><d:t>1</d:t></d:fld><d:r><d:t>x</d:t></d:r></d:p></p:txBody>`;
    const deck = deckOf(box(2, tx));
    const cs = beginEdit(deck).apply([ref('s1-2/p0/r0', 'Arial'), ref('s1-2/p0/r1', 'Tahoma')]);
    expect(cs[0]!.after).toContain('<d:rPr><d:latin typeface="Arial"/></d:rPr><d:t>1</d:t>');
    expect(deck.resolveRun('s1-2/p0/r0').fonts.latin.value).toBe('Arial');
    expect(deck.resolveRun('s1-2/p0/r1').fonts.latin.value).toBe('Tahoma');
  });

  it('rejects break runs and unknown runs', () => {
    const deck = deckOf(box(2, txBody(`<a:p>${run('x')}<a:br/>${run('y')}</a:p>`)));
    const edit = beginEdit(deck);
    expectCode(() => edit.apply([ref('s1-2/p0/r1', 'Arial')]), ErrorCode.OP_INVALID);
    expectCode(() => edit.apply([ref('s1-2/p0/r9', 'Arial')]), ErrorCode.OP_TARGET_NOT_FOUND);
    expectCode(() => edit.apply([ref('nope', 'Arial')]), ErrorCode.OP_TARGET_NOT_FOUND);
  });
});

describe('setFontRef on levels', () => {
  it('edits the master body level; targets are its inheritors', () => {
    const deck = deckOf(
      bodyPh(
        `<a:p>${run('a')}</a:p><a:p>${run('b', '<a:rPr><a:latin typeface="Arial"/></a:rPr>')}</a:p>`,
      ),
    );
    const target = deck.fontOrigin('s1-3/p0/r0', 'latin')!;
    expect(target).toMatchObject({ kind: 'level', part: MASTER, owner: 'masterTextStyle' });
    const edit = beginEdit(deck);
    const [c] = edit.apply([{ op: 'setFontRef', target, slot: 'latin', typeface: 'Georgia' }]);
    expect(c!.targets).toEqual(['s1-3/p0/r0']);
    expect(c!.part).toBe(MASTER);
    if (target.kind !== 'level') throw new Error('level');
    expect(c!.path).toEqual(target.path);
    expect(c!.after).toMatch(/^<a:defRPr [^>]*>.*<a:latin typeface="Georgia"\/>/);
    expect(deck.resolveRun('s1-3/p0/r0').fonts.latin).toMatchObject({
      value: 'Georgia',
      source: 'masterTextStyle',
    });
    expect(deck.resolveRun('s1-3/p1/r0').fonts.latin.value).toBe('Arial');
  });

  it('a fontRef holder takes only theme references (idx), never a concrete typeface', () => {
    const style =
      '<p:style><a:lnRef idx="0"/><a:fillRef idx="0"/><a:effectRef idx="0"/><a:fontRef idx="minor"><a:schemeClr val="tx1"/></a:fontRef></p:style>';
    const deck = deckOf(box(4, style + txBody(`<a:p>${run('x')}</a:p>`)));
    const target = deck.fontOrigin('s1-4/p0/r0', 'latin')!;
    expect(target).toMatchObject({ owner: 'shapeStyle' });
    const edit = beginEdit(deck);
    expectCode(
      () => edit.apply([{ op: 'setFontRef', target, slot: 'latin', typeface: 'Arial' }]),
      ErrorCode.OP_INVALID,
    );
    const [c] = edit.apply([{ op: 'setFontRef', target, slot: 'latin', typeface: '+mj-lt' }]);
    expect(c!.after).toBe('<a:fontRef idx="major"><a:schemeClr val="tx1"/></a:fontRef>');
    expect(deck.resolveRun('s1-4/p0/r0').fonts.latin.value).toBe('Calibri Light');
    edit.apply([{ op: 'setFontRef', target, slot: 'latin', typeface: '+mn-lt' }]);
    expect(deck.resolveRun('s1-4/p0/r0').fonts.latin.value).toBe('Calibri');
  });

  it('rejects paths that do not reach a font holder', () => {
    const deck = deckOf(bodyPh(`<a:p>${run('a')}</a:p>`));
    const edit = beginEdit(deck);
    const at = (path: number[], part = MASTER) =>
      edit.apply([
        {
          op: 'setFontRef',
          target: { kind: 'level', part, path, owner: 'master', level: null },
          slot: 'latin',
          typeface: 'Arial',
        },
      ]);
    expectCode(() => at([0]), ErrorCode.OP_TARGET_NOT_FOUND); // p:cSld
    expectCode(() => at([99, 1]), ErrorCode.OP_TARGET_NOT_FOUND);
    expectCode(() => at([0], '/ppt/none.xml'), ErrorCode.OP_TARGET_NOT_FOUND);
  });
});

describe('theme operations', () => {
  const hindi = 'नमस्ते';
  const deckWithText = (): Deck =>
    deckOf(
      bodyPh(
        `<a:p>${run('a')}</a:p><a:p>${run(hindi, '<a:rPr lang="hi-IN"/>')}</a:p><a:p>${run('b', '<a:rPr><a:latin typeface="Arial"/></a:rPr>')}</a:p>`,
      ),
    );

  it('setThemeFont changes theme-ref runs', () => {
    const deck = deckWithText();
    expect(deck.resolveRun('s1-3/p0/r0').fonts.latin.value).toBe('Calibri');
    const [c] = beginEdit(deck).apply([
      { op: 'setThemeFont', theme: THEME, collection: 'minor', slot: 'latin', typeface: 'Verdana' },
    ]);
    expect(deck.resolveRun('s1-3/p0/r0').fonts.latin.value).toBe('Verdana');
    expect(deck.resolveRun('s1-3/p2/r0').fonts.latin.value).toBe('Arial');
    expect(c!.targets).toContain('s1-3/p0/r0');
    expect(c!.targets).not.toContain('s1-3/p2/r0');
    expect(c!.before).toBe('<a:latin typeface="Calibri"/>');
    expect(c!.after).toBe('<a:latin typeface="Verdana"/>');
    expect(c!.summary).toMatch(/Verdana/);
  });

  it('setThemeFont fills an empty ea slot and inserts a missing one in order', () => {
    const deck = deckWithText();
    const doc = deck.pkg.getXml(THEME);
    const edit = beginEdit(deck);
    edit.apply([
      {
        op: 'setThemeFont',
        theme: THEME,
        collection: 'minor',
        slot: 'eastAsian',
        typeface: 'MS Gothic',
      },
    ]);
    expect(deck.resolveRun('s1-3/p0/r0').fonts.eastAsian.value).toBe('MS Gothic');
    // remove a:cs from majorFont, then set it: inserted after a:ea, before the script fonts
    const xml = serializeXml(doc).replace(/(<a:majorFont>.*?)<a:cs typeface=""\/>/, '$1');
    const deck2 = deckOf(bodyPh(`<a:p>${run('a')}</a:p>`), { theme: xml });
    const [c] = beginEdit(deck2).apply([
      {
        op: 'setThemeFont',
        theme: THEME,
        collection: 'major',
        slot: 'complexScript',
        typeface: 'Mangal',
      },
    ]);
    expect(c!.after).toMatch(/<a:ea typeface=""\/><a:cs typeface="Mangal"\/><a:font script="Deva"/);
  });

  it('setThemeScriptFont replaces an entry or appends a new one', () => {
    const deck = deckWithText();
    const edit = beginEdit(deck);
    const [c1, c2] = edit.apply([
      {
        op: 'setThemeScriptFont',
        theme: THEME,
        collection: 'minor',
        script: 'Deva',
        typeface: 'Nirmala UI',
      },
      {
        op: 'setThemeScriptFont',
        theme: THEME,
        collection: 'minor',
        script: 'Thai',
        typeface: 'Leelawadee UI',
      },
    ]);
    expect(c1!.after).toBe('<a:font script="Deva" typeface="Nirmala UI"/>');
    expect(c1!.targets).toEqual(['s1-3/p1/r0']);
    expect(deck.resolveRun('s1-3/p1/r0').effectiveFont.value).toBe('Nirmala UI');
    expect(c2!.after).toMatch(
      /<a:font script="Hans" typeface="[^"]*"\/><a:font script="Thai" typeface="Leelawadee UI"\/><\/a:minorFont>$/,
    );
    expect(deck.themeFor(MASTER)!.minor.scripts.get('Thai')).toBe('Leelawadee UI');
  });

  it('rejects theme ops on a non-theme part (OP_INVALID) and missing font scheme (not found)', () => {
    const deck = deckWithText();
    expectCode(
      () =>
        beginEdit(deck).apply([
          { op: 'setThemeFont', theme: MASTER, collection: 'minor', slot: 'latin', typeface: 'X' },
        ]),
      ErrorCode.OP_INVALID,
    );
    const bare = `<?xml version="1.0"?><a:theme xmlns:a="${A}" name="T"><a:themeElements/></a:theme>`;
    const deck2 = deckOf(bodyPh(`<a:p>${run('a')}</a:p>`), { theme: bare });
    expectCode(
      () =>
        beginEdit(deck2).apply([
          { op: 'setThemeFont', theme: THEME, collection: 'minor', slot: 'latin', typeface: 'X' },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
  });
});

describe('edge cases', () => {
  it('rejects a non-array, non-XML parts, and adds a missing typeface attribute', () => {
    const deck = deckOf(
      box(2, txBody(`<a:p>${run('x', '<a:rPr><a:latin pitchFamily="34"/></a:rPr>')}</a:p>`)),
      { extraParts: [{ name: '/ppt/bad.xml', contentType: 'application/xml', xml: '<a' }] },
    );
    const edit = beginEdit(deck);
    expectCode(() => edit.apply('x' as unknown as unknown[]), ErrorCode.OP_INVALID);
    expectCode(
      () =>
        edit.apply([
          {
            op: 'setFontRef',
            target: {
              kind: 'level',
              part: '/ppt/bad.xml',
              path: [0],
              owner: 'master',
              level: null,
            },
            slot: 'latin',
            typeface: 'Arial',
          },
        ]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
    const [c] = edit.apply([ref('s1-2/p0/r0', 'Arial')]);
    expect(c!.after).toBe('<a:rPr><a:latin pitchFamily="34" typeface="Arial"/></a:rPr>');
  });
});

describe('edit session', () => {
  const twoRuns = (): Deck =>
    deckOf(bodyPh(`<a:p>${run('a')}${run('b')}</a:p>`) + box(5, txBody(`<a:p>${run('c')}</a:p>`)));

  it('an invalid op among valid ones applies nothing', () => {
    const deck = twoRuns();
    const before = snapshot(deck);
    const edit = beginEdit(deck);
    const err = expectCode(
      () =>
        edit.apply([
          ref('s1-3/p0/r0', 'Arial'),
          {
            op: 'setFontRef',
            target: { kind: 'run', id: 's1-3/p0/r1' },
            slot: 'latin',
            typeface: '',
          },
        ]),
      ErrorCode.OP_INVALID,
    );
    expect(err.detail).toMatchObject({ index: 1, path: 'typeface' });
    expect(err.message).toMatch(/\[1\]\.typeface/);
    expect(snapshot(deck)).toEqual(before);
    expect(edit.changes()).toEqual([]);
    expect(deck.pkg.dirty.size).toBe(0);
  });

  it('an applier failure rolls back the whole call', () => {
    const deck = twoRuns();
    const before = snapshot(deck);
    const edit = beginEdit(deck);
    edit.apply([ref('s1-5/p0/r0', 'Tahoma')]);
    const mid = snapshot(deck);
    expect(mid).not.toEqual(before);
    expectCode(
      () => edit.apply([ref('s1-3/p0/r0', 'Arial'), ref('s1-3/p0/r7', 'Arial')]),
      ErrorCode.OP_TARGET_NOT_FOUND,
    );
    expect(snapshot(deck)).toEqual(mid);
    expect(edit.changes().map((c) => c.id)).toEqual(['c1']);
    expect(deck.resolveRun('s1-3/p0/r0').fonts.latin.value).toBe('Calibri');
    // ids continue after a rolled-back call without reusing visible ids
    const [next] = edit.apply([ref('s1-3/p0/r0', 'Arial')]);
    expect(next!.id).not.toBe('c1');
  });

  it('undoAll restores every touched part byte for byte (overlapping changes)', () => {
    const deck = twoRuns();
    const parts = [SLIDE, MASTER, THEME];
    const original = parts.map((p) => serializeXmlBytes(deck.pkg.getXml(p)));
    const target = deck.fontOrigin('s1-3/p0/r0', 'latin')!;
    const edit = beginEdit(deck);
    edit.apply([
      ref('s1-3/p0/r0', 'Arial'),
      ref('s1-3/p0/r0', 'MS Gothic', 'eastAsian'),
      { op: 'setFontRef', target, slot: 'latin', typeface: 'Georgia' },
    ]);
    edit.apply([
      { op: 'setFontRef', target, slot: 'latin', typeface: '+mj-lt' },
      { op: 'setThemeFont', theme: THEME, collection: 'major', slot: 'latin', typeface: 'Cambria' },
    ]);
    expect(deck.resolveRun('s1-3/p0/r1').fonts.latin.value).toBe('Cambria');
    edit.undoAll();
    expect(edit.changes()).toEqual([]);
    parts.forEach((p, i) => expect(serializeXmlBytes(deck.pkg.getXml(p))).toEqual(original[i]));
    expect(deck.resolveRun('s1-3/p0/r0').fonts.latin.value).toBe('Calibri');
    expect(deck.resolveRun('s1-3/p0/r1').fonts.latin.value).toBe('Calibri');
  });

  it('undo of a change also undoes later changes on the same element, dependents first', () => {
    const deck = twoRuns();
    const target = deck.fontOrigin('s1-3/p0/r0', 'latin')!;
    const edit = beginEdit(deck);
    edit.apply([
      ref('s1-3/p0/r0', 'Arial'), // c1: creates rPr (element a:r)
      ref('s1-3/p0/r1', 'Verdana'), // c2: independent run
      { op: 'setFontRef', target, slot: 'latin', typeface: 'Georgia' }, // c3: master
    ]);
    edit.apply([ref('s1-3/p0/r0', 'MS Gothic', 'eastAsian')]); // c4: inside c1's element
    expect(edit.undo('c1')).toEqual(['c4', 'c1']);
    expect(edit.changes().map((c) => c.id)).toEqual(['c2', 'c3']);
    expect(deck.resolveRun('s1-3/p0/r0').fonts.latin.value).toBe('Georgia');
    expect(deck.resolveRun('s1-3/p0/r0').fonts.eastAsian.value).not.toBe('MS Gothic');
    expect(deck.resolveRun('s1-3/p0/r1').fonts.latin.value).toBe('Verdana');
    expect(edit.undo('c3')).toEqual(['c3']);
    expect(deck.resolveRun('s1-3/p0/r0').fonts.latin.value).toBe('Calibri');
    expectCode(() => edit.undo('c1'), ErrorCode.OP_TARGET_NOT_FOUND);
    // the element object survives undo: later edits on the same run still work
    edit.apply([ref('s1-3/p0/r0', 'Tahoma')]);
    expect(deck.resolveRun('s1-3/p0/r0').fonts.latin.value).toBe('Tahoma');
  });

  it('undo keeps the edited element object in place', () => {
    const deck = twoRuns();
    const edit = beginEdit(deck);
    const [c] = edit.apply([ref('s1-3/p0/r0', 'Arial')]);
    const el = elementAtPath(deck.pkg.getXml(SLIDE), c!.path)!;
    edit.undo(c!.id);
    expect(elementAtPath(deck.pkg.getXml(SLIDE), c!.path)).toBe(el);
    expect(elementXml(deck, SLIDE, c!.path)).toBe(c!.before);
  });

  it('write() output opens and passes verifyPackage, with the new fonts', () => {
    const deck = twoRuns();
    const edit = beginEdit(deck);
    edit.apply([
      ref('s1-3/p0/r0', 'Arial'),
      { op: 'setThemeFont', theme: THEME, collection: 'minor', slot: 'latin', typeface: 'Cambria' },
    ]);
    const bytes = edit.write();
    expect(verifyPackage(bytes).problems).toEqual([]);
    const again = loadDeck(openPackage(bytes));
    expect(again.resolveRun('s1-3/p0/r0').fonts.latin.value).toBe('Arial');
    expect(again.resolveRun('s1-3/p0/r1').fonts.latin.value).toBe('Cambria');
    expect(again.resolveRun('s1-5/p0/r0').fonts.latin.value).toBe('Cambria');
  });

  it('apply([]) is a no-op and every summary is non-empty', () => {
    const deck = twoRuns();
    const edit = beginEdit(deck);
    expect(edit.apply([])).toEqual([]);
    const target = deck.fontOrigin('s1-3/p0/r0', 'latin')!;
    const cs = edit.apply([
      ref('s1-3/p0/r0', 'Arial'),
      { op: 'setFontRef', target, slot: 'latin', typeface: '+mj-lt' },
      { op: 'setThemeFont', theme: THEME, collection: 'major', slot: 'latin', typeface: 'X' },
      {
        op: 'setThemeScriptFont',
        theme: THEME,
        collection: 'major',
        script: 'Deva',
        typeface: 'Y',
      },
    ]);
    for (const c of cs) expect(c.summary.trim()).not.toBe('');
    expect(cs[1]!.summary).toMatch(/heading/);
  });
});
