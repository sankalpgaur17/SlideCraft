import { describe, expect, it } from 'vitest';
import { beginEdit, ErrorCode, PptxError } from '../src/index.js';
import type { FontSlot, Operation } from '../src/index.js';
import type { Deck } from '../src/model/deck.js';
import { serializeXml } from '../src/xml/serialize.js';
import { txBody } from './helpers/deck-builder.js';
import { deckOf } from './helpers/shape-deck.js';

const THEME = '/ppt/theme/theme1.xml';
const SLIDE = '/ppt/slides/slide1.xml';

const box = (id: number, inner: string): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Box ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>${inner}</p:sp>`;
const run = (t: string, rPr = ''): string => `<a:r>${rPr}<a:t>${t}</a:t></a:r>`;
const ref = (id: string, typeface: string, slot: FontSlot = 'latin'): Operation =>
  ({ op: 'setFontRef', target: { kind: 'run', id }, slot, typeface }) as Operation;
const themeLatin = (typeface: string): Operation => ({
  op: 'setThemeFont',
  theme: THEME,
  collection: 'minor',
  slot: 'latin',
  typeface,
});
/** A script that the default theme has no entry for, so applying it inserts `a:font`. */
const newScript = (typeface: string): Operation => ({
  op: 'setThemeScriptFont',
  theme: THEME,
  collection: 'minor',
  script: 'Zzzz',
  typeface,
});

function snapshot(deck: Deck): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of deck.pkg.listParts())
    if (p.endsWith('.xml')) out.set(p, serializeXml(deck.pkg.getXml(p)));
  return out;
}

const minorLatin = (deck: Deck): string | undefined =>
  deck.themeFonts(deck.masterParts[0]!)!.minor.latin;
const minorScript = (deck: Deck, script: string): string | undefined =>
  deck.themeFonts(deck.masterParts[0]!)!.minor.scripts.get(script);

const plainDeck = (): Deck => deckOf(box(2, txBody(`<a:p>${run('x')}</a:p>`)));
const rPrDeck = (): Deck =>
  deckOf(
    box(
      2,
      txBody(`<a:p>${run('x', '<a:rPr lang="en-US"><a:latin typeface="Calibri"/></a:rPr>')}</a:p>`),
    ),
  );

describe('undo when a later change is an ancestor of an earlier one', () => {
  it('undoAll restores the theme after a slot edit plus a new script entry', () => {
    const deck = plainDeck();
    const original = snapshot(deck);
    const latin0 = minorLatin(deck);
    const edit = beginEdit(deck);
    edit.apply([themeLatin('Verdana'), newScript('Nirmala UI')]);
    expect(minorLatin(deck)).toBe('Verdana');
    edit.undoAll();
    expect(minorLatin(deck)).toBe(latin0);
    expect(minorScript(deck, 'Zzzz')).toBeUndefined();
    expect(snapshot(deck)).toEqual(original);
  });

  it('undo of each change restores only that change (theme collection + slot)', () => {
    const deck = plainDeck();
    const original = snapshot(deck);
    const latin0 = minorLatin(deck);
    const edit = beginEdit(deck);
    edit.apply([themeLatin('Verdana')]);
    edit.apply([newScript('Nirmala UI')]);
    expect(edit.undo('c1')).toEqual(['c1']);
    expect(minorLatin(deck)).toBe(latin0);
    expect(minorScript(deck, 'Zzzz')).toBe('Nirmala UI');
    expect(edit.undo('c2')).toEqual(['c2']);
    expect(snapshot(deck)).toEqual(original);
  });

  it('an applier failure rolls back a slot edit plus a new script entry', () => {
    const deck = plainDeck();
    const original = snapshot(deck);
    const edit = beginEdit(deck);
    expect(() =>
      edit.apply([themeLatin('Verdana'), newScript('Nirmala UI'), ref('s1-2/p0/r9', 'Arial')]),
    ).toThrow(PptxError);
    expect(snapshot(deck)).toEqual(original);
    expect(edit.changes()).toEqual([]);
  });

  it('undoAll restores a run whose rPr got a latin edit and then a new ea slot', () => {
    const deck = rPrDeck();
    const original = snapshot(deck);
    const edit = beginEdit(deck);
    edit.apply([ref('s1-2/p0/r0', 'Arial'), ref('s1-2/p0/r0', 'MS Gothic', 'eastAsian')]);
    edit.undoAll();
    expect(snapshot(deck)).toEqual(original);
    expect(deck.resolveRun('s1-2/p0/r0').fonts.latin.value).toBe('Calibri');
  });

  it('undo of the latin edit keeps the later ea slot', () => {
    const deck = rPrDeck();
    const edit = beginEdit(deck);
    edit.apply([ref('s1-2/p0/r0', 'Arial')]);
    edit.apply([ref('s1-2/p0/r0', 'MS Gothic', 'eastAsian')]);
    expect(edit.undo('c1')).toEqual(['c1']);
    const r = deck.resolveRun('s1-2/p0/r0');
    expect(r.fonts.latin.value).toBe('Calibri');
    expect(r.fonts.eastAsian.value).toBe('MS Gothic');
  });

  it('rPr creation, a new slot in it and a later latin edit all undo cleanly', () => {
    const deck = plainDeck();
    const original = snapshot(deck);
    const edit = beginEdit(deck);
    edit.apply([
      ref('s1-2/p0/r0', 'MS Gothic', 'eastAsian'), // creates a:rPr
      ref('s1-2/p0/r0', 'Arial'), // inserts a:latin into it
      ref('s1-2/p0/r0', 'Tahoma'), // edits that a:latin
    ]);
    expect(edit.undo('c2')).toEqual(['c3', 'c2']);
    expect(deck.resolveRun('s1-2/p0/r0').fonts.eastAsian.value).toBe('MS Gothic');
    edit.undoAll();
    expect(snapshot(deck)).toEqual(original);
  });

  it('a rolled-back mix of nested changes leaves every part as it was', () => {
    const deck = rPrDeck();
    const original = snapshot(deck);
    const edit = beginEdit(deck);
    expect(() =>
      edit.apply([
        ref('s1-2/p0/r0', 'Arial'),
        ref('s1-2/p0/r0', 'MS Gothic', 'eastAsian'),
        themeLatin('Verdana'),
        newScript('Nirmala UI'),
        ref('s1-2/p0/r9', 'Arial'),
      ]),
    ).toThrow(PptxError);
    expect(snapshot(deck)).toEqual(original);
  });

  it('undo of an element no longer in its part fails with a typed error', () => {
    const deck = rPrDeck();
    const edit = beginEdit(deck);
    edit.apply([ref('s1-2/p0/r0', 'MS Gothic', 'eastAsian')]);
    // detach the run's a:rPr behind the session's back
    const doc = deck.pkg.getXml(SLIDE);
    const strip = (el: (typeof doc)['root']): void => {
      el.children = el.children.filter((c) => !(c.type === 'element' && c.name === 'a:rPr'));
      for (const c of el.children) if (c.type === 'element') strip(c);
    };
    strip(doc.root);
    try {
      edit.undo('c1');
      throw new Error('expected a PptxError');
    } catch (e) {
      expect(e).toBeInstanceOf(PptxError);
      expect((e as PptxError).code).toBe(ErrorCode.EDIT_UNDO_FAILED);
    }
  });
});

describe('self-closing parents after out-of-order undo', () => {
  it('two inserts into a self-closing rPr, undone earliest first, restore the original bytes', () => {
    const deck = deckOf(box(2, txBody(`<a:p>${run('x', '<a:rPr lang="en-US"/>')}</a:p>`)));
    const original = snapshot(deck);
    const edit = beginEdit(deck);
    edit.apply([ref('s1-2/p0/r0', 'Arial')]);
    edit.apply([ref('s1-2/p0/r0', 'MS Gothic', 'eastAsian')]);
    expect(edit.undo('c1')).toEqual(['c1']);
    expect(edit.undo('c2')).toEqual(['c2']);
    expect(snapshot(deck)).toEqual(original);
  });
});
