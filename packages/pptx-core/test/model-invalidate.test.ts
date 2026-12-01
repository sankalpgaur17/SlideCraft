import { describe, expect, it } from 'vitest';
import { openPackage } from '../src/index.js';
import { setPartXml } from '../src/internal.js';
import { loadDeck } from '../src/model/deck.js';
import type { XmlElement } from '../src/xml/tree.js';
import { parseXml } from '../src/xml/parse.js';
import { serializeXml } from '../src/xml/serialize.js';
import { buildDeck, sp, txBody } from './helpers/deck-builder.js';

const NSDECL =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const GP =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
const slide = (body: string): string =>
  `<?xml version="1.0"?><p:sld ${NSDECL}><p:cSld><p:spTree>${GP}${body}</p:spTree></p:cSld></p:sld>`;
const title = sp({
  id: 2,
  name: 'Title 1',
  ph: { type: 'title' },
  inner: txBody('<a:p><a:r><a:rPr lang="en-US"/><a:t>Hello</a:t></a:r></a:p>'),
});
const load = () => {
  const pkg = openPackage(buildDeck({ slides: [{ xml: slide(title) }] }));
  return { pkg, deck: loadDeck(pkg) };
};
const RUN = 's1-2/p0/r0';

function find(el: XmlElement, local: string): XmlElement | undefined {
  if (el.name.split(':').pop() === local) return el;
  for (const c of el.children) {
    if (c.type !== 'element') continue;
    const f = find(c, local);
    if (f) return f;
  }
  return undefined;
}

describe('Deck.invalidate', () => {
  it('re-reads a replaced master tree after invalidate', () => {
    const { pkg, deck } = load();
    const master = deck.masterParts[0]!;
    expect(deck.resolveRun(RUN).size.value).toBe(44);
    const xml = serializeXml(pkg.getXml(master)).replace('sz="4400"', 'sz="3000"');
    setPartXml(pkg, master, parseXml(xml));
    expect(deck.resolveRun(RUN).size.value).toBe(44); // stale until told
    deck.invalidate([master]);
    expect(deck.resolveRun(RUN).size.value).toBe(30);
  });

  it('sees elements inserted in place (namespace view rebuilt)', () => {
    const { pkg, deck } = load();
    const part = deck.slides[0]!.partName;
    const before = deck.resolveRun(RUN).fonts.latin.value;
    const rPr = find(pkg.getXml(part).root, 'rPr')!;
    rPr.selfClosing = false;
    rPr.children.push({
      type: 'element',
      name: 'a:latin',
      attrs: [['typeface', 'Courier New']],
      children: [],
      selfClosing: true,
    });
    deck.invalidate([part]);
    const run = deck.resolveRun(RUN);
    expect(before).not.toBe('Courier New');
    expect(run.fonts.latin.value).toBe('Courier New');
    expect(run.fonts.latin.source).toBe('run');
  });

  it('returns frozen colour maps and themes', () => {
    const { deck } = load();
    const map = deck.colourMapFor({ slide: 1 });
    expect(Object.isFrozen(map)).toBe(true);
    expect(() => (map as Map<string, string>).set('tx1', 'lt1')).toThrow();
    const theme = deck.themeFor(deck.masterParts[0]!)!;
    expect(Object.isFrozen(theme)).toBe(true);
    expect(Object.isFrozen(theme.colours)).toBe(true);
    expect(() => (theme.colours as Map<string, string>).set('dk1', 'FFFFFF')).toThrow();
  });

  it('invalidate with no arguments clears every cache', () => {
    const { pkg, deck } = load();
    const master = deck.masterParts[0]!;
    const run = deck.resolveRun(RUN);
    const shape = deck.resolveShape('s1-2');
    expect(deck.resolveRun(RUN)).toBe(run);
    const theme = deck.themeFor(master);
    const xml = serializeXml(pkg.getXml(master)).replace('sz="4400"', 'sz="2000"');
    setPartXml(pkg, master, parseXml(xml));
    deck.invalidate();
    expect(deck.resolveRun(RUN).size.value).toBe(20);
    expect(deck.resolveRun(RUN)).not.toBe(run);
    expect(deck.resolveShape('s1-2')).not.toBe(shape);
    expect(deck.themeFor(master)).not.toBe(theme);
  });

  it('keeps ids stable and models re-parsed for an invalidated slide', () => {
    const { deck } = load();
    const before = deck.getRun(RUN);
    deck.invalidate([deck.slides[0]!.partName]);
    const after = deck.getRun(RUN);
    expect(after.id).toBe(before.id);
    expect(after).not.toBe(before);
  });
});
