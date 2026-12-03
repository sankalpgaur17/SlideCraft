import { describe, expect, it } from 'vitest';
import { openPackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import {
  masterStyleFor,
  matchLayoutPlaceholder,
  matchMasterPlaceholder,
} from '../src/model/placeholders.js';
import type { Placeholder, PlaceholderType, Shape } from '../src/model/types.js';
import { buildDeck } from './helpers/deck-builder.js';

const ph = (type: PlaceholderType, idx: number | null = null): Placeholder => ({
  type,
  idx,
  sz: null,
  orient: null,
});
const shape = (nvId: number, p: Placeholder | null, children: Shape[] = []): Shape => ({
  id: `s0-${nvId}`,
  nvId,
  slideIndex: 0,
  kind: children.length ? 'group' : 'shape',
  name: `S${nvId}`,
  altText: null,
  altTitle: null,
  hidden: false,
  decorative: false,
  noMove: false,
  noResize: false,
  placeholder: p,
  parentId: null,
  children,
  paragraphs: [],
  table: null,
  chartPart: null,
  alternateContent: false,
});

const master = [
  shape(2, ph('title')),
  shape(3, ph('body', 1)),
  shape(4, ph('dt', 10)),
  shape(5, ph('ftr', 11)),
  shape(6, ph('sldNum', 12)),
];

describe('placeholder matching', () => {
  it('matches layout ctrTitle to the master title', () => {
    expect(matchMasterPlaceholder(ph('ctrTitle'), master)?.nvId).toBe(2);
  });

  it('matches subTitle, obj and body to the master body', () => {
    expect(matchMasterPlaceholder(ph('subTitle', 1), master)?.nvId).toBe(3);
    expect(matchMasterPlaceholder(ph('obj', 1), master)?.nvId).toBe(3);
    expect(matchMasterPlaceholder(ph('body', 13), master)?.nvId).toBe(3);
    expect(matchMasterPlaceholder(ph('pic', 2), master)?.nvId).toBe(3);
  });

  it('matches dt, ftr and sldNum to their own type only', () => {
    expect(matchMasterPlaceholder(ph('dt', 10), master)?.nvId).toBe(4);
    expect(matchMasterPlaceholder(ph('ftr', 3), master)?.nvId).toBe(5);
    expect(matchMasterPlaceholder(ph('sldNum', 12), master)?.nvId).toBe(6);
    expect(matchMasterPlaceholder(ph('hdr'), master)).toBeNull();
  });

  it('matches a slide ph idx=1 with no type to the layout body idx=1', () => {
    const layout = [shape(2, ph('title')), shape(7, ph('body', 1)), shape(8, null)];
    expect(matchLayoutPlaceholder(ph('obj', 1), layout)?.nvId).toBe(7);
  });

  it('matches by idx when both have one, otherwise by type', () => {
    const layout = [shape(2, ph('title')), shape(3, ph('obj', 1)), shape(4, ph('body', 2))];
    expect(matchLayoutPlaceholder(ph('title'), layout)?.nvId).toBe(2);
    expect(matchLayoutPlaceholder(ph('body', 2), layout)?.nvId).toBe(4);
    expect(matchLayoutPlaceholder(ph('body', 7), layout)).toBeNull();
    // a slide placeholder without idx matches by type (obj counts as body)
    expect(matchLayoutPlaceholder(ph('body'), layout)?.nvId).toBe(4);
    expect(matchLayoutPlaceholder(ph('body'), [shape(3, ph('obj', 1))])?.nvId).toBe(3);
    // exact type wins over the body equivalence
    expect(matchLayoutPlaceholder(ph('ctrTitle'), [shape(9, ph('ctrTitle'))])?.nvId).toBe(9);
    expect(matchLayoutPlaceholder(ph('ctrTitle'), layout)?.nvId).toBe(2);
  });

  it('finds placeholders nested in groups', () => {
    const layout = [shape(10, null, [shape(11, ph('title'))])];
    expect(matchLayoutPlaceholder(ph('title'), layout)?.nvId).toBe(11);
  });

  it('chooses the master text style', () => {
    expect(masterStyleFor('title')).toBe('titleStyle');
    expect(masterStyleFor('ctrTitle')).toBe('titleStyle');
    for (const t of [
      'body',
      'obj',
      'subTitle',
      'pic',
      'chart',
      'tbl',
      'clipArt',
      'dgm',
      'media',
    ] as const)
      expect(masterStyleFor(t)).toBe('bodyStyle');
    for (const t of ['dt', 'ftr', 'sldNum', 'hdr', 'sldImg'] as const)
      expect(masterStyleFor(t)).toBe('otherStyle');
  });

  it('parses layout and master shapes through the deck, cached per part', () => {
    const deck = loadDeck(
      openPackage(
        buildDeck({
          slides: [
            {
              xml: '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree/></p:cSld></p:sld>',
            },
          ],
        }),
      ),
    );
    const layout = deck.slides[0]!.layoutPart!;
    const a = deck.partShapes(layout);
    expect(a.map((s) => s.placeholder?.type)).toEqual(['title', 'obj']);
    expect(deck.partShapes(layout)).toBe(a);
    expect(deck.partShapes(deck.masterParts[0]!).length).toBe(5);
  });
});
