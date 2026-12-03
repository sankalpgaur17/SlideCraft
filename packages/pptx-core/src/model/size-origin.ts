import type { XmlElement } from '../xml/tree.js';
import type { FontTarget } from '../ops/types.js';
import type { Deck } from './deck.js';
import { allRunIds, elementAtPath, pathOf } from './font-origin.js';
import { runInput } from './text-chain.js';

const OWNERS = new Set([
  'shapeListStyle',
  'layout',
  'master',
  'masterTextStyle',
  'presentationDefault',
  'tableStyle',
]);

interface Found {
  owner: string;
  part: string;
  holder: XmlElement;
  level: number | null;
}

/** First chain level whose run properties set `sz`, scanning exactly as the size resolver does. */
function findSizeOrigin(deck: Deck, runId: string): Found | null {
  const run = deck.getRun(runId);
  const para = deck.getParagraph(runId.slice(0, runId.lastIndexOf('/')));
  const levels = runInput(deck, deck.paragraphCtx(para), run).levels;
  for (const lv of levels) {
    const raw = lv.rPr && lv.ns.attr(lv.rPr, 'sz');
    if (raw === undefined || raw.trim() === '' || !Number.isFinite(Number(raw))) continue;
    const m = lv.pPr && /^lvl([1-9])pPr$/.exec(lv.ns.local(lv.pPr));
    return { owner: lv.source, part: lv.part, holder: lv.rPr!, level: m ? Number(m[1]) - 1 : null };
  }
  return null;
}

/** @internal See `Deck.sizeOrigin`. */
export function sizeOriginOf(deck: Deck, runId: string): FontTarget | null {
  const f = findSizeOrigin(deck, runId);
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

/** @internal See `Deck.sizeInheritors`. */
export function sizeInheritorsOf(deck: Deck, target: FontTarget): string[] {
  if (target.kind === 'run')
    return sizeOriginOf(deck, target.id)?.kind === 'run' ? [target.id] : [];
  if (!deck.pkg.hasPart(target.part)) return [];
  const wanted = elementAtPath(deck.pkg.getXml(target.part), target.path);
  if (!wanted) return [];
  return allRunIds(deck).filter((id) => {
    const f = findSizeOrigin(deck, id);
    return !!f && f.owner !== 'run' && f.part === target.part && f.holder === wanted;
  });
}
