import { describe, expect, it, vi } from 'vitest';
import * as serialize from '../src/xml/serialize.js';
import { beginEdit } from '../src/index.js';
import { txBody } from './helpers/deck-builder.js';
import { deckOf } from './helpers/shape-deck.js';

vi.mock('../src/xml/serialize.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/xml/serialize.js')>();
  return { ...real, serializeElement: vi.fn(real.serializeElement) };
});

describe('edit session record building', () => {
  it('a failure while building a change record still rolls that change back', () => {
    const deck = deckOf(
      `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Box"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr/>${txBody('<a:p><a:r><a:t>x</a:t></a:r></a:p>')}</p:sp>`,
    );
    const slide = '/ppt/slides/slide1.xml';
    const before = serialize.serializeXml(deck.pkg.getXml(slide));
    vi.mocked(serialize.serializeElement).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const edit = beginEdit(deck);
    expect(() =>
      edit.apply([
        {
          op: 'setFontRef',
          target: { kind: 'run', id: 's1-2/p0/r0' },
          slot: 'latin',
          typeface: 'X',
        },
      ]),
    ).toThrow('boom');
    expect(serialize.serializeXml(deck.pkg.getXml(slide))).toBe(before);
    expect(edit.changes()).toEqual([]);
  });
});
