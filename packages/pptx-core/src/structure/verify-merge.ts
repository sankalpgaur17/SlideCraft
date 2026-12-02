import { PptxError } from '../errors.js';
import { loadDeck } from '../model/deck.js';
import type { Deck } from '../model/deck.js';
import type { Shape } from '../model/types.js';
import { compareSlidePair } from '../ops/verify-edit.js';
import type { EditDifference, EditReport } from '../ops/verify-edit.js';
import { openPackage } from '../open.js';
import type { PptxPackage } from '../package.js';
import { verifyPackage } from '../verify.js';
import { textDefaultsDiffer } from './merge.js';
import { structuralProblems } from './verify.js';

export interface MergeReport extends EditReport {
  /**
   * Property differences accepted because the source deck's default text style differs from the
   * merged deck's (text boxes take the merged deck's defaults), per source.
   */
  styleDrift: number[];
}

/** Run ids of a slide, with the run's resolved hyperlink. */
function runLinks(deck: Deck, slideIndex: number): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const walk = (shapes: readonly Shape[]): void => {
    for (const s of shapes) {
      const paras = [...s.paragraphs, ...(s.table?.cells.flatMap((c) => c.paragraphs) ?? [])];
      for (const p of paras) for (const r of p.runs) out.set(r.id, deck.resolveRun(r.id).hyperlink);
      walk(s.children);
    }
  };
  walk(deck.slides[slideIndex - 1]!.shapes);
  return out;
}

const problemKey = (code: string, part: string, detail: string): string =>
  `${code}|${part.toLowerCase()}|${detail}`;

const moveId = (id: string, ib: number): string => id.replace(/^s\d+-/, `s${ib}-`);

/**
 * Checks a merged deck against the decks it was made from (all from bytes): integrity (no new
 * `verifyPackage` or structural problems), a plain `.pptx`, slide count = the sum, and every
 * slide's shapes, paragraphs, runs, text, resolved properties, geometry, fills, pictures, hidden
 * flag and notes identical to its source slide; links that jump to another slide must jump to the
 * same slide's copy. `partMaps[k]` (source part → merged part, from `appendDeck`) lets problems a
 * source already had be recognised under their new part names. When a source's default text
 * style differs from the merged deck's, only differences in properties the source took from its
 * presentation defaults are accepted (counted in `styleDrift`).
 */
export function verifyMerge(
  sources: readonly Uint8Array[],
  output: Uint8Array,
  partMaps?: readonly (ReadonlyMap<string, string> | undefined)[],
): MergeReport {
  const diffs: EditDifference[] = [];
  const counts = { slides: 0, shapes: 0, runs: 0 };
  const styleDrift = sources.map(() => 0);
  const done = (): MergeReport => ({
    ok: diffs.length === 0,
    differences: diffs,
    changedParts: [],
    counts,
    styleDrift,
  });
  const pkgs = sources.map((b) => openPackage(b));
  const decks = pkgs.map((p) => loadDeck(p));
  counts.slides = decks.reduce((n, d) => n + d.slides.length, 0);
  let out: PptxPackage;
  try {
    out = openPackage(output);
  } catch (e) {
    if (!(e instanceof PptxError)) throw e;
    diffs.push({ kind: 'integrity', where: '', detail: `output cannot be opened: ${e.code}` });
    return done();
  }
  // problems the sources already had (with their parts renamed as merged) are not the merge's
  const known = new Set<string>();
  pkgs.forEach((p, k) => {
    const map = (part: string): string => partMaps?.[k]?.get(part) ?? part;
    for (const x of verifyPackage(sources[k]!).problems)
      known.add(problemKey(x.code, map(x.part ?? ''), x.detail));
    for (const x of structuralProblems(p)) {
      const [code, part, detail] = x.split('|') as [string, string, string];
      known.add(problemKey(code, map(part), detail));
    }
  });
  for (const p of verifyPackage(output).problems)
    if (!known.has(problemKey(p.code, p.part ?? '', p.detail)))
      diffs.push({ kind: 'integrity', where: p.part ?? '', detail: `${p.code}: ${p.detail}` });
  for (const p of structuralProblems(out)) {
    const [code, part, detail] = p.split('|') as [string, string, string];
    if (!known.has(problemKey(code, part, detail)))
      diffs.push({ kind: 'integrity', where: part, detail: `${code}: ${detail}` });
  }
  if (out.kind !== 'pptx')
    diffs.push({ kind: 'kind', where: out.mainPart, detail: `package kind ${out.kind}` });

  const b = loadDeck(out);
  if (b.slides.length !== counts.slides) {
    diffs.push({
      kind: 'slideCount',
      where: '',
      detail: `${b.slides.length} slides, expected ${counts.slides}`,
    });
    return done();
  }
  let offset = 0;
  decks.forEach((a, k) => {
    const drift = textDefaultsDiffer(pkgs[k]!, out);
    const slidePos = new Map(a.slides.map((s) => [s.partName, s.index]));
    for (const sa of a.slides) {
      const ia = sa.index;
      const ib = offset + ia;
      const sb = b.slides[ib - 1]!;
      const links = runLinks(a, ia);
      const internal = new Set([...links].filter(([, l]) => l?.startsWith('/')).map(([id]) => id));
      const mine: EditDifference[] = [];
      const accepted = { count: 0 };
      compareSlidePair(
        mine,
        a,
        b,
        ia,
        ib,
        {
          linkMayChange: (id) => internal.has(id),
          ...(drift ? { defaultsMayChange: accepted } : {}),
        },
        counts,
      );
      styleDrift[k]! += accepted.count;
      for (const d of mine) diffs.push({ ...d, where: `deck ${k + 1} ${d.where}` });
      if (mine.some((d) => d.kind === 'shapes' || d.kind === 'paragraphs' || d.kind === 'runs'))
        continue;
      for (const id of internal) {
        const was = links.get(id)!;
        const now = b.resolveRun(moveId(id, ib)).hyperlink;
        const j = slidePos.get(was);
        const want = j === undefined ? now : (b.slides[offset + j - 1]?.partName ?? null);
        if (now === null || now !== want)
          diffs.push({
            kind: 'property',
            where: `deck ${k + 1} ${id}`,
            detail: `link ${was} → ${String(now)} (expected ${String(want)})`,
          });
      }
      if (sa.hidden !== sb.hidden)
        diffs.push({
          kind: 'hidden',
          where: `deck ${k + 1} slide ${ia}`,
          detail: `hidden ${sa.hidden} → ${sb.hidden}`,
        });
      if (sa.notesText !== sb.notesText)
        diffs.push({
          kind: 'notes',
          where: `deck ${k + 1} slide ${ia}`,
          detail: `notes ${JSON.stringify(sa.notesText)} → ${JSON.stringify(sb.notesText)}`,
        });
    }
    offset += a.slides.length;
  });
  return done();
}
