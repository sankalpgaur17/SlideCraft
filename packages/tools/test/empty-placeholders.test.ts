import { describe, expect, it } from 'vitest';
import { analyseEmptyPlaceholders, fixEmptyPlaceholders } from '../src/index.js';
import { buildDeck, sp, txBody } from '../../pptx-core/test/helpers/deck-builder.js';
import { FOOTER_LAYOUT } from '../../pptx-core/test/helpers/edit-decks.js';
import { GP, NSDECL } from '../../pptx-core/test/helpers/shape-deck.js';
import { timing } from '../../pptx-core/test/helpers/structure-decks.js';
import { reopen } from './helpers.js';

const EMPTY = txBody('<a:p><a:endParaRPr lang="en-US"/></a:p>');
const sld = (tree: string, tail = ''): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${tree}</p:spTree></p:cSld>${tail}</p:sld>`;
const phWith = (id: number, phXml: string, spPr = '', inner = EMPTY): string =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Placeholder ${id}"/><p:cNvSpPr/><p:nvPr>${phXml}</p:nvPr></p:nvSpPr><p:spPr>${spPr}</p:spPr>${inner}</p:sp>`;

function deckBytes(): Uint8Array {
  const s1 = sld(
    sp({ id: 2, name: 'Title 1', ph: { type: 'title' }, inner: EMPTY }) +
      phWith(3, '<p:ph idx="1"/>') + // empty body: removed
      phWith(
        4,
        '<p:ph type="body" idx="13"/>',
        '<a:solidFill><a:srgbClr val="FFC000"/></a:solidFill>',
      ) +
      phWith(
        5,
        '<p:ph type="body" idx="14"/>',
        '<a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>',
      ) +
      phWith(6, '<p:ph type="sldNum" sz="quarter" idx="12"/>') + // footer: left alone
      phWith(
        7,
        '<p:ph type="body" idx="15"/>',
        '',
        txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Kept text</a:t></a:r></a:p>'),
      ),
  );
  const s2 = sld(
    sp({
      id: 2,
      name: 'Title 1',
      ph: { type: 'title' },
      inner: txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Two</a:t></a:r></a:p>'),
    }) +
      phWith(3, '<p:ph idx="1"/>') + // animated: kept
      phWith(4, '<p:ph type="pic" idx="16"/>'), // empty picture placeholder: removed
    timing([3]),
  );
  return buildDeck({ layouts: [FOOTER_LAYOUT], slides: [{ xml: s1 }, { xml: s2 }] });
}

describe('empty placeholders', () => {
  it('finds empty placeholders and keeps titles, filled, outlined and animated ones', () => {
    const info = analyseEmptyPlaceholders(reopen(deckBytes()));
    expect(info.map((i) => [i.shapeId, i.status, i.reason])).toEqual([
      ['s1-2', 'kept', 'title'],
      ['s1-3', 'remove', null],
      ['s1-4', 'kept', 'hasFill'],
      ['s1-5', 'kept', 'hasOutline'],
      ['s2-3', 'kept', 'animated'],
      ['s2-4', 'remove', null],
    ]);
  });

  it('removes them, verifies, leaves the input alone and is idempotent', () => {
    const input = deckBytes();
    const copy = input.slice();
    const r = fixEmptyPlaceholders(input);
    expect(input).toEqual(copy);
    expect(r.verify.ok).toBe(true);
    expect(r.report.fixed.map((f) => f.id)).toEqual(['s1-3', 's2-4']);
    expect(r.report.kept.map((k) => k.reason)).toEqual([
      'title',
      'hasFill',
      'hasOutline',
      'animated',
    ]);
    const deck = reopen(r.bytes);
    expect(deck.slides[0]!.shapes.map((s) => s.id)).toEqual([
      's1-2',
      's1-4',
      's1-5',
      's1-6',
      's1-7',
    ]);
    expect(deck.slides[1]!.shapes.map((s) => s.id)).toEqual(['s2-2', 's2-3']);
    expect(r.expectations.deletedShapes).toEqual(new Set(['s1-3', 's2-4']));
    expect(fixEmptyPlaceholders(r.bytes).changes).toEqual([]);
  });

  it('makes no change on a deck without empty placeholders', () => {
    const bytes = buildDeck({
      slides: [
        {
          xml: sld(
            sp({
              id: 2,
              name: 'T',
              ph: { type: 'title' },
              inner: txBody('<a:p><a:r><a:rPr/><a:t>x</a:t></a:r></a:p>'),
            }),
          ),
        },
      ],
    });
    const r = fixEmptyPlaceholders(bytes);
    expect(r.changes).toEqual([]);
    expect(r.report.fixed).toEqual([]);
  });

  it("never removes a slide's animations, even when the target is written unusually", () => {
    // the animation targets shape 3 through a character reference the quick scan cannot read
    const tail = timing([3]).replace('spid="3"', 'spid="&#51;"');
    const input = buildDeck({
      layouts: [FOOTER_LAYOUT],
      slides: [
        {
          xml: sld(phWith(3, '<p:ph idx="1"/>') + phWith(4, '<p:ph type="body" idx="13"/>'), tail),
        },
      ],
    });
    const r = fixEmptyPlaceholders(input);
    expect(r.verify.ok).toBe(true);
    const out = reopen(r.bytes);
    expect(out.slides[0]!.shapes.map((s) => s.id)).toContain('s1-3');
    expect(new TextDecoder().decode(out.pkg.getBytes('/ppt/slides/slide1.xml'))).toMatch(/timing/);
    expect(r.report.kept.map((k) => [k.id, k.reason])).toContainEqual(['s1-3', 'animated']);
    expect(r.report.fixed.map((f) => f.id)).not.toContain('s1-3');
    expect(r.report.notes.join(' ')).not.toMatch(/animations removed/i);
  });
});
