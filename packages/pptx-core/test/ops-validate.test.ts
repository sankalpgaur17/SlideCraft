import { describe, expect, it } from 'vitest';
import { validateOperation } from '../src/index.js';
import { deckOf } from './helpers/shape-deck.js';

const THEME = '/ppt/theme/theme1.xml';
const runRef = {
  op: 'setFontRef',
  target: { kind: 'run', id: 's1-2/p0/r0' },
  slot: 'latin',
  typeface: 'Arial',
};
const levelRef = {
  op: 'setFontRef',
  target: {
    kind: 'level',
    part: '/ppt/slideMasters/slideMaster1.xml',
    path: [0, 1],
    owner: 'masterTextStyle',
    level: 0,
  },
  slot: 'eastAsian',
  typeface: '+mn-ea',
};
const themeFont = {
  op: 'setThemeFont',
  theme: THEME,
  collection: 'major',
  slot: 'latin',
  typeface: 'Georgia',
};
const scriptFont = {
  op: 'setThemeScriptFont',
  theme: THEME,
  collection: 'minor',
  script: 'Deva',
  typeface: 'Nirmala UI',
};

const errorsOf = (op: unknown, deck?: Parameters<typeof validateOperation>[1]) => {
  const r = validateOperation(op, deck);
  if (r.ok) throw new Error('expected rejection');
  return r.errors;
};
const paths = (op: unknown, deck?: Parameters<typeof validateOperation>[1]): string[] =>
  errorsOf(op, deck).map((e) => e.path);

describe('validateOperation', () => {
  it('accepts each operation kind and returns a copy', () => {
    for (const op of [runRef, levelRef, themeFont, scriptFont]) {
      const r = validateOperation(op);
      expect(r).toEqual({ ok: true, op });
      if (r.ok) expect(r.op).not.toBe(op);
    }
    const nullLevel = { ...levelRef, target: { ...levelRef.target, level: null } };
    expect(validateOperation(nullLevel).ok).toBe(true);
  });

  it('rejects non-objects and unknown ops', () => {
    expect(paths(null)).toEqual(['']);
    expect(paths([runRef])).toEqual(['']);
    expect(paths('setFontRef')).toEqual(['']);
    expect(paths({ op: 'deleteSlide' })).toEqual(['op']);
    expect(paths({})).toEqual(['op']);
    expect(paths({ op: 7 })).toEqual(['op']);
  });

  it('rejects missing and extra fields', () => {
    const without = (o: object, key: string): object =>
      Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
    expect(paths(without(runRef, 'typeface'))).toEqual(['typeface']);
    expect(paths({ ...themeFont, extra: 1 })).toEqual(['extra']);
    expect(paths({ ...runRef, target: without(runRef.target, 'id') })).toEqual(['target.id']);
    expect(paths({ ...runRef, target: { ...runRef.target, part: '/x' } })).toEqual(['target.part']);
    expect(paths({ ...levelRef, target: without(levelRef.target, 'owner') })).toEqual([
      'target.owner',
    ]);
  });

  it('rejects wrong types and values', () => {
    expect(paths({ ...runRef, target: 'run' })).toEqual(['target']);
    expect(paths({ ...runRef, target: { kind: 'shape', id: 'x' } })).toEqual(['target.kind']);
    expect(paths({ ...runRef, target: { kind: 'run', id: '' } })).toEqual(['target.id']);
    expect(paths({ ...runRef, slot: 'symbol' })).toEqual(['slot']);
    expect(paths({ ...runRef, typeface: 12 })).toEqual(['typeface']);
    const lt = levelRef.target;
    expect(paths({ ...levelRef, target: { ...lt, part: 'ppt/x.xml' } })).toEqual(['target.part']);
    expect(paths({ ...levelRef, target: { ...lt, path: [0, -1] } })).toEqual(['target.path[1]']);
    expect(paths({ ...levelRef, target: { ...lt, path: [0.5] } })).toEqual(['target.path[0]']);
    expect(paths({ ...levelRef, target: { ...lt, path: 'x' } })).toEqual(['target.path']);
    expect(paths({ ...levelRef, target: { ...lt, owner: 'slide' } })).toEqual(['target.owner']);
    expect(paths({ ...levelRef, target: { ...lt, level: 9 } })).toEqual(['target.level']);
    expect(paths({ ...levelRef, target: { ...lt, level: '0' } })).toEqual(['target.level']);
    expect(paths({ ...themeFont, collection: 'body' })).toEqual(['collection']);
    expect(paths({ ...themeFont, theme: 3 })).toEqual(['theme']);
    expect(paths({ ...scriptFont, script: 'Devanagari' })).toEqual(['script']);
  });

  it('rejects bad typefaces', () => {
    expect(errorsOf({ ...runRef, typeface: '' })[0]).toMatchObject({
      path: 'typeface',
      message: expect.stringContaining('empty'),
    });
    expect(paths({ ...runRef, typeface: 'x'.repeat(129) })).toEqual(['typeface']);
    expect(validateOperation({ ...runRef, typeface: 'x'.repeat(128) }).ok).toBe(true);
    expect(paths({ ...runRef, typeface: 'Ari\u0001al' })).toEqual(['typeface']);
    expect(paths({ ...runRef, typeface: 'Arial\n' })).toEqual(['typeface']);
    expect(paths({ ...runRef, typeface: 'A\u0085' })).toEqual(['typeface']);
    expect(paths({ ...themeFont, typeface: '￾' })).toEqual(['typeface']);
    expect(paths({ ...scriptFont, typeface: '\uD800x' })).toEqual(['typeface']);
  });

  it('reports every error at once', () => {
    expect(paths({ op: 'setThemeFont', theme: 1, collection: 'x', slot: 'y' })).toEqual([
      'theme',
      'collection',
      'slot',
      'typeface',
    ]);
  });

  it('with a deck, rejects theme parts that are missing or not a theme', () => {
    const deck = deckOf('');
    expect(validateOperation(themeFont, deck).ok).toBe(true);
    expect(paths({ ...themeFont, theme: '/ppt/theme/theme9.xml' }, deck)).toEqual(['theme']);
    expect(paths({ ...scriptFont, theme: '/ppt/presentation.xml' }, deck)).toEqual(['theme']);
    expect(errorsOf({ ...scriptFont, theme: '/ppt/presentation.xml' }, deck)[0]!.message).toMatch(
      /not a theme/,
    );
  });
});
