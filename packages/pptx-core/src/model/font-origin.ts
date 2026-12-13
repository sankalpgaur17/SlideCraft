import type { XmlDocument, XmlElement } from '../xml/tree.js';
import type { FontSlot, FontTarget } from '../ops/types.js';
import type { Deck } from './deck.js';
import { NS, nsView } from './ns.js';
import { runInput } from './text-chain.js';
import type { Paragraph, Shape } from './types.js';

const SLOT_LOCAL: Record<FontSlot, string> = {
  latin: 'latin',
  eastAsian: 'ea',
  complexScript: 'cs',
};
const OWNERS = new Set([
  'shapeListStyle',
  'layout',
  'master',
  'masterTextStyle',
  'presentationDefault',
  'shapeStyle',
  'tableStyle',
]);

/** @internal Element at a child-index path from the document root; undefined when it does not exist. */
export function elementAtPath(doc: XmlDocument, path: readonly number[]): XmlElement | undefined {
  let el: XmlElement = doc.root;
  for (const i of path) {
    const next = el.children[i];
    if (!next || next.type !== 'element') return undefined;
    el = next;
  }
  return el;
}

/** @internal Child-index path from the document root to `el` (identity match); null when absent. */
export function pathOf(doc: XmlDocument, el: XmlElement): number[] | null {
  // climbing the view's parent links is exact when it finds a path; otherwise search
  const known = nsView(doc).pathTo(doc.root, el);
  if (known) return known;
  const walk = (cur: XmlElement): number[] | null => {
    if (cur === el) return [];
    for (let i = 0; i < cur.children.length; i++) {
      const c = cur.children[i]!;
      if (c.type !== 'element') continue;
      const sub = walk(c);
      if (sub) return [i, ...sub];
    }
    return null;
  };
  return walk(doc.root);
}

interface Found {
  /** The level's `Source`. */
  owner: string;
  part: string;
  holder: XmlElement;
  level: number | null;
}

/** First chain level that defines the slot, scanning exactly as the font resolver does. */
function findOrigin(deck: Deck, runId: string, slot: FontSlot): Found | null {
  const run = deck.getRun(runId);
  const para = deck.getParagraph(runId.slice(0, runId.lastIndexOf('/')));
  const ctx = deck.paragraphCtx(para);
  const levels = runInput(deck, ctx, run).levels;
  for (const lv of levels) {
    if (lv.unknownReason) return null; // barrier: the font is unknown
    if (lv.fontRef) {
      if (lv.fontRef.collection === null) continue;
      // a table style with a direct colour keeps `a:tcTxStyle` as the colour holder
      const el = lv.fontRef.el;
      const ref = lv.ns.local(el) === 'fontRef' ? el : lv.ns.child(el, NS.A, 'fontRef');
      if (!ref) continue;
      return { owner: lv.source, part: lv.part, holder: ref, level: null };
    }
    const holder = lv.fontHolder ?? lv.rPr;
    const c = holder && lv.ns.child(holder, NS.A, SLOT_LOCAL[slot]);
    if (c && lv.ns.attr(c, 'typeface')) {
      const m = lv.pPr && /^lvl([1-9])pPr$/.exec(lv.ns.local(lv.pPr));
      return {
        owner: lv.source,
        part: lv.part,
        holder: holder!,
        level: m ? Number(m[1]) - 1 : null,
      };
    }
  }
  return null;
}

/** @internal See `Deck.fontOrigin`. */
export function fontOriginOf(deck: Deck, runId: string, slot: FontSlot): FontTarget | null {
  const f = findOrigin(deck, runId, slot);
  if (!f) return null;
  if (f.owner === 'run') return { kind: 'run', id: runId };
  if (!OWNERS.has(f.owner)) return null;
  const path = pathOf(deck.pkg.getXml(f.part), f.holder);
  if (!path) return null;
  return {
    kind: 'level',
    part: f.part,
    path,
    owner: f.owner as Extract<FontTarget, { kind: 'level' }>['owner'],
    level: f.level,
  };
}

function* paragraphsOf(shape: Shape): Generator<Paragraph> {
  yield* shape.paragraphs;
  for (const cell of shape.table?.cells ?? []) yield* cell.paragraphs;
  for (const child of shape.children) yield* paragraphsOf(child);
}

/** @internal Every run id of the deck in document order. */
export function allRunIds(deck: Deck): string[] {
  const out: string[] = [];
  for (const slide of deck.slides)
    for (const shape of slide.shapes)
      for (const p of paragraphsOf(shape)) for (const r of p.runs) out.push(r.id);
  return out;
}

/** @internal See `Deck.fontInheritors`. */
export function fontInheritorsOf(deck: Deck, target: FontTarget, slot: FontSlot): string[] {
  if (target.kind === 'run')
    return fontOriginOf(deck, target.id, slot)?.kind === 'run' ? [target.id] : [];
  let wanted: XmlElement | undefined;
  try {
    wanted = elementAtPath(deck.pkg.getXml(target.part), target.path);
  } catch {
    return [];
  }
  if (!wanted) return [];
  return allRunIds(deck).filter((id) => {
    const f = findOrigin(deck, id, slot);
    return !!f && f.owner !== 'run' && f.part === target.part && f.holder === wanted;
  });
}
