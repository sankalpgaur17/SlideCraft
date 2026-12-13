import { describe, expect, it } from 'vitest';
import { openPackage } from '../src/index.js';
import { serializeXml } from '../src/xml/serialize.js';
import { parseXmlBytesCached, PARSE_CACHE_STATS } from '../src/xml/parse-cache.js';
import { buildDeck } from './helpers/deck-builder.js';

const text = (s: string) => new TextEncoder().encode(s);
// small parts are parsed every time, so pad these past the cache's minimum size
const PAD = `<pad v="${'x'.repeat(3000)}"/>`;

describe('parsed XML cache', () => {
  it('reuses a parse of the same bytes, as an independent copy', () => {
    const bytes = text(`<a xmlns="urn:x"><b c="1">hi</b><!--n--><?pi x?>${PAD}</a>`);
    const hits = PARSE_CACHE_STATS.hits;
    const one = parseXmlBytesCached(bytes);
    const two = parseXmlBytesCached(bytes.slice());
    expect(PARSE_CACHE_STATS.hits).toBeGreaterThan(hits);
    expect(serializeXml(two)).toBe(serializeXml(one));
    // mutating one copy never shows in another (edits change documents in place)
    (one.root.children[0] as { attrs: [string, string][] }).attrs[0]![1] = '2';
    one.root.children.push({ type: 'text', value: 'more' });
    const three = parseXmlBytesCached(bytes);
    expect(serializeXml(three)).toBe(serializeXml(two));
    expect(serializeXml(three)).not.toBe(serializeXml(one));
  });

  it('never mixes up different bytes of the same length', () => {
    const a = parseXmlBytesCached(text(`<a x="1">${PAD}</a>`));
    const b = parseXmlBytesCached(text(`<a x="2">${PAD}</a>`));
    expect(a.root.attrs).toEqual([['x', '1']]);
    expect(b.root.attrs).toEqual([['x', '2']]);
  });

  it('two packages opened from the same bytes do not share documents', () => {
    const bytes = buildDeck({ slides: [] });
    const p1 = openPackage(bytes);
    const p2 = openPackage(bytes);
    const name = '/ppt/presentation.xml';
    expect(p1.getXml(name)).not.toBe(p2.getXml(name));
    p1.getXml(name).root.attrs.push(['data-x', '1']);
    expect(serializeXml(p2.getXml(name))).not.toContain('data-x');
  });

  it('reuses inflated parts across packages opened from the same bytes', () => {
    const bytes = buildDeck({ slides: [] });
    const name = '/ppt/presentation.xml';
    const a = openPackage(bytes).getBytes(name);
    const b = openPackage(bytes.slice()).getBytes(name);
    expect(b).toBe(a);
    // a different archive still gets its own content
    const other = buildDeck({
      slides: [],
      presentation: (l) => `<p:presentation>${l}</p:presentation>`,
    });
    expect(openPackage(other).getBytes(name)).not.toEqual(a);
  });
});
