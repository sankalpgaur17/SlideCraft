import { crc32 } from '../zip/crc32.js';
import { parseXmlBytes } from './parse.js';
import type { XmlDocument, XmlElement, XmlNode } from './tree.js';

/**
 * Parsed XML by content, shared by every package opened in this process. A tool chain (Make it
 * professional runs eight fixers, each reopening the previous output) re-parses mostly unchanged
 * parts; copying a parsed tree is several times cheaper than parsing it again. Documents are
 * edited in place, so the cache keeps a pristine copy and hands out copies.
 */
// trees take about ten times their bytes in memory
const MAX_BYTES = 8 * 1024 * 1024;

interface Entry {
  bytes: Uint8Array;
  doc: XmlDocument;
}

const cache = new Map<string, Entry>();
let held = 0;

/** @internal counters for tests */
export const PARSE_CACHE_STATS = { hits: 0, misses: 0 };

const cloneNode = (n: XmlNode): XmlNode => (n.type === 'element' ? cloneEl(n) : { ...n });
function cloneEl(el: XmlElement): XmlElement {
  return {
    type: 'element',
    name: el.name,
    attrs: el.attrs.map(([k, v]) => [k, v] as [string, string]),
    children: el.children.map(cloneNode),
    selfClosing: el.selfClosing,
  };
}
const cloneDoc = (d: XmlDocument): XmlDocument => ({ ...d, root: cloneEl(d.root) });

const same = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/** `parseXmlBytes`, reusing an earlier parse of identical bytes (as an independent copy). */
export function parseXmlBytesCached(bytes: Uint8Array): XmlDocument {
  // small parts parse faster than they hash and copy
  if (bytes.length < 2048) return parseXmlBytes(bytes);
  const key = `${bytes.length}:${crc32(bytes)}`;
  const hit = cache.get(key);
  if (hit && same(hit.bytes, bytes)) {
    PARSE_CACHE_STATS.hits++;
    // most recently used last
    cache.delete(key);
    cache.set(key, hit);
    return cloneDoc(hit.doc);
  }
  PARSE_CACHE_STATS.misses++;
  const doc = parseXmlBytes(bytes);
  if (bytes.length <= MAX_BYTES / 8) {
    if (hit) {
      cache.delete(key);
      held -= hit.bytes.length;
    }
    // a view into a whole archive would keep the archive alive
    const own = bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice();
    cache.set(key, { bytes: own, doc: cloneDoc(doc) });
    held += bytes.length;
    for (const [k, e] of cache) {
      if (held <= MAX_BYTES) break;
      cache.delete(k);
      held -= e.bytes.length;
    }
  }
  return doc;
}
