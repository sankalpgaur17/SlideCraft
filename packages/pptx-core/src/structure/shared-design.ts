import { REL_TYPE } from '../model/presentation.js';
import type { PptxPackage } from '../package.js';
import { targetPart } from './common.js';

/** 53-bit string hash (cyrb53); collisions are caught by the merge verifier anyway. */
function hash(s: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function hashBytes(b: Uint8Array): string {
  let h1 = 0x9e3779b1;
  let h2 = 0x85ebca6b;
  for (let i = 0; i < b.length; i++) {
    h1 = Math.imul(h1 ^ b[i]!, 2654435761);
    h2 = Math.imul(h2 ^ b[i]!, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${b.length}:${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}`;
}

const XML_TYPE = /xml$/i;
/** Layout ids inside a master's `sldLayoutIdLst` change with every merge: left out. */
const LAYOUT_ID = /(<(?:[\w.-]+:)?sldLayoutId\b[^>]*?)\s+id="\d+"/g;

/**
 * Content fingerprints of a package's design parts (masters with their layouts, themes and
 * everything they link to), computed from bytes and relationship structure, never part names.
 */
class Fingerprints {
  private readonly memo = new Map<string, string>();
  constructor(private readonly pkg: PptxPackage) {}

  /** Fingerprint of `part`; relationships of the types in `skip` are left out (cycles). */
  of(part: string, skip: ReadonlySet<string> = NONE, stack: Set<string> = new Set()): string {
    const key = `${part}\u0000${[...skip].join(',')}`;
    const known = this.memo.get(key);
    if (known !== undefined) return known;
    if (stack.has(part)) return 'cycle';
    stack.add(part);
    const pkg = this.pkg;
    const ct = pkg.contentType(part) ?? '';
    const bytes = pkg.getBytes(part);
    let body: string;
    if (XML_TYPE.test(ct)) {
      const text = new TextDecoder().decode(bytes).replace(LAYOUT_ID, '$1');
      body = hash(text);
    } else body = hashBytes(bytes);
    const rels = pkg
      .relationships(part)
      .filter((r) => !skip.has(r.type))
      .map((r) => {
        if (r.targetMode === 'External') return `${r.id}|${r.type}|ext:${r.target}`;
        const t = targetPart(pkg, part, r);
        if (t === null) return `${r.id}|${r.type}|missing`;
        // a layout's way back to its master is part of the master's own fingerprint
        const childSkip = r.type === REL_TYPE.slideLayout ? LAYOUT_SKIP : NONE;
        return `${r.id}|${r.type}|${this.of(t, childSkip, stack)}`;
      })
      .sort();
    stack.delete(part);
    const fp = hash(`${ct}\u0001${body}\u0001${rels.join('\u0002')}`);
    this.memo.set(key, fp);
    return fp;
  }
}

const NONE: ReadonlySet<string> = new Set();
const LAYOUT_SKIP: ReadonlySet<string> = new Set([REL_TYPE.slideMaster]);

function masters(pkg: PptxPackage): string[] {
  const out: string[] = [];
  for (const r of pkg.relationships(pkg.mainPart))
    if (r.type === REL_TYPE.slideMaster) {
      const t = targetPart(pkg, pkg.mainPart, r);
      if (t) out.push(t);
    }
  return out;
}

/**
 * Masters (and their layouts) of `source` that are identical to a master already in `target`:
 * same XML (apart from layout ids), same theme, same layouts, same pictures. Returns source part
 * → target part for each such master and each of its layouts, so a merge can point the source
 * slides at the target's copy instead of adding a duplicate design.
 */
export function matchSharedDesigns(target: PptxPackage, source: PptxPackage): Map<string, string> {
  const out = new Map<string, string>();
  const tf = new Fingerprints(target);
  const sf = new Fingerprints(source);
  const byFp = new Map<string, string>();
  for (const m of masters(target)) {
    const fp = tf.of(m);
    if (!byFp.has(fp)) byFp.set(fp, m);
  }
  for (const m of masters(source)) {
    const t = byFp.get(sf.of(m));
    if (!t) continue;
    const tRels = new Map(target.relationships(t).map((r) => [r.id, r]));
    const pairs: Array<[string, string]> = [[m, t]];
    let ok = true;
    for (const r of source.relationships(m)) {
      if (r.type !== REL_TYPE.slideLayout) continue;
      const tr = tRels.get(r.id);
      const sl = targetPart(source, m, r);
      const tl = tr ? targetPart(target, t, tr) : null;
      if (!sl || !tl || tr!.type !== r.type) {
        ok = false;
        break;
      }
      pairs.push([sl, tl]);
    }
    if (ok) for (const [a, b] of pairs) out.set(a, b);
  }
  return out;
}
