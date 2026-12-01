import { describe, expect, it } from 'vitest';
import { openPackage } from '../src/index.js';
import { loadDeck } from '../src/model/deck.js';
import type { DeckSpec } from './helpers/deck-builder.js';
import { buildDeck, DEFAULT_LAYOUT, sp, txBody } from './helpers/deck-builder.js';

const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const GP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
const slide = `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${sp({
  id: 2,
  name: 'Title 1',
  ph: { type: 'title' },
  inner: txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Hi</a:t></a:r></a:p>'),
})}</p:spTree></p:cSld></p:sld>`;

const exercise = (spec: Partial<DeckSpec>) => {
  const deck = loadDeck(openPackage(buildDeck({ slides: [{ xml: slide }], ...spec })));
  const run = deck.resolveRun('s1-2/p0/r0');
  deck.resolveParagraph('s1-2/p0');
  deck.resolveShape('s1-2');
  deck.resolveBackground(1);
  return { deck, run };
};
const badRef = (deck: ReturnType<typeof loadDeck>) =>
  deck.warnings.filter((w) => w.code === 'BAD_REFERENCE' && /XML_MALFORMED/.test(w.detail));

describe('malformed non-slide parts', () => {
  it('does not throw for a corrupt theme', () => {
    const { deck, run } = exercise({ theme: '<a:theme><oops>' });
    expect(run.fonts.latin.source).toBe('unknown');
    expect(badRef(deck)).toHaveLength(1);
  });

  it('does not throw for a corrupt layout', () => {
    const { deck } = exercise({ layouts: ['<p:sldLayout><oops>'] });
    expect(badRef(deck).length).toBeGreaterThan(0);
  });

  it('does not throw for a corrupt master', () => {
    const { deck } = exercise({ master: '<p:sldMaster><oops>' });
    expect(badRef(deck).length).toBeGreaterThan(0);
  });

  it('is unchanged for a healthy deck', () => {
    const { deck } = exercise({ layouts: [DEFAULT_LAYOUT] });
    expect(deck.warnings).toEqual([]);
  });
});
